const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const webDir = path.resolve(__dirname, '..');
const appSrc = fs.readFileSync(path.join(webDir, 'src', 'App.tsx'), 'utf8');
const sidebarSrc = fs.readFileSync(path.join(webDir, 'src', 'components', 'Sidebar.tsx'), 'utf8');
const pageSrc = fs.readFileSync(path.join(webDir, 'src', 'pages', 'ReadyWithoutMessageReport.tsx'), 'utf8');
const apiCtrlSrc = fs.readFileSync(path.join(webDir, '..', 'api', 'src', 'orders', 'orders.controller.ts'), 'utf8');
const apiSvcSrc = fs.readFileSync(path.join(webDir, '..', 'api', 'src', 'orders', 'orders.service.ts'), 'utf8');
const waModalSrc = fs.readFileSync(path.join(webDir, 'src', 'components', 'orders', 'ClientWhatsAppModal.tsx'), 'utf8');

test('Reporte de órdenes terminadas sin mensaje está protegido y enlazado en web y api', () => {
    assert.match(appSrc, /import ReadyWithoutMessageReport from '\.\/pages\/ReadyWithoutMessageReport';/);
    assert.match(
        appSrc,
        /<Route path="\/reports\/ready-without-message" element=\{\s*<RoleRedirect allowedRoles=\{\['TENANT_ADMIN', 'SYSTEM_ADMIN'\]\} redirectTo="\/orders">\s*<ReadyWithoutMessageReport \/>\s*<\/RoleRedirect>\s*\} \/>/
    );
    assert.match(sidebarSrc, /path:\s*'\/reports\/ready-without-message'/);
    assert.match(sidebarSrc, /item\.path !== '\/reports\/ready-without-message'/);
    assert.match(pageSrc, /\/kanban\/reports\/ready-without-message/);
    assert.match(pageSrc, /resend-ready-whatsapp/);
    assert.match(waModalSrc, /Reenviar mensaje de alta de la orden/);
    assert.match(waModalSrc, /Reenviar mensaje de orden terminada/);
    assert.match(waModalSrc, /OrdersService\.resendReadyWhatsApp\(orderId\)/);
    assert.match(apiCtrlSrc, /@Get\('reports\/ready-without-message'\)/);
    assert.match(apiCtrlSrc, /@Post\('orders\/:id\/resend-ready-whatsapp'\)/);
    assert.match(apiSvcSrc, /readyMessageSentAt/);
    assert.doesNotMatch(apiSvcSrc, /readyStatuses[\s\S]*?'TERMINADO'/);
});
