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
const { openAcTransfers } = require('../src/open-ac-data');
const { fixWindowsClangDriver } = require('../src/open-ac-build');

const catalog = new Map(getCatalog().map((game) => [game.id, game]));

test('Call of Pripyat, Mafia and Bully use their Quest APKs and retain the Bully card', () => {
  const cases = [
    ['stalker-cop-vr', 'org.openxray', 'v0.1.0-alpha.1', 'CoPVR-Quest-Alpha1.apk'],
    ['mafia-vr', 'io.github.thefamilia.quest', 'v0.1.0', 'TheFamilia-Quest-v0.1.0-arm64-v8a.apk'],
    ['bully-vr', 'org.dolphinemu.dolphinemu.quest.bully.recover2', 'v0.0.1-r40', 'BullyVR-RecoveryPlus-r40.apk'],
  ];
  for (const [id, pkg, tag, apkPath] of cases) {
    const game = catalog.get(id);
    assert.equal(packages[id], pkg);
    assert.equal(getCatalog().filter(g => g.source?.repo === game.source.repo).length, 1);
    assert.ok(game.art.endsWith('.jpg') && game.video.youtubeId);
    for (const platform of ['win32', 'linux', 'darwin']) assert.equal(platformSupport(game, platform).supported, true);
    const release = (day, ...names) => ({ tag_name: tag, published_at: '2026-12-' + day + 'T12:00:00Z',
      assets: names.map(name => ({ name, browser_download_url: game.projectUrl + '/releases/download/' + tag + '/' + name })) });
    const selected = selectRelease([release(17, apkPath + '.sha256', 'BullyVR-Demo.apk', 'desktop.zip'),
      release(16, apkPath), release(15, 'BullyVR-0.0.1-test.apk')], game.source);
    assert.equal(selected.assetName, apkPath);
    const input = { serial: 'QA', apkPath, files: {} };
    assert.throws(() => buildInstallPlan(game, input), /Select/);
    assert.deepEqual(buildInstallPlan(game, { ...input, reuseExistingData: true }).map(s => s.args),
      [['-s', 'QA', 'install', '-r', apkPath]]);
  }
});

test('Bully checks the US Wii disc before transfer', async t => {
  const game = catalog.get('bully-vr');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-bully-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const disc = path.join(dir, 'game.iso');
  const header = Buffer.alloc(64);
  header.write('RB7P54');
  header.writeUInt32BE(0x5d1c9ea3, 24);
  await fs.writeFile(disc, header);
  await assert.rejects(verifyGameFile(game, game.data[0], disc), /RB7E54/);
  header.write('RB7E54');
  await fs.writeFile(disc, header);
  assert.equal((await verifyGameFile(game, game.data[0], disc)).level, 'title');
});

test('PC game scan checks the launcher files and ignores a movies-only localization folder', async () => {
  for (const id of ['stalker-cop-vr', 'mafia-vr']) {
    const game = catalog.get(id);
    let voice = false, complete = true;
    const adb = { run: async args => {
      if (args.includes('pm')) return 'package:' + packages[id];
      if (args.includes('ls')) return args.at(-1).endsWith('localization') ? 'xefis_movies.db' + (voice ? '\nxenglish.db' : '') : 'FSGAME.LTX';
      if (args.includes('stat')) return args.slice(6).map((_, i) => i || complete ? 7 : 0).join('\n');
      return 'versionName=0.1.0';
    } };
    const ready = async () => (await inspectDevice(adb, 'QA', [game]))[id].dataReady;
    if (id === 'stalker-cop-vr') assert.equal(await ready(), false);
    voice = true;
    assert.equal(await ready(), true);
    complete = false;
    assert.equal(await ready(), false);
  }
});

