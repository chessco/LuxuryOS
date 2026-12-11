-- Additive migration for CARED-LTY-001 (Loyalty & Rewards Management v2.0.0)
-- Preserves all existing programs, tiers, accounts, balances, and ledger entries.

ALTER TABLE `LoyaltyProgram`
  ADD COLUMN `accrualMethod` ENUM('SPEND_BLOCK', 'PERCENTAGE') NOT NULL DEFAULT 'SPEND_BLOCK',
  ADD COLUMN `evaluationMonths` INT NOT NULL DEFAULT 12;

ALTER TABLE `LoyaltyTier`
  MODIFY COLUMN `pointsPerBlock` INT NOT NULL DEFAULT 1,
  ADD COLUMN `rewardRatePercent` DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN `icon` VARCHAR(60) NULL,
  ADD COLUMN `description` VARCHAR(300) NULL,
  ADD COLUMN `isActive` BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE `LoyaltyAccount`
  MODIFY COLUMN `resellerId` VARCHAR(191) NULL,
  ADD COLUMN `clientId` VARCHAR(191) NULL;

CREATE UNIQUE INDEX `LoyaltyAccount_tenantId_programId_clientId_key`
  ON `LoyaltyAccount`(`tenantId`, `programId`, `clientId`);

CREATE INDEX `LoyaltyAccount_tenantId_clientId_idx`
  ON `LoyaltyAccount`(`tenantId`, `clientId`);

ALTER TABLE `LoyaltyAccount`
  ADD CONSTRAINT `LoyaltyAccount_clientId_fkey`
  FOREIGN KEY (`clientId`) REFERENCES `Client`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `LoyaltyLedgerEntry`
  ADD COLUMN `rewardRateSnapshot` DECIMAL(5, 2) NULL;
