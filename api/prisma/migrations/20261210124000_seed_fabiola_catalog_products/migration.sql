-- Seed 6 active reseller catalog products (2 per category: Anillos, Cadenas, Pulseras) in Fabiola tenant

INSERT INTO `CommerceProduct` (
  `id`, `tenantId`, `sku`, `name`, `description`, `category`,
  `unitCost`, `unitPrice`, `resellerPrice`, `currency`,
  `stockOnHand`, `reservedQuantity`, `availableToResellers`, `status`,
  `createdAt`, `updatedAt`
)
SELECT
  UUID(), t.`id`, 'FAB-ANI-001', 'Anillo Solitario Oro 14k',
  'Anillo solitario en oro amarillo de 14k con zirconia cúbica corte brillante', 'Anillos',
  2800.00, 5900.00, 4900.00, 'MXN',
  8, 0, true, 'ACTIVE',
  CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
FROM `Tenant` t
WHERE (t.`slug` = 'fabiola' OR t.`domain` = 'fabiola.pitayacode.io')
  AND NOT EXISTS (
    SELECT 1 FROM `CommerceProduct` p WHERE p.`tenantId` = t.`id` AND p.`sku` = 'FAB-ANI-001'
  )
LIMIT 1;

INSERT INTO `CommerceProduct` (
  `id`, `tenantId`, `sku`, `name`, `description`, `category`,
  `unitCost`, `unitPrice`, `resellerPrice`, `currency`,
  `stockOnHand`, `reservedQuantity`, `availableToResellers`, `status`,
  `createdAt`, `updatedAt`
)
SELECT
  UUID(), t.`id`, 'FAB-ANI-002', 'Anillo Churumbela Oro 14k',
  'Anillo churumbela media alianza en oro amarillo de 14k con piedras blancas', 'Anillos',
  3400.00, 7200.00, 6000.00, 'MXN',
  6, 0, true, 'ACTIVE',
  CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
FROM `Tenant` t
WHERE (t.`slug` = 'fabiola' OR t.`domain` = 'fabiola.pitayacode.io')
  AND NOT EXISTS (
    SELECT 1 FROM `CommerceProduct` p WHERE p.`tenantId` = t.`id` AND p.`sku` = 'FAB-ANI-002'
  )
LIMIT 1;

INSERT INTO `CommerceProduct` (
  `id`, `tenantId`, `sku`, `name`, `description`, `category`,
  `unitCost`, `unitPrice`, `resellerPrice`, `currency`,
  `stockOnHand`, `reservedQuantity`, `availableToResellers`, `status`,
  `createdAt`, `updatedAt`
)
SELECT
  UUID(), t.`id`, 'FAB-CAD-001', 'Cadena Barbada 50cm Oro 14k',
  'Cadena eslabón barbado sólido de 50 cm en oro amarillo de 14k', 'Cadenas',
  5200.00, 10800.00, 9200.00, 'MXN',
  5, 0, true, 'ACTIVE',
  CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
FROM `Tenant` t
WHERE (t.`slug` = 'fabiola' OR t.`domain` = 'fabiola.pitayacode.io')
  AND NOT EXISTS (
    SELECT 1 FROM `CommerceProduct` p WHERE p.`tenantId` = t.`id` AND p.`sku` = 'FAB-CAD-001'
  )
LIMIT 1;

INSERT INTO `CommerceProduct` (
  `id`, `tenantId`, `sku`, `name`, `description`, `category`,
  `unitCost`, `unitPrice`, `resellerPrice`, `currency`,
  `stockOnHand`, `reservedQuantity`, `availableToResellers`, `status`,
  `createdAt`, `updatedAt`
)
SELECT
  UUID(), t.`id`, 'FAB-CAD-002', 'Cadena Singapur 45cm Oro 14k',
  'Cadena tejido Singapur fina de 45 cm en oro amarillo de 14k', 'Cadenas',
  2400.00, 4950.00, 4200.00, 'MXN',
  10, 0, true, 'ACTIVE',
  CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
FROM `Tenant` t
WHERE (t.`slug` = 'fabiola' OR t.`domain` = 'fabiola.pitayacode.io')
  AND NOT EXISTS (
    SELECT 1 FROM `CommerceProduct` p WHERE p.`tenantId` = t.`id` AND p.`sku` = 'FAB-CAD-002'
  )
LIMIT 1;

INSERT INTO `CommerceProduct` (
  `id`, `tenantId`, `sku`, `name`, `description`, `category`,
  `unitCost`, `unitPrice`, `resellerPrice`, `currency`,
  `stockOnHand`, `reservedQuantity`, `availableToResellers`, `status`,
  `createdAt`, `updatedAt`
)
SELECT
  UUID(), t.`id`, 'FAB-PUL-001', 'Pulsera Esclava Lisa Oro 14k',
  'Pulsera tipo esclava lisa grabable de 19 cm en oro amarillo de 14k', 'Pulseras',
  3900.00, 8400.00, 7100.00, 'MXN',
  7, 0, true, 'ACTIVE',
  CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
FROM `Tenant` t
WHERE (t.`slug` = 'fabiola' OR t.`domain` = 'fabiola.pitayacode.io')
  AND NOT EXISTS (
    SELECT 1 FROM `CommerceProduct` p WHERE p.`tenantId` = t.`id` AND p.`sku` = 'FAB-PUL-001'
  )
LIMIT 1;

INSERT INTO `CommerceProduct` (
  `id`, `tenantId`, `sku`, `name`, `description`, `category`,
  `unitCost`, `unitPrice`, `resellerPrice`, `currency`,
  `stockOnHand`, `reservedQuantity`, `availableToResellers`, `status`,
  `createdAt`, `updatedAt`
)
SELECT
  UUID(), t.`id`, 'FAB-PUL-002', 'Pulsera Tejido Fígaro Oro 14k',
  'Pulsera tejido Fígaro 3x1 de 19.5 cm en oro amarillo de 14k', 'Pulseras',
  4300.00, 9100.00, 7700.00, 'MXN',
  6, 0, true, 'ACTIVE',
  CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
FROM `Tenant` t
WHERE (t.`slug` = 'fabiola' OR t.`domain` = 'fabiola.pitayacode.io')
  AND NOT EXISTS (
    SELECT 1 FROM `CommerceProduct` p WHERE p.`tenantId` = t.`id` AND p.`sku` = 'FAB-PUL-002'
  )
LIMIT 1;
