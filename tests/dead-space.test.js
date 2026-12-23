const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { getCatalog } = require('../src/catalog');
const { inspectDevice } = require('../src/device-library');
const { checkDeadSpace, transferDeadSpace } = require('../src/dead-space');
const { selectRelease } = require('../src/core');
const game = getCatalog().find(g => g.id === 'dead-space-vr');
const item = game.data[0];
const files = '/sdcard/Android/data/com.ds1vr.xr/files';

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dead-space-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, 'shadercache'));
  await fs.writeFile(path.join(root, 'shadercache', 'first.bin'), 'abc');
  await fs.writeFile(path.join(root, 'engine.env'), 'DS1_WINE_PREFIX=' + files + '/prefix\n');
  for (const name of ['settings.txt','quest-caps.json','ds1_vr_settings.ini','source_mode']) await fs.writeFile(path.join(root, name), 'abc');
  return root;
}

test('Dead Space selects the complete 2008 release and requires 19 data folders only', () => {
  const assets = ['DeadSpaceVR.apk','DeadSpaceVR-0.1.4.zip'].map(name => ({ name, browser_download_url: 'https://github.com/' + game.source.repo + '/releases/download/v0.1.4/' + name }));
  assert.equal(selectRelease([{ assets }], game.source).assetName, assets[1].name);
  assert.equal(item.copyEntries.length, 19);
  assert.equal(item.copyEntries.filter(name => /^ch\d\d_/.test(name)).length, 12);
  assert.deepEqual(item.copyEntries, item.requiredDirectories);
  for (const n of ['scripts', 'movies', 'Dead Space.exe']) assert.ok(!item.copyEntries.includes(n));
});

test('Dead Space stops on custom prefixes or missing data before an APK-only update', async t => {
  const bundle = await fixture(t);
  const adb = { run: async () => 'DS1_WINE_PREFIX=/sdcard/custom' };
  await assert.rejects(checkDeadSpace(adb, 'Q3', bundle, null, item), /preserve your saves/);
  adb.run = async () => '';
  await assert.rejects(checkDeadSpace(adb, 'Q3', bundle, null, item), /Re-select/);
});

test('Dead Space update keeps personal settings and refreshes shaders before the final marker', async t => {
  const bundle = await fixture(t);
  const sent = [];
  const adb = { async run(args) {
    assert.deepEqual(args.slice(0, 2), ['-s','Q3']);
    if (args[2] === 'push') {
      sent.push(path.basename(args.at(-2)));
      return '';
    }
    if (args[3] === 'find') return '3 ' + files + '/shadercache/first.bin';
    if (args[3] === 'stat') return String((await fs.stat(path.join(bundle, path.posix.basename(args.at(-1).replaceAll("'", ''))))).size);
    if (args[3].startsWith('if [ ')) return 'yes';
    return '';
  } };
  await transferDeadSpace(adb, 'Q3', bundle, null, item, () => {});
  assert.deepEqual(sent, ['shadercache', 'quest-caps.json', 'engine.env', 'source_mode']);
});

test('Dead Space scan requires the startup files, shaders and all chapters', async () => {
  const adb = { async run(args) {
    if (args[3] === 'pm') return 'package:com.ds1vr.xr';
    if (args.at(-1) === files) return 'shadercache\nquest-caps.json\nengine.env\nsource_mode';
    if (args.at(-1) === item.destination) return chapters.join('\n');
    return '';
  } };
  const chapters = item.copyEntries.slice(0,-1);
  const ready = async () => (await inspectDevice(adb, 'Q3', [game]))[game.id].dataReady;
  assert.equal(await ready(), false);
  chapters.push('ch12_col');
  assert.equal(await ready(), true);
});
