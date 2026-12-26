const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { getCatalog } = require('../src/catalog');
const { buildCatalog } = require('../quest/catalog');
const { buildInstallPlan, selectRelease } = require('../src/core');
const { inspectDevice } = require('../src/device-library');
const { packageDirectoryToZip, removeConversionDirectory } = require('../src/archive-conversion');
const { verifyGameFile } = require('../src/file-verification');

const game = getCatalog().find(g => g.id === 'racerquest');
const [item] = game.data;
const input = { serial: 'TEST', apkPath: 'RacerQuest.apk' };

test('RacerQuest uses the official Android release and requires desktop data only for first install', () => {
  assert.equal(game.art, '/art/racerquest.png');
  assert.equal(game.video.youtubeId, 'RgsW4BEd8dY');
  const card = buildCatalog([game])[0];
  assert.equal(card.install, undefined);
  const [update] = card.updates;
  assert.equal(update.pkg, 'com.benhacks.racerquest');
  assert.equal(update.repo, 'benneh/RacerQuest');
  const release = selectRelease([{ tag_name: update.tag, assets: [
    { name: 'RacerQuest-v1.0.0-source.zip' }, { name: 'RacerQuest-v1.0.0-debug.apk' },
    { name: path.basename(update.url), browser_download_url: update.url, size: update.bytes },
  ] }], game.source);
  assert.equal(release.downloadUrl, update.url);
  assert.throws(() => buildInstallPlan(game, input), /GOG/);
  const steps = buildInstallPlan(game, { ...input, files: { game: 'Racer.zip' } });
  assert.equal(steps.at(-2).label, 'Copy game');
  assert.deepEqual(steps.at(-2).args.slice(2), ['push', 'Racer.zip', item.destination + '.part']);
  assert.deepEqual(steps.at(-1).args.slice(2), ['shell', 'mv', item.destination + '.part', item.destination]);
  assert.deepEqual(buildInstallPlan(game, { ...input, reuseExistingData: true }).map(s => s.args[2]), ['install']);
});

test('RacerQuest never counts a partial transfer as a complete import ZIP', async () => {
  let download = 'VR4ALL-RacerQuest.zip.part';
  const adb = { run: async args => args.includes('packages') ? 'package:com.benhacks.racerquest'
    : args.includes('ls') ? download : 'versionName=1.0.0' };
  const scan = async () => (await inspectDevice(adb, 'TEST', [game])).racerquest;
  assert.equal((await scan()).dataReady, false);
  download = 'VR4ALL-RacerQuest.zip';
  assert.equal((await scan()).dataReady, true);
  download = '';
  assert.equal((await scan()).versionName, '1.0.0');
});

test('RacerQuest checks the GOG executable and matching game data at root or in one folder', async t => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-racer-test-'));
  t.after(() => fs.rm(temp, { recursive: true, force: true }));
  const root = path.join(temp, 'Star Wars Racer');
  const data = path.join(root, 'DATA');
  await fs.mkdir(path.join(data, 'lev01'), { recursive: true });
  await fs.mkdir(path.join(root, '__support', 'save', 'data'), { recursive: true });
  const sample = Buffer.from('Synthetic GOG executable fixture');
  const fixtureItem = { ...item, gogExeMd5: createHash('md5').update(sample).digest('hex') };
  const pack = async folder => {
    const zip = await packageDirectoryToZip(folder);
    t.after(() => removeConversionDirectory(zip.directory));
    return zip.path;
  };
  await fs.writeFile(path.join(root, 'SwEp1RcR.exe'), sample);
  await assert.rejects(verifyGameFile(game, item, await pack(root)), /sounds.map/);
  await fs.writeFile(path.join(data, 'sounds.map'), Buffer.alloc(16));
  for (const id of ['model', 'texture', 'spline', 'sprite']) {
    await fs.writeFile(path.join(data, 'lev01', 'out_' + id + 'block.bin'), Buffer.alloc(16));
  }
  assert.equal(item.gogExeMd5, 'e1fcf50c8de2dbef70e6ad8e09371322');
  for (const folder of [root, temp]) {
    const zip = await pack(folder);
    await assert.rejects(verifyGameFile(game, item, zip), /required GOG edition/);
    assert.equal((await verifyGameFile(game, fixtureItem, zip)).level, 'title');
  }
  await fs.rename(data, path.join(temp, 'data'));
  await assert.rejects(verifyGameFile(game, fixtureItem, await pack(temp)), /single data folder/);
});
