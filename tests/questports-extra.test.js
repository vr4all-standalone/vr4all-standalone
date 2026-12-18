const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { getCatalog } = require('../src/catalog');
const { selectRelease, buildInstallPlan } = require('../src/core');
const { inspectDevice, packages } = require('../src/device-library');
const { transferBattlefrontData, transferQuestDataDirectories } = require('../src/battlefront-data');

const ids = [
  'fate-of-the-galaxy-vr', 'wing-commander-saga-vr', 'wipeout-pure-vr',
  'star-wars-arcade-vr', 'supertuxkart-vr', 'openmw-quest-vr',
  'ankh-vr', 'vpinball-vr', 'armsx2-3d', 'bugdom-vr', 'bugdom2-vr',
  'battlefront-1-2-vr', 'surgeon-simulator-vr',
  'black-vr',
];

test('creator-backed Quest profiles appear once in the catalog', () => {
  const catalog = getCatalog();
  for (const id of ids) {
    const matches = catalog.filter((game) => game.id === id);
    assert.equal(matches.length, 1, id);
    assert.ok(matches[0].projectUrl, id);
    assert.ok(matches[0].console && matches[0].genre, id);
    assert.ok(packages[id], `${id} package identity`);
  }
  assert.equal(catalog.length, 224);
  assert.equal(catalog.filter((game) => game.catalogGroup === 'emulator').length, 8);
});

test('each profile selects its own current Quest APK asset', () => {
  const names = {
    'fate-of-the-galaxy-vr': 'FotG-VR-v0.3.5-beta.apk',
    'wing-commander-saga-vr': 'WCSaga-VR-v0.1.7-beta.apk',
    'wipeout-pure-vr': 'WipeoutPure-VR-v0.1.0-beta.apk',
    'star-wars-arcade-vr': 'StarWarsQuest.apk',
    'supertuxkart-vr': 'SuperTuxKart-VR-1.0.1.apk',
    'openmw-quest-vr': 'com.openmw.vr-0-51-release.apk',
    'ankh-vr': 'ANHK-VR.apk',
    'vpinball-vr': 'VPinball-VR-Beta-0.40.apk',
    'armsx2-3d': 'ARMSX2-3D-0.3-beta.apk',
    'bugdom-vr': 'Bugdom-VR-1.3.5-beta1.apk',
    'bugdom2-vr': 'Bugdom2-VR-4.0.1-beta1.apk',
    'battlefront-1-2-vr': 'Battlefront-1-2-VR-v0.1.0-beta.apk',
    'surgeon-simulator-vr': 'Surgeon-Simulator-2.2-Quest3-Launcher-Integrado.apk',
    'black-vr': 'black-vr-1.0-quest.apk',
  };
  const catalog = getCatalog();
  const releases = [{ tag_name: 'creator-release', published_at: '2026-11-08', assets: Object.values(names).map((name) => ({ name, browser_download_url: `https://github.com/creator/project/releases/download/tag/${name}` })) }];
  for (const [id, name] of Object.entries(names)) {
    const game = catalog.find((entry) => entry.id === id);
    assert.equal(selectRelease(releases, game.source)?.assetName, name, id);
  }
});

test('Black VR installs either an Xbox ISO or an extracted disc into its own assets directory', () => {
  const game = getCatalog().find((entry) => entry.id === 'black-vr');
  const assets = '/sdcard/Android/data/com.bassquake.black.vr/files/assets/';
  const input = { serial: 'Quest', apkPath: '/ports/black.apk' };
  const pushes = (plan) => plan.filter(({ args }) => args.includes('push')).map(({ args }) => args.at(-1));
  assert.equal(packages[game.id], 'com.bassquake.black.vr');
  assert.equal(game.art, '/art/black-vr.jpg');
  assert.equal(game.video.youtubeId, 'xVwFgBVxQNE');
  assert.throws(() => buildInstallPlan(game, input), /Select one of/);
  assert.deepEqual(pushes(buildInstallPlan(game, { ...input, files: { disc: '/library/Black.iso' } })), [assets + 'Black.iso']);
  assert.deepEqual(pushes(buildInstallPlan(game, {
    ...input, files: { game: '/library/Black' },
    directoryEntries: { game: ['default.xbe', 'data'] },
  })), [assets, assets]);
  assert.deepEqual(pushes(buildInstallPlan(game, { ...input, reuseExistingData: true })), []);
});

