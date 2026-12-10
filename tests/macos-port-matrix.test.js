const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { getCatalog } = require('../src/catalog');

test('macOS port matrix covers every catalog entry exactly once at the baseline revision', () => {
  const content = fs.readFileSync(path.join(__dirname, '..', 'docs', 'macos-port-matrix.md'), 'utf8');
  assert.match(content, /53d8baeddd736d3ac4e8ca5ca1c65cbac6cbc53e/);
  const ids = [...content.matchAll(/^\| `([^`]+)` \|/gm)].map((match) => match[1]);
  const expected = getCatalog().map((game) => game.id);
  assert.equal(new Set(ids).size, ids.length, 'duplicate matrix ID');
  assert.deepEqual(ids.sort(), expected.sort());
  assert.equal(ids.length, 208);
});
