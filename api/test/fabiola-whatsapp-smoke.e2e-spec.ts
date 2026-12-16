import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import * as http from 'node:http';
import request = require('supertest');
import { AuthController } from '../src/auth/auth.controller';
import { AuthService } from '../src/auth/auth.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { NotificationService } from '../src/queue/notification.service';
import { SettingsService } from '../src/settings/settings.service';

const FABIOLA_TENANT_ID = 'dbcf516f-efcb-429c-97a4-efed5da88efe';
const FABIOLA_PITAYACORE_TENANT_ID = 'd6ebe4c9-f397-4e97-8d29-b9f148cf58c6';
const CARED_PITAYACORE_TENANT_ID = '87e0dd95-fd29-4e63-a219-18478c58e4c8';
const FABIOLA_CLIENT = {
  id: 'effd9cb7-19ba-4052-aaca-43d460c67dd2',
  name: 'JUAN CARLOS NAVARRO',
  phone: '6442746515',
};

describe('Fabiola PitayaCore WhatsApp connection (e2e smoke)', () => {
  let app: INestApplication;
  let settingsService: SettingsService;
  let notificationService: NotificationService;
  let pitayaServer: http.Server;
  let pitayaBaseUrl = '';

  const capturedRequests: Array<{
    method?: string;
    url?: string;
    headers: http.IncomingHttpHeaders;
    body: Record<string, any>;
  }> = [];
  const loggedNotifications: Array<Record<string, any>> = [];

  beforeAll(async () => {
    pitayaServer = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk) => chunks.push(chunk));
      req.on('end', () => {
        const rawBody = Buffer.concat(chunks).toString('utf8');
        let parsed: Record<string, any> = {};
        try {
          parsed = rawBody ? JSON.parse(rawBody) : {};
        } catch {
          parsed = { raw: rawBody };
        }
        capturedRequests.push({
          method: req.method,
          url: req.url,
          headers: req.headers,
          body: parsed,
        });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, id: 'wamid-fabiola-smoke-001' }));
      });
    });

    await new Promise<void>((resolve) => {
      pitayaServer.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = pitayaServer.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to bind local PitayaCore stub server');
    }
    pitayaBaseUrl = `http://127.0.0.1:${addr.port}/api`;

    const fabiolaSettings: Record<string, string> = {
      whatsapp_provider: 'PITAYACORE',
      pitayacore_api_url: pitayaBaseUrl,
      pitayacore_api_key: 'pitaya_internal_secret_2026',
      pitayacore_tenant_id: FABIOLA_PITAYACORE_TENANT_ID,
      atelier_name: 'Joyería Fabiola',
      business_name: 'Joyería Fabiola',
      brand_primary_color: '#FEB505',
    };

    const fabiolaTenant = {
      id: FABIOLA_TENANT_ID,
      name: 'Fabiola',
      slug: 'fabiola',
      domain: 'fabiola.pitayacode.io',
    };

    const prismaStub = {
      tenant: {
        findFirst: jest.fn().mockImplementation(async ({ where }: any) => {
          const clauses = where?.OR || [];
          const matchesFabiola = clauses.some(
            (c: any) =>
              c?.domain === 'fabiola.pitayacode.io' ||
              c?.domains?.some?.domain === 'fabiola.pitayacode.io',
          );
          return matchesFabiola ? fabiolaTenant : null;
        }),
        findUnique: jest.fn().mockImplementation(async ({ where }: any) => {
          return where?.id === FABIOLA_TENANT_ID ? fabiolaTenant : null;
        }),
      },
      setting: {
        findUnique: jest.fn().mockImplementation(async ({ where }: any) => {
          const req = where?.tenantId_key;
          if (!req || req.tenantId !== FABIOLA_TENANT_ID) return null;
          const value = fabiolaSettings[req.key];
          return value !== undefined ? { key: req.key, value } : null;
        }),
        findMany: jest.fn().mockImplementation(async ({ where }: any) => {
          if (where?.tenantId !== FABIOLA_TENANT_ID) return [];
          const keys: string[] = where?.key?.in || Object.keys(fabiolaSettings);
          return keys
            .filter((k) => fabiolaSettings[k] !== undefined)
            .map((k) => ({ key: k, value: fabiolaSettings[k] }));
        }),
      },
      notificationLog: {
        create: jest.fn().mockImplementation(async ({ data }: any) => {
          const entry = { id: `notif-${loggedNotifications.length + 1}`, ...data };
          loggedNotifications.push(entry);
          return entry;
        }),
      },
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        AuthService,
        SettingsService,
        NotificationService,
        { provide: PrismaService, useValue: prismaStub },
        { provide: ConfigService, useValue: { get: jest.fn() } },
        { provide: JwtService, useValue: { sign: jest.fn() } },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();

    settingsService = moduleRef.get(SettingsService);
    notificationService = moduleRef.get(NotificationService);
  });

  afterAll(async () => {
    if (app) await app.close();
    if (pitayaServer) {
      await new Promise<void>((resolve) => pitayaServer.close(() => resolve()));
    }
  });

  beforeEach(() => {
    capturedRequests.length = 0;
    loggedNotifications.length = 0;
  });

  it('resolves Fabiola branding from fabiola.pitayacode.io and dispatches WhatsApp for Juan Carlos via PitayaCore Fabiola tenant', async () => {
    const brandingRes = await request(app.getHttpServer())
      .get('/auth/tenant-branding')
      .set('Origin', 'https://fabiola.pitayacode.io')
      .expect(200);

    expect(brandingRes.body).toEqual(
      expect.objectContaining({
        tenantId: FABIOLA_TENANT_ID,
        slug: 'fabiola',
        name: 'Joyería Fabiola',
        domain: 'fabiola.pitayacode.io',
      }),
    );

    const pitayaTenantId = await settingsService.getPitayaCoreTenantId(FABIOLA_TENANT_ID);
    expect(pitayaTenantId).toBe(FABIOLA_PITAYACORE_TENANT_ID);
    expect(pitayaTenantId).not.toBe(CARED_PITAYACORE_TENANT_ID);

    const sendResult = await notificationService.notifyTicketCreated(
      FABIOLA_TENANT_ID,
      'smoke-ticket-1',
      FABIOLA_CLIENT.phone,
      FABIOLA_CLIENT.name,
      'FAB-SMOKE-01',
      'SMOKE-FABIOLA-001',
    );

    expect(sendResult).toEqual({ success: true });
    expect(capturedRequests).toHaveLength(1);

    const dispatched = capturedRequests[0];
    expect(dispatched.method).toBe('POST');
    expect(dispatched.url).toBe('/api/whatsapp/send');
    expect(dispatched.headers['x-tenant-id']).toBe(FABIOLA_PITAYACORE_TENANT_ID);
    expect(dispatched.headers['x-api-key']).toBe('pitaya_internal_secret_2026');

    expect(dispatched.body.to).toBe('5216442746515');
    expect(dispatched.body.linkPreview).toBe(false);
    expect(dispatched.body.content).toContain('*Joyería Fabiola*');
    expect(dispatched.body.content).toContain('JUAN CARLOS NAVARRO');
    expect(dispatched.body.content).toContain('https://fabiola.pitayacode.io/q/SMOKE-FABIOLA-001');
    expect(dispatched.body.content).not.toContain('CARED');
    expect(dispatched.body.content).not.toContain('api.qrserver.com');

    expect(dispatched.body.imageUrl).toContain('https://api.qrserver.com/v1/create-qr-code/');
    expect(dispatched.body.imageUrl).toContain('https%3A%2F%2Ffabiola.pitayacode.io%2Fq%2FSMOKE-FABIOLA-001');
    expect(dispatched.body.mediaUrl).toBe(dispatched.body.imageUrl);

    expect(loggedNotifications).toHaveLength(1);
    expect(loggedNotifications[0]).toEqual(
      expect.objectContaining({
        tenantId: FABIOLA_TENANT_ID,
        to: '526442746515',
        status: 'ACCEPTED',
        providerMessageId: 'wamid-fabiola-smoke-001',
      }),
    );
  });
});
