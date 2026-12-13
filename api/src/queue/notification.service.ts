import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  IWhatsAppProvider,
  FlowWhatsAppProvider,
  PitayaCoreWhatsAppProvider,
} from './providers/whatsapp.provider';
import { ConfigService } from '@nestjs/config';
import { SettingsService } from '../settings/settings.service';

@Injectable()
export class NotificationService {
  constructor(
    private prisma: PrismaService,
    private configService: ConfigService,
    private settingsService: SettingsService,
  ) {}

  private formatPhoneNumber(phone: string): string {
    if (!phone) return phone;
    // Limpiamos cualquier espacio o guión
    const cleaned = phone.replace(/\D/g, '');
    // Si tiene exactamente 10 dígitos, asumimos que es de México y agregamos el 52
    if (cleaned.length === 10) {
      return `52${cleaned}`;
    }
    return cleaned;
  }

  async notifyTicketCreated(
    tenantId: string,
    ticketId: string,
    phone: string,
    name: string,
    code: string,
    qrToken: string,
  ) {
    const atelierName =
      (await (this.settingsService as any).getTenantBrandName?.(
        tenantId,
        'business_name',
        'CARED',
      )) ||
      (await this.settingsService.getSetting(
        tenantId,
        'business_name',
        'CARED',
      ));
    const publicOrigin =
      (await (this.settingsService as any).getTenantPublicOrigin?.(tenantId)) ||
      'https://luxuryos.pitayacode.io';
    const trackingUrl = `${publicOrigin}/q/${qrToken}`;
    const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(trackingUrl)}`;

    const message = `👋 ¡Hola ${name}!

Tu turno en *${atelierName}* es: *${code}*

🌐 *Ver seguimiento de tu turno en tiempo real:*
${trackingUrl}

${qrImageUrl}

Te notificaremos cuando sea tu momento de pasar. ✨`;

    return this.sendCustomMessage(tenantId, phone, message);
  }

  async notifyNearTurn(
    tenantId: string,
    ticketId: string,
    phone: string,
    name: string,
  ) {
    const atelierName =
      (await (this.settingsService as any).getTenantBrandName?.(
        tenantId,
        'business_name',
        'CARED',
      )) ||
      (await this.settingsService.getSetting(
        tenantId,
        'business_name',
        'CARED',
      ));
    const message = `👋 ¡Hola ${name}!

Tu turno en *${atelierName}* está muy cerca de ser llamado. Por favor acércate al mostrador. ✨`;

    return this.sendCustomMessage(tenantId, phone, message);
  }

  async notifyNowTurn(
    tenantId: string,
    ticketId: string,
    phone: string,
    name: string,
    code: string,
  ) {
    const atelierName =
      (await (this.settingsService as any).getTenantBrandName?.(
        tenantId,
        'business_name',
        'CARED',
      )) ||
      (await this.settingsService.getSetting(
        tenantId,
        'business_name',
        'CARED',
      ));
    const message = `🔔 ¡Es tu turno, ${name}!

Turno: *${code}*

Por favor pasa al módulo de atención en *${atelierName}*. ✨`;

    return this.sendCustomMessage(tenantId, phone, message);
  }

  async sendCustomMessage(
    tenantId: string,
    recipient: string,
    content: string,
  ): Promise<{ success: boolean; url?: string; error?: string }> {
    recipient = this.formatPhoneNumber(recipient);
    if (!recipient) return { success: false };

    // Dynamic Provider Check — default to PITAYACORE
    const providerType = await this.settingsService.getSetting(
      tenantId,
      'whatsapp_provider',
      'PITAYACORE',
    );

    if (providerType === 'LINKS') {
      const encodedText = encodeURIComponent(content);
      const whatsappUrl = `https://wa.me/${recipient}?text=${encodedText}`;
      console.log(
        `[WhatsApp Links Provider] Generated WA Link for ${recipient}: ${whatsappUrl}`,
      );