test('Urban Assault selects Quest releases independently of newer desktop downloads and accepts optional local data', async () => {
  const game = catalog.get('ua-reforged-vr');
  assert.equal(game.source.repo, 'ameliaaura/uareforged');
  assert.equal(game.verifyApkHash, true);
  assert.equal(packages[game.id], 'io.github.ameliaaura.uareforged.vr');
  assert.equal(game.art, '/art/ua-reforged-vr.webp');
  assert.equal(game.video.originalGame, true);
  for (const os of ['win32', 'linux', 'darwin']) assert.equal(platformSupport(game, os).supported, true);
  const release = (version, name) => ({
    tag_name: 'v' + version, published_at: '2026-11-0' + version.split('.').pop() + 'T12:00:00Z',
    assets: [{ name, browser_download_url: 'https://github.com/ameliaaura/uareforged/releases/download/v' + version + '/' + name }],
  });
  const apkPath = 'UA-Reforged-VR-0.9.2-Quest3.apk';
  const desktop = release('0.9.3', 'UA-Reforged-0.9.3-Windows-Setup.exe');
  const quest = release('0.9.2', apkPath);
  assert.equal(selectRelease([desktop], game.source), null);
  assert.equal(selectRelease([desktop, quest], game.source)?.assetName, apkPath);
  assert.equal(selectRelease([quest, release('0.9.4', 'UA-Reforged-VR-0.9.4-Quest3.apk')], game.source)?.tag, 'v0.9.4');
  const input = { serial: 'TEST3', apkPath, files: {} };
  assert.deepEqual(buildInstallPlan(game, input).map(s => s.args), [['-s', 'TEST3', 'install', '-r', apkPath]]);
  const offline = buildInstallPlan(game, { ...input, files: { game: '/tmp/ua' }, directoryEntries: { game: ['DATA', 'LEVELS'] } });
  assert.deepEqual(offline.filter(s => s.args.includes('push')).map(s => s.args.at(-1)),
    Array(2).fill('/sdcard/Android/data/io.github.ameliaaura.uareforged.vr/files/ua/'));
  const adb = { run: async args => args.includes('dumpsys') ? 'versionName=0.9.2' : 'package:io.github.ameliaaura.uareforged.vr' };
  const info = (await inspectDevice(adb, input.serial, [game]))[game.id];
  assert.equal(info.versionName, '0.9.2');
  assert.equal(info.versionComparable, true);
});

test('MitaXR installs the standalone MiSide launcher on the selected Quest and excludes cache tools from updates', async () => {
  const game = catalog.get('mitaxr');
  assert.equal(game.gameName, 'MiSide');
  assert.equal(game.source.repo, 'alferiko/mitaxr-releases');
  assert.equal(packages[game.id], 'com.miside.quest');
  assert.equal(game.verifyApkHash, true);
  assert.deepEqual(game.data, []);
  assert.match(game.afterInstall, /Steam.*MiSide/);
  assert.equal(game.video.originalGame, true);
  for (const os of ['win32', 'linux', 'darwin']) assert.equal(platformSupport(game, os).supported, true);
  const release = (tag_name, name) => ({ tag_name, assets: [{ name, browser_download_url: 'https://github.com/alferiko/mitaxr-releases/releases/download/' + tag_name + '/' + name }] });
  assert.equal(selectRelease([release('cache-builder-0.6.2', 'MitaXR-CacheBuilder-windows-x64.zip'),
    release('v0.6.5', 'MitaXR-0.6.5.apk')], game.source).tag, 'v0.6.5');
  for (const serial of ['TEST2', 'TEST3', 'TEST3S']) {
    const steps = buildInstallPlan(game, { serial, apkPath: 'MitaXR-0.6.4.apk', files: {} });
    assert.deepEqual(steps.map((step) => step.args), [['-s', serial, 'install', '-r', 'MitaXR-0.6.4.apk']]);
    const adb = { run: async (args) => args.includes('dumpsys') ? 'versionName=0.6.4' : 'package:com.miside.quest' };
    const info = (await inspectDevice(adb, serial, [game]))[game.id];
    assert.equal(info.versionName, '0.6.4');
    assert.equal(info.versionComparable, true);
  }
});

test('all five Galatea projects have their own MR cards and the two Mario versions use distinct Quest packages', () => {
  const ids = ['jedi-academy-diorama-mr', 'gta-sa-diorama-mr', 'simpsons-hit-run-diorama-mr', 'sm64-diorama-mr', 'galaxy-diorama-mr'];
  for (const id of ids) {
    const game = catalog.get(id);
    assert.match(game.gameName, / MR$/);
    assert.equal(game.variantOf, undefined);
    assert.ok(game.video?.youtubeId);
  }
  const mario = catalog.get('sm64-diorama-mr');
  assert.equal(mario.data[0].sha1, '9bef1128717f958171a4afac3ed78ee2bb4e86ce');
  assert.match(mario.data[0].destination, /\/baserom\.us\.z64$/);
  assert.notEqual(packages[mario.id], packages.mario64mr);
  assert.notEqual(packages['galaxy-diorama-mr'], packages.galaxyquest);
});

