const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const orderDetailSource = fs.readFileSync(
  path.resolve(__dirname, '../src/pages/OrderDetail.tsx'),
  'utf8',
);

test('workshop panel and financial stats are exclusive to SYSTEM_ADMIN', () => {
  assert.match(orderDetailSource, /const isSystemAdmin = userRoleUpper === ['"]SYSTEM_ADMIN['"]/);

  const workshopSection = orderDetailSource.slice(
    orderDetailSource.indexOf('Dynamic Operational Panel'),
    orderDetailSource.indexOf('Bottom Row:'),
  );
  assert.match(workshopSection, /\{isSystemAdmin && \(/);
  assert.doesNotMatch(workshopSection, /\{isAuthorized && \(/);

  const statsSection = orderDetailSource.slice(
    orderDetailSource.indexOf('Stats Grid'),
    orderDetailSource.indexOf('<AnimatePresence>', orderDetailSource.indexOf('Stats Grid')),
  );
  assert.match(statsSection, /\{isSystemAdmin && \(/);
  assert.doesNotMatch(statsSection, /\{isAuthorized && \(/);
});
