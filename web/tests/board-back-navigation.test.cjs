const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const webDir = path.resolve(__dirname, '..');
const ordersSrc = fs.readFileSync(path.join(webDir, 'src', 'pages', 'Orders.tsx'), 'utf8');
const headerSrc = fs.readFileSync(path.join(webDir, 'src', 'components', 'Header.tsx'), 'utf8');
const detailSrc = fs.readFileSync(path.join(webDir, 'src', 'pages', 'OrderDetail.tsx'), 'utf8');

test('OrderDetail conserva los filtros y búsqueda actual del tablero al volver', () => {
    assert.match(ordersSrc, /orders_last_board_url/);
    assert.match(ordersSrc, /orders_board_state_/);
    assert.match(ordersSrc, /activeFilter,\s*trafficLightFilter/);
    assert.match(ordersSrc, /nextParams\.set\('filter', activeFilter\)/);
    assert.match(ordersSrc, /nextParams\.set\('q', searchQuery\)/);
    assert.match(ordersSrc, /navigate\(nextUrl, \{ replace: true \}\)/);
    assert.match(headerSrc, /onMouseDown=\{\(e\) => e\.preventDefault\(\)\}/);
    assert.match(headerSrc, /location\.pathname\.startsWith\('\/orders\/'\)/);
    assert.match(headerSrc, /title="Regresar al tablero"/);
    assert.match(detailSrc, /orders_last_board_url/);
    assert.match(detailSrc, /Volver al tablero/);
    assert.match(detailSrc, /navigate\(backToBoardUrl\)/);
});
