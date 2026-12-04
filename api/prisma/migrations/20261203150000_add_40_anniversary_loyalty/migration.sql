CREATE TABLE `LoyaltyProgram` (
  `id` VARCHAR(191) NOT NULL,
  `tenantId` VARCHAR(191) NOT NULL,
  `salesChannel` ENUM('JEWELRY_INTERNAL','RESELLER_POS') NOT NULL DEFAULT 'RESELLER_POS',
  `name` VARCHAR(100) NOT NULL DEFAULT '40 Aniversario',
  `isActive` BOOLEAN NOT NULL DEFAULT false,
  `spendBlockMxn` DECIMAL(10,2) NOT NULL DEFAULT 20,
  `pointValueMxn` DECIMAL(10,2) NOT NULL DEFAULT 1,
  `minRedemptionPoints` INTEGER NOT NULL DEFAULT 25,
  `maxRedemptionPercent` DECIMAL(5,2) NOT NULL DEFAULT 50,
  `inactivityMonths` INTEGER NOT NULL DEFAULT 12,
  `rulesVersion` INTEGER NOT NULL DEFAULT 1,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `LoyaltyProgram_tenantId_salesChannel_key`(`tenantId`,`salesChannel`),
  INDEX `LoyaltyProgram_tenantId_isActive_idx`(`tenantId`,`isActive`),
  PRIMARY KEY (`id`),
  CONSTRAINT `LoyaltyProgram_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `LoyaltyTier` (
  `id` VARCHAR(191) NOT NULL, `programId` VARCHAR(191) NOT NULL, `name` VARCHAR(60) NOT NULL,
  `minLifetimeSpend` DECIMAL(12,2) NOT NULL, `pointsPerBlock` INTEGER NOT NULL,
  `color` VARCHAR(40) NULL, `benefits` VARCHAR(500) NULL, `freeShipping` BOOLEAN NOT NULL DEFAULT false,
  `sortOrder` INTEGER NOT NULL DEFAULT 0, `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `LoyaltyTier_programId_name_key`(`programId`,`name`), INDEX `LoyaltyTier_programId_minLifetimeSpend_idx`(`programId`,`minLifetimeSpend`),
  PRIMARY KEY (`id`), CONSTRAINT `LoyaltyTier_programId_fkey` FOREIGN KEY (`programId`) REFERENCES `LoyaltyProgram`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `LoyaltyAccount` (
  `id` VARCHAR(191) NOT NULL, `tenantId` VARCHAR(191) NOT NULL, `programId` VARCHAR(191) NOT NULL, `resellerId` VARCHAR(191) NOT NULL,
  `pointsBalance` INTEGER NOT NULL DEFAULT 0, `lifetimePoints` INTEGER NOT NULL DEFAULT 0, `lifetimeSpend` DECIMAL(12,2) NOT NULL DEFAULT 0,
  `currentTierName` VARCHAR(60) NULL, `version` INTEGER NOT NULL DEFAULT 0,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `LoyaltyAccount_tenantId_programId_resellerId_key`(`tenantId`,`programId`,`resellerId`), INDEX `LoyaltyAccount_tenantId_resellerId_idx`(`tenantId`,`resellerId`),
  PRIMARY KEY (`id`),
  CONSTRAINT `LoyaltyAccount_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `LoyaltyAccount_programId_fkey` FOREIGN KEY (`programId`) REFERENCES `LoyaltyProgram`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `LoyaltyAccount_resellerId_fkey` FOREIGN KEY (`resellerId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `LoyaltyLedgerEntry` (
  `id` VARCHAR(191) NOT NULL, `tenantId` VARCHAR(191) NOT NULL, `programId` VARCHAR(191) NOT NULL, `accountId` VARCHAR(191) NOT NULL,
  `type` ENUM('EARN','REDEEM','MANUAL_ADJUSTMENT','REVERSAL','EXPIRATION') NOT NULL, `points` INTEGER NOT NULL, `balanceAfter` INTEGER NOT NULL,
  `sourceType` VARCHAR(40) NOT NULL, `sourceId` VARCHAR(191) NOT NULL, `eventKey` VARCHAR(191) NOT NULL, `description` VARCHAR(500) NULL,
  `rulesVersion` INTEGER NOT NULL, `tierNameSnapshot` VARCHAR(60) NULL, `spendBlockSnapshot` DECIMAL(10,2) NULL,
  `pointValueSnapshot` DECIMAL(10,2) NULL, `eligibleSpendSnapshot` DECIMAL(12,2) NULL, `actorId` VARCHAR(191) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `LoyaltyLedgerEntry_tenantId_programId_eventKey_key`(`tenantId`,`programId`,`eventKey`),
  INDEX `LoyaltyLedgerEntry_tenantId_accountId_createdAt_idx`(`tenantId`,`accountId`,`createdAt`), INDEX `LoyaltyLedgerEntry_tenantId_sourceType_sourceId_idx`(`tenantId`,`sourceType`,`sourceId`),
  PRIMARY KEY (`id`),
  CONSTRAINT `LoyaltyLedgerEntry_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `LoyaltyLedgerEntry_programId_fkey` FOREIGN KEY (`programId`) REFERENCES `LoyaltyProgram`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `LoyaltyLedgerEntry_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `LoyaltyAccount`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `LoyaltyLedgerEntry_actorId_fkey` FOREIGN KEY (`actorId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `CommerceSale`
  ADD COLUMN `loyaltyPointsRedeemed` INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN `loyaltyDiscountAmount` DECIMAL(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN `loyaltyProgramId` VARCHAR(191) NULL,
  ADD COLUMN `loyaltyRulesVersion` INTEGER NULL,
  ADD COLUMN `loyaltyPointValueSnapshot` DECIMAL(10,2) NULL;

CREATE INDEX `CommerceSale_tenantId_loyaltyProgramId_idx` ON `CommerceSale`(`tenantId`,`loyaltyProgramId`);
