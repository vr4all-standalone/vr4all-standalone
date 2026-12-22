const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { getCatalog } = require('../src/catalog');
const { buildInstallPlan, selectRelease } = require('../src/core');
const { inspectDevice, packages } = require('../src/device-library');
const { slimeRancherDataRoot } = require('../src/slime-rancher-data');
const { creatorRelease, openCreatorAsset } = require('../src/creator-downloads');
const games = getCatalog();
const game = id => games.find(g => g.id === id);
const base = { serial: 'Q3', apkPath: 'game.apk' };

test('TASM2 selects the complete release even when the smaller update is first', () => {
  const g = game('tasm2-quest-vr');
  const asset = name => ({ name, browser_download_url: 'https://github.com/' + g.source.repo + '/releases/download/v1.0.0/' + name });
  const assets = [asset('TASM2QuestVR-1.0.0-update.apk')];
  assert.equal(selectRelease([{ assets }], g.source), null);
  assets.push(asset('TASM2QuestVR-1.0.0.apk'));
  assert.equal(selectRelease([{ assets }], g.source).assetName, assets[1].name);
  assert.deepEqual(buildInstallPlan(g, base).map(s => s.args), [['-s', 'Q3', 'install', '-r', 'game.apk']]);
});

test('Screamer resolves only the expected free itch upload and never follows alternate targets', async () => {
  const r = creatorRelease('screamer2-vr');
  const origin = 'https://itchio-mirror.' + 'a'.repeat(32) + '.r2.cloudflarestorage.com';
  const mirror = origin + '/upload2/game/5658897/21598399';
  const open = (url, size = r.size) => openCreatorAsset(r, async (request, options) => {
    assert.equal(options.redirect, 'error');
    if (request === r.downloadUrl) {
      assert.equal(options.method, 'POST');
      assert.equal(options.headers.Referer, r.url);
      return Response.json({ url });
    }
    assert.equal(String(request), mirror);
    return new Response(null, { headers: { 'content-length': String(size) } });
  });
  assert.equal((await open(mirror)).status, 200);
  for (const bad of [mirror + '7', mirror.replace('https:', 'http:'), mirror.replace(origin, origin + '.example.org')]) {
    await assert.rejects(open(bad), /unavailable/);
  }
  await assert.rejects(open(mirror, 10), /Unexpected/);
});

test('Screamer transfers only game folders with the expected case and preserves optional Rally and music', () => {
  const g = game('screamer2-vr');
  const files = { game: 's2', rally: 'rally' };
  const directoryEntries = { game: ['data', 'GFX', 'ANIMS', 'music', 'Game.exe', 'saves'], rally: ['DATA', 'GFX', 'music'] };
  const pushes = buildInstallPlan(g, { ...base, files, directoryEntries }).filter(s => s.args[2] === 'push');
  assert.deepEqual(pushes.map(s => s.label), ['Copy game/data', 'Copy game/GFX', 'Copy game/ANIMS', 'Copy game/music', 'Copy rally/DATA', 'Copy rally/GFX']);
  assert.equal(pushes[0].args.at(-1), '/sdcard/S2VR/screamer2/DATA/');
  assert.equal(pushes.at(-1).args.at(-1), '/sdcard/S2VR/rally/');
  assert.throws(() => buildInstallPlan(g, { ...base, files: { rally: 'rally' }, directoryEntries }), /Screamer 2/);
  assert.equal(buildInstallPlan(g, { ...base, reuseExistingData: true }).length, 1);
});

test('Slime Rancher recognizes both data layouts and rejects unrelated games and truncated assets', async t => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'slime-rancher-test-'));
  t.after(() => fs.rm(temp, { recursive: true, force: true }));
  const dir = path.join(temp, 'SlimeRancher_Data');
  const write = (name, contents) => fs.writeFile(path.join(dir, name), contents);
  await fs.mkdir(path.join(dir, 'Managed'), { recursive: true });
  const asset = Buffer.alloc(96);
  asset.writeUInt32BE(22, 8);
  asset.writeBigUInt64BE(96n, 24);
  asset.write('Monomi Park Slime Rancher', 48);
  for (const name of ['mainData', 'level0', 'resources.assets', 'sharedassets0.assets']) await write(name, asset);
  await write('Managed/Assembly-CSharp.dll', 'MZ WeaponVacuum SlimeEat'.padEnd(512));
  assert.equal(await slimeRancherDataRoot(temp), dir);
  await write('app.info', 'Monomi Park\nSlime Rancher 2');
  await assert.rejects(slimeRancherDataRoot(dir), /first Slime Rancher/);
  await write('app.info', 'Monomi Park\nSlime Rancher');
  await fs.unlink(path.join(dir, 'Managed/Assembly-CSharp.dll'));
  await assert.rejects(slimeRancherDataRoot(dir), /Assembly-CSharp/);
  await fs.mkdir(path.join(dir, 'il2cpp_data/Metadata'), { recursive: true });
  await write('il2cpp_data/Metadata/global-metadata.dat', Buffer.from('af1bb1fa00000000', 'hex'));
  assert.equal(await slimeRancherDataRoot(dir), dir);
  await write('level0', asset.subarray(0, 64));
  await assert.rejects(slimeRancherDataRoot(dir), /level0/);
});

test('on-headset scan distinguishes installed APKs from incomplete Slime Rancher and Screamer data', async () => {
  const titles = ['slime-rancher-vr', 'screamer2-vr', 'tasm2-quest-vr'].map(game);
  const [slime, screamer, spider] = titles;
  const dirs = new Map();
  const adb = { async run(args) {
    if (args[3] === 'pm') return titles.map(g => 'package:' + packages[g.id]).join('\n');
    return dirs.get(args.at(-1)) || '';
  } };
  const scan = () => inspectDevice(adb, 'Q3', titles);
  const partial = await scan();
  assert.equal(partial[slime.id].dataReady, false);
  assert.equal(partial[screamer.id].dataReady, false);
  assert.equal(partial[spider.id].dataReady, true);
  const root = slime.data[0].destination;
  dirs.set(root, [...slime.data[0].requiredEntries, 'globalgamemanagers', 'Managed'].join('\n'));
  dirs.set(root + 'Managed', 'Assembly-CSharp.dll');
  for (const name of ['DATA', 'GFX', 'ANIMS']) dirs.set(screamer.data[0].destination + name, 'test');
  const ready = await scan();
  assert.equal(ready[slime.id].dataReady, true);
  assert.equal(ready[screamer.id].dataReady, true);
});
