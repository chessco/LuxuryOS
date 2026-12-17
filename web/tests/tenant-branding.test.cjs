const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const rootDir = path.resolve(__dirname, '../..');
const contextSrc = fs.readFileSync(path.join(rootDir, 'web/src/context/TenantBrandingContext.tsx'), 'utf8');
const appSrc = fs.readFileSync(path.join(rootDir, 'web/src/App.tsx'), 'utf8');
const loginSrc = fs.readFileSync(path.join(rootDir, 'web/src/pages/Login.tsx'), 'utf8');
const headerSrc = fs.readFileSync(path.join(rootDir, 'web/src/components/Header.tsx'), 'utf8');
const sidebarSrc = fs.readFileSync(path.join(rootDir, 'web/src/components/Sidebar.tsx'), 'utf8');
const composeSrc = fs.readFileSync(path.join(rootDir, 'docker-compose.prod.yml'), 'utf8');
const deploySrc = fs.readFileSync(path.join(rootDir, '.github/workflows/deploy-production.yml'), 'utf8');

test('TenantBrandingContext fetches /auth/tenant-branding and supports Fabiola, 40 Aniversario, and Cared', () => {
    assert.match(contextSrc, /\/auth\/tenant-branding/);
    assert.match(contextSrc, /\/auth\/switch-tenant/);
    assert.match(contextSrc, /tenant_manual_override/);
    assert.match(contextSrc, /fabiola\.pitayacode\.io/);
    assert.match(contextSrc, /40aniversario\.pitayacode\.io/);
    assert.match(appSrc, /TenantBrandingProvider/);
    assert.match(loginSrc, /useTenantBranding/);
    assert.match(headerSrc, /useTenantBranding/);
    assert.match(sidebarSrc, /useTenantBranding/);
    assert.ok(!loginSrc.includes('src="/cared-logo.png"'), 'Login must use dynamic branding.logoUrl instead of hardcoded cared-logo.png');
    assert.ok(!headerSrc.includes('src="/cared-logo.png"'), 'Header must use dynamic branding.logoUrl instead of hardcoded cared-logo.png');
    assert.ok(!sidebarSrc.includes('src="/cared-logo.png"'), 'Sidebar must use dynamic branding.logoUrl instead of hardcoded cared-logo.png');
});

test('Hetzner multi-tenant web deployment is configured without removing Hostinger deploy', () => {
    assert.ok(fs.existsSync(path.join(rootDir, 'web/Dockerfile')));
    assert.ok(fs.existsSync(path.join(rootDir, 'web/nginx.conf')));
    assert.match(composeSrc, /web-hetzner:/);
    assert.match(composeSrc, /luxury-web-hetzner-prod/);
    assert.match(deploySrc, /deploy-web-hostinger\.yml/);
    assert.match(deploySrc, /deploy-web-hetzner\.yml/);
});

test('Estilo Fabiola theme uses light default, #FEB505 yellow selection with black text, and Aileron font', () => {
    const cssSrc = fs.readFileSync(path.join(rootDir, 'web/src/index.css'), 'utf8');
    const themeCtxSrc = fs.readFileSync(path.join(rootDir, 'web/src/context/ThemeContext.tsx'), 'utf8');
    const settingsSrc = fs.readFileSync(path.join(rootDir, 'web/src/pages/Settings.tsx'), 'utf8');
    const htmlSrc = fs.readFileSync(path.join(rootDir, 'web/index.html'), 'utf8');

    assert.match(htmlSrc, /fonts\.cdnfonts\.com\/css\/aileron/);
    assert.match(cssSrc, /\.theme-fabiola\b/);
    assert.match(cssSrc, /font-family:\s*'Aileron'/);
    assert.match(themeCtxSrc, /fabiola\.pitayacode\.io/);
    assert.match(themeCtxSrc, /'fabiola'/);
    assert.match(settingsSrc, /Estilo Fabiola/);
    assert.match(settingsSrc, /#FEB505/);
});

test('PublicOrderTrack applies Fabiola tracking look and feel exclusively for Fabiola tenant', () => {
    const trackSrc = fs.readFileSync(path.join(rootDir, 'web/src/pages/PublicOrderTrack.tsx'), 'utf8');
    assert.ok(fs.existsSync(path.join(rootDir, 'web/public/fabiola-track-bg.jpg')));
    assert.ok(fs.existsSync(path.join(rootDir, 'web/public/fabiola-icon.png')));
    assert.ok(fs.existsSync(path.join(rootDir, 'web/public/fabiola-wordmark.png')));
    assert.match(trackSrc, /branding\.slug === 'fabiola'/);
    assert.match(trackSrc, /#FEB505/);
    assert.match(trackSrc, /#FFF9ED/);
    assert.match(trackSrc, /theme-cared dark/);
});

test('Cared primary navigation tab and new-order CTA use black styling on cared.pitayacode.io and luxuryos.pitayacode.io', () => {
    const quickNavSrc = fs.readFileSync(path.join(rootDir, 'web/src/components/QuickNavBar.tsx'), 'utf8');
    const ordersSrc = fs.readFileSync(path.join(rootDir, 'web/src/pages/Orders.tsx'), 'utf8');

    assert.match(contextSrc, /export function isCaredBranding/);
    assert.match(contextSrc, /cared\.pitayacode\.io/);
    assert.match(contextSrc, /luxuryos\.pitayacode\.io/);

    assert.match(quickNavSrc, /isCaredBranding/);
    assert.match(quickNavSrc, /bg-black text-white/);
    assert.match(quickNavSrc, /bg-\[#FEB505\] text-black/);

    assert.match(ordersSrc, /isCaredBranding/);
    assert.match(ordersSrc, /bg-black text-white/);
    assert.match(ordersSrc, /bg-\[#FEB505\] text-black/);
});
