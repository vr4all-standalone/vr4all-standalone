const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { getCatalog } = require('../src/catalog');
const { inspectDevice, packages } = require('../src/device-library');
const { buildInstallPlan } = require('../src/core');
const { verifyGameFile } = require('../src/file-verification');
const { creatorRelease, openCreatorAsset } = require('../src/creator-downloads');
const { checkInstallation, stageInstallation, paths } = require('../src/nfs5-data');
const { validateNmsInput, installNms, mergeConfig, sourceTree } = require('../src/nms-runner');
const games = Object.fromEntries(getCatalog().map(g => [g.id, g]));

async function temp(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-ports-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}
async function put(file, bytes = 'x') {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, bytes);
}

test('Stunt Race FX verifies the USA Rev 1 payload with exactly zero or 512 header bytes', async t => {
  const game = games['stunt-race-fx-vr'];
  const rom = game.data[0];
  assert.equal(rom.sha1, '781e376ff453a83c7bcf72339abe6b842efd9c86');
  const data = Buffer.alloc(rom.bytes, 1);
  const sample = { ...rom, sha1: crypto.createHash('sha1').update(data).digest('hex') };
  const file = path.join(await temp(t), 'USA.smc');
  await put(file, data);
  assert.equal((await verifyGameFile(game, sample, file)).level, 'hash');
  await put(file, Buffer.concat([Buffer.alloc(512), data]));
  assert.equal((await verifyGameFile(game, sample, file)).level, 'hash');
  await assert.rejects(verifyGameFile(game, rom, file), /revision/);
  await fs.appendFile(file, 'x');
  await assert.rejects(verifyGameFile(game, sample, file), /bytes/);
  const plan = buildInstallPlan(game, { serial: 'Q', apkPath: 'game.apk', files: { rom: file } });
  assert.equal(plan.find(s => s.args[2] === 'push').args.at(-1), '/sdcard/StuntRaceFX/USA.smc');
  const adb = { run: async args => args.includes('pm') ? 'package:' + packages[game.id] : args.includes('ls') ? 'USA.smc' : 'versionName=1.0' };
  assert.equal((await inspectDevice(adb, 'Q', [game]))[game.id].dataReady, true);
});

test('the Stunt Race FX download cannot follow a different itch upload', async () => {
  const asset = creatorRelease('stunt-race-fx-vr');
  const mirror = 'https://itchio-mirror.' + 'a'.repeat(32) + '.r2.cloudflarestorage.com';
  const fetch = suffix => async url => String(url) === asset.downloadUrl ? Response.json({ url: mirror + suffix }) :
    new Response('ok', { headers: { 'content-length': String(asset.size) } });
  assert.ok((await openCreatorAsset(asset, fetch('/upload2/game/5803329/22163500'))).ok);
  await assert.rejects(openCreatorAsset({ ...asset, mirrorPath: '/other' }, fetch('/other')), /unavailable/);
});

test('NFS5 VR stages only verified assets and preserves the original PC installation', async t => {
  const root = await temp(t);
  for (const file of paths) {
    const bytes = Buffer.alloc(1100);
    if (file.endsWith('.fsh')) bytes.write('SHPI');
    if (file.endsWith('.crp')) bytes.writeUInt32BE(0x10fb0000);
    if (file.endsWith('.loc')) bytes.write('LOCH');
    await put(path.join(root, file.toLowerCase()), bytes);
  }
  await put(path.join(root, 'saves', 'driver'));
  const stage = await stageInstallation(root);
  t.after(() => fs.rm(stage.directory, { recursive: true, force: true }));
  assert.deepEqual((await fs.readdir(stage.path)).sort(), ['FEData', 'GameData']);
  await checkInstallation(stage.path);
  await put(path.join(root, 'gamedata', 'render', 'common.fsh'), Buffer.alloc(1100));
  await assert.rejects(checkInstallation(root), /header/);
  await fs.unlink(path.join(root, 'gamedata', 'render', 'common.fsh'));
  await assert.rejects(checkInstallation(root), /Missing/);
  const game = games['nfs5-vr'];
  const args = { serial: 'Q', apkPath: 'app.apk' };
  assert.throws(() => buildInstallPlan(game, args), /Select one/);
  const plan = buildInstallPlan(game, { ...args, files: { disc: 'race.iso' } });
  assert.equal(plan.at(-1).args.at(-1), '/sdcard/Android/data/io.github.nfs5vr/files/disc/PorscheUnleashed.iso');
  for (const [sector, offset] of [[2048, 0], [2352, 16], [2352, 24]]) {
    const image = path.join(root, sector === 2048 ? 'game.iso' : 'game.bin');
    const sample = Buffer.alloc(40000);
    await put(image, sample);
    await assert.rejects(verifyGameFile(game, game.data[1], image), /single-track/);
    sample.write('CD001', sector * 16 + offset + 1);
    await put(image, sample);
    assert.equal((await verifyGameFile(game, game.data[1], image)).level, 'format');
  }
});

