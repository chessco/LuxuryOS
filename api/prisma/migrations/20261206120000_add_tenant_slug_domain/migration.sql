-- AlterTable
ALTER TABLE `Tenant`
    ADD COLUMN `slug` VARCHAR(191) NULL,
    ADD COLUMN `domain` VARCHAR(191) NULL;

-- CreateTable
CREATE TABLE `TenantDomain` (
    `id` VARCHAR(191) NOT NULL,
    `domain` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `TenantDomain_domain_key`(`domain`),
    INDEX `TenantDomain_tenantId_idx`(`tenantId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `Tenant_slug_key` ON `Tenant`(`slug`);

-- CreateIndex
CREATE UNIQUE INDEX `Tenant_domain_key` ON `Tenant`(`domain`);

-- AddForeignKey
ALTER TABLE `TenantDomain` ADD CONSTRAINT `TenantDomain_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill Cared tenant (single/primary tenant if slug/domain not yet assigned)
UPDATE `Tenant`
SET `slug` = 'cared',
    `domain` = 'cared.pitayacode.io'
WHERE `slug` IS NULL
  AND `domain` IS NULL
  AND (
    UPPER(`name`) LIKE '%CARED%'
    OR UPPER(`name`) LIKE '%LUXURY%'
  )
LIMIT 1;

-- Register luxuryos.pitayacode.io and cared.pitayacode.io in TenantDomain for Cared
INSERT INTO `TenantDomain` (`id`, `domain`, `tenantId`)
SELECT UUID(), 'cared.pitayacode.io', `id`
FROM `Tenant`
WHERE `slug` = 'cared'
  AND NOT EXISTS (SELECT 1 FROM `TenantDomain` WHERE `domain` = 'cared.pitayacode.io')
LIMIT 1;

INSERT INTO `TenantDomain` (`id`, `domain`, `tenantId`)
SELECT UUID(), 'luxuryos.pitayacode.io', `id`
FROM `Tenant`
WHERE `slug` = 'cared'
  AND NOT EXISTS (SELECT 1 FROM `TenantDomain` WHERE `domain` = 'luxuryos.pitayacode.io')
LIMIT 1;
