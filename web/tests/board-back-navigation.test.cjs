const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const webDir = path.resolve(__dirname, '..');
const ordersSrc = fs.readFileSync(path.join(webDir, 'src', 'pages', 'Orders.tsx'), 'utf8');
const headerSrc = fs.readFileSync(path.join(webDir, 'src', 'components', 'Header.tsx'), 'utf8');
const detailSrc = fs.readFileSync(path.join(webDir, 'src', 'pages', 'OrderDetail.tsx'), 'utf8');

test('OrderDetail conserva la búsqueda del tablero al volver en móvil y escritorio', () => {
    assert.match(ordersSrc, /orders_last_board_url/);
    assert.match(ordersSrc, /orders_board_state_/);
    assert.match(headerSrc, /orders_last_board_url/);
    assert.match(headerSrc, /onMouseDown=\{\(e\) => e\.preventDefault\(\)\}/);
    assert.match(headerSrc, /navigate\(`\/orders\/\$\{o\.id\}`, \{ state: \{ backTo: searchBoardUrl \} \}\)/);
    assert.match(headerSrc, /location\.pathname\.startsWith\('\/orders\/'\)/);
    assert.match(headerSrc, /title="Regresar al tablero"/);
    assert.match(detailSrc, /orders_last_board_url/);
    assert.match(detailSrc, /Volver al tablero/);
    assert.match(detailSrc, /navigate\(backToBoardUrl\)/);
});