test('NMS rejects modified source and leaves other Winlator builds alone', async t => {
  await assert.rejects(sourceTree(await temp(t), async () => new Response('wrong zip')), /checksum/);
  const input = { nmsSetupOnly: true, serial: 'Q' };
  const adb = { run: async args => {
    if (args.includes('getprop')) return 'Quest 3';
    if (args.includes('list')) return 'package:com.winlator.cmod';
    if (args.includes('dumpsys')) return 'versionCode=22 versionName=dawn-40';
    assert.fail('No writes allowed');
  } };
  await assert.rejects(installNms({ input, adb }), /untouched/);
  let installed = false;
  adb.run = async args => {
    if (args.includes('getprop')) return 'Quest 3';
    if (args.includes('list')) return installed ? 'package:com.winlator.cmod' : '';
    if (args.includes('dumpsys')) return 'versionCode=24 versionName=dawn-42';
    assert.deepEqual(args, ['-s', 'Q', 'install', '-R', 'test.apk']);
    installed = true;
  };
  const releases = { download: async r => { assert.equal(r.size, 971495156); return 'test.apk'; } };
  const result = await installNms({ input, adb, releases, inspectApk: async () => 'com.winlator.cmod' });
  assert.equal(result.runtimeOnly, true);
  assert.ok(installed);
});

test('NMS Steam and GOG builds target only the selected Quest, reuse the local key and redact Steam details', async t => {
  const workspaceRoot = await temp(t);
  const gamePackage = path.join(workspaceRoot, 'Game with spaces');
  await put(path.join(gamePackage, 'Binaries/NMS.exe'));
  await put(path.join(gamePackage, 'GAMEDATA/PCBANKS/base.pak'));
  await put(path.join(gamePackage, 'Binaries/steam_api64.dll'));
  const input = { gamePackage, serial: 'QuestA' };
  await assert.rejects(validateNmsInput(input), /SteamID64/);
  input.account = 'sample_user';
  input.steamId = '76561190000000000';
  const logs = [];
  let keyCount = 0;
  let steam = true;
  const getSource = async temp => path.join(temp, 'project');
  const run = async (cmd, args, { cwd, onLine }) => {
    if (cmd === 'wsl.exe' && args.includes('pwd')) return { code: 0, stdout: '/mnt/c/Game with spaces\n' };
    assert.equal(cmd, steam ? 'wsl.exe' : 'python3');
    assert.equal(args.includes('--account'), steam);
    assert.equal(args.includes('--push-game'), false);
    assert.equal(args[args.indexOf('--game') + 1], steam ? '/mnt/c/Game with spaces' : await fs.realpath(gamePackage));
    onLine(args.join(' '));
    const build = path.join(cwd, 'build');
    const key = path.join(build, 'app.keystore');
    if (!await fs.stat(key).catch(() => null)) { keyCount++; await put(key); }
    await put(path.join(build, 'NMS-VR.apk'));
    await put(path.join(build, 'headset/NMS-Standalone-Test/Binaries/vulkan-1.dll'));
    for (const name of ['nms-vr.desktop', 'run-nms-vr.cmd', 'openxr_wxr_64.0319.dll', 'vk_shim.cfg',
      ...(steam ? ['SteamSetup.exe', 'steam-signin.desktop', 'steam-signin.cmd', 'ipc_helper32.exe'] : [])])
      await put(path.join(build, 'headset/NMS-Steam-Client-Startup-02', name));
    return { code: 0 };
  };
  const initial = 'keep=yes\neye_size=1920x1080\ntracking_source=old\n';
  assert.equal(mergeConfig(mergeConfig(initial)), mergeConfig(initial));
  const commands = [];
  const adb = { run: async args => {
    assert.deepEqual(args.slice(0, 2), ['-s', input.serial]);
    commands.push(args[3]);
    if (args.includes('ro.product.model')) return 'Quest 3';
    if (args.includes('list')) return 'package:com.winlator.cmod';
    if (args.includes('dumpsys')) return 'versionName=dawn-42\nversionCode=24';
    if (args.includes('cat')) return initial;
    if (args.includes('stat') && args.includes('%s')) {
      if (args.at(-1).includes('conf.txt')) return String(Buffer.byteLength(mergeConfig(initial)));
      return args.slice(6).map(() => '1').join('\n');
    }
    return '';
  } };
  const launch = () => installNms({ input, adb, workspaceRoot, run, getSource, onLog: l => logs.push(l),
    inspectApk: async () => 'io.github.obeypalantir.nmsvr', platform: steam ? 'win32' : 'linux' });
  assert.equal((await launch()).packageId, 'io.github.obeypalantir.nmsvr');
  await put(path.join(gamePackage, 'goggame-42.info'));
  steam = false;
  assert.equal((await validateNmsInput(input)).account, undefined);
  await launch();
  assert.ok(commands.indexOf('cp') < commands.indexOf('mv'));
  assert.equal(keyCount, 1);
  assert.deepEqual(await fs.readdir(path.join(workspaceRoot, 'nms-standalone-vr')), ['app.keystore']);
  assert.doesNotMatch(logs.join(' '), /sample_user|76561190000000000/);
});
