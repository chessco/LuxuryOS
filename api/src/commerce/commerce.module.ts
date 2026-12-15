import { Module } from '@nestjs/common';
import { CommerceService } from './commerce.service';
import { CreditController } from './credit.controller';
import { CreditService } from './credit.service';
import { InternalPosController } from './internal-pos.controller';
import { ReservationExpiryService } from './reservation-expiry.service';
import { LoyaltyService } from './loyalty.service';
import { LoyaltyExpiryService } from './loyalty-expiry.service';
import { LoyaltyController } from './loyalty.controller';

@Module({
  controllers: [InternalPosController, CreditController, LoyaltyController],
  providers: [CommerceService, CreditService, ReservationExpiryService, LoyaltyService, LoyaltyExpiryService],
  exports: [CommerceService, CreditService, LoyaltyService],
})
export class CommerceModule {}
