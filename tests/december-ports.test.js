const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { getCatalog } = require('../src/catalog');
const { buildInstallPlan, selectRelease } = require('../src/core');
const { inspectDevice, packages } = require('../src/device-library');
const { verifyGameFile } = require('../src/file-verification');
const { platformSupport } = require('../src/platform-support');

const catalog = new Map(getCatalog().map((game) => [game.id, game]));

test('new standalone profiles select their creator APKs and have artwork and verified package IDs', () => {
  const inputs = [
    ['vdrift-vr', 'v0.2.0', 'VDriftVR-0.2.0.apk', 'com.vdriftvr'],
    ['speed-dreams-vr', 'v0.10.0-beta', 'Speeddreams.0.10.0-beta.apk', 'com.speeddreamsvr'],
    ['kingdom-hearts-days-vr', 'experimental', 'KH-Days-VR-experimental.apk', 'com.khdays.vr'],
    ['quake-vr-unleashed', 'v1.2.0-beta9', 'QuakeVR.apk', 'com.vittorioromeo.quakevr'],
  ];
  for (const [id, tag, asset, packageId] of inputs) {
    const game = catalog.get(id);
    assert.equal(packages[game.id], packageId);
    assert.match(game.art, /\.(?:jpg|webp)$/);
    assert.ok(game.video.youtubeId);
    const releases = [{ tag_name: tag, assets: [
      { name: 'PCVR.zip', browser_download_url: 'https://github.com/example/PCVR.zip' },
      { name: asset, browser_download_url: `https://github.com/${game.source.repo}/releases/download/${tag}/${asset}` },
    ] }];
    assert.equal(selectRelease(releases, game.source)?.assetName, asset);
  }
  assert.equal(catalog.get('quake-vr-unleashed').variantOf, 'quakequest');
  for (const id of ['vdrift-vr', 'speed-dreams-vr']) {
    assert.deepEqual(buildInstallPlan(catalog.get(id), { serial: 'Quest', apkPath: '/tmp/racing.apk' })
      .map(({ args }) => args.slice(2)), [['install', '-r', '/tmp/racing.apk']]);
  }
});

test('Kingdom Hearts requires the European DS header before transfer', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-kh-days-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const game = catalog.get('kingdom-hearts-days-vr');
  const item = game.data[0];
  const rom = path.join(root, 'game.nds');
  const header = Buffer.alloc(64);
  header.write('YKGE', 12, 'ascii');
  await fs.writeFile(rom, header);
  await assert.rejects(verifyGameFile(game, item, rom), /requires Nintendo DS game code YKGP/);
  header.write('YKGP', 12, 'ascii');
  await fs.writeFile(rom, header);
  assert.equal((await verifyGameFile(game, item, rom)).level, 'title');
  const steps = buildInstallPlan(game, { serial: 'Quest', apkPath: '/tmp/kh.apk', files: { rom } });
  assert.equal(steps.find(({ args }) => args.includes('push')).args.at(-1), '/sdcard/KHDaysVR/Kingdom-Hearts-358-2-Days.nds');
  assert.deepEqual(steps.find(({ args }) => args.includes('appops')).args.slice(3),
    ['appops', 'set', '--uid', 'com.khdays.vr', 'MANAGE_EXTERNAL_STORAGE', 'allow']);
});

test('Diorama and regular GTA are distinct and Diorama is ready only with its own payload', async () => {
  const game = catalog.get('gta-sa-diorama-mr');
  assert.match(game.gameName, / MR$/);
  assert.equal(game.variantOf, undefined);
  assert.equal(platformSupport(game, 'win32').supported, true);
  assert.equal(platformSupport(game, 'darwin').supported, false);
  assert.equal(platformSupport(game, 'linux').supported, false);
  const payload = new Map([
    ['/sdcard/savr/data_main', 'anim'],
    ['/sdcard/Android/data/com.rockstargames.gtasa/files/audio', 'existing-audio'],
  ]);
  const adb = { async run(args) {
    if (args.includes('list')) return 'package:com.rockstargames.gtasa\npackage:com.savr.dioramamr';
    if (args.includes('dumpsys')) return 'versionName=2.11.311';
    return payload.get(args.at(-1)) || '';
  } };
  const scan = () => inspectDevice(adb, 'Quest', [game, catalog.get('gta-sa-vr')]);
  let result = await scan();
  assert.equal(result['gta-sa-vr'].packageId, 'com.rockstargames.gtasa');
  assert.equal(result[game.id].packageId, 'com.savr.dioramamr');
  assert.equal(result[game.id].dataReady, false);
  payload.set('/sdcard/Android/data/com.savr.dioramamr/files/audio', 'audio-file');
  payload.set('/sdcard/Android/data/com.savr.dioramamr/files/vrhands', 'hands-file');
  result = await scan();
  assert.equal(result[game.id].dataReady, true);
  assert.equal(result[game.id].versionComparable, false);
});

