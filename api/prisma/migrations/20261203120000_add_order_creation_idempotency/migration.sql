ALTER TABLE `Order`
  ADD COLUMN `idempotencyKey` VARCHAR(191) NULL,
  ADD COLUMN `idempotencyHash` CHAR(64) NULL;

CREATE UNIQUE INDEX `Order_tenantId_idempotencyKey_key`
  ON `Order`(`tenantId`, `idempotencyKey`);
