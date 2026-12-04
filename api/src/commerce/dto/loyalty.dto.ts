import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsBoolean, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';

export class LoyaltyTierDto {
  @IsString() @MaxLength(60) name!: string;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) minLifetimeSpend!: number;
  @Type(() => Number) @IsInt() @Min(1) @Max(100) pointsPerBlock!: number;
  @IsOptional() @IsString() @MaxLength(40) color?: string;
  @IsOptional() @IsString() @MaxLength(500) benefits?: string;
  @IsOptional() @IsBoolean() freeShipping?: boolean;
}

export class UpdateLoyaltyProgramDto {
  @IsBoolean() isActive!: boolean;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) spendBlockMxn!: number;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) pointValueMxn!: number;
  @Type(() => Number) @IsInt() @Min(1) minRedemptionPoints!: number;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(1) @Max(100) maxRedemptionPercent!: number;
  @Type(() => Number) @IsInt() @Min(1) @Max(120) inactivityMonths!: number;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => LoyaltyTierDto) tiers!: LoyaltyTierDto[];
}

export class LoyaltyAdjustmentDto {
  @Type(() => Number) @IsInt() points!: number;
  @IsString() @MaxLength(500) reason!: string;
}
