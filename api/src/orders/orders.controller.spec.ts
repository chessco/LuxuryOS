import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { OrdersController } from './orders.controller';

describe('OrdersController idempotency and created-orders report', () => {
  const service: any = {
    createOrder: jest.fn(),
    getCreatedOrdersReport: jest.fn(),
  };
  const controller = new OrdersController(service);
  const adminReq: any = {
    user: { id: 'admin-1', tenantId: 'tenant-1', role: 'TENANT_ADMIN', email: 'admin@example.com' },
  };

  beforeEach(() => jest.clearAllMocks());

  it('requires a safe Idempotency-Key for order creation', async () => {
    await expect(controller.createOrder({} as any, undefined, adminReq)).rejects.toBeInstanceOf(BadRequestException);
    await expect(controller.createOrder({} as any, 'short', adminReq)).rejects.toBeInstanceOf(BadRequestException);
    expect(service.createOrder).not.toHaveBeenCalled();
  });

  it('passes the validated key to the tenant-scoped service', async () => {
    service.createOrder.mockResolvedValue({ id: 'order-1' });
    await controller.createOrder({ pieceType: 'CADENA' } as any, 'order-create-123456', adminReq);
    expect(service.createOrder).toHaveBeenCalledWith(
      'tenant-1',
      expect.objectContaining({ pieceType: 'CADENA' }),
      'admin-1',
      'order-create-123456',
    );
  });

  it('restricts the created-orders report to admins and preserves tenant scope', async () => {
    await expect(
      controller.getCreatedOrdersReport(
        { user: { id: 'seller-1', tenantId: 'tenant-1', role: 'VENDEDOR' } } as any,
        {},
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      controller.getCreatedOrdersReport(
        { user: { id: 'legacy-1', tenantId: 'tenant-1', role: 'ADMIN', email: 'system-test@example.com' } } as any,
        {},
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    service.getCreatedOrdersReport.mockResolvedValue({ items: [], summary: {} });
    await controller.getCreatedOrdersReport(adminReq, { status: 'ALL' });
    expect(service.getCreatedOrdersReport).toHaveBeenCalledWith('tenant-1', { status: 'ALL' });
  });
});
