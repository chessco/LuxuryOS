const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const webDir = path.resolve(__dirname, '..');
const utilsSrc = fs.readFileSync(path.join(webDir, 'src/utils/printersConfig.ts'), 'utf8');
const pageSrc = fs.readFileSync(path.join(webDir, 'src/pages/PrintersSettings.tsx'), 'utf8');
const settingsSrc = fs.readFileSync(path.join(webDir, 'src/pages/Settings.tsx'), 'utf8');
const appSrc = fs.readFileSync(path.join(webDir, 'src/App.tsx'), 'utf8');
const labelModalSrc = fs.readFileSync(path.join(webDir, 'src/components/orders/LabelPrintModal.tsx'), 'utf8');
const ordersSrc = fs.readFileSync(path.join(webDir, 'src/pages/Orders.tsx'), 'utf8');
const orderDetailSrc = fs.readFileSync(path.join(webDir, 'src/pages/OrderDetail.tsx'), 'utf8');

test('PrintersSettings defaults to wireless AirPrint without breaking LabelPrintModal', () => {
    assert.match(utilsSrc, /PRINTERS_CONFIG_SETTING_KEY = 'printers_config'/);
    assert.match(utilsSrc, /connectionType:\s*'AIRPRINT'/);
    assert.match(utilsSrc, /paperSize:\s*'62mm'/);
    assert.match(pageSrc, /Impresoras configuradas/);
    assert.match(pageSrc, /Impresora por estación/);
    assert.match(pageSrc, /AirPrint \/ Sistema/);
    assert.match(pageSrc, /Red \(IP\/TCP/);
    assert.match(settingsSrc, /path:\s*'\/settings\/printers'/);
    assert.match(appSrc, /path="\/settings\/printers"/);
});

test('LabelPrintModal remains isolated from printersConfig and preserves iPad, iPhone, and Chrome/Windows flows', () => {
    assert.ok(!labelModalSrc.includes('printersConfig'), 'LabelPrintModal must not depend on printersConfig');
    assert.ok(!labelModalSrc.includes('IP_TCP'), 'LabelPrintModal must not alter print flow for IP_TCP');

    // AirPrint 62mm PDF (html2canvas + jsPDF)
    assert.match(labelModalSrc, /import\('html2canvas'\)/);
    assert.match(labelModalSrc, /import\('jspdf'\)/);
    assert.match(labelModalSrc, /format:\s*\[62,\s*pageHeightMm\]/);

    // iPad flow (window.open from user gesture, no auto-print in useEffect)
    assert.match(labelModalSrc, /window\.open\(/);
    assert.match(labelModalSrc, /if \(!isOpen \|\| !order \|\| isAppleMobileDevice\(\)\) return;/);

    // iPhone flow (buildIphonePdfFile + navigator.share with files)
    assert.match(labelModalSrc, /isIphoneDevice/);
    assert.match(labelModalSrc, /buildIphonePdfFile/);
    assert.match(labelModalSrc, /navigator\s*\.share\(\{\s*files:\s*\[pdfFile\]/);

    // Chrome / Windows iframe flow and Apple routing guard
    assert.match(labelModalSrc, /createElement\('iframe'\)/);
    assert.match(labelModalSrc, /if \(isIphoneDevice\(\)\)/);
    assert.match(labelModalSrc, /shareOrDownloadIphonePdf\(/);
    assert.ok(!labelModalSrc.includes('window.location.assign'), 'Must not use window.location.assign');
});

test('Orders and OrderDetail continue mounting LabelPrintModal without changes', () => {
    assert.match(ordersSrc, /import\s+\{\s*LabelPrintModal\s*\}\s+from\s+'\.\.\/components\/orders\/LabelPrintModal'/);
    assert.match(ordersSrc, /<LabelPrintModal\b/);
    assert.match(orderDetailSrc, /import\s+\{\s*LabelPrintModal\s*\}\s+from\s+'\.\.\/components\/orders\/LabelPrintModal'/);
    assert.match(orderDetailSrc, /<LabelPrintModal\b/);
});
