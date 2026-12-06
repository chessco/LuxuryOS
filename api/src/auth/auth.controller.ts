import { Controller, Post, Get, Patch, Param, Body, Req, Query, UnauthorizedException, HttpException, HttpStatus, UseGuards } from '@nestjs/common';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { Role } from '@prisma/client';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';
import { Roles } from './roles.decorator';
import { RateLimiter } from '../common/rate-limiter';
import { clientIp } from '../common/roles.util';

class SwitchTenantDto {
    @IsString()
    @IsNotEmpty()
    @MaxLength(100)
    tenantId!: string;
}

class RenameTenantDto {
    @IsString()
    @IsNotEmpty()
    @MaxLength(120)
    name!: string;
}

class LoginDto {
    @IsString()
    @IsNotEmpty()
    @MaxLength(254)
    email!: string;

    @IsString()
    @IsNotEmpty()
    @MaxLength(200)
    password!: string;
}

const FIFTEEN_MINUTES = 15 * 60 * 1000;

@Controller('auth')
export class AuthController {
    private readonly failuresByIpAndAccount = new RateLimiter(8, FIFTEEN_MINUTES);
    private readonly failuresByAccount = new RateLimiter(40, FIFTEEN_MINUTES);
    private readonly failuresByIp = new RateLimiter(100, FIFTEEN_MINUTES);

    constructor(private authService: AuthService) { }

    @Get('tenant-branding')
    getTenantBranding(@Req() req: any, @Query('domain') domain?: string) {
        const resolvedDomain = this.authService.extractRequestDomain(req, domain);
        return this.authService.getTenantBranding(resolvedDomain);
    }

    @Post('login')
    async login(@Body() body: LoginDto, @Req() req: any) {
        const ip = clientIp(req);
        const account = body.email.trim().toLowerCase();
        const keys = {
            ipAccount: `${ip}|${account}`,
            account,
            ip,
        };

        if (
            this.failuresByIpAndAccount.isBlocked(keys.ipAccount) ||
            this.failuresByAccount.isBlocked(keys.account) ||
            this.failuresByIp.isBlocked(keys.ip)
        ) {
            throw new HttpException(
                'Demasiados intentos fallidos. Intenta de nuevo en unos minutos.',
                HttpStatus.TOO_MANY_REQUESTS,
            );
        }

        const user = await this.authService.validateUser(body.email, body.password);
        if (!user) {
            this.failuresByIpAndAccount.hit(keys.ipAccount);
            this.failuresByAccount.hit(keys.account);
            this.failuresByIp.hit(keys.ip);
            throw new UnauthorizedException('Credenciales inválidas');
        }

        this.failuresByIpAndAccount.reset(keys.ipAccount);
        const requestDomain = this.authService.extractRequestDomain(req);
        const domainTenant = await this.authService.assertUserAllowedForDomain(user, requestDomain);
        return this.authService.login(user, domainTenant);
    }

    @Get('tenants')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(Role.SYSTEM_ADMIN)
    listTenants(@Req() req: any) {
        return this.authService.listTenantsForSystemAdmin(req.user);
    }

    @Post('switch-tenant')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(Role.SYSTEM_ADMIN)
    switchTenant(@Req() req: any, @Body() body: SwitchTenantDto) {
        return this.authService.switchTenant(req.user, body.tenantId);
    }

    @Patch('tenants/:id')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(Role.SYSTEM_ADMIN)
    renameTenant(@Req() req: any, @Param('id') id: string, @Body() body: RenameTenantDto) {
        return this.authService.renameTenant(req.user, id, body.name);
    }
}
