const test = require('node:test');
const assert = require('node:assert/strict');
const { getCatalog } = require('../src/catalog');
const { buildCatalog } = require('../quest/catalog');

test('headset keeps initial install and update eligibility separate, including alternate ports', () => {
  const cards = buildCatalog(getCatalog());
  assert.equal(cards.length, 230);
  assert.equal(cards.filter(c => c.updates.length).length, 185);
  assert.equal(cards.filter(c => c.tool && c.updates.length).length, 7);
  assert.equal(cards.flatMap(c => c.updates).filter(u => !u.companion).length, 197);
  assert.equal(cards.flatMap(c => c.updates).filter(u => u.companion).length, 3);
  const byId = id => cards.find(c => c.id === id);
  assert.equal(byId('nfs5-vr').updates[0].pkg, 'io.github.nfs5vr');
  assert.equal(byId('nfs5-vr').install, undefined);
  for (const [id, pkg] of [['stunt-race-fx-vr', 'io.github.sito.stuntracefxvr'], ['nms-standalone-vr', 'io.github.obeypalantir.nmsvr']]) {
    assert.deepEqual(byId(id).pc, [pkg]);
    assert.deepEqual(byId(id).updates, []);
    assert.equal(byId(id).install, undefined);
  }
  assert.deepEqual(byId('l4d2-vr-standalone').pc, ['com.l4d2vrport.left4dead2vr']);
  assert.deepEqual(byId('l4d2-vr-standalone').updates, []);
  assert.equal(byId('l4d2-vr-standalone').install, undefined);
  assert.equal(byId('midnight-club-3-remix-vr').install, undefined);
  const mc3 = byId('midnight-club-3-remix-vr').updates[0];
  assert.equal(mc3.pkg, 'com.mcder.HaveliSkywalker');
  assert.equal(mc3.gameLibrary, '110c8bc5b2f577b1');
  assert.equal(mc3.code, 10206999);
  assert.match(mc3.url, /v1\.2\.6\/MC3-Quest\.apk$/);
  assert.match(' v1.2.6', new RegExp(mc3.release));
  assert.doesNotMatch(' updates-1.2.6', new RegExp(mc3.release));
  assert.equal(byId('fighting-mania-vr').install, undefined);
  assert.equal(byId('fighting-mania-vr').updates[0].pkg, 'com.corriedivitt.fightingmaniavr');
  assert.equal(byId('fighting-mania-vr').updates[0].code, 40);
  assert.equal(byId('f3quest').install, undefined);
  assert.equal(byId('f3quest').updates[0].pkg, 'io.f3quest');
  assert.match(byId('f3quest').updates[0].url, /Trastorillo\/F3Quest\/releases\/download\/v0.5\/F3quest\.apk$/);
  assert.deepEqual(byId('dead-space-vr').pc, ['com.ds1vr.xr']);
  assert.equal(byId('dead-space-vr').install, undefined);
  assert.equal(byId('tasm2-quest-vr').install, 'tasm2-quest-vr');
  assert.match(byId('tasm2-quest-vr').updates[0].url, /TASM2QuestVR-[0-9.]+\.apk$/);
  assert.equal(byId('slime-rancher-vr').install, undefined);
  assert.equal(byId('slime-rancher-vr').updates[0].pkg, 'local.rancho.quest3');
  assert.deepEqual(byId('screamer2-vr').pc, ['io.github.sito.openscreamerquest']);
  assert.equal(byId('screamer2-vr').install, undefined);
  assert.equal(byId('deus-ex-quest-vr'), undefined);
  assert.deepEqual(byId('alien-isolation-vr').pc, ['it.ampgames.aivr']);
  assert.equal(byId('alien-isolation-vr').install, undefined);
  assert.deepEqual(byId('alien-isolation-vr').updates, []);
  for (const id of ['bugdom-vr', 'bugdom2-vr', 'openarena-vr', 'scp-containment-breach-vr']) assert.ok(byId(id).install, id);
  for (const id of ['0ad-vr','animal-crossing-vr','black-vr','jkxr','jak-and-daxter-vr']) {
    assert.equal(byId(id).install, undefined, id);
    assert.ok(byId(id).updates.length, id);
  }
  for (const id of ['project-honeydew','18-wheeler-vr','questgp','lsd-vr-beta','rage-racer-vr','iron-lung-vr']) {
    assert.equal(byId(id).updates.length, 0, id);
    assert.equal(byId(id).install, undefined);
  }
  assert.equal(byId('quake3quest').updates[0].pkg, 'com.drbeef.ioq3quest');
  for (const c of cards) {
    if (c.install) assert.ok(c.updates.some(x => x.id === c.install && !x.companion));
    for (const x of c.updates) {
      assert.match(x.pkg, /^[a-zA-Z_]\w*(?:\.[a-zA-Z_]\w*)+$/);
      assert.match(x.url, /^https:\/\/(github\.com|gitlab\.com|projecthoneydew\.com)\//);
      assert.match(x.sha, /^[0-9a-f]{64}$/);
      assert.ok(x.bytes > 0);
    }
  }
});

test('new or unverified sources never inherit an automatic route', () => {
  const [card] = buildCatalog([{ id: 'new', title: 'Unknown', source: {repo:'new/mod'}, data: [] }]);
  assert.deepEqual(card.updates, []);
  assert.equal(card.install, undefined);
});
