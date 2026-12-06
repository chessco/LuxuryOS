import { AuthService } from './auth.service';
import * as bcrypt from 'bcrypt';

describe('AuthService.validateUser', () => {
  const prisma: any = {
    user: { findFirst: jest.fn(), findMany: jest.fn() },
  };
  const service = new AuthService(prisma, {} as any);
  let passwordHash: string;

  beforeAll(async () => {
    passwordHash = await bcrypt.hash('secreto123', 4);
  });

  beforeEach(() => jest.resetAllMocks());

  it('permite entrar con el nombre de usuario aunque no se parezca al email', async () => {
    prisma.user.findFirst.mockResolvedValue({
      id: 'u1',
      email: 'joyero@cared.mx',
      username: 'juancarlos',
      passwordHash,
    });

    const result = await service.validateUser('  JuanCarlos ', 'secreto123');

    expect(prisma.user.findFirst).toHaveBeenCalledWith({
      where: { username: 'juancarlos', isActive: true },
    });
    expect(result).toMatchObject({ id: 'u1', username: 'juancarlos' });
    expect(result.passwordHash).toBeUndefined();
  });

  it('con email completo busca por email', async () => {
    prisma.user.findFirst.mockResolvedValue({
      id: 'u2',
      email: 'joyero@cared.mx',
      passwordHash,
    });

    await service.validateUser('joyero@cared.mx', 'secreto123');

    expect(prisma.user.findFirst).toHaveBeenCalledWith({
      where: { email: 'joyero@cared.mx', isActive: true },
    });
  });

  it('mantiene el acceso con el prefijo del email si no hay usuario con ese nombre', async () => {
    prisma.user.findFirst.mockResolvedValue(null);
    prisma.user.findMany.mockResolvedValue([
      { id: 'u3', email: 'hugo@cared.mx', passwordHash },
    ]);

    const result = await service.validateUser('hugo', 'secreto123');

    expect(result).toMatchObject({ id: 'u3' });
  });

  it('rechaza una contraseña incorrecta', async () => {
    prisma.user.findFirst.mockResolvedValue({
      id: 'u1',
      username: 'juancarlos',
      passwordHash,
    });

    expect(await service.validateUser('juancarlos', 'otra')).toBeNull();
  });

  it('excluye cuentas inactivas desde la consulta de autenticación', async () => {
    prisma.user.findFirst.mockResolvedValue(null);
    prisma.user.findMany.mockResolvedValue([]);

    expect(await service.validateUser('revendedor', 'secreto123')).toBeNull();
    expect(prisma.user.findFirst).toHaveBeenCalledWith({
      where: { username: 'revendedor', isActive: true },
    });
    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where: {
        email: { startsWith: 'revendedor@' },
        isActive: true,
      },
      take: 2,
    });
  });
});

describe('AuthService multi-tenant domain branding and login guard', () => {
  const prisma: any = {
    tenant: { findFirst: jest.fn() },
    setting: { findMany: jest.fn() },
  };
  const service = new AuthService(prisma, {} as any);

  beforeEach(() => jest.resetAllMocks());

  it('extracts domain from Origin header before Host', () => {
    const domain = service.extractRequestDomain({
      headers: {
        origin: 'https://fabiola.pitayacode.io',
        host: 'luxury-api.pitayacode.io',
      },
    });
    expect(domain).toBe('fabiola.pitayacode.io');
  });

  it('returns branding from tenant settings when domain matches Tenant or TenantDomain', async () => {
    prisma.tenant.findFirst.mockResolvedValue({
      id: 't-fabiola',
      name: 'Fabiola',
      slug: 'fabiola',
      domain: 'fabiola.pitayacode.io',
    });
    prisma.setting.findMany.mockResolvedValue([
      { key: 'atelier_name', value: 'Joyería Fabiola' },
      { key: 'business_logo', value: 'https://cdn.example.com/fabiola.png' },
      { key: 'brand_primary_color', value: '#9333ea' },
    ]);

    const branding = await service.getTenantBranding('fabiola.pitayacode.io');
    expect(branding).toEqual({
      tenantId: 't-fabiola',
      name: 'Joyería Fabiola',
      slug: 'fabiola',
      domain: 'fabiola.pitayacode.io',
      logoUrl: 'https://cdn.example.com/fabiola.png',
      primaryColor: '#9333ea',
    });
  });

  it('falls back to Cared branding for luxuryos.pitayacode.io and cared.pitayacode.io', async () => {
    prisma.tenant.findFirst.mockResolvedValue(null);
    const cared = await service.getTenantBranding('luxuryos.pitayacode.io');
    expect(cared).toMatchObject({
      name: 'CARED',
      slug: 'cared',
      logoUrl: '/cared-logo.png',
    });
  });

  it('blocks non-SYSTEM_ADMIN user when logging into another tenant domain', async () => {
    prisma.tenant.findFirst.mockResolvedValue({
      id: 't-fabiola',
      name: 'Fabiola',
      slug: 'fabiola',
      domain: 'fabiola.pitayacode.io',
    });

    await expect(
      service.assertUserAllowedForDomain({ tenantId: 't-cared', role: 'TENANT_ADMIN' }, 'fabiola.pitayacode.io'),
    ).rejects.toThrow('Tu cuenta no pertenece a este dominio.');
  });

  it('allows SYSTEM_ADMIN to log in from any tenant domain', async () => {
    prisma.tenant.findFirst.mockResolvedValue({
      id: 't-fabiola',
      name: 'Fabiola',
      slug: 'fabiola',
      domain: 'fabiola.pitayacode.io',
    });

    await expect(
      service.assertUserAllowedForDomain({ tenantId: 't-cared', role: 'SYSTEM_ADMIN' }, 'fabiola.pitayacode.io'),
    ).resolves.toMatchObject({ id: 't-fabiola' });
  });

  it('scopes SYSTEM_ADMIN login JWT to the domain tenant while preserving homeTenantId', async () => {
    const signMock = jest.fn().mockReturnValue('signed-jwt');
    const loginService = new AuthService(prisma, { sign: signMock } as any);

    const res = await loginService.login(
      {
        id: 'u-sys',
        email: 'system@pitayacode.io',
        username: 'system',
        name: 'System',
        tenantId: 't-cared',
        role: 'SYSTEM_ADMIN',
      },
      { id: 't-fabiola', name: 'Fabiola' },
    );

    expect(signMock).toHaveBeenCalledWith(
      expect.objectContaining({
        sub: 'u-sys',
        tenantId: 't-fabiola',
        homeTenantId: 't-cared',
        role: 'SYSTEM_ADMIN',
      }),
    );
    expect(res.user.tenantId).toBe('t-fabiola');
  });
});
