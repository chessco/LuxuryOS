import { ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import * as bcrypt from 'bcrypt';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
  ) {}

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

  async login(user: any) {
    console.log(
      `[AuthService] Generating token for user: ${user.email}, tenantId: ${user.tenantId}`,
    );
    const payload = {
      email: user.email,
      sub: user.id,
      tenantId: user.tenantId,
      role: user.role,
      username: user.username,
      name: user.name,
    };
    return {
      access_token: this.jwtService.sign(payload),
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        name: user.name,
        tenantId: user.tenantId,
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
