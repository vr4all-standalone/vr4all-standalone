const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { getCatalog } = require('../src/catalog');
const { selectRelease, buildInstallPlan } = require('../src/core');
const { verifyGameFile } = require('../src/file-verification');
const { prepareReleaseApk } = require('../src/release-apk');
const { inspectDevice } = require('../src/device-library');
const { buildCatalog } = require('../quest/catalog');
const gta = require('../src/gta4');

const game = getCatalog().find(g => g.id === 'gta4-quest');
const update = 'TU_1A581VI_000000K000000.0000000000205';
const base = '/sdcard/Android/data/io.github.gta4.quest/files/install/';
const inputs = { update, disc: 'my disc.iso' };
const noSleep = async () => {};

test('GTA IV resolves the original verified VR Mods archive on both platforms', async () => {
  const [card] = buildCatalog([game]);
  const [asset] = card.updates;
  assert.equal(card.install, undefined);
  assert.equal(asset.pkg, 'io.github.gta4.quest');
  assert.match('gta4-quest-0.1.1.apk', new RegExp(asset.zip));
  assert.equal(asset.apkBytes, 48221136);
  assert.notEqual(asset.sha, asset.apkSha);
  const result = selectRelease([{ tag_name: asset.tag, assets: [
    { name: 'unrelated.apk', browser_download_url: asset.url },
    { name: asset.url.split('/').pop(), browser_download_url: asset.url, digest: 'sha256:' + asset.sha },
  ] }], game.source);
  const api = { downloadPackage: async r => {
    assert.equal(r.assetName, result.assetName + '.zip');
    assert.equal(r.downloadUrl, asset.url);
    assert.equal(r.digest, result.digest);
    return 'package.zip';
  } };
  const apk = await prepareReleaseApk(game, api, result, undefined, async (item, archive) => {
    assert.deepEqual(item.extensions, ['.apk']);
    assert.equal(archive, 'package.zip');
    return { path: 'test.apk', directory: 'work' };
  });
  assert.equal(apk.path, 'test.apk');
  for (const change of [{digest:null}, {downloadUrl:asset.url.replace('gta4-quest/', 'other/')}])
    await assert.rejects(prepareReleaseApk(game, api, {...result, ...change}), /verified GTA IV/);
});

test('GTA IV needs both exact inputs, verifies their content and pushes the small file first', async t => {
  const plan = files => buildInstallPlan(game, { serial: 'TEST', apkPath: 'game.apk', files });
  assert.deepEqual(plan(inputs).filter(s => s.args[2] === 'push').map(s => s.args.at(-1)), [base + update, base + 'disc.iso']);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4-gta4-'));
  t.after(() => fs.rm(dir, { recursive:true, force:true }));
  for (const item of game.data) {
    assert.throws(() => plan({...inputs, [item.id]:''}), /Select/);
    assert.match(item.sha256, /^[0-9a-f]{64}$/);
    const file = path.join(dir, inputs[item.id]);
    await fs.writeFile(file, '123');
    await assert.rejects(verifyGameFile(game, item, file), /bytes/);
    await assert.rejects(verifyGameFile(game, {...item, bytes:3}, file), /SHA-256 mismatch/);
    const sha256 = crypto.createHash('sha256').update('123').digest('hex');
    assert.equal((await verifyGameFile(game, {...item, bytes:3, sha256}, file)).level, 'hash');
  }
});

test('GTA IV restricts hardware, checks available space and rejects a modified helper before transfer', async () => {
  for (const model of ['Quest 3','Quest_3S']) await gta.checkModel({run:async () => model}, 'TEST');
  await assert.rejects(gta.checkModel({run:async () => 'Quest 2'}, 'TEST'), /3S/);
  const storage = free => ({run:async a => a.includes('df') ? '/dev/fake 25000000 1000 ' + free + ' 2% /data' : '0'});
  await assert.rejects(gta.checkSpace(storage(10000000),'TEST',game.data), /17 GB/);
  await gta.checkSpace(storage(18000000),'TEST',game.data);
  await assert.rejects(gta.startBoost({run:async()=>assert.fail('No device change')}, 'TEST', async () => new Response('wrong')), /SHA-256/);
});

test('GTA IV waits for the launcher and checks extracted data instead of temporary disc files', async () => {
  const logs = [], commands = [];
  let state = 'missing';
  let statuses = ['Reading data\nWAITING', 'Reading data\nWAITING', 'FINISHED'];
  const adb = { run: async args => {
    assert.equal(args[1], 'TEST');
    const cmd = args.at(-1);
    commands.push(cmd);
    if (args.includes('packages')) return 'package:io.github.gta4.quest';
    if (cmd.includes('default.xex') && cmd.includes('/game/update')) return state;
    if (cmd.includes('WAITING')) return statuses.shift() || 'FINISHED';
    return '';
  } };
  const ready = async () => (await inspectDevice(adb,'TEST',[game]))[game.id].dataReady;
  assert.equal(await ready(), false);
  await gta.prepareImport(adb, 'TEST');
  assert.match(commands.at(-1), /chmod 2777 .*install/);
  state = 'ready';
  await gta.unpack(adb,'TEST', game.data, line=>logs.push(line), noSleep);
  assert.equal(logs.filter(l=>l==='Reading data').length, 1);
  assert.equal(await ready(), true);
  assert.ok(commands.find(c=>c.includes('echo 1 >') && c.includes('from-pc')));
  assert.ok(commands.includes('am start -n io.github.gta4.quest/.LauncherActivity'));
  state = 'missing';
  await assert.rejects(gta.unpack(adb,'TEST',game.data,()=>{},noSleep), /stopped before/);
  statuses = ['FAILED Bad disc\nWAITING'];
  await assert.rejects(gta.unpack(adb,'TEST',game.data,()=>{},noSleep), /Bad disc/);
});
