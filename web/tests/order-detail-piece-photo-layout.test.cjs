const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const source = fs.readFileSync(path.resolve(__dirname, '../src/pages/OrderDetail.tsx'), 'utf8');

test('piece photos are rendered once at the end of the pieces section without duplicating across items or envelope', () => {
  const piecesSection = source.slice(
    source.indexOf('const orderItems ='),
    source.indexOf('{/* Gold Left Section */}'),
  );
  const itemsEndPosition = piecesSection.indexOf('orderItems.map(');
  const photosPosition = piecesSection.indexOf('{piecePhotos.length > 0 && (');

  assert.ok(itemsEndPosition >= 0);
  assert.ok(photosPosition > itemsEndPosition);
  assert.match(piecesSection, /alt=\{`Fotograf[^`]+pieza \$\{photoIdx \+ 1\}`\}/);
  assert.match(piecesSection, /max-h-\[420px\] object-contain/);
  assert.doesNotMatch(piecesSection, />Ver Foto</);

  const envelopeSection = source.slice(
    source.indexOf('const piecePhotoSet = new Set'),
    source.indexOf('const allImages: string[] ='),
  );
  assert.match(envelopeSection, /order\.imageUrl/);
});
