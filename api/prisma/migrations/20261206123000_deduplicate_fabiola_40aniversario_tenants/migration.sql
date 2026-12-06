-- Deduplicate Fabiola: remove empty duplicate(s) first (Settings & TenantDomain -> Tenant), keeping the row with data or oldest createdAt
DELETE s FROM `Setting` s
INNER JOIN `Tenant` t ON s.`tenantId` = t.`id`
WHERE (UPPER(t.`name`) LIKE '%FABIOLA%' OR t.`slug` = 'fabiola')
  AND t.`id` <> (
    SELECT `keep_id` FROM (
      SELECT t2.`id` AS `keep_id`
      FROM `Tenant` t2
      WHERE UPPER(t2.`name`) LIKE '%FABIOLA%' OR t2.`slug` = 'fabiola'
      ORDER BY
        (SELECT COUNT(*) FROM `Order` o WHERE o.`tenantId` = t2.`id`) DESC,
        (SELECT COUNT(*) FROM `User` u WHERE u.`tenantId` = t2.`id`) DESC,
        (SELECT COUNT(*) FROM `Client` c WHERE c.`tenantId` = t2.`id`) DESC,
        t2.`createdAt` ASC,
        t2.`id` ASC
      LIMIT 1
    ) AS `keeper`
  )
  AND (SELECT COUNT(*) FROM `Order` o WHERE o.`tenantId` = t.`id`) = 0
  AND (SELECT COUNT(*) FROM `User` u WHERE u.`tenantId` = t.`id`) = 0
  AND (SELECT COUNT(*) FROM `Client` c WHERE c.`tenantId` = t.`id`) = 0;

DELETE td FROM `TenantDomain` td
INNER JOIN `Tenant` t ON td.`tenantId` = t.`id`
WHERE (UPPER(t.`name`) LIKE '%FABIOLA%' OR t.`slug` = 'fabiola')
  AND t.`id` <> (
    SELECT `keep_id` FROM (
      SELECT t2.`id` AS `keep_id`
      FROM `Tenant` t2
      WHERE UPPER(t2.`name`) LIKE '%FABIOLA%' OR t2.`slug` = 'fabiola'
      ORDER BY
        (SELECT COUNT(*) FROM `Order` o WHERE o.`tenantId` = t2.`id`) DESC,
        (SELECT COUNT(*) FROM `User` u WHERE u.`tenantId` = t2.`id`) DESC,
        (SELECT COUNT(*) FROM `Client` c WHERE c.`tenantId` = t2.`id`) DESC,
        t2.`createdAt` ASC,
        t2.`id` ASC
      LIMIT 1
    ) AS `keeper`
  )
  AND (SELECT COUNT(*) FROM `Order` o WHERE o.`tenantId` = t.`id`) = 0
  AND (SELECT COUNT(*) FROM `User` u WHERE u.`tenantId` = t.`id`) = 0
  AND (SELECT COUNT(*) FROM `Client` c WHERE c.`tenantId` = t.`id`) = 0;

DELETE FROM `Tenant`
WHERE (UPPER(`name`) LIKE '%FABIOLA%' OR `slug` = 'fabiola')
  AND `id` <> (
    SELECT `keep_id` FROM (
      SELECT t2.`id` AS `keep_id`
      FROM `Tenant` t2
      WHERE UPPER(t2.`name`) LIKE '%FABIOLA%' OR t2.`slug` = 'fabiola'
      ORDER BY
        (SELECT COUNT(*) FROM `Order` o WHERE o.`tenantId` = t2.`id`) DESC,
        (SELECT COUNT(*) FROM `User` u WHERE u.`tenantId` = t2.`id`) DESC,
        (SELECT COUNT(*) FROM `Client` c WHERE c.`tenantId` = t2.`id`) DESC,
        t2.`createdAt` ASC,
        t2.`id` ASC
      LIMIT 1
    ) AS `keeper`
  )
  AND (SELECT COUNT(*) FROM `Order` o WHERE o.`tenantId` = `Tenant`.`id`) = 0
  AND (SELECT COUNT(*) FROM `User` u WHERE u.`tenantId` = `Tenant`.`id`) = 0
  AND (SELECT COUNT(*) FROM `Client` c WHERE c.`tenantId` = `Tenant`.`id`) = 0;

-- Ensure surviving Fabiola tenant has canonical name, slug, domain, and TenantDomain
UPDATE `Tenant`
SET `name` = 'Fabiola',
    `slug` = 'fabiola',
    `domain` = 'fabiola.pitayacode.io'
