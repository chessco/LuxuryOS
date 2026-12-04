const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const source = fs.readFileSync(path.resolve(__dirname, '../src/pages/OrderDetail.tsx'), 'utf8');

test('piece photo is rendered below its specifications and work details', () => {
  const pieceCard = source.slice(
    source.indexOf('const piecePhoto ='),
    source.indexOf('{/* Gold Left Section */}'),
  );
  const specsPosition = pieceCard.indexOf('Horizontal Specs Badges');
  const workPosition = pieceCard.indexOf('Description / Work / Diagnosis');
  const photoPosition = pieceCard.indexOf('{piecePhoto && (');

  assert.ok(specsPosition >= 0);
  assert.ok(workPosition > specsPosition);
  assert.ok(photoPosition > workPosition);
  assert.match(pieceCard, /alt=\{`Fotograf[^`]+pieza \$\{idx \+ 1\}`\}/);
  assert.match(pieceCard, /max-h-\[420px\] object-contain/);
  assert.doesNotMatch(pieceCard, />Ver Foto</);
});