test('FlatOut 2 preserves the original GOG BIN name and becomes ready only after import', async () => {
  const game = catalog.get('flatout-2-vr');
  const bin = 'setup_flatout_2_1.0_(26697)-1.bin';
  const input = { serial: 'Quest', apkPath: '/tmp/flatout.apk' };
  assert.throws(() => buildInstallPlan(game, input), /Select one of/);
  const plan = buildInstallPlan(game, { ...input, files: { package: '/tmp/' + bin } });
  assert.equal(plan.at(-1).args.at(-1), '/sdcard/Android/media/io.github.flatout2.quest/Import/' + bin);
  let imported = '';
  const adb = { run: async (args) => args.includes('pm') ? 'package:io.github.flatout2.quest'
    : args.at(-1).includes('/gamedata') ? imported : bin };
  assert.equal((await inspectDevice(adb, 'Quest', [game]))[game.id].dataReady, false);
  imported = 'FlatOut2.exe\nd3dx9_30.dll\nfilesystem\nfo2a.bfs\nfo2b.bfs\nfo2c.bfs';
  assert.equal((await inspectDevice(adb, 'Quest', [game]))[game.id].dataReady, true);
});

test('December additions use the correct Quest releases and keep creator build requirements visible', () => {
  const splat = catalog.get('splatquest');
  assert.equal(splat?.personalBuild.audioOptional, true);
  assert.match(splat.guidance, /European.*v16.*288/);
  assert.equal(platformSupport(splat, 'win32').supported, true);
  assert.equal(platformSupport(splat, 'darwin').supported, false);
  const gp = catalog.get('questgp');
  const input = { serial: 'Quest', apkPath: '/tmp/questgp.apk' };
  assert.equal(gp.manualBuild, true);
  assert.equal(gp.buildApkOnWindows, true);
  assert.equal(platformSupport(gp, 'linux').localApkOnly, true);
  assert.throws(() => buildInstallPlan(gp, input), /Mario Kart Arcade GP/);
  const plan = buildInstallPlan(gp, { ...input, files: { gp1: '/tmp/game.iso', gp2: '/tmp/game.gcm' } });
  assert.deepEqual(plan.filter(({ args }) => args.includes('push')).map(({ args }) => args.at(-1)),
    ['/sdcard/Download/GGPE01.iso', '/sdcard/Download/GGPE02.iso']);
  const emulator = catalog.get('m64plus-quest');
  assert.equal(emulator.catalogGroup, 'emulator');
  assert.equal(packages[emulator.id], 'org.mupen64plusae.v3.quest');
  const release = (tag, asset) => ({ tag_name: tag, assets: [{ name: asset, browser_download_url: `https://github.com/demo/${asset}` }] });
  for (const [game, tag, name] of [[splat, 'v0.1.2', 'SplatQuest-Builder-Windows-x64.zip'], [gp, 'v1.4', 'OpenGP-Quest-1.4-compilador.zip']]) {
    assert.equal(selectRelease([release(tag, 'Launcher.apk'), release(tag, name)], game.source).assetName, name);
  }
  assert.equal(selectRelease([release('v1.2.1-test', 'M64PlusQuest-1.2.1-test.apk'), release('v1.2-quest', 'M64PlusQuest-1.2.apk')], emulator.source).tag, 'v1.2-quest');
});

test('TimeSplitters Future Perfect initializes only for a new ISO or extracted disc transfer', () => {
  const game = catalog.get('timesplitters-future-perfect-vr');
  const input = { serial: 'Quest', apkPath: '/tmp/tsfp.apk' };
  const folder = '/sdcard/Android/data/org.tsfp.quest/files';
  assert.equal(packages[game.id], 'org.tsfp.quest');
  const disc = buildInstallPlan(game, { ...input, files: { disc: '/tmp/game.iso' } });
  assert.deepEqual(disc[1].args, ['-s', 'Quest', 'shell', 'am', 'start', '-W', '-n', 'org.tsfp.quest/.LauncherActivity']);
  assert.equal(disc.at(-1).args.at(-1), `${folder}/TimeSplitters-Future-Perfect.iso`);
  const extracted = buildInstallPlan(game, { ...input, files: { game: '/tmp/game' }, directoryEntries: { game: ['default.xbe', 'pak', 'xmv', 'irrelevant'] } });
  assert.deepEqual(extracted.filter(({ args }) => args.includes('push')).map(({ label }) => label), ['Copy game/default.xbe', 'Copy game/pak', 'Copy game/xmv']);
  assert.equal(extracted.at(-1).args.at(-1), `${folder}/game/`);
  assert.equal(buildInstallPlan(game, { ...input, reuseExistingData: true }).length, 1);
});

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

