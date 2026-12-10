-- Add persistent handoffCode column to CommerceSale and backfill RESELLER_POS orders as REV{N}-{seq}
ALTER TABLE `CommerceSale`
  ADD COLUMN `handoffCode` VARCHAR(64) NULL;

UPDATE `CommerceSale` s
JOIN (
  SELECT
    cs.id,
    CONCAT(
      'REV',
      COALESCE(ru.r_num, 1),
      '-',
      LPAD(ROW_NUMBER() OVER (PARTITION BY cs.tenantId, cs.resellerId ORDER BY cs.createdAt ASC, cs.id ASC), 3, '0')
    ) AS generated_code
  FROM `CommerceSale` cs
  LEFT JOIN (
    SELECT
      u.id AS uid,
      u.tenantId,
      ROW_NUMBER() OVER (PARTITION BY u.tenantId ORDER BY u.createdAt ASC, u.id ASC) AS r_num
    FROM `User` u
    WHERE u.role = 'REVENDEDOR'
  ) ru ON ru.uid = cs.resellerId AND ru.tenantId = cs.tenantId
  WHERE cs.salesChannel = 'RESELLER_POS' AND cs.handoffCode IS NULL
) ranked ON ranked.id = s.id
SET s.handoffCode = ranked.generated_code;