test('REDRIVER installs the creator Quest APK and transfers both Driver 2 discs without filename collisions', () => {
  const game = catalog.get('redriver-vr-enhanced');
  assert.ok(game);
  assert.match(game.gameName, /Driver.*Driver 2/);
  assert.equal(game.art, '/art/redriver-vr-enhanced.webp');
  assert.equal(game.video.youtubeId, 'FafBt4-Owts');
  assert.equal(packages[game.id], 'io.github.opendriver2.quest');
  const assetName = 'redriver-vr-enhanced-quest3-v0.2.0.apk';
  assert.equal(selectRelease([{ tag_name: 'v0.2.0', assets: [
    { name: `${assetName}.sha256`, browser_download_url: `https://github.com/example/${assetName}.sha256` },
    { name: assetName, browser_download_url: `https://github.com/example/${assetName}` },
  ] }], game.source)?.assetName, assetName);
  const input = { serial: 'Quest', apkPath: '/tmp/driver.apk', files: { 'disc-1': '/one/game.bin', 'disc-2': '/two/game.bin' } };
  const transfers = (options) => buildInstallPlan(game, options).filter(({ args }) => args.includes('push')).map(({ args }) => args.at(-1));
  assert.throws(() => transfers({ ...input, files: { 'disc-1': '/one/game.bin' } }), /Disc 2/);
  assert.deepEqual(transfers(input), [
    '/sdcard/Download/VR4ALL-redriver-vr-enhanced-disc-1.bin',
    '/sdcard/Download/VR4ALL-redriver-vr-enhanced-disc-2.bin',
  ]);
  assert.equal(transfers({ ...input, files: { ...input.files, driver: '/three/game.iso' } }).at(-1),
    '/sdcard/Download/VR4ALL-redriver-vr-enhanced-driver.iso');
  assert.deepEqual(transfers({ ...input, files: {}, reuseExistingData: true }), []);
});

test('REDRIVER is ready after both Driver 2 discs are imported into the same app data root', async () => {
  const game = catalog.get('redriver-vr-enhanced');
  assert.ok(game);
  const packageId = 'io.github.opendriver2.quest';
  const externalPath = `/sdcard/Android/data/${packageId}/files/install`;
  let internal = '';
  let external = '';
  let useExternal = false;
  const adb = { async run(args) {
    if (args.includes('list')) return `package:${packageId}`;
    if (args.includes('dumpsys')) return 'versionName=0.2.0';
    if (args.includes('run-as') && args.at(-1) === 'files/install') return internal;
    if (useExternal && args.at(-1) === externalPath.slice(0, -'/install'.length)) return 'config.ini';
    if (args.at(-1) === externalPath) return external;
    if (args.at(-1) === '/sdcard/Download') return 'VR4ALL-redriver-vr-enhanced-disc-1.bin\nVR4ALL-redriver-vr-enhanced-disc-2.bin';
    return '';
  } };
  const scan = async () => (await inspectDevice(adb, 'Quest', [game]))[game.id];
  assert.equal((await scan()).dataReady, false);
  internal = 'Driver2CD1.bin';
  external = 'Driver2CD2.bin';
  assert.equal((await scan()).dataReady, false);
  internal += '\nDriver2CD2.bin';
  assert.deepEqual(await scan(), { packageId, versionName: '0.2.0', dataReady: true, versionComparable: true });
  internal = '';
  external = 'Driver2CD1.bin\nDriver2CD2.bin';
  useExternal = true;
  assert.equal((await scan()).dataReady, true);
});
