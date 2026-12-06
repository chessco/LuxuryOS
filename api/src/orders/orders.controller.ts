import {
    Controller,
    Get,
    Patch,
    Post,
    Delete,
    Body,
    Param,
    UseGuards,
    Request,
    Query,
    ForbiddenException,
    BadRequestException,
    UseInterceptors,
    UploadedFile,
    Headers,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { OrdersService } from './orders.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OrderStage } from '@prisma/client';
import { CreateOrderDto } from './dto/create-order.dto';
import { CreateOrderNoteDto } from './dto/create-order-note.dto';
import { isAdminRole } from '../common/roles.util';

@Controller('kanban')
@UseGuards(JwtAuthGuard)
export class OrdersController {
    constructor(private ordersService: OrdersService) { }

    @Get('board')
    async getBoard(@Request() req, @Query('type') type?: string) {
        console.log(`[OrdersController] Fetching board for tenant: ${req.user.tenantId}, type: ${type}`);
        const result = await this.ordersService.getBoard(req.user.tenantId, type);
        const count = Object.values(result as any).flat().length;
        console.log(`[OrdersController] Found ${count} orders for tenant ${req.user.tenantId}`);
        return result;
    }

    @Patch('order/:id/move')
    async moveOrder(
        @Param('id') id: string,
        @Body('toStage') toStage: any,
        @Request() req,
    ) {
        return this.ordersService.moveOrder(id, req.user.tenantId, toStage, req.user);
    }

    @Post('orders')
    async createOrder(
        @Body() body: CreateOrderDto,
        @Headers('idempotency-key') idempotencyKey: string | undefined,
        @Request() req,
    ) {
        const userRole = String(req.user?.role || '').toUpperCase();
        if (userRole === 'JOYERO') {
            throw new ForbiddenException('El rol Joyero no tiene permisos para crear órdenes o reparaciones');
        }
        const userId = req.user.id || req.user.userId;
        if (!isAdminRole(userRole, req.user?.email)) {
            (body as any).createdById = undefined;
        }
        const key = String(idempotencyKey || '').trim();
        if (!/^[A-Za-z0-9._:-]{16,191}$/.test(key)) {
            throw new BadRequestException(
                'Idempotency-Key es obligatorio y debe tener entre 16 y 191 caracteres seguros',
            );
        }
        return this.ordersService.createOrder(req.user.tenantId, body, userId, key);
    }

    @Get('reports/created-orders')
    async getCreatedOrdersReport(@Request() req, @Query() query: any) {
        const role = String(req.user?.role || '').toUpperCase();
        if (role !== 'TENANT_ADMIN' && role !== 'SYSTEM_ADMIN') {
            throw new ForbiddenException('Solo administradores pueden consultar este reporte');
        }
        return this.ordersService.getCreatedOrdersReport(req.user.tenantId, query);
    }

    @Get('reports/ready-without-message')
    async getReadyOrdersWithoutMessageReport(@Request() req, @Query() query: any) {
        const role = String(req.user?.role || '').toUpperCase();
        if (role !== 'TENANT_ADMIN' && role !== 'SYSTEM_ADMIN') {
            throw new ForbiddenException('Solo administradores pueden consultar este reporte');
        }
        return this.ordersService.getReadyOrdersWithoutMessageReport(req.user.tenantId, query);
    }

    @Post('reports/ready-without-message/verify')
    async verifyReadyOrdersWhatsApp(@Request() req, @Body() body: { phones?: string[] }) {
        const role = String(req.user?.role || '').toUpperCase();
        if (role !== 'TENANT_ADMIN' && role !== 'SYSTEM_ADMIN') {
            throw new ForbiddenException('Solo administradores pueden verificar este reporte');
        }
        return this.ordersService.verifyReadyWithoutMessageLogs(req.user.tenantId, body?.phones);
    }

    @Post('orders/:id/resend-ready-whatsapp')
    async resendReadyWhatsApp(@Param('id') id: string, @Request() req) {
        return this.ordersService.resendReadyWhatsApp(req.user.tenantId, id);
    }

    @Get('orders/search-index')
    async getOrderSearchIndex(@Request() req) {
        return this.ordersService.getOrderSearchIndex(req.user.tenantId);
    }

    @Get('orders/:id')
    async getOrder(@Param('id') id: string, @Request() req) {
        return this.ordersService.getOrder(req.user.tenantId, id);
    }

    @Patch('orders/:id/advance')
    async advanceStatus(@Param('id') id: string, @Request() req) {
        return this.ordersService.advanceStatus(req.user.tenantId, id, req.user);
    }

    @Post('orders/:id/notes')
    async addNote(@Param('id') id: string, @Body() body: CreateOrderNoteDto, @Request() req) {
        return this.ordersService.addNote(req.user.tenantId, id, req.user.id || req.user.userId, body.content);
    }

    @Patch('orders/:id')
    async updateOrder(@Param('id') id: string, @Body() body: any, @Request() req) {
        return this.ordersService.updateOrder(req.user.tenantId, id, body, req.user);
    }

    @Get('orders')
    async getOrders(@Request() req) {
        return this.ordersService.getOrders(req.user.tenantId);
    }

    @Get('deleted-orders')
    async getDeletedOrders(@Request() req) {
        if (!isAdminRole(req.user?.role, req.user?.email)) {
            throw new ForbiddenException('Solo administradores pueden consultar órdenes eliminadas');
        }
        return this.ordersService.getDeletedOrders(req.user.tenantId);
    }

    @Post('orders/:id/generate-image')
    async generateAIImage(@Param('id') id: string, @Request() req) {
        return this.ordersService.generateAIImage(req.user.tenantId, id);
    }

    @Post('orders/upload-photo')
    @UseInterceptors(FileInterceptor('file'))
    async uploadPhoto(
        @UploadedFile() file: any,
        @Body('base64') base64: string,
        @Request() req,
    ) {
        const input = file || base64;
        if (!input) {
            throw new BadRequestException('No se proporcionó imagen');
        }
        const url = await this.ordersService.savePhotoFile(req.user.tenantId, input);
        return { url };
    }

    @Post('orders/:id/deliver')
    async deliverOrder(@Param('id') id: string, @Request() req) {
        return this.ordersService.deliverOrderViaQr(req.user.tenantId, id, req.user);
    }

    @Post('orders/:id/settle-and-deliver')
    async settleAndDeliverOrder(
        @Param('id') id: string,
        @Body() body: { paymentMethod?: string; reference?: string },
        @Request() req,
    ) {
        return this.ordersService.settleAndDeliverOrderViaQr(
            req.user.tenantId,
            id,
            req.user,
            body,
        );
    }

    @Post('orders/:id/return-client')
    async returnOrderToClient(
        @Param('id') id: string,
        @Body() body: { reason?: string },
        @Request() req,
    ) {
        return this.ordersService.returnOrderToClientViaQr(
            req.user.tenantId,
            id,
            req.user,
            body?.reason,
        );
    }

    @Post('orders/:id/complete-design')
    async completeDesign(
        @Param('id') id: string,
        @Body() body: any,
        @Request() req,
    ) {
        return this.ordersService.completeDesign(req.user.tenantId, id, req.user, body);
    }

    @Post('orders/:id/assign-jeweler')
    async assignJewelerAfterDesign(
        @Param('id') id: string,
        @Body() body: { jewelerName: string; jewelerId?: string },
        @Request() req,
    ) {
        return this.ordersService.assignJewelerAfterDesign(
            req.user.tenantId,
            id,
            req.user,
            body.jewelerName,
            body.jewelerId,
        );
    }

    @Delete('orders/:id')
    async deleteOrder(
        @Param('id') id: string,
        @Body() body: { reason?: string },
        @Request() req,
    ) {
        if (!isAdminRole(req.user?.role, req.user?.email)) {
            throw new ForbiddenException('Solo un Administrador del Sistema puede eliminar pedidos');
        }
        return this.ordersService.deleteOrder(
            req.user.tenantId,
            id,
            req.user.id || req.user.userId,
            body?.reason,
        );
    }

    @Post('orders/:id/send-whatsapp')
    async sendOrderWhatsApp(@Param('id') id: string, @Request() req) {
        return this.ordersService.sendOrderWhatsApp(req.user.tenantId, id);
    }

    @Post('orders/:id/resend-creation-whatsapp')
    async resendCreationWhatsApp(@Param('id') id: string, @Request() req) {
        return this.ordersService.sendOrderWhatsApp(req.user.tenantId, id, 'ORDER_CREATED_RESEND');
    }
}