test('Black VR distinguishes a bare APK from an installed disc or an extracted copy', async () => {
  const game = getCatalog().find((entry) => entry.id === 'black-vr');
  const files = new Map();
  const adb = { async run(args) {
    if (args.includes('pm')) return 'package:com.bassquake.black.vr';
    if (args.includes('dumpsys')) return 'versionName=1.0';
    return files.get(args.at(-1)) || '';
  } };
  const assets = '/sdcard/Android/data/com.bassquake.black.vr/files/assets/';
  const scan = async () => (await inspectDevice(adb, 'Quest', [game]))[game.id].dataReady;
  assert.equal(await scan(), false);
  files.set(assets, 'Black.iso.part\ndefault.xbe');
  assert.equal(await scan(), false);
  files.set(assets, 'default.xbe\ndata');
  assert.equal(await scan(), true);
  files.set(assets, 'An existing dump.ISO');
  assert.equal(await scan(), true);
});

test('Surgeon Simulator copies the game only and leaves folder selection to its launcher', () => {
  const game = getCatalog().find((entry) => entry.id === 'surgeon-simulator-vr');
  assert.equal(packages[game.id], 'com.lauti8483.surgeonquest3');
  const plan = buildInstallPlan(game, { serial: 'Quest', apkPath: '/ports/surgeon.apk',
    files: { game: '/library/Surgeon Simulator' },
    directoryEntries: { game: ['SSER.exe', 'SSER_Data', 'unrelated.txt'] },
  });
  assert.deepEqual(plan.filter((step) => step.args.includes('push')).map((step) => [step.label, step.args.at(-1)]),
    [['Copy game/SSER.exe', '/sdcard/Download/VR4ALL-Surgeon-Simulator/'], ['Copy game/SSER_Data', '/sdcard/Download/VR4ALL-Surgeon-Simulator/']]);
  assert.equal(plan.some((step) => step.args.includes('appops')), false);
});

test('Battlefront is ready only after assets and missions from both games are on the headset', async () => {
  const game = getCatalog().find((entry) => entry.id === 'battlefront-1-2-vr');
  assert.equal(packages[game.id], 'com.bilko.openbfvr');
  const files = new Map([
    ['/sdcard/Android/data/com.bilko.openbfvr/files/missions', 'bf1_bes1_con.ron'],
    ['/sdcard/Android/data/com.bilko.openbfvr/files/assets_baked/common_bf2/hud', '1playerhud.ron'],
  ]);
  const adb = { async run(args) {
    if (args.includes('pm')) return 'package:com.bilko.openbfvr';
    if (args.includes('dumpsys')) return 'versionName=0.1.0-beta';
    return files.get(args.at(-1)) || '';
  } };
  assert.equal((await inspectDevice(adb, 'Quest', [game]))[game.id].dataReady, false);
  files.set('/sdcard/Android/data/com.bilko.openbfvr/files/missions', 'bf1_bes1_con.ron\nbf2_cor1_con.ron');
  assert.equal((await inspectDevice(adb, 'Quest', [game]))[game.id].dataReady, true);
});

test('Battlefront creates its nested directories before copying and verifies missions from both games', async (t) => {
  const game = getCatalog().find((entry) => entry.id === 'battlefront-1-2-vr');
  const [item] = game.data;
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-battlefront-'));
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5 }));
  for (const relative of item.requiredPaths) {
    const file = path.join(root, relative);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, 'data');
  }
  await fs.writeFile(path.join(root, 'Cargo.toml'), '');
  const menu = 'assets_baked/common_bf2/hud/hudtransforms.ron';
  await fs.writeFile(path.join(root, menu), 'menu');
  const calls = [];
  const adb = { async run(args) {
    calls.push(args);
    // All three old readiness probes pass, but the nested menu file was lost.
    if (args.includes('find')) return item.requiredPaths.map((name) => '4 ' + item.destination + name).join('\n');
    return args.includes('stat') ? '4' : '';
  } };
  await transferBattlefrontData(adb, 'Quest', root, item);
  const firstPush = calls.findIndex((args) => args.includes('push'));
  assert.ok(firstPush > 0);
  assert.ok(calls[0].includes("'/sdcard/Android/data/com.bilko.openbfvr/files/assets_baked/common_bf2/hud'"));
  assert.deepEqual(calls[firstPush].slice(0, 4), ['-s', 'Quest', 'push', '--sync']);
  assert.equal(calls.filter((args) => args.includes('--sync')).length, 3);
  assert.deepEqual(calls.filter((args) => args.includes('push') && !args.includes('--sync')),
    [['-s', 'Quest', 'push', path.join(root, menu), item.destination + menu]]);
  assert.equal(calls.some((args) => args.some((arg) => arg.includes('Cargo.toml'))), false);
  assert.ok(calls.some((args) => args.includes('chmod')));
  adb.run = async (args) => args.includes('find') ? item.requiredPaths.map((name) => '4 ' + item.destination + name).join('\n')
    : args.includes('stat') ? '2' : '';
  await assert.rejects(transferBattlefrontData(adb, 'Quest', root, item), /transfer is incomplete.*hudtransforms/);
});