test('TimeSplitters 2 installs the creator Quest APK from either owned Xbox disc format', () => {
  const game = catalog.get('timesplitters-2-vr');
  assert.ok(game);
  assert.equal(packages[game.id], 'org.ts2vr.timesplitters2');
  assert.equal(game.video.youtubeId, '24HWY3KSzQ8');
  const release = (version, ...names) => ({ tag_name: 'v' + version, assets: names.map(name => ({
    name, browser_download_url: 'https://github.com/koolandfresh/TimeSplitters-2-VR/releases/download/v' + version + '/' + name,
  })) });
  const linked = release('1.1.13', 'ts2vr-1.1.13.apk');
  assert.equal(selectRelease([linked], game.source)?.assetName, 'ts2vr-1.1.13.apk');
  const mixed = release('1.2.1', 'ts2vr-pc-1.2.1-windows-x86_64.zip', 'ts2vr-1.2.1.apk');
  assert.equal(selectRelease([mixed], game.source)?.assetName, 'ts2vr-1.2.1.apk');
  const input = { serial: 'Quest', apkPath: '/tmp/ts2.apk' };
  assert.throws(() => buildInstallPlan(game, input), /Select one of/);
  const disc = buildInstallPlan(game, { ...input, files: { disc: '/tmp/game.xiso' } });
  assert.equal(disc.find(({ args }) => args.includes('push')).args.at(-1), '/sdcard/Download/VR4ALL-timesplitters-2-vr-disc.xiso');
  const folder = buildInstallPlan(game, { ...input, files: { game: '/tmp/game' }, directoryEntries: { game: ['default.xbe', 'data'] } });
  assert.equal(folder.filter(({ args }) => args.includes('push')).length, 2);
  assert.equal(folder.find(({ args }) => args.includes('push')).args.at(-1), '/sdcard/Download/VR4ALL-TimeSplitters-2/');
  assert.equal(buildInstallPlan(game, { ...input, reuseExistingData: true }).length, 1);
});

test('TimeSplitters 2 recognizes a transferred disc or an extracted game', async () => {
  const game = catalog.get('timesplitters-2-vr');
  assert.ok(game);
  const packageId = 'org.ts2vr.timesplitters2';
  const paths = new Map([['/sdcard/Download', 'unrelated.iso']]);
  const adb = { async run(args) {
    if (args.includes('list')) return `package:${packageId}`;
    if (args.includes('dumpsys')) return 'versionName=1.1.8';
    return paths.get(args.at(-1)) || '';
  } };
  const scan = async () => (await inspectDevice(adb, 'Quest', [game]))[game.id];
  assert.equal((await scan()).dataReady, false);
  paths.set('/sdcard/Download', 'VR4ALL-timesplitters-2-vr-disc.iso');
  assert.equal((await scan()).dataReady, true);
  paths.clear();
  paths.set('/sdcard/Download/VR4ALL-TimeSplitters-2', 'default.xbe\ndata');
  assert.equal((await scan()).dataReady, true);
  paths.clear();
  paths.set(`/sdcard/Android/data/${packageId}/files/game-from-image`, 'default.xbe\ndata');
  assert.equal((await scan()).dataReady, true);
});

test('Open AC accepts a local APK and selects the creator’s starter data layout', async (t) => {
  const game = catalog.get('open-ac');
  assert.equal(game.manualBuild, true);
  assert.equal(game.developmentPreview, true);
  assert.equal(game.source, undefined);
  assert.equal(game.projectUrl, 'https://github.com/rhythmerc/open-ac');
  assert.match(game.setupUrl, /rhythmerc\/open-ac.*android\/README\.md/);
  assert.equal(packages[game.id], 'org.openac.app');
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-openac-'));
  t.after(() => fs.rm(root, { force: true, recursive: true }));
  await assert.rejects(openAcTransfers(root), /surfaces\.ini/);
  for (const file of [...game.data[0].requiredPaths, 'content/fonts/font', 'content/weather/weather', 'content/cars/abarth500/car', 'content/tracks/magione/track']) {
    const local = path.join(root, file);
    await fs.mkdir(path.dirname(local), { recursive: true });
    await fs.writeFile(local, 'fixture');
  }
  const destinations = (await openAcTransfers(root)).map(({ destination }) => destination);
  assert.ok(destinations.includes('/sdcard/Documents/open-ac/cars/abarth500'));
  assert.ok(destinations.includes('/sdcard/Documents/open-ac/tracks/magione'));
  assert.ok(destinations.includes('/sdcard/Android/data/org.openac.app/files/assettocorsa/content/sfx/common.bank'));
});

