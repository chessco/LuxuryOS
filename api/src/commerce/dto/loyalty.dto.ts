import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class LoyaltyTierDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsString()
  @MaxLength(60)
  name!: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  minLifetimeSpend!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pointsPerBlock?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  rewardRatePercent?: number;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  color?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  icon?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  benefits?: string;

  @IsOptional()
  @IsBoolean()
  freeShipping?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class UpdateLoyaltyProgramDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @IsBoolean()
  isActive!: boolean;

  @IsOptional()
  @IsIn(['PERCENTAGE', 'SPEND_BLOCK'])
  accrualMethod?: 'PERCENTAGE' | 'SPEND_BLOCK';

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  spendBlockMxn?: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  pointValueMxn!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  minRedemptionPoints!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  maxRedemptionPercent!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(120)
  inactivityMonths!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(120)
  evaluationMonths?: number;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => LoyaltyTierDto)
  tiers!: LoyaltyTierDto[];
}

export class LoyaltyAdjustmentDto {
  @Type(() => Number)
  @IsInt()
  points!: number;

  @IsString()
  @MaxLength(500)
  reason!: string;
}