      const dedupeKey = `custom_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      await this.prisma.notificationLog
        .create({
          data: {
            tenantId,
            ticketId: null as any,
            channel: 'WHATSAPP',
            templateKey: 'CUSTOM_TEXT',
            messageContent: content,
            to: recipient,
            dedupeKey,
            providerMessageId: 'WA_LINK',
            status: 'SENT',
          },
        })
        .catch((err) => console.error('Failed to log notification', err));

      return { success: true, url: whatsappUrl };
    }

    let provider: IWhatsAppProvider | null = null;

    if (providerType === 'PITAYACORE') {
      const pitayaUrl = await this.settingsService.getSetting(
        tenantId,
        'pitayacore_api_url',
        'https://pitayacore-api.pitayacode.io/api',
      );
      const pitayaKey = await this.settingsService.getSetting(
        tenantId,
        'pitayacore_api_key',
        'pitaya_internal_secret_2026',
      );
      const pitayaTenant =
        (await (this.settingsService as any).getPitayaCoreTenantId?.(tenantId)) ??
        (await this.settingsService.getSetting(
          tenantId,
          'pitayacore_tenant_id',
          '87e0dd95-fd29-4e63-a219-18478c58e4c8',
        ));

      if (pitayaTenant) {
        provider = new PitayaCoreWhatsAppProvider(
          pitayaUrl,
          pitayaKey,
          pitayaTenant,
        );
      } else {
        console.warn(
          `[WhatsApp PITAYACORE] Tenant ${tenantId} sin pitayacore_tenant_id configurado; el mensaje queda como LOGGED`,
        );
      }
    } else if (providerType === 'FLOW') {
      const flowUrl = await this.settingsService.getSetting(
        tenantId,
        'flow_api_url',
        'https://flow-api.pitayacode.io',
      );
      const flowKey = await this.settingsService.getSetting(
        tenantId,
        'flow_internal_key',
        'pitaya_internal_secret_2026',
      );

      provider = new FlowWhatsAppProvider(flowUrl, flowKey);
    }

    // Flow solo se usa si alguien lo selecciona manualmente en Configuración (FLOW).
    // Un proveedor desconocido no debe caer a Flow por defecto.
    if (!provider) {
      console.warn(
        `[WhatsApp] Proveedor desconocido "${providerType}"; no se envía el mensaje`,
      );
    }

    let messageId: string | null = null;
    let providerError: string | null = null;
    try {
      messageId = provider
        ? await provider.sendMessage({
            recipient,
            template: 'free_text',
            components: [
              {
                type: 'body',
                parameters: [{ type: 'text', text: content }],
              },
            ],
          })
        : null;
      if (!messageId) {
        providerError = (provider as any)?.lastError || null;
      }
    } catch (err: any) {
      console.error('[WhatsApp Send Error]', err);
      providerError = err?.message ? String(err.message) : null;
    }

    // Sin fallback a otro proveedor: Flow envía desde otro número de WhatsApp y el
    // cliente recibiría el mensaje del número equivocado. Si falla, queda como LOGGED.
    if (!messageId) {
      console.warn(
        `[WhatsApp ${providerType}] No se pudo enviar a ${recipient}; el mensaje queda como LOGGED`,
      );
    }

    // Always log message to NotificationLog table for chat history
    const dedupeKey = `custom_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    await this.prisma.notificationLog
      .create({
        data: {
          tenantId,
          ticketId: null as any,
          channel: 'WHATSAPP',
          templateKey: 'CUSTOM_TEXT',
          messageContent: content,
          to: recipient,
          dedupeKey,
          providerMessageId: (messageId || 'SENT').substring(0, 180),
          // La aceptación local del gateway aún no es ACK_SERVER de WhatsApp.
          status: messageId ? 'ACCEPTED' : 'LOGGED',
        },
      })
      .catch((err) => console.error('Failed to log notification', err));