test('Open AC keeps its Windows linker fix on just the Android target across retries', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-openac-cmake-'));
  t.after(() => fs.rm(root, { force: true, recursive: true }));
  const cmake = path.join(root, 'CMakeLists.txt');
  const upstream = 'if(ANDROID)\r\n  add_library(main SHARED ${OPENAC_APP_SOURCES})\r\nelse()\r\n  add_executable(open-ac ${OPENAC_APP_SOURCES})\r\nendif()\r\n';
  await fs.writeFile(cmake, upstream);
  await fixWindowsClangDriver(root);
  await fixWindowsClangDriver(root);
  assert.equal(await fs.readFile(cmake, 'utf8'), upstream.replace('\r\nelse()', '\r\n  target_link_options(main PRIVATE --driver-mode=g++)\r\nelse()'));
});

test('Borderlands 2 VR installs the Quest APK with or without an owned Steam folder', () => {
  const game = catalog.get('borderlands-2-vr-standalone');
  assert.ok(game);
  assert.equal(game.art, '/art/borderlands-2-vr-standalone.png');
  assert.equal(game.video.youtubeId, 'US2YLpywPp8');
  assert.equal(game.video.originalGame, true);
  assert.equal(packages[game.id], 'com.bl2vrport.borderlands2vr');
  const asset = 'Borderlands2VR-Standalone-0.3.apk';
  const release = { tag_name: 'v0.3', assets: [
    { name: `${asset}.sha256`, browser_download_url: `https://github.com/example/${asset}.sha256` },
    { name: asset, browser_download_url: `https://github.com/example/${asset}` },
  ] };
  assert.equal(selectRelease([release], game.source)?.assetName, asset);
  const input = { serial: 'Quest', apkPath: '/tmp/bl2.apk' };
  assert.deepEqual(buildInstallPlan(game, input).map(({ args }) => args.slice(2)), [['install', '-r', '/tmp/bl2.apk']]);
  const folder = path.join('steamapps', 'common', 'Borderlands 2 VR');
  const entries = ['Binaries', 'Engine', 'Gearbox', 'WillowGame', 'DLC', 'unrelated.txt'];
  const transfers = buildInstallPlan(game, { ...input, files: { game: folder }, directoryEntries: { game: entries } })
    .filter(({ args }) => args.includes('push'));
  assert.deepEqual(transfers.map(({ args }) => args.slice(-2)), entries.slice(0, 5)
    .map(entry => [path.join(folder, entry), '/sdcard/Borderlands2VR/']));
  assert.deepEqual(game.data[0].requiredPaths, ['Binaries/Win64/Borderlands2VR.exe']);
});

test('Borderlands 2 VR checks for the game after either installation route', async () => {
  const game = catalog.get('borderlands-2-vr-standalone');
  assert.ok(game);
  const packageId = 'com.bl2vrport.borderlands2vr';
  const root = '/sdcard/Borderlands2VR';
  const remote = new Map([
    [root, 'Binaries\nEngine\nGearbox\nWillowGame'],
    [`${root}/Binaries/Win64`, 'Borderlands2.exe'],
  ]);
  const adb = { async run(args) {
    if (args.includes('list')) return `package:${packageId}`;
    if (args.includes('dumpsys')) return 'versionName=0.3';
    return remote.get(args.at(-1)) || '';
  } };
  const scan = async () => (await inspectDevice(adb, 'Quest', [game]))[game.id];
  assert.equal((await scan()).dataReady, false);
  remote.set(`${root}/Binaries/Win64`, 'Borderlands2VR.exe');
  assert.equal((await scan()).dataReady, false);
  remote.set(`${root}/WillowGame/CookedPCConsole`, 'Audio_Streaming.pck');
  assert.equal((await scan()).dataReady, true);
});