test('Allied Assault creates directories for loose sounds and detects a partial WAV transfer', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-openmohaa-sound-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const relative = 'sound/voice set/dialog.wav';
  const local = path.join(root, relative);
  await fs.mkdir(path.dirname(local), { recursive: true });
  await fs.writeFile(local, 'wave');
  const remote = '/sdcard/Android/data/org.openmoh.openmohaa/files/main/';
  const calls = [];
  const adb = { run: async (args) => {
    calls.push(args);
    if (args.includes('--sync')) throw new Error('failed to copy dialog.wav');
    if (args.includes('find')) return '2 ' + remote + relative;
    return args.includes('stat') ? '4' : '';
  } };
  const files = await transferQuestDataDirectories(adb, 'Quest', root, remote, ['sound'], () => {});
  assert.deepEqual(files, [relative]);
  assert.ok(calls[0].includes("'" + remote + "sound/voice set'"));
  assert.ok(calls.some((args) => args[2] === 'push' && args[3] === local && args[4] === remote + relative));
  assert.ok(calls.some((args) => !args.includes('find') && args.includes('stat') && args.at(-1) === "'" + remote + relative + "'"));
});

test('Battlefront and Allied Assault never re-copy matching files or unrelated files from the headset', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-verified-tree-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, 'sound'));
  await fs.writeFile(path.join(root, 'sound', 'voice.wav'), 'wave');
  const remote = '/sdcard/Android/data/org.openmoh.openmohaa/files/main/';
  const adb = { run: async (args) => {
    if (args.includes('find')) return '4 ' + remote + 'sound/voice.wav\n1024 ' + remote + 'sound/unrelated.wav';
    if (args.includes('push') && !args.includes('--sync')) throw new Error('unnecessary push');
    return '';
  } };
  assert.deepEqual(await transferQuestDataDirectories(adb, 'Quest', root, remote, ['sound']), ['sound/voice.wav']);
});

test('owned game data goes to creator-specified headset paths', () => {
  const catalog = getCatalog();
  const cases = [
    ['wipeout-pure-vr', 'iso', 'C:\\Games\\Wipeout Pure.iso', '/sdcard/Android/data/online.portroyale.wipeoutpurevr/files/import/Wipeout Pure.iso'],
    ['star-wars-arcade-vr', 'rom', 'C:\\Games\\starwars.zip', '/sdcard/Android/data/com.cyberheater.starwars/files/starwars.zip'],
  ];
  for (const [id, key, file, destination] of cases) {
    const game = catalog.find((entry) => entry.id === id);
    const plan = buildInstallPlan(game, { serial: 'Q3', apkPath: 'C:\\Mods\\port.apk', files: { [key]: file } });
    assert.equal(plan.at(-1).args.at(-1), destination, id);
  }
  for (const [id, key, folder, entry, destination] of [
    ['openmw-quest-vr', 'game', 'C:\\Games\\Morrowind', 'Data Files', '/sdcard/Morrowind/'],
    ['ankh-vr', 'game', 'C:\\Games\\Ultima IV', 'AVATAR.EXE', '/sdcard/Android/data/com.SwivelChairGames.ANKHVR/files/u4/'],
  ]) {
    const game = catalog.find((candidate) => candidate.id === id);
    const plan = buildInstallPlan(game, { serial: 'Q3', apkPath: 'C:\\Mods\\port.apk', files: { [key]: folder }, directoryEntries: { [key]: [entry] } });
    assert.equal(plan.at(-1).args.at(-1), destination, id);
  }
});
