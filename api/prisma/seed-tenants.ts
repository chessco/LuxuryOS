import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function ensureTenantDomain(tenantId: string, domain: string) {
  await prisma.tenantDomain.upsert({
    where: { domain },
    update: { tenantId },
    create: { domain, tenantId },
  });
}

async function ensureDefaultSetting(tenantId: string, key: string, value: string) {
  const existing = await prisma.setting.findUnique({
    where: { tenantId_key: { tenantId, key } },
  });
  if (!existing) {
    await prisma.setting.create({
      data: { tenantId, key, value },
    });
  }
}

async function main() {
  // 1. Cared (comparte luxuryos.pitayacode.io en Hostinger y cared.pitayacode.io en Hetzner)
  const cared = await prisma.tenant.findFirst({
    where: {
      OR: [
        { slug: 'cared' },
        { domain: 'cared.pitayacode.io' },
        { domain: 'luxuryos.pitayacode.io' },
        { name: { contains: 'CARED' } },
      ],
    },
  });

  if (cared) {
    await prisma.tenant.update({
      where: { id: cared.id },
      data: {
        slug: cared.slug || 'cared',
        domain: cared.domain || 'cared.pitayacode.io',
      },
    });
    await ensureTenantDomain(cared.id, 'cared.pitayacode.io');
    await ensureTenantDomain(cared.id, 'luxuryos.pitayacode.io');
  }

  // 2. Fabiola
  let fabiola = await prisma.tenant.findFirst({
    where: { OR: [{ slug: 'fabiola' }, { domain: 'fabiola.pitayacode.io' }] },
  });
  if (!fabiola) {
    fabiola = await prisma.tenant.create({
      data: {
        name: 'Fabiola',
        slug: 'fabiola',
        domain: 'fabiola.pitayacode.io',
      },
    });
  }
  await ensureTenantDomain(fabiola.id, 'fabiola.pitayacode.io');
  await ensureDefaultSetting(fabiola.id, 'atelier_name', 'Fabiola');
  await ensureDefaultSetting(fabiola.id, 'business_name', 'Fabiola');
  await ensureDefaultSetting(fabiola.id, 'brand_primary_color', '#0f172a');

  // 3. 40 Aniversario
  let aniversario = await prisma.tenant.findFirst({
    where: { OR: [{ slug: '40aniversario' }, { domain: '40aniversario.pitayacode.io' }] },
  });
  if (!aniversario) {
    aniversario = await prisma.tenant.create({
      data: {
        name: '40 Aniversario',
        slug: '40aniversario',
        domain: '40aniversario.pitayacode.io',
      },
    });
  }
  await ensureTenantDomain(aniversario.id, '40aniversario.pitayacode.io');
  await ensureDefaultSetting(aniversario.id, 'atelier_name', '40 Aniversario');
  await ensureDefaultSetting(aniversario.id, 'business_name', '40 Aniversario');
  await ensureDefaultSetting(aniversario.id, 'brand_primary_color', '#b45309');

  console.log('Multi-tenant domains seeded:', {
    cared: cared?.id || null,
    fabiola: fabiola.id,
    aniversario: aniversario.id,
  });
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
