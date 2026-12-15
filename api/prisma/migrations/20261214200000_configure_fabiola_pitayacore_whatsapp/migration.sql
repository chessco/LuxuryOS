-- Configure Joyería Fabiola tenant with PitayaCore WhatsApp (Librería JS) and canonical brand names
INSERT INTO `Setting` (`id`, `tenantId`, `key`, `value`, `updatedAt`)
SELECT UUID(), t.`id`, v.`key`, v.`value`, CURRENT_TIMESTAMP(3)
FROM `Tenant` t
CROSS JOIN (
  SELECT 'whatsapp_provider' AS `key`, 'PITAYACORE' AS `value`
  UNION ALL SELECT 'pitayacore_api_url', 'https://pitayacore-api.pitayacode.io/api'
  UNION ALL SELECT 'pitayacore_api_key', 'pitaya_internal_secret_2026'
  UNION ALL SELECT 'pitayacore_tenant_id', 'd6ebe4c9-f397-4e97-8d29-b9f148cf58c6'
  UNION ALL SELECT 'atelier_name', 'Joyería Fabiola'
  UNION ALL SELECT 'business_name', 'Joyería Fabiola'
) v
WHERE (t.`slug` = 'fabiola' OR t.`domain` = 'fabiola.pitayacode.io')
ON DUPLICATE KEY UPDATE
  `value` = VALUES(`value`),
  `updatedAt` = CURRENT_TIMESTAMP(3);
