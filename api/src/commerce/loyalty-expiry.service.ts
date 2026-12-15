import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { LoyaltyService } from './loyalty.service';

const LOYALTY_EXPIRY_INTERVAL_MS = 60 * 60 * 1000;
const LOYALTY_EXPIRY_INITIAL_DELAY_MS = 15_000;

/**
 * Periodically expires loyalty points for accounts that have exceeded the
 * program's configured inactivityMonths window. Optimistic locking in
 * LoyaltyService makes concurrent sweeps across replicas safe.
 */
@Injectable()
export class LoyaltyExpiryService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LoyaltyExpiryService.name);
  private initialTimer: NodeJS.Timeout | null = null;
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(private readonly loyalty: LoyaltyService) {}

  onModuleInit() {
    this.initialTimer = setTimeout(() => void this.sweep(), LOYALTY_EXPIRY_INITIAL_DELAY_MS);
    this.initialTimer.unref?.();
    this.timer = setInterval(() => void this.sweep(), LOYALTY_EXPIRY_INTERVAL_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.initialTimer) clearTimeout(this.initialTimer);
    if (this.timer) clearInterval(this.timer);
  }

  async sweep() {
    if (this.running) return;
    this.running = true;
    try {
      const result = await this.loyalty.expireInactiveAccountsGlobally();
      if (result.expiredAccounts > 0) {
        this.logger.log(
          `Expiración automática de lealtad: ${result.expiredAccounts} cuenta(s), ${result.expiredPoints} punto(s)`,
        );
      }
    } catch (error) {
      this.logger.error('No fue posible ejecutar expiración automática de puntos', error);
    } finally {
      this.running = false;
    }
  }
}
