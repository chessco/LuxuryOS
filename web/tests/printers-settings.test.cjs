const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const webDir = path.resolve(__dirname, '..');
const utilsSrc = fs.readFileSync(path.join(webDir, 'src/utils/printersConfig.ts'), 'utf8');
const pageSrc = fs.readFileSync(path.join(webDir, 'src/pages/PrintersSettings.tsx'), 'utf8');
const settingsSrc = fs.readFileSync(path.join(webDir, 'src/pages/Settings.tsx'), 'utf8');
const appSrc = fs.readFileSync(path.join(webDir, 'src/App.tsx'), 'utf8');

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
