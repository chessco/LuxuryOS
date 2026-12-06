import { ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import * as bcrypt from 'bcrypt';

const DEFAULT_CARED_BRANDING = {
  tenantId: null as string | null,
  name: 'CARED',
  slug: 'cared',
  domain: 'cared.pitayacode.io',
  logoUrl: '/cared-logo.png' as string | null,
  primaryColor: '#e01520',
};

const KNOWN_FALLBACK_BRANDING: Record<string, typeof DEFAULT_CARED_BRANDING> = {
  'fabiola.pitayacode.io': {
    tenantId: null,
    name: 'Fabiola',
    slug: 'fabiola',
    domain: 'fabiola.pitayacode.io',
    logoUrl: null,
    primaryColor: '#0f172a',
  },
  '40aniversario.pitayacode.io': {
    tenantId: null,
    name: '40 Aniversario',
    slug: '40aniversario',
    domain: '40aniversario.pitayacode.io',
    logoUrl: null,
    primaryColor: '#b45309',
  },
};

export function normalizeDomainHost(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;
  try {
    const withProto = trimmed.includes('://') ? trimmed : `https://${trimmed}`;
    const host = new URL(withProto).hostname.toLowerCase();
    return host || null;
  } catch {
    const cleaned = trimmed.replace(/^https?:\/\//, '').split('/')[0].split(':')[0].trim();
    return cleaned || null;
  }
}

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
  ) {}

  extractRequestDomain(req: any, explicitDomain?: string): string | null {
    const explicit = normalizeDomainHost(explicitDomain);
    if (explicit) return explicit;

    const originHost = normalizeDomainHost(req?.headers?.origin);
    if (originHost) return originHost;

    const refererHost = normalizeDomainHost(req?.headers?.referer);
    if (refererHost) return refererHost;

    const forwarded = normalizeDomainHost(
      Array.isArray(req?.headers?.['x-forwarded-host'])
        ? req.headers['x-forwarded-host'][0]
        : req?.headers?.['x-forwarded-host'],
    );
    if (forwarded && forwarded !== 'luxury-api.pitayacode.io') return forwarded;

    const host = normalizeDomainHost(req?.headers?.host);
    if (host && host !== 'luxury-api.pitayacode.io') return host;
    return null;
  }

  async resolveTenantByDomain(domain: string | null) {
    const normalized = normalizeDomainHost(domain);
    if (!normalized) return null;
    return this.prisma.tenant.findFirst({
      where: {
        OR: [
          { domain: normalized },
          { domains: { some: { domain: normalized } } },
        ],
      },
      select: { id: true, name: true, slug: true, domain: true },
    });
  }

  async getTenantBranding(domain: string | null) {
    const normalized = normalizeDomainHost(domain);
    const tenant = await this.resolveTenantByDomain(normalized);
    if (tenant) {
      const settingsRows = await this.prisma.setting.findMany({
        where: {
          tenantId: tenant.id,
          key: {
            in: [
              'atelier_name',
              'business_name',
              'business_logo',
              'logo_url',
              'brand_primary_color',
              'primary_color',
            ],
          },
        },
        select: { key: true, value: true },
      });
      const settings = settingsRows.reduce((acc, row) => {
        if (row.value && row.value.trim()) acc[row.key] = row.value.trim();
        return acc;
      }, {} as Record<string, string>);

      const isCared =
        tenant.slug === 'cared' ||
        normalized === 'luxuryos.pitayacode.io' ||
        normalized === 'cared.pitayacode.io';

      return {
        tenantId: tenant.id,
        name: settings.atelier_name || settings.business_name || tenant.name,
        slug: tenant.slug || (isCared ? 'cared' : null),
        domain: tenant.domain || normalized,
        logoUrl: settings.business_logo || settings.logo_url || (isCared ? '/cared-logo.png' : null),
        primaryColor:
          settings.brand_primary_color ||
          settings.primary_color ||
          (isCared ? '#e01520' : '#0f172a'),
      };
    }

    if (normalized && KNOWN_FALLBACK_BRANDING[normalized]) {
      return KNOWN_FALLBACK_BRANDING[normalized];
    }

    return {
      ...DEFAULT_CARED_BRANDING,
      domain: normalized || DEFAULT_CARED_BRANDING.domain,
    };
  }

  async assertUserAllowedForDomain(user: { tenantId: string; role?: string }, domain: string | null) {
    if (!domain) return null;
    const mappedTenant = await this.resolveTenantByDomain(domain);
    if (mappedTenant && mappedTenant.id !== user.tenantId && user?.role !== Role.SYSTEM_ADMIN) {
      throw new ForbiddenException('Tu cuenta no pertenece a este dominio.');
    }
    return mappedTenant;
  }

  async validateUser(email: string, pass: string): Promise<any> {
    const normalizedEmail = email.trim().toLowerCase();

    let user: any = null;

    if (normalizedEmail.includes('@')) {
      // Full email provided — exact match
      user = await this.prisma.user.findFirst({
        where: { email: normalizedEmail, isActive: true },
      });
    } else {
      // Nombre de usuario propio (independiente del email): tiene prioridad
      user = await this.prisma.user.findFirst({
        where: { username: normalizedEmail, isActive: true },
      });

      if (!user) {
        // Compatibilidad: usuario sin dominio, solo válido si identifica exactamente una cuenta
        const matches = await this.prisma.user.findMany({
          where: {
            email: { startsWith: `${normalizedEmail}@` },
            isActive: true,
          },
          take: 2,
        });
        user = matches.length === 1 ? matches[0] : null;
      }
    }

    if (user && (await bcrypt.compare(pass, user.passwordHash))) {
      const { passwordHash, ...result } = user;
      return result;
    }
    return null;
  }

  async login(user: any, domainTenant?: { id: string; name?: string } | null) {
    const isSystemAdminCrossTenant =
      user?.role === Role.SYSTEM_ADMIN &&
      domainTenant?.id &&
      domainTenant.id !== user.tenantId;
    const effectiveTenantId = isSystemAdminCrossTenant ? domainTenant!.id : user.tenantId;
    console.log(
      `[AuthService] Generating token for user: ${user.email}, tenantId: ${effectiveTenantId}${isSystemAdminCrossTenant ? ` (homeTenantId: ${user.tenantId})` : ''}`,
    );
    const payload: Record<string, any> = {
      email: user.email,
      sub: user.id,
      tenantId: effectiveTenantId,
      role: user.role,
      username: user.username,
      name: user.name,
    };
    if (isSystemAdminCrossTenant) {
      payload.homeTenantId = user.tenantId;
    }
    return {
      access_token: this.jwtService.sign(payload),
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        name: user.name,
        tenantId: effectiveTenantId,
        ...(domainTenant?.name ? { tenantName: domainTenant.name } : {}),
        role: user.role,
      },
    };
  }

  async listTenantsForSystemAdmin(actor: { role?: string }) {
    if (actor?.role !== Role.SYSTEM_ADMIN) {
      throw new ForbiddenException('Solo SYSTEM_ADMIN puede listar tenants');
    }
    await this.prisma.tenant.updateMany({
      where: { name: { startsWith: 'Luxury OS Demo' } },
      data: { name: 'CARED' },
    });
    return this.prisma.tenant.findMany({
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
  }

  async renameTenant(actor: { role?: string }, tenantId: string, name: string) {
    if (actor?.role !== Role.SYSTEM_ADMIN) {
      throw new ForbiddenException('Solo SYSTEM_ADMIN puede renombrar tenants');
    }
    const trimmed = name.trim();
    if (!trimmed) {
      throw new NotFoundException('El nombre del tenant es obligatorio');
    }
    return this.prisma.tenant.update({
      where: { id: tenantId },
      data: { name: trimmed },
      select: { id: true, name: true },
    });
  }

  async switchTenant(actor: { id: string; email: string; role?: string; tenantId: string; homeTenantId?: string }, targetTenantId: string) {
    if (actor?.role !== Role.SYSTEM_ADMIN) {
      throw new ForbiddenException('Solo SYSTEM_ADMIN puede cambiar de tenant');
    }
    const target = await this.prisma.tenant.findUnique({
      where: { id: targetTenantId },
      select: { id: true, name: true },
    });
    if (!target) {
      throw new NotFoundException('Tenant no encontrado');
    }
    const homeTenantId = actor.homeTenantId || actor.tenantId;
    const dbUser = await this.prisma.user.findFirst({
      where: { id: actor.id, tenantId: homeTenantId, isActive: true },
      select: { id: true, email: true, username: true, name: true, role: true, tenantId: true },
    });
    if (!dbUser || dbUser.role !== Role.SYSTEM_ADMIN) {
      throw new UnauthorizedException('Cuenta SYSTEM_ADMIN no válida');
    }

    const payload = {
      email: dbUser.email,
      sub: dbUser.id,
      tenantId: target.id,
      homeTenantId: dbUser.tenantId,
      role: dbUser.role,
      username: dbUser.username,
      name: dbUser.name,
    };

    return {
      access_token: this.jwtService.sign(payload),
      user: {
        id: dbUser.id,
        email: dbUser.email,
        username: dbUser.username,
        name: dbUser.name,
        tenantId: target.id,
        tenantName: target.name,
        role: dbUser.role,
      },
    };
  }
}