WHERE `id` = (
  SELECT `keep_id` FROM (
    SELECT t2.`id` AS `keep_id`
    FROM `Tenant` t2
    WHERE UPPER(t2.`name`) LIKE '%FABIOLA%' OR t2.`slug` = 'fabiola'
    ORDER BY t2.`createdAt` ASC, t2.`id` ASC
    LIMIT 1
  ) AS `keeper`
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
SELECT UUID(), `id`, 'brand_primary_color', '#FEB505', CURRENT_TIMESTAMP(3)
FROM `Tenant`
WHERE `slug` = 'fabiola'
  AND NOT EXISTS (SELECT 1 FROM `Setting` s WHERE s.`tenantId` = `Tenant`.`id` AND s.`key` = 'brand_primary_color')
LIMIT 1;

-- Deduplicate 40 Aniversario
DELETE s FROM `Setting` s
INNER JOIN `Tenant` t ON s.`tenantId` = t.`id`
WHERE (UPPER(t.`name`) LIKE '%40%ANIVERSARIO%' OR t.`slug` = '40aniversario')
  AND t.`id` <> (
    SELECT `keep_id` FROM (
      SELECT t2.`id` AS `keep_id`
      FROM `Tenant` t2
      WHERE UPPER(t2.`name`) LIKE '%40%ANIVERSARIO%' OR t2.`slug` = '40aniversario'
      ORDER BY
        (SELECT COUNT(*) FROM `Order` o WHERE o.`tenantId` = t2.`id`) DESC,
        (SELECT COUNT(*) FROM `User` u WHERE u.`tenantId` = t2.`id`) DESC,
        (SELECT COUNT(*) FROM `Client` c WHERE c.`tenantId` = t2.`id`) DESC,
        t2.`createdAt` ASC,
        t2.`id` ASC
      LIMIT 1
    ) AS `keeper`
  )
  AND (SELECT COUNT(*) FROM `Order` o WHERE o.`tenantId` = t.`id`) = 0
  AND (SELECT COUNT(*) FROM `User` u WHERE u.`tenantId` = t.`id`) = 0
  AND (SELECT COUNT(*) FROM `Client` c WHERE c.`tenantId` = t.`id`) = 0;

DELETE td FROM `TenantDomain` td
INNER JOIN `Tenant` t ON td.`tenantId` = t.`id`
WHERE (UPPER(t.`name`) LIKE '%40%ANIVERSARIO%' OR t.`slug` = '40aniversario')
  AND t.`id` <> (
    SELECT `keep_id` FROM (
      SELECT t2.`id` AS `keep_id`
      FROM `Tenant` t2
      WHERE UPPER(t2.`name`) LIKE '%40%ANIVERSARIO%' OR t2.`slug` = '40aniversario'
      ORDER BY
        (SELECT COUNT(*) FROM `Order` o WHERE o.`tenantId` = t2.`id`) DESC,
        (SELECT COUNT(*) FROM `User` u WHERE u.`tenantId` = t2.`id`) DESC,
        (SELECT COUNT(*) FROM `Client` c WHERE c.`tenantId` = t2.`id`) DESC,
        t2.`createdAt` ASC,
        t2.`id` ASC
      LIMIT 1
    ) AS `keeper`
  )
  AND (SELECT COUNT(*) FROM `Order` o WHERE o.`tenantId` = t.`id`) = 0
  AND (SELECT COUNT(*) FROM `User` u WHERE u.`tenantId` = t.`id`) = 0
  AND (SELECT COUNT(*) FROM `Client` c WHERE c.`tenantId` = t.`id`) = 0;

DELETE FROM `Tenant`
WHERE (UPPER(`name`) LIKE '%40%ANIVERSARIO%' OR `slug` = '40aniversario')
  AND `id` <> (
    SELECT `keep_id` FROM (
      SELECT t2.`id` AS `keep_id`
      FROM `Tenant` t2
      WHERE UPPER(t2.`name`) LIKE '%40%ANIVERSARIO%' OR t2.`slug` = '40aniversario'
      ORDER BY
        (SELECT COUNT(*) FROM `Order` o WHERE o.`tenantId` = t2.`id`) DESC,
        (SELECT COUNT(*) FROM `User` u WHERE u.`tenantId` = t2.`id`) DESC,
        (SELECT COUNT(*) FROM `Client` c WHERE c.`tenantId` = t2.`id`) DESC,
        t2.`createdAt` ASC,
        t2.`id` ASC
      LIMIT 1
    ) AS `keeper`
  )
  AND (SELECT COUNT(*) FROM `Order` o WHERE o.`tenantId` = `Tenant`.`id`) = 0
  AND (SELECT COUNT(*) FROM `User` u WHERE u.`tenantId` = `Tenant`.`id`) = 0
  AND (SELECT COUNT(*) FROM `Client` c WHERE c.`tenantId` = `Tenant`.`id`) = 0;

UPDATE `Tenant`
SET `name` = '40 Aniversario',
    `slug` = '40aniversario',
    `domain` = '40aniversario.pitayacode.io'
WHERE `id` = (
  SELECT `keep_id` FROM (
    SELECT t2.`id` AS `keep_id`
    FROM `Tenant` t2
    WHERE UPPER(t2.`name`) LIKE '%40%ANIVERSARIO%' OR t2.`slug` = '40aniversario'
    ORDER BY t2.`createdAt` ASC, t2.`id` ASC
    LIMIT 1
  ) AS `keeper`
);

INSERT INTO `TenantDomain` (`id`, `domain`, `tenantId`)
SELECT UUID(), '40aniversario.pitayacode.io', `id`
FROM `Tenant`
WHERE `slug` = '40aniversario'
  AND NOT EXISTS (SELECT 1 FROM `TenantDomain` WHERE `domain` = '40aniversario.pitayacode.io')
LIMIT 1;
