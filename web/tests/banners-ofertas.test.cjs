const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const webDir = path.resolve(__dirname, '..');
const appSrc = fs.readFileSync(path.join(webDir, 'src', 'App.tsx'), 'utf8');
const sidebarSrc = fs.readFileSync(path.join(webDir, 'src', 'components', 'Sidebar.tsx'), 'utf8');
const pageSrc = fs.readFileSync(path.join(webDir, 'src', 'pages', 'BannersOfertas.tsx'), 'utf8');

test('La ruta /pos/banners-ofertas está protegida para TENANT_ADMIN y SYSTEM_ADMIN', () => {
    assert.match(appSrc, /import BannersOfertas from '\.\/pages\/BannersOfertas';/);
    assert.match(
        appSrc,
        /<Route path="\/pos\/banners-ofertas" element=\{\s*<RoleRedirect allowedRoles=\{\['TENANT_ADMIN', 'SYSTEM_ADMIN'\]\} redirectTo="\/pos">\s*<BannersOfertas \/>\s*<\/RoleRedirect>\s*\} \/>/
    );
});

test('Sidebar incluye Banners y Ofertas en POS y lo oculta a roles no admin', () => {
    assert.match(sidebarSrc, /name:\s*'Banners y Ofertas'/);
    assert.match(sidebarSrc, /path:\s*'\/pos\/banners-ofertas'/);
    assert.match(sidebarSrc, /item\.path !== '\/pos\/banners-ofertas'/);
});

test('BannersOfertas incluye ofertas por categoría, cintilla, banners y códigos promo para Cared Joyería', () => {
    assert.match(pageSrc, /Portada, banners y promociones/);
    assert.match(pageSrc, /Actualización rápida de ofertas por categoría \(1 clic\)/);
    assert.match(pageSrc, /pos_storefront_config/);
    assert.match(pageSrc, /pos_storefront_banners/);
    assert.match(pageSrc, /pos_category_offer_backups/);
    assert.match(pageSrc, /Abrir Creador de Códigos Promo/);
    assert.match(pageSrc, /Cared Joyería/);
    assert.doesNotMatch(pageSrc, /Vieska/i);
});
