const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const orderDetail = fs.readFileSync(path.join(root, 'src/pages/OrderDetail.tsx'), 'utf8');
const repairPanel = fs.readFileSync(path.join(root, 'src/components/orders/RepairPanel.tsx'), 'utf8');
const manufacturePanel = fs.readFileSync(path.join(root, 'src/components/orders/ManufacturePanel.tsx'), 'utf8');

test('workflow next-step action renders in the order header action area', () => {
  assert.match(orderDetail, /ref=\{setWorkflowActionTarget\}/);
  assert.match(orderDetail, /<RepairPanel[^>]+actionPortalTarget=\{workflowActionTarget\}/);
  assert.match(orderDetail, /<ManufacturePanel[^>]+actionPortalTarget=\{workflowActionTarget\}/);

  for (const panel of [repairPanel, manufacturePanel]) {
    assert.match(panel, /createPortal\(/);
    assert.match(panel, /actionPortalTarget/);
    assert.match(panel, /Avanzar a:/);
  }

  assert.match(orderDetail, /\{!isSystemAdmin && \(\(\) => \{/);
  assert.match(orderDetail, /Avanzar a: \{nextStep\.label\}/);
});