    return {
      success: !!messageId,
      ...(providerError ? { error: providerError } : {}),
    };
  }

  /**
   * Estado de la conexión de WhatsApp según el último envío: si el más reciente
   * (últimas 24 h) quedó como LOGGED, el canal está caído y se avisa en la campanita.
   */
  async getWhatsAppHealth(tenantId: string): Promise<{
    connected: boolean;
    failedCount: number;
    lastFailureAt: Date | null;
  }> {
    const providerType = await this.settingsService.getSetting(
      tenantId,
      'whatsapp_provider',
      'PITAYACORE',
    );
    // LINKS solo genera enlaces wa.me, no depende de una sesión conectada.
    if (providerType === 'LINKS') {
      return { connected: true, failedCount: 0, lastFailureAt: null };
    }

    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    // Los mensajes entrantes se guardan como RECEIVED. No deben tapar el fallo
    // de una notificación saliente en el indicador de salud del canal.
    const where = {
      tenantId,
      channel: 'WHATSAPP',
      status: { not: 'RECEIVED' },
      createdAt: { gte: since },
    };

    const last = await this.prisma.notificationLog.findFirst({
      where,
      orderBy: { createdAt: 'desc' },
      select: { status: true },
    });
    if (!last || last.status !== 'LOGGED') {
      return { connected: true, failedCount: 0, lastFailureAt: null };
    }

    const [failedCount, lastFailure] = await Promise.all([
      this.prisma.notificationLog.count({
        where: { ...where, status: 'LOGGED' },
      }),
      this.prisma.notificationLog.findFirst({
        where: { ...where, status: 'LOGGED' },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }),
    ]);

    const lastFailureAt = lastFailure?.createdAt ?? null;
    const activeFailure = lastFailureAt
      ? Date.now() - lastFailureAt.getTime() <= 30 * 60 * 1000
      : false;

    return {
      connected: !activeFailure,
      failedCount,
      lastFailureAt,
    };
  }

  /**
   * Consulta la sesión activa de WhatsApp Web en PitayaCore para verificar si
   * mensajes previos guardados como LOGGED realmente fueron enviados/entregados.
   */
  async verifyLoggedWhatsAppMessages(
    tenantId: string,
    phones?: string[],
  ): Promise<{ checked: number; confirmed: number }> {
    const providerType = await this.settingsService.getSetting(
      tenantId,
      'whatsapp_provider',
      'PITAYACORE',
    );
    if (providerType !== 'PITAYACORE') {
      return { checked: 0, confirmed: 0 };
    }

    const pitayaUrl = (
      await this.settingsService.getSetting(
        tenantId,
        'pitayacore_api_url',
        'https://pitayacore-api.pitayacode.io/api',
      )
    ).replace(/\/+$/, '');
    const pitayaKey = await this.settingsService.getSetting(
      tenantId,
      'pitayacore_api_key',
      'pitaya_internal_secret_2026',
    );
    const pitayaTenant =
      (await (this.settingsService as any).getPitayaCoreTenantId?.(tenantId)) ??
      (await this.settingsService.getSetting(
        tenantId,
        'pitayacore_tenant_id',
        '87e0dd95-fd29-4e63-a219-18478c58e4c8',
      ));
    if (!pitayaTenant) {
      return { checked: 0, confirmed: 0 };
    }
    const targetUrl = pitayaUrl.endsWith('/api')
      ? `${pitayaUrl}/whatsapp/verify-outbound`
      : `${pitayaUrl}/api/whatsapp/verify-outbound`;

    const phoneFilter = new Set(
      (phones || [])
        .map((p) => String(p || '').replace(/\D/g, '').slice(-10))
        .filter((d) => d.length === 10),
    );

    const since = new Date(Date.now() - 35 * 24 * 60 * 60 * 1000);
    const logged = await this.prisma.notificationLog.findMany({
      where: {
        tenantId,
        channel: 'WHATSAPP',
        status: 'LOGGED',
        messageContent: { not: null },
        createdAt: { gte: since },
      },
      orderBy: { createdAt: 'desc' },
      take: 300,
      select: { id: true, to: true, messageContent: true },
    });

    const byPhone = new Map<string, Array<{ id: string; content: string }>>();
    for (const row of logged) {
      const digits10 = String(row.to || '').replace(/\D/g, '').slice(-10);
      if (digits10.length !== 10 || !row.messageContent) continue;
      if (phoneFilter.size > 0 && !phoneFilter.has(digits10)) continue;
      const list = byPhone.get(digits10) || [];
      list.push({ id: row.id, content: row.messageContent });
      byPhone.set(digits10, list);
    }

    let checked = 0;
    let confirmed = 0;

    for (const [digits10, items] of byPhone.entries()) {
      checked += items.length;
      try {
        const res = await fetch(targetUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': pitayaKey,
            'x-tenant-id': pitayaTenant,
          },
          body: JSON.stringify({ to: `521${digits10}`, items }),
          signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) continue;
        const data = (await res.json()) as {
          success?: boolean;
          results?: Array<{
            id: string;
            found: boolean;
            ack?: number;
            messageId?: string;
          }>;
        };
        if (!data?.success || !Array.isArray(data.results)) continue;

        for (const r of data.results) {
          if (!r.found) continue;
          const nextStatus =
            typeof r.ack === 'number' && r.ack >= 2
              ? 'DELIVERED'
              : typeof r.ack === 'number' && r.ack >= 1
                ? 'SENT'
                : 'ACCEPTED';
          await this.prisma.notificationLog.update({
            where: { id: r.id },
            data: {
              status: nextStatus as any,
              ...(r.messageId
                ? { providerMessageId: r.messageId.slice(0, 180) }
                : {}),
            },
          });
          confirmed += 1;
        }
      } catch (err) {
        console.warn(`[WhatsApp Verify] Error checking ${digits10}:`, err);
      }
    }

    return { checked, confirmed };
  }
}
