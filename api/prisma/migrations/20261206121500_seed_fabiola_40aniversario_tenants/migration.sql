-- Ensure Fabiola tenant exists
INSERT INTO `Tenant` (`id`, `name`, `slug`, `domain`)
SELECT UUID(), 'Fabiola', 'fabiola', 'fabiola.pitayacode.io'
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM `Tenant` WHERE `slug` = 'fabiola' OR `domain` = 'fabiola.pitayacode.io'
);

INSERT INTO `TenantDomain` (`id`, `domain`, `tenantId`)
SELECT UUID(), 'fabiola.pitayacode.io', `id`
FROM `Tenant`
WHERE `slug` = 'fabiola'
  AND NOT EXISTS (SELECT 1 FROM `TenantDomain` WHERE `domain` = 'fabiola.pitayacode.io')
LIMIT 1;

INSERT INTO `Setting` (`id`, `tenantId`, `key`, `value`, `updatedAt`)
SELECT UUID(), `id`, 'atelier_name', 'Fabiola', CURRENT_TIMESTAMP(3)
FROM `Tenant`
WHERE `slug` = 'fabiola'
  AND NOT EXISTS (SELECT 1 FROM `Setting` s WHERE s.`tenantId` = `Tenant`.`id` AND s.`key` = 'atelier_name')
LIMIT 1;

INSERT INTO `Setting` (`id`, `tenantId`, `key`, `value`, `updatedAt`)
SELECT UUID(), `id`, 'business_name', 'Fabiola', CURRENT_TIMESTAMP(3)
FROM `Tenant`
WHERE `slug` = 'fabiola'
  AND NOT EXISTS (SELECT 1 FROM `Setting` s WHERE s.`tenantId` = `Tenant`.`id` AND s.`key` = 'business_name')
LIMIT 1;

INSERT INTO `Setting` (`id`, `tenantId`, `key`, `value`, `updatedAt`)
SELECT UUID(), `id`, 'brand_primary_color', '#0f172a', CURRENT_TIMESTAMP(3)
FROM `Tenant`
WHERE `slug` = 'fabiola'
  AND NOT EXISTS (SELECT 1 FROM `Setting` s WHERE s.`tenantId` = `Tenant`.`id` AND s.`key` = 'brand_primary_color')
LIMIT 1;

-- Ensure 40 Aniversario tenant exists
INSERT INTO `Tenant` (`id`, `name`, `slug`, `domain`)
SELECT UUID(), '40 Aniversario', '40aniversario', '40aniversario.pitayacode.io'
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM `Tenant` WHERE `slug` = '40aniversario' OR `domain` = '40aniversario.pitayacode.io'
);

INSERT INTO `TenantDomain` (`id`, `domain`, `tenantId`)
SELECT UUID(), '40aniversario.pitayacode.io', `id`
FROM `Tenant`
WHERE `slug` = '40aniversario'
  AND NOT EXISTS (SELECT 1 FROM `TenantDomain` WHERE `domain` = '40aniversario.pitayacode.io')
LIMIT 1;

INSERT INTO `Setting` (`id`, `tenantId`, `key`, `value`, `updatedAt`)
SELECT UUID(), `id`, 'atelier_name', '40 Aniversario', CURRENT_TIMESTAMP(3)
FROM `Tenant`
WHERE `slug` = '40aniversario'
  AND NOT EXISTS (SELECT 1 FROM `Setting` s WHERE s.`tenantId` = `Tenant`.`id` AND s.`key` = 'atelier_name')
LIMIT 1;

INSERT INTO `Setting` (`id`, `tenantId`, `key`, `value`, `updatedAt`)
SELECT UUID(), `id`, 'business_name', '40 Aniversario', CURRENT_TIMESTAMP(3)
FROM `Tenant`
WHERE `slug` = '40aniversario'
  AND NOT EXISTS (SELECT 1 FROM `Setting` s WHERE s.`tenantId` = `Tenant`.`id` AND s.`key` = 'business_name')
LIMIT 1;

INSERT INTO `Setting` (`id`, `tenantId`, `key`, `value`, `updatedAt`)
SELECT UUID(), `id`, 'brand_primary_color', '#b45309', CURRENT_TIMESTAMP(3)
FROM `Tenant`
WHERE `slug` = '40aniversario'
  AND NOT EXISTS (SELECT 1 FROM `Setting` s WHERE s.`tenantId` = `Tenant`.`id` AND s.`key` = 'brand_primary_color')
LIMIT 1;
