import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('order search index contract', () => {
  it('exposes a lightweight tenant-scoped index without order images', () => {
    const source = readFileSync(join(__dirname, 'orders.service.ts'), 'utf8');
    const start = source.indexOf('async getOrderSearchIndex');
    const end = source.indexOf('async getOrder(', start);
    const method = source.slice(start, end);

    expect(method).toContain('where: { tenantId');
    expect(method).toContain('orderCode: specifications.orderCode');
    expect(method).not.toContain('imageUrl: true');
    expect(method).not.toContain('orderBy:');
  });
});
