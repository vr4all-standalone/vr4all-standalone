const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { getCatalog } = require('../src/catalog');
const { selectRelease, buildInstallPlan } = require('../src/core');
const { inspectDevice } = require('../src/device-library');
const { verifyGameFile } = require('../src/file-verification');

const game = getCatalog().find(row => row.id === 'fighting-mania-vr');
const base = '/sdcard/Android/data/com.corriedivitt.fightingmaniavr/files/import/';
const files = { game: 'fghtmn.zip', bios: 'sys573.zip', disc: '918xxb02.chd' };
const extra = { punch: 'pnchmn2.zip', punchDisc: 'a09jaa02.chd' };
const plan = (files, reuseExistingData = false) => buildInstallPlan(game, { serial: 'Q3', apkPath: 'port.apk', files, reuseExistingData });
const copies = steps => steps.filter(s => s.args[2] === 'push').map(s => s.args.at(-1));

test('Fighting Mania uses the standalone Quest release and a flat import directory for both games', () => {
  const asset = name => ({ name, browser_download_url: 'https://github.com/CorrieDivitt/Fighting-Mania-VR/releases/download/v0.40/' + name });
  const result = selectRelease([{ tag_name: 'v0.40', published_at: '2026-12-22T20:30:10Z', assets: [
    asset('FightingManiaVR-v0.40-Windows.zip'), asset('FightingManiaVR-v0.40-Quest.apk')] }], game.source);
  assert.equal(result.assetName, 'FightingManiaVR-v0.40-Quest.apk');
  assert.equal(game.console, 'Arcade');
  assert.deepEqual(copies(plan(files)), Object.values(files).map(name => base + name));
  assert.deepEqual(copies(plan({ ...files, ...extra })), Object.values({ ...files, ...extra }).map(name => base + name));
  assert.deepEqual(copies(plan({}, true)), []);
  for (const key of Object.keys(files)) assert.throws(() => plan({ ...files, [key]: '' }), /Select/);
  for (const key of Object.keys(extra)) assert.throws(() => plan({ ...files, [key]: extra[key] }), /Punch Mania 2/);
  assert.equal(game.data.find(d => d.id === 'bios').romRequirement.chips.length, 2);
  assert.equal(game.data.find(d => d.id === 'game').romRequirement.chips[0].crc, '4bf384d9');
  assert.equal(game.data.find(d => d.id === 'punch').romRequirement.chips[0].legacyCrc, 'e1e4108f');
});

test('Fighting Mania checks CHD identity and catches a swapped Punch Mania 2 disc', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mania-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const item = game.data.find(d => d.id === 'disc');
  const file = path.join(dir, '918xxb02.chd');
  const bytes = Buffer.alloc(160);
  bytes.write('MComprHD');
  bytes.writeUInt32BE(124, 8);
  bytes.writeUInt32BE(5, 12);
  bytes.write('8ced8952fff3e70ce0621a491f0973af5a6ccd82', 84, 'hex');
  await fs.writeFile(file, bytes);
  assert.equal((await verifyGameFile(game, item, file)).level, 'disc-header');
  bytes.write('b085fbe76d5ef87578744b45b874b5f79147e586', 84, 'hex');
  await fs.writeFile(file, bytes);
  await assert.rejects(verifyGameFile(game, item, file), /918xxb02/);
  bytes.fill(55, 84, 104);
  await fs.writeFile(file, bytes);
  assert.equal((await verifyGameFile(game, item, file)).level, 'format');
});

test('Fighting Mania checks all three raw inputs or the creator’s successful import status', async () => {
  let names = ['sys573.zip'];
  let status = '';
  const adb = { async run(args) {
    if (args.includes('packages')) return 'package:com.corriedivitt.fightingmaniavr';
    if (args.includes('dumpsys')) return 'versionName=0.40';
    if (args.includes('ls') && args.at(-1) === base.slice(0, -1)) return names.join('\n');
    if (args.includes('cat') && args.at(-1) === base + 'STATUS.txt') return status;
    return '';
  } };
  const ready = async () => (await inspectDevice(adb, 'Q3S', [game]))[game.id].dataReady;
  assert.equal(await ready(), false);
  names = Object.values(files);
  assert.equal(await ready(), true);
  names.push('STATUS.txt');
  status = '1 Fighting Mania file(s) still missing: it cannot start.';
  assert.equal(await ready(), false);
  names = ['STATUS.txt'];
  status = 'All Fighting Mania files are in place.\n9 Punch Mania 2 file(s) still missing.';
  assert.equal(await ready(), true);
});
