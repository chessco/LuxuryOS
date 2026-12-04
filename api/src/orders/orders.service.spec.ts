import { Test, TestingModule } from '@nestjs/testing';
import { OrdersService } from './orders.service';
import { PrismaService } from '../prisma/prisma.service';
import { OrderStrategyFactory } from './strategies/order-strategy.factory';
import { NotificationService } from '../queue/notification.service';
import { SettingsService } from '../settings/settings.service';
import * as fs from 'fs';
import * as path from 'path';

describe('OrdersService Unit Tests', () => {
  let service: OrdersService;

  const mockPrisma = {
    user: {
      findFirst: jest.fn(),
    },
    order: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
    },
    orderNumberSequence: {
      upsert: jest.fn(),
    },
    queueTicket: {
      update: jest.fn(),
    },
    client: {
      findFirst: jest.fn(),
    },
    setting: {
      findMany: jest.fn(),
    },
    payment: {
      create: jest.fn(),
      findMany: jest.fn(),
    },
    notificationLog: {
      create: jest.fn(),
    },
    $transaction: jest.fn((callback) => callback(mockPrisma)),
  };

  const mockStrategyFactory = {
    getStrategy: jest.fn(),
  };

  const mockNotificationService = {
    sendNotification: jest.fn(),
    sendCustomMessage: jest.fn(),
  };

  const mockSettingsService = {
    getSettings: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrdersService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: OrderStrategyFactory, useValue: mockStrategyFactory },
        { provide: NotificationService, useValue: mockNotificationService },
        { provide: SettingsService, useValue: mockSettingsService },
      ],
    }).compile();

    service = module.get<OrdersService>(OrdersService);
    jest.clearAllMocks();
    mockPrisma.setting.findMany.mockResolvedValue([]);
    mockPrisma.user.findFirst.mockResolvedValue(null);
    mockPrisma.notificationLog.create.mockResolvedValue({ id: 'notification-1' });
    mockPrisma.orderNumberSequence.upsert.mockResolvedValue({ currentValue: 1 });
    mockNotificationService.sendCustomMessage.mockResolvedValue({
      success: true,
    });
  });

  describe('WhatsApp order creation message', () => {
    const makeOrder = (overrides: Record<string, any> = {}) => ({
      id: 'order-whatsapp-1',
      tenantId: 'tenant-1',
      type: 'REPAIR',
      status: 'RECEIVED',
      pieceType: 'CADENA',
      notes: 'NOTA GENERAL QUE NO DEBE USARSE',
      createdAt: new Date('2026-11-03T12:00:00.000Z'),
      totalAmount: 1500,
      laborCost: 0,
      value: 0,
      client: { name: 'Ana López', phone: '526621234567' },
      specifications: {
        orderCode: 'REP-10',
        items: [{ item: 'Cadena', notes: 'Soldar broche', imageUrl: 'https://example.com/piece.jpg' }],
      },
      ...overrides,
    });

    const sentMessage = () =>
      mockNotificationService.sendCustomMessage.mock.calls.at(
        -1,
      )?.[2] as string;

    it('marks the automatic createOrder notification as ORDER_CREATED', async () => {
      mockPrisma.client.findFirst.mockResolvedValue({ id: 'client-123', phone: '6621234567' });
      mockPrisma.order.count.mockResolvedValue(0);
      mockPrisma.order.create.mockImplementation(({ data }) =>
        Promise.resolve({ id: 'created-order-1', ...data }),
      );
      const notifySpy = jest
        .spyOn(service, 'notifyOrderWorkflowStatus')
        .mockResolvedValue(undefined);

      await service.createOrder(
        'tenant-1',
        {
          type: 'STANDARD',
          pieceType: 'Cadena',
          clientId: 'client-123',
          promisedAt: '2026-12-01T00:00:00.000Z',
          value: 0,
          totalAmount: 0,
          cost: 0,
          specifications: {
            items: [{ item: 'Cadena', notes: 'Soldar broche', imageUrl: 'https://example.com/piece.jpg', jewelerLaborCost: 0 }],
          },
        } as any,
        'user-1',
      );

      expect(notifySpy).toHaveBeenCalledWith(
        'tenant-1',
        'created-order-1',
        'ORDER_CREATED',
      );
    });

    it.each([
      ['REPAIR', 'RECEIVED'],
      ['STANDARD', 'DRAFT'],
      ['MANUFACTURE', 'RECEIVED'],
      ['DESIGN', 'RECEIVED'],
      ['LASER', 'RECEIVED'],
      ['QUOTE', 'DRAFT'],
      ['LAYAWAY', 'LAYAWAY_OPEN'],
    ])(
      'uses the unified creation template for %s orders',
      async (type, status) => {
        mockPrisma.order.findUnique.mockResolvedValue(
          makeOrder({ type, status }),
        );

        await service.sendOrderWhatsApp(
          'tenant-1',
          'order-whatsapp-1',
          'ORDER_CREATED',
        );

        const message = sentMessage();
        expect(message).toContain('Hola, *Ana López*');
        expect(message).toContain('*Tu servicio:*');
        expect(message).toContain('✦ Orden: REP-10');
        expect(message).toContain('✦ Pieza: Cadena');
        expect(message).toContain('✦ Servicio: Soldar broche');
        expect(message).not.toContain('*Concepto:*');
        expect(message).not.toContain('NOTA GENERAL QUE NO DEBE USARSE');
        expect(mockPrisma.order.findUnique).toHaveBeenCalledWith({
          where: { id: 'order-whatsapp-1', tenantId: 'tenant-1', deletedAt: null },
          include: { client: true },
        });
      },
    );

    it('produces the exact requested customer-facing caption', async () => {
      mockPrisma.order.findUnique.mockResolvedValue(makeOrder());
      mockPrisma.setting.findMany.mockResolvedValue([
        { key: 'label_code_type', value: 'QR' },
      ]);

      await service.sendOrderWhatsApp(
        'tenant-1',
        'order-whatsapp-1',
        'ORDER_CREATED',
      );

      const rawMessage = sentMessage();
      const imageUrl = rawMessage.match(/https?:\/\/api\.qrserver[^\s]+/i)?.[0];
      const cleanCaption = imageUrl
        ? rawMessage
            .replace(imageUrl, '')
            .replace(/\n{3,}/g, '\n\n')
            .trim()
        : rawMessage;
      const trackingUrl = rawMessage.match(
        /https:\/\/luxuryos\.pitayacode\.io\/track\/[^\s]+/,
      )?.[0];

      expect(cleanCaption).toBe(`Hola, *Ana López*

Queremos que formes parte de cada etapa de tu proceso, por eso ahora puedes consultar su avance cuando lo desees.

*Tu servicio:*
✦ Orden: REP-10
✦ Pieza: Cadena
✦ Servicio: Soldar broche

🔗 Sigue el proceso de tu pieza aquí:
${trackingUrl}

Gracias por confiar en nuestras manos el cuidado de tus piezas.`);
    });

    it('keeps each piece associated with its own notes and omits empty service lines', async () => {
      mockPrisma.order.findUnique.mockResolvedValue(
        makeOrder({
          specifications: {
            orderCode: 'REP-20',
            items: [
              { item: 'Cadena', notes: 'Soldar broche' },
              { item: 'Anillo', description: 'Ajustar medida' },
              { item: 'Dije', notes: '' },
            ],
          },
        }),
      );

      await service.sendOrderWhatsApp(
        'tenant-1',
        'order-whatsapp-1',
        'ORDER_CREATED',
      );

      expect(sentMessage()).toContain(
        '✦ Orden: REP-20\n✦ Pieza: Cadena\n✦ Servicio: Soldar broche\n✦ Pieza: Anillo\n✦ Servicio: Ajustar medida\n✦ Pieza: Dije',
      );
      expect(sentMessage()).not.toContain('✦ Servicio: NOTA GENERAL');
    });

    it('preserves the tracking URL and QR attachment source', async () => {
      mockPrisma.order.findUnique.mockResolvedValue(makeOrder());
      mockPrisma.setting.findMany.mockResolvedValue([
        { key: 'label_code_type', value: 'QR' },
      ]);

      await service.sendOrderWhatsApp(
        'tenant-1',
        'order-whatsapp-1',
        'ORDER_CREATED',
      );

      expect(sentMessage()).toContain('https://luxuryos.pitayacode.io/track/');
      expect(sentMessage()).not.toContain('https://api.qrserver.com/v1/create-qr-code/');
    });

    it('keeps the generated QR as the first media URL even when piece notes contain an image URL', async () => {
      mockPrisma.order.findUnique.mockResolvedValue(
        makeOrder({
          specifications: {
            orderCode: 'REP-30',
            items: [
              {
                item: 'Cadena',
                notes: 'Referencia https://example.com/reference.jpg',
              },
            ],
          },
        }),
      );
      mockPrisma.setting.findMany.mockResolvedValue([
        { key: 'label_code_type', value: 'QR' },
      ]);

      await service.sendOrderWhatsApp(
        'tenant-1',
        'order-whatsapp-1',
        'ORDER_CREATED',
      );

      expect(sentMessage()).toContain('https://example.com/reference.jpg');
    });

    it('rejects an order that is not found inside the requested tenant', async () => {
      mockPrisma.order.findUnique.mockResolvedValue(null);

      await expect(
        service.sendOrderWhatsApp(
          'tenant-other',
          'order-whatsapp-1',
          'ORDER_CREATED',
        ),
      ).rejects.toThrow('Pedido no encontrado');
      expect(mockNotificationService.sendCustomMessage).not.toHaveBeenCalled();
    });

    it('keeps the existing workflow template for non-creation sends', async () => {
      mockPrisma.order.findUnique.mockResolvedValue(makeOrder());

      await service.sendOrderWhatsApp('tenant-1', 'order-whatsapp-1');

      expect(sentMessage()).toContain('*CARED*');
      expect(sentMessage()).toContain('*Detalle de la Orden:*');
      expect(sentMessage()).not.toContain('Hola, *Ana López*');
    });

    it('resends the creation message for an order already in the workshop', async () => {
      mockPrisma.order.findUnique.mockResolvedValue(
        makeOrder({ status: 'IN_REPAIR' }),
      );

      const result = await service.sendOrderWhatsApp(
        'tenant-1',
        'order-whatsapp-1',
        'ORDER_CREATED_RESEND',
      );

      expect(result).toEqual({ success: true });
      expect(sentMessage()).toContain('Hola, *Ana López*');
      expect(sentMessage()).toContain('✦ Orden: REP-10');
      expect(mockPrisma.notificationLog.create).not.toHaveBeenCalled();
    });

    it('keeps the completed-order notification unchanged', async () => {
      mockPrisma.order.findUnique.mockResolvedValue(
        makeOrder({ status: 'REPAIR_COMPLETED' }),
      );

      await service.sendOrderWhatsApp('tenant-1', 'order-whatsapp-1');

      expect(sentMessage()).toContain(
        'Su pieza está lista para entrega en sucursal.',
      );
      expect(sentMessage()).not.toContain('Queremos que formes parte');
    });
  });

  describe('createOrder', () => {
    const idempotentDto: any = {
      type: 'STANDARD',
      pieceType: 'CADENA',
      value: 150,
      clientId: 'client-123',
      promisedAt: '2026-12-10T00:00:00.000Z',
      imageUrl: 'https://example.com/piece.jpg',
      advanceAmount: 50,
    };

    it('replays the original order for the same tenant, key and payload without duplicate side effects', async () => {
      mockPrisma.client.findFirst.mockResolvedValue({ id: 'client-123', phone: '6621234567' });
      mockPrisma.order.findFirst.mockResolvedValueOnce(undefined).mockResolvedValueOnce(undefined);
      mockPrisma.order.create.mockImplementation(({ data }) => Promise.resolve({ id: 'order-idem-1', ...data }));
      mockPrisma.payment.create.mockResolvedValue({ id: 'payment-1' });
      const notifySpy = jest.spyOn(service, 'notifyOrderWorkflowStatus').mockResolvedValue(undefined);

      const first: any = await service.createOrder('tenant-1', idempotentDto, 'user-1', 'create-order-123456');
      mockPrisma.order.findFirst.mockResolvedValue(first);
      const replay: any = await service.createOrder('tenant-1', idempotentDto, 'user-1', 'create-order-123456');

      expect(replay.id).toBe('order-idem-1');
      expect(mockPrisma.order.create).toHaveBeenCalledTimes(1);
      expect(mockPrisma.payment.create).toHaveBeenCalledTimes(1);
      expect(notifySpy).toHaveBeenCalledTimes(1);
    });

    it('rejects reuse of an idempotency key with a different payload', async () => {
      mockPrisma.order.findFirst.mockResolvedValue({
        id: 'order-idem-1',
        idempotencyHash: 'different-hash',
      });
      await expect(
        service.createOrder('tenant-1', idempotentDto, 'user-1', 'create-order-123456'),
      ).rejects.toThrow('Idempotency-Key ya fue utilizada con datos diferentes');
      expect(mockPrisma.order.create).not.toHaveBeenCalled();
    });

    it('recovers the winning order after a concurrent unique-key race', async () => {
      mockPrisma.client.findFirst.mockResolvedValue({ id: 'client-123', phone: '6621234567' });
      mockPrisma.order.findFirst.mockResolvedValueOnce(undefined).mockResolvedValueOnce(undefined);
      mockPrisma.order.create.mockImplementation(({ data }) => Promise.resolve({ id: 'seed', ...data }));
      const seed: any = await service.createOrder('tenant-1', idempotentDto, 'user-1', 'seed-order-key-123');
      jest.clearAllMocks();
      mockPrisma.client.findFirst.mockResolvedValue({ id: 'client-123', phone: '6621234567' });
      mockPrisma.order.findFirst.mockResolvedValueOnce(undefined).mockResolvedValueOnce({
        id: 'winner-1',
        idempotencyHash: seed.idempotencyHash,
      });
      mockPrisma.$transaction.mockRejectedValueOnce({ code: 'P2002' });
      const notifySpy = jest.spyOn(service, 'notifyOrderWorkflowStatus').mockResolvedValue(undefined);

      const replay: any = await service.createOrder('tenant-1', idempotentDto, 'user-1', 'seed-order-key-123');
      expect(replay.id).toBe('winner-1');
      expect(notifySpy).not.toHaveBeenCalled();
    });

    it('removes only the losing request photo after a P2002 race', async () => {
      const photoDto = { ...idempotentDto, imageUrl: 'data:image/jpeg;base64,bG9zZXI=' };
      mockPrisma.client.findFirst.mockResolvedValue({ id: 'client-123', phone: '6621234567' });
      mockPrisma.order.findFirst.mockResolvedValueOnce(undefined).mockResolvedValueOnce(undefined);
      const saveSpy = jest.spyOn(service, 'savePhotoFile').mockResolvedValue('/uploads/tenant-1/loser.jpg');
      mockPrisma.order.create.mockImplementation(({ data }) => Promise.resolve({ id: 'seed-photo', ...data }));
      const seed: any = await service.createOrder('tenant-1', photoDto as any, 'user-1', 'photo-race-seed-123');

      jest.clearAllMocks();
      mockPrisma.client.findFirst.mockResolvedValue({ id: 'client-123', phone: '6621234567' });
      saveSpy.mockResolvedValue('/uploads/tenant-1/loser.jpg');
      mockPrisma.order.findFirst.mockResolvedValueOnce(undefined).mockResolvedValueOnce({
        id: 'winner-photo',
        imageUrl: '/uploads/tenant-1/winner.jpg',
        idempotencyHash: seed.idempotencyHash,
      });
      mockPrisma.$transaction.mockRejectedValueOnce({ code: 'P2002' });
      const existsSpy = jest.spyOn(fs, 'existsSync').mockReturnValue(true);
      const unlinkSpy = jest.spyOn(fs, 'unlinkSync').mockImplementation(() => undefined);

      const result: any = await service.createOrder('tenant-1', photoDto as any, 'user-1', 'photo-race-seed-123');
      expect(result.id).toBe('winner-photo');
      expect(existsSpy).toHaveBeenCalled();
      expect(unlinkSpy).toHaveBeenCalledWith(expect.stringContaining(`uploads${path.sep}tenant-1${path.sep}loser.jpg`));

      existsSpy.mockRestore();
      unlinkSpy.mockRestore();
      saveSpy.mockRestore();
    });

    it('should reject orders without a promised delivery date', async () => {
      mockPrisma.client.findFirst.mockResolvedValue({ id: 'client-123', phone: '6621234567' });

      const dto: any = {
        type: 'MANUFACTURE',
        pieceType: 'ANILLO',
        value: 1000,
        clientId: 'client-123',
      };

      await expect(
        service.createOrder('tenant-1', dto, 'user-1'),
      ).rejects.toThrow('La fecha compromiso de entrega es obligatoria');
      expect(mockPrisma.order.create).not.toHaveBeenCalled();
    });

    it('should generate orderCode without leading zeros (e.g. FAB-1 instead of FAB-000001)', async () => {
      mockPrisma.client.findFirst.mockResolvedValue({ id: 'client-123', phone: '6621234567' });
      mockPrisma.orderNumberSequence.upsert.mockResolvedValue({ currentValue: 1 });
      mockPrisma.order.create.mockImplementation(({ data }) =>
        Promise.resolve({ id: 'order-1', ...data }),
      );

      const dto: any = {
        type: 'MANUFACTURE',
        pieceType: 'ANILLO',
        value: 1000,
        clientId: 'client-123',
        promisedAt: '2026-12-01T00:00:00.000Z',
        size: '7',
        thickness: '2mm',
        imageUrl: 'https://example.com/piece.jpg',
        assignedTo: 'jeweler-1',
      };

      const result: any = await service.createOrder('tenant-1', dto, 'user-1');

      expect(result).toBeDefined();
      expect(result.specifications.orderCode).toBe('FAB-1');
      expect(mockPrisma.order.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            size: '7',
            thickness: '2mm',
            specifications: expect.objectContaining({
              orderCode: 'FAB-1',
            }),
          }),
        }),
      );
    });

    it('should register initial advance payment and set partial payment status when creating order with advance', async () => {
      mockPrisma.client.findFirst.mockResolvedValue({ id: 'client-123', phone: '6621234567' });
      mockPrisma.orderNumberSequence.upsert.mockResolvedValue({ currentValue: 1 });
      mockPrisma.order.create.mockImplementation(({ data }) =>
        Promise.resolve({ id: 'order-adv-1', ...data }),
      );
      mockPrisma.payment.create.mockImplementation(({ data }) =>
        Promise.resolve({ id: 'pay-1', ...data }),
      );

      const dto: any = {
        type: 'REPAIR',
        pieceType: 'CADENA',
        value: 1000,
        totalAmount: 1000,
        clientId: 'client-123',
        promisedAt: '2026-12-01T00:00:00.000Z',
        size: '50cm',
        thickness: '3mm',
        imageUrl: 'https://example.com/piece.jpg',
        assignedTo: 'jeweler-1',
        advanceAmount: 400,
        advanceMethod: 'Tarjeta',
        advanceReference: 'AUTH-1234',
      };

      const result: any = await service.createOrder('tenant-1', dto, 'user-vendedor');

      expect(result).toBeDefined();
      expect(result.paidAmount).toBe(400);
      expect(result.balance).toBe(600);
      expect(result.paymentStatus).toBe('PARCIAL');
      expect(mockPrisma.payment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            orderId: 'order-adv-1',
            method: 'Tarjeta',
            reference: 'AUTH-1234',
          }),
        }),
      );
    });

    it('RF-01: should reject workshop orders without medida', async () => {
      mockPrisma.client.findFirst.mockResolvedValue({ id: 'client-123', phone: '6621234567' });

      const dto: any = {
        type: 'REPAIR',
        pieceType: 'ANILLO',
        value: 500,
        clientId: 'client-123',
        promisedAt: '2026-12-01T00:00:00.000Z',
        assignedTo: 'jeweler-1',
        thickness: '2mm',
        // size missing
      };

      await expect(
        service.createOrder('tenant-1', dto, 'user-1'),
      ).rejects.toThrow('La medida es obligatoria.');
    });

    it('RF-01: should reject workshop orders with only whitespace in medida', async () => {
      mockPrisma.client.findFirst.mockResolvedValue({ id: 'client-123', phone: '6621234567' });

      const dto: any = {
        type: 'REPAIR',
        pieceType: 'ANILLO',
        value: 500,
        clientId: 'client-123',
        promisedAt: '2026-12-01T00:00:00.000Z',
        assignedTo: 'jeweler-1',
        size: '   ',
        thickness: '2mm',
      };

      await expect(
        service.createOrder('tenant-1', dto, 'user-1'),
      ).rejects.toThrow('La medida es obligatoria.');
    });

    it('RF-01: should reject workshop orders without grosor', async () => {
      mockPrisma.client.findFirst.mockResolvedValue({ id: 'client-123', phone: '6621234567' });

      const dto: any = {
        type: 'REPAIR',
        pieceType: 'CADENA',
        value: 500,
        clientId: 'client-123',
        promisedAt: '2026-12-01T00:00:00.000Z',
        assignedTo: 'jeweler-1',
        size: '18cm',
        // thickness missing
      };

      await expect(
        service.createOrder('tenant-1', dto, 'user-1'),
      ).rejects.toThrow('El grosor es obligatorio.');
    });

    it('RF-01: should reject workshop orders with only whitespace in grosor', async () => {
      mockPrisma.client.findFirst.mockResolvedValue({ id: 'client-123', phone: '6621234567' });

      const dto: any = {
        type: 'REPAIR',
        pieceType: 'CADENA',
        value: 500,
        clientId: 'client-123',
        promisedAt: '2026-12-01T00:00:00.000Z',
        assignedTo: 'jeweler-1',
        size: '18cm',
        thickness: '   ',
      };

      await expect(
        service.createOrder('tenant-1', dto, 'user-1'),
      ).rejects.toThrow('El grosor es obligatorio.');
    });

    it('RF-01: should allow creating non-workshop orders (e.g. STANDARD) without size/thickness', async () => {
      mockPrisma.client.findFirst.mockResolvedValue({ id: 'client-123', phone: '6621234567' });
      mockPrisma.order.count.mockResolvedValue(0);
      mockPrisma.order.create.mockImplementation(({ data }) =>
        Promise.resolve({ id: 'order-std', ...data }),
      );

      const dto: any = {
        type: 'STANDARD',
        pieceType: 'RELOJ',
        value: 3000,
        clientId: 'client-123',
        imageUrl: 'https://example.com/piece.jpg',
        promisedAt: '2026-12-01T00:00:00.000Z',
      };

      const result = await service.createOrder('tenant-1', dto, 'user-1');
      expect(result).toBeDefined();
      expect(result.id).toBe('order-std');
    });

    it('RF-02: should persist photo and add to envelopeImages upon creation', async () => {
      mockPrisma.client.findFirst.mockResolvedValue({ id: 'client-123', phone: '6621234567' });
      mockPrisma.order.count.mockResolvedValue(0);
      mockPrisma.order.create.mockImplementation(({ data }) =>
        Promise.resolve({ id: 'order-photo-1', ...data }),
      );

      const dto: any = {
        type: 'REPAIR',
        pieceType: 'ANILLO',
        value: 800,
        clientId: 'client-123',
        promisedAt: '2026-12-01T00:00:00.000Z',
        size: '7',
        thickness: '2mm',
        imageUrl: 'https://example.com/photo.jpg',
        assignedTo: 'jeweler-1',
      };

      const result: any = await service.createOrder('tenant-1', dto, 'user-1');
      expect(result).toBeDefined();
      expect(result.imageUrl).toBe('https://example.com/photo.jpg');
      expect(result.specifications.envelopeImages).toContain(
        'https://example.com/photo.jpg',
      );
    });

    it('should reject createOrder when clientId is missing or client lacks a 10-digit phone', async () => {
      const baseDto: any = {
        type: 'REPAIR',
        pieceType: 'ANILLO',
        value: 800,
        promisedAt: '2026-12-01T00:00:00.000Z',
        size: '7',
        thickness: '2mm',
        imageUrl: 'https://example.com/photo.jpg',
        assignedTo: 'jeweler-1',
      };

      await expect(
        service.createOrder('tenant-1', baseDto, 'user-1'),
      ).rejects.toThrow('El cliente es obligatorio para registrar la orden.');
      expect(mockPrisma.order.create).not.toHaveBeenCalled();

      mockPrisma.client.findFirst.mockResolvedValue({
        id: 'client-no-phone',
        phone: null,
      });

      await expect(
        service.createOrder(
          'tenant-1',
          { ...baseDto, clientId: 'client-no-phone' },
          'user-1',
        ),
      ).rejects.toThrow(
        'El teléfono del cliente es obligatorio (mínimo 10 dígitos) para registrar la orden.',
      );
      expect(mockPrisma.order.create).not.toHaveBeenCalled();

      mockPrisma.client.findFirst.mockResolvedValue({
        id: 'client-with-phone',
        phone: '6441234567',
      });
      mockPrisma.orderNumberSequence.upsert.mockResolvedValue({ currentValue: 2 });
      mockPrisma.order.create.mockImplementation(({ data }) =>
        Promise.resolve({ id: 'order-with-phone', ...data }),
      );

      const validResult: any = await service.createOrder(
        'tenant-1',
        { ...baseDto, clientId: 'client-with-phone' },
        'user-1',
      );
      expect(validResult.id).toBe('order-with-phone');
    });

    it('should validate leftGold and multiple leftGoldItems (karats + grams) when creating an order', async () => {
      mockPrisma.client.findFirst.mockResolvedValue({
        id: 'client-with-phone',
        phone: '6441234567',
      });
      mockPrisma.orderNumberSequence.upsert.mockResolvedValue({ currentValue: 3 });
      mockPrisma.order.create.mockImplementation(({ data }) =>
        Promise.resolve({ id: 'order-gold-1', ...data }),
      );

      const baseDto: any = {
        type: 'REPAIR',
        pieceType: 'ANILLO',
        value: 800,
        clientId: 'client-with-phone',
        promisedAt: '2026-12-01T00:00:00.000Z',
        size: '7',
        thickness: '2mm',
        imageUrl: 'https://example.com/photo.jpg',
        assignedTo: 'jeweler-1',
      };

      await expect(
        service.createOrder(
          'tenant-1',
          {
            ...baseDto,
            specifications: { leftGold: true, leftGoldItems: [] },
          },
          'user-1',
        ),
      ).rejects.toThrow(
        'Captura los kilates y la cantidad en gramos de cada partida de oro.',
      );

      await expect(
        service.createOrder(
          'tenant-1',
          {
            ...baseDto,
            specifications: {
              leftGold: true,
              leftGoldItems: [{ karats: '14 K', grams: 0 }],
            },
          },
          'user-1',
        ),
      ).rejects.toThrow(
        'Captura los kilates y la cantidad en gramos de cada partida de oro.',
      );

      const multiGoldResult: any = await service.createOrder(
        'tenant-1',
        {
          ...baseDto,
          specifications: {
            leftGold: true,
            leftGoldItems: [
              { karats: '14 K', grams: 5 },
              { karats: '18 K', grams: 4 },
            ],
            leftGoldTotalGrams: 9,
          },
        },
        'user-1',
      );

      expect(multiGoldResult.id).toBe('order-gold-1');
      expect(multiGoldResult.specifications.leftGold).toBe(true);
      expect(multiGoldResult.specifications.leftGoldItems).toEqual([
        { karats: '14 K', grams: 5 },
        { karats: '18 K', grams: 4 },
      ]);
    });
  });

  describe('soft delete audit', () => {
    it('retains the order and records who, when, and why it was removed', async () => {
      mockPrisma.order.findFirst.mockResolvedValue({ id: 'order-1', tenantId: 'tenant-1', deletedAt: null, queueTicket: null });
      mockPrisma.order.update.mockResolvedValue({ id: 'order-1', deletedAt: new Date() });

      await service.deleteOrder('tenant-1', 'order-1', 'admin-1', 'Captura duplicada');

      expect(mockPrisma.order.update).toHaveBeenCalledWith({
        where: { id: 'order-1' },
        data: expect.objectContaining({
          deletedById: 'admin-1',
          deletionReason: 'Captura duplicada',
          deletedAt: expect.any(Date),
        }),
      });
      expect((mockPrisma.order as any).delete).toBeUndefined();
    });
  });

  describe('getOrder', () => {
    it('should fetch order by id and enrich with sequenceNumber and clean orderCode', async () => {
      const mockDbOrder = {
        id: 'uuid-fab-14',
        tenantId: 'tenant-1',
        type: 'MANUFACTURE',
        createdAt: new Date('2026-09-17T19:56:00.000Z'),
        specifications: { orderCode: 'FAB-000014' },
      };

      mockPrisma.order.findFirst.mockResolvedValue(mockDbOrder);
      mockPrisma.order.count.mockResolvedValue(14); // 14th manufacture order

      const result: any = await service.getOrder('tenant-1', 'uuid-fab-14');

      expect(result).not.toBeNull();
      expect(result?.sequenceNumber).toBe(14);
      expect(result?.orderCode).toBe('FAB-14');
      expect(result?.specifications?.orderCode).toBe('FAB-14');
    });

    it('should fallback to code matching if UUID lookup yields null', async () => {
      mockPrisma.order.findFirst.mockResolvedValue(null);

      const mockAllOrders = [
        {
          id: 'uuid-fab-14',
          tenantId: 'tenant-1',
          type: 'MANUFACTURE',
          createdAt: new Date('2026-09-17T19:56:00.000Z'),
          specifications: { orderCode: 'FAB-14' },
        },
      ];

      mockPrisma.order.findMany.mockResolvedValue(mockAllOrders);
      mockPrisma.order.count.mockResolvedValue(14);

      const result: any = await service.getOrder('tenant-1', 'FAB-14');

      expect(result).not.toBeNull();
      expect(result?.id).toBe('uuid-fab-14');
      expect(result?.orderCode).toBe('FAB-14');
    });
  });

  describe('updateOrder', () => {
    it('requires a valid WhatsApp phone when changing the client', async () => {
      mockPrisma.order.findFirst.mockResolvedValue({
        id: 'uuid-client-phone',
        tenantId: 'tenant-1',
        status: 'RECEIVED',
        value: 0,
        laborCost: 0,
        materialCost: 0,
        specifications: {},
      });
      mockPrisma.client.findFirst.mockResolvedValue({
        id: 'client-without-phone',
        phone: null,
      });

      await expect(
        service.updateOrder(
          'tenant-1',
          'uuid-client-phone',
          { clientId: 'client-without-phone' },
          { role: 'ADMIN' },
        ),
      ).rejects.toThrow('teléfono del cliente es obligatorio');

      expect(mockPrisma.order.update).not.toHaveBeenCalled();
    });

    it('should update promisedAt delivery date when provided in payload', async () => {
      const mockDbOrder = {
        id: 'uuid-123',
        tenantId: 'tenant-1',
        status: 'RECEIVED',
        value: 1000,
        laborCost: 500,
        materialCost: 500,
        specifications: {},
      };

      mockPrisma.order.findFirst.mockResolvedValue(mockDbOrder);
      mockPrisma.order.update.mockImplementation(({ data }) =>
        Promise.resolve({ ...mockDbOrder, ...data }),
      );

      const updatePayload = {
        promisedAt: '2026-10-15T12:00:00.000Z',
      };

      await service.updateOrder('tenant-1', 'uuid-123', updatePayload, {
        role: 'ADMIN',
      });

      expect(mockPrisma.order.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'uuid-123' },
          data: expect.objectContaining({
            promisedAt: new Date('2026-10-15T12:00:00.000Z'),
          }),
        }),
      );
    });

    it('RF-08: should charge labor + material when editing an order', async () => {
      const mockDbOrder = {
        id: 'uuid-124',
        tenantId: 'tenant-1',
        status: 'RECEIVED',
        value: 650,
        totalAmount: 650,
        paidAmount: 0,
        laborCost: 650,
        materialCost: 0,
        specifications: {},
      };

      mockPrisma.order.findFirst.mockResolvedValue(mockDbOrder);
      mockPrisma.order.update.mockImplementation(({ data }) =>
        Promise.resolve({ ...mockDbOrder, ...data }),
      );

      await service.updateOrder(
        'tenant-1',
        'uuid-124',
        { laborCost: 650, materialCost: 200, value: 650 },
        { role: 'ADMIN' },
      );

      const { data } = mockPrisma.order.update.mock.calls[0][0];
      expect(Number(data.totalAmount)).toBe(850);
      expect(Number(data.balance)).toBe(850);
      expect(data.materialCost).toBe(200);
    });

    it('RF-08: should total labor + material of every piece when the order has per-piece costs', async () => {
      const mockDbOrder = {
        id: 'uuid-125',
        tenantId: 'tenant-1',
        status: 'RECEIVED',
        value: 0,
        totalAmount: 0,
        paidAmount: 0,
        laborCost: 0,
        materialCost: 0,
        specifications: {},
      };

      mockPrisma.order.findFirst.mockResolvedValue(mockDbOrder);
      mockPrisma.order.update.mockImplementation(({ data }) =>
        Promise.resolve({ ...mockDbOrder, ...data }),
      );

      await service.updateOrder(
        'tenant-1',
        'uuid-125',
        {
          specifications: {
            items: [
              { item: 'CADENA', laborCost: 500, materialCost: 300 },
              { item: 'ANILLO', laborCost: '200', materialCost: '100' },
            ],
          },
        },
        { role: 'ADMIN' },
      );

      const { data } = mockPrisma.order.update.mock.calls[0][0];
      expect(data.laborCost).toBe(700);
      expect(data.materialCost).toBe(400);
      expect(data.value).toBe(700);
      expect(data.cost).toBe(400);
      expect(Number(data.totalAmount)).toBe(1100);
      expect(Number(data.balance)).toBe(1100);
    });
  });

  describe('RF-01: deliverOrderViaQr', () => {
    it('should successfully deliver an order that is ready and paid in full', async () => {
      const mockOrder = {
        id: 'ord-del-1',
        tenantId: 'tenant-1',
        type: 'REPAIR',
        status: 'REPAIR_COMPLETED',
        totalAmount: 1000,
        paidAmount: 1000,
        balance: 0,
        specifications: { orderCode: 'REP-10' },
      };
      mockPrisma.order.findFirst.mockResolvedValue(mockOrder);
      mockPrisma.order.update.mockImplementation(({ data }) =>
        Promise.resolve({ ...mockOrder, ...data }),
      );

      const result = await service.deliverOrderViaQr('tenant-1', 'ord-del-1', {
        id: 'u-mostrador',
        name: 'Vendedor Mostrador',
        role: 'VENDEDOR',
      });

      const specs = result.specifications as any;
      expect(result.status).toBe('DELIVERED');
      expect(result.deliveredAt).toBeDefined();
      expect(specs.deliveredByName).toBe('Vendedor Mostrador');
      expect(specs.deliveryMethod).toBe('QR_SCAN');
    });

    it('should reject delivery if order has a pending balance', async () => {
      const mockOrder = {
        id: 'ord-del-2',
        tenantId: 'tenant-1',
        type: 'REPAIR',
        status: 'REPAIR_COMPLETED',
        totalAmount: 1000,
        paidAmount: 400,
        balance: 600,
        specifications: { orderCode: 'REP-11' },
      };
      mockPrisma.order.findFirst.mockResolvedValue(mockOrder);

      await expect(
        service.deliverOrderViaQr('tenant-1', 'ord-del-2', {
          id: 'u-mostrador',
          role: 'VENDEDOR',
        }),
      ).rejects.toThrow('saldo pendiente');
    });

    it('should reject delivery if order is still in production', async () => {
      const mockOrder = {
        id: 'ord-del-3',
        tenantId: 'tenant-1',
        type: 'REPAIR',
        status: 'IN_REPAIR',
        totalAmount: 1000,
        paidAmount: 1000,
        balance: 0,
        specifications: { orderCode: 'REP-12' },
      };
      mockPrisma.order.findFirst.mockResolvedValue(mockOrder);

      await expect(
        service.deliverOrderViaQr('tenant-1', 'ord-del-3', {
          id: 'u-mostrador',
          role: 'VENDEDOR',
        }),
      ).rejects.toThrow('pendiente de producción');
    });
  });

  describe('RF-02: returnOrderToClientViaQr', () => {
    it('should register physical return to client when joyero marked returned', async () => {
      const mockOrder = {
        id: 'ord-ret-1',
        tenantId: 'tenant-1',
        type: 'REPAIR',
        status: 'RETURNED',
        specifications: {
          orderCode: 'REP-20',
          isReturned: true,
          returnReason: 'No hay refacción disponible',
        },
      };
      mockPrisma.order.findFirst.mockResolvedValue(mockOrder);
      mockPrisma.order.update.mockImplementation(({ data }) =>
        Promise.resolve({ ...mockOrder, ...data }),
      );

      const result = await service.returnOrderToClientViaQr(
        'tenant-1',
        'ord-ret-1',
        { id: 'u-1', name: 'Mostrador 1', role: 'VENDEDOR' },
        'Cliente recoge sobre sin realizar trabajo',
      );

      const specs = result.specifications as any;
      expect(result.status).toBe('RETURNED');
      expect(specs.isReturnedToClient).toBe(true);
      expect(specs.isReturnedNotDone).toBe(true);
      expect(specs.returnReason).toBe(
        'Cliente recoge sobre sin realizar trabajo',
      );
      expect(specs.returnedToClientByName).toBe('Mostrador 1');
    });

    it('should reject physical return if joyero has not marked as returned or cancelled', async () => {
      const mockOrder = {
        id: 'ord-ret-2',
        tenantId: 'tenant-1',
        type: 'REPAIR',
        status: 'IN_REPAIR',
        specifications: { orderCode: 'REP-21' },
      };
      mockPrisma.order.findFirst.mockResolvedValue(mockOrder);

      await expect(
        service.returnOrderToClientViaQr(
          'tenant-1',
          'ord-ret-2',
          { id: 'u-1', role: 'VENDEDOR' },
          'Devolucion cliente',
        ),
      ).rejects.toThrow('Cancelado');
    });
  });

  describe('RF-05 & RF-06: Design flow and restrictions', () => {
    it('should complete design and record designer data', async () => {
      const mockOrder = {
        id: 'ord-dis-1',
        tenantId: 'tenant-1',
        type: 'DESIGN',
        status: 'RECEIVED',
        specifications: { orderCode: 'DIS-1', requiresDesign: true },
      };
      mockPrisma.order.findFirst.mockResolvedValue(mockOrder);
      mockPrisma.order.update.mockImplementation(({ data }) =>
        Promise.resolve({ ...mockOrder, ...data }),
      );

      const result = await service.completeDesign(
        'tenant-1',
        'ord-dis-1',
        { id: 'u-dis', name: 'Diseñador CAD', role: 'DISENADOR' },
        {
          notes: 'Modelo 3D STL finalizado',
          images: ['https://example.com/render.png'],
        },
      );

      const specs = result.specifications as any;
      expect(specs.designCompleted).toBe(true);
      expect(specs.designNotes).toBe('Modelo 3D STL finalizado');
      expect(specs.designCompletedByName).toBe('Diseñador CAD');
    });

    it('should prevent assigning to joyero if design is not completed', async () => {
      const mockOrder = {
        id: 'ord-dis-2',
        tenantId: 'tenant-1',
        type: 'DESIGN',
        status: 'RECEIVED',
        specifications: {
          orderCode: 'DIS-2',
          requiresDesign: true,
          designCompleted: false,
        },
      };
      mockPrisma.order.findFirst.mockResolvedValue(mockOrder);

      await expect(
        service.assignJewelerAfterDesign(
          'tenant-1',
          'ord-dis-2',
          { id: 'u-dis', role: 'DISENADOR' },
          'Joyero Pedro',
        ),
      ).rejects.toThrow('completado');
    });

    it('should reject designer attempting to mark order as completed or delivered', async () => {
      const mockOrder = {
        id: 'ord-dis-3',
        tenantId: 'tenant-1',
        type: 'REPAIR',
        status: 'IN_REPAIR',
      };
      mockPrisma.order.findUnique.mockResolvedValue(mockOrder);

      await expect(
        service.moveOrder('ord-dis-3', 'tenant-1', 'REPAIR_COMPLETED', {
          id: 'u-dis',
          role: 'DISENADOR',
          email: 'diseno@cared.mx',
        }),
      ).rejects.toThrow('Diseñador no tiene permitido');
    });
  });

  describe('RF-03: settleAndDeliverOrderViaQr (Cobro y entrega en un solo escaneo QR)', () => {
    it('should settle pending balance and deliver in a single transaction', async () => {
      const mockOrder = {
        id: 'ord-settle-1',
        tenantId: 'tenant-1',
        type: 'REPAIR',
        status: 'REPAIR_COMPLETED',
        totalAmount: 2500,
        paidAmount: 1000,
        balance: 1500,
        specifications: { orderCode: 'REP-125' },
      };
      mockPrisma.order.findFirst.mockResolvedValue(mockOrder);
      mockPrisma.payment.create.mockResolvedValue({
        id: 'pay-1',
        amount: 1500,
      });
      mockPrisma.order.update.mockImplementation(({ data }) =>
        Promise.resolve({ ...mockOrder, ...data }),
      );

      const result: any = await service.settleAndDeliverOrderViaQr(
        'tenant-1',
        'ord-settle-1',
        { id: 'u-mostrador', name: 'Mostrador Fabiola', role: 'VENDEDOR' },
        { paymentMethod: 'Tarjeta', reference: 'POS-0992' },
      );

      expect(mockPrisma.$transaction).toHaveBeenCalled();
      expect(mockPrisma.payment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            orderId: 'ord-settle-1',
            method: 'Tarjeta',
            reference: 'POS-0992',
            recordedBy: 'Mostrador Fabiola',
          }),
        }),
      );
      expect(result.status).toBe('DELIVERED');
      expect(result.balance).toBe(0);
      expect(result.paidAmount).toBe(2500);
      expect(result.paymentStatus).toBe('PAGADO');
      expect(result.deliveredAt).toBeDefined();
      expect(result.specifications.deliveredByName).toBe('Mostrador Fabiola');
      expect(result.specifications.deliveryMethod).toBe('QR_SCAN_SETTLE');
    });

    it('should deliver already paid order ($0 balance) without registering duplicate payment', async () => {
      const mockOrder = {
        id: 'ord-settle-paid',
        tenantId: 'tenant-1',
        type: 'REPAIR',
        status: 'REPAIR_COMPLETED',
        totalAmount: 1800,
        paidAmount: 1800,
        balance: 0,
        specifications: { orderCode: 'REP-126' },
      };
      mockPrisma.order.findFirst.mockResolvedValue(mockOrder);
      mockPrisma.order.update.mockImplementation(({ data }) =>
        Promise.resolve({ ...mockOrder, ...data }),
      );

      const result: any = await service.settleAndDeliverOrderViaQr(
        'tenant-1',
        'ord-settle-paid',
        { id: 'u-mostrador', name: 'Mostrador Fabiola', role: 'VENDEDOR' },
      );

      expect(mockPrisma.payment.create).not.toHaveBeenCalled();
      expect(result.status).toBe('DELIVERED');
      expect(result.balance).toBe(0);
      expect(result.deliveredAt).toBeDefined();
    });

    it('should reject delivery if order is already delivered (idempotency)', async () => {
      const mockOrder = {
        id: 'ord-already-del',
        tenantId: 'tenant-1',
        type: 'REPAIR',
        status: 'DELIVERED',
        deliveredAt: new Date(),
        totalAmount: 1000,
        paidAmount: 1000,
        balance: 0,
      };
      mockPrisma.order.findFirst.mockResolvedValue(mockOrder);

      await expect(
        service.settleAndDeliverOrderViaQr('tenant-1', 'ord-already-del', {
          id: 'u-mostrador',
          role: 'VENDEDOR',
        }),
      ).rejects.toThrow('Esta orden ya fue entregada anteriormente.');
      expect(mockPrisma.payment.create).not.toHaveBeenCalled();
    });

    it('should reject delivery if order is still in production', async () => {
      const mockOrder = {
        id: 'ord-in-prod',
        tenantId: 'tenant-1',
        type: 'REPAIR',
        status: 'IN_REPAIR',
        totalAmount: 1000,
        paidAmount: 500,
        balance: 500,
      };
      mockPrisma.order.findFirst.mockResolvedValue(mockOrder);

      await expect(
        service.settleAndDeliverOrderViaQr('tenant-1', 'ord-in-prod', {
          id: 'u-mostrador',
          role: 'VENDEDOR',
        }),
      ).rejects.toThrow('pendiente de producción');
      expect(mockPrisma.payment.create).not.toHaveBeenCalled();
    });

    it('should reject delivery if order is cancelled or returned', async () => {
      const mockOrder = {
        id: 'ord-cancelled',
        tenantId: 'tenant-1',
        type: 'REPAIR',
        status: 'CANCELLED',
        totalAmount: 1000,
        paidAmount: 0,
        balance: 1000,
      };
      mockPrisma.order.findFirst.mockResolvedValue(mockOrder);

      await expect(
        service.settleAndDeliverOrderViaQr('tenant-1', 'ord-cancelled', {
          id: 'u-mostrador',
          role: 'VENDEDOR',
        }),
      ).rejects.toThrow('cancelada o devuelta');
      expect(mockPrisma.payment.create).not.toHaveBeenCalled();
    });

    it('should reject delivery if order belongs to another tenant', async () => {
      mockPrisma.order.findFirst.mockResolvedValue(null);

      await expect(
        service.settleAndDeliverOrderViaQr('tenant-other', 'ord-settle-1', {
          id: 'u-mostrador',
          role: 'VENDEDOR',
        }),
      ).rejects.toThrow('Orden no encontrada');
      expect(mockPrisma.payment.create).not.toHaveBeenCalled();
    });
  });

  describe('created orders report', () => {
    it('queries only the requested tenant and includes active and deleted audit data', async () => {
      mockPrisma.order.findMany.mockResolvedValue([
        {
          id: 'order-1',
          type: 'REPAIR',
          pieceType: 'CADENA',
          totalAmount: 150,
          status: 'RECEIVED',
          createdAt: new Date('2026-12-03T12:00:00Z'),
          deletedAt: null,
          deletionReason: null,
          specifications: { orderCode: 'REP-1', items: [{ item: 'CADENA' }, { item: 'DIJE ESTRELLA' }], assignedJeweler: 'Hugo' },
          client: { name: 'Cliente', phone: '6621234567' },
          createdBy: { id: 'admin-1', name: 'Admin', email: 'a@example.com' },
          deletedBy: null,
        },
      ]);
      const result: any = await service.getCreatedOrdersReport('tenant-1', {
        status: 'ALL',
        from: '2026-12-01',
        to: '2026-12-03',
        createdBy: 'admin',
        search: 'REP-1',
      });

      expect(mockPrisma.order.findMany).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({ tenantId: 'tenant-1' }),
        take: 5001,
      }));
      expect(mockPrisma.order.findMany.mock.calls[0][0].where.createdBy).toEqual({
        is: { OR: [{ name: { contains: 'admin' } }, { email: { contains: 'admin' } }] },
      });
      expect(result.items[0]).toEqual(expect.objectContaining({
        orderCode: 'REP-1',
        pieces: ['CADENA', 'DIJE ESTRELLA'],
        assignedTo: 'Hugo',
        recordStatus: 'ACTIVE',
      }));
      expect(result.summary).toEqual({ total: 1, active: 1, deleted: 0, truncated: false });

      const byAdditionalPiece: any = await service.getCreatedOrdersReport('tenant-1', { search: 'dije estrella' });
      expect(byAdditionalPiece.items).toHaveLength(1);
    });

    it('rejects malformed or unbounded report filters', async () => {
      await expect(service.getCreatedOrdersReport('tenant-1', { limit: '2.5' })).rejects.toThrow('limit debe ser un entero');
      await expect(service.getCreatedOrdersReport('tenant-1', { type: 'UNKNOWN' })).rejects.toThrow('Tipo de orden invÃ¡lido');
      await expect(service.getCreatedOrdersReport('tenant-1', { from: '2026-02-30' })).rejects.toThrow('Fecha inicial invÃ¡lida');
      await expect(service.getCreatedOrdersReport('tenant-1', { search: 'x'.repeat(121) })).rejects.toThrow('120 caracteres');
    });
  });
});
