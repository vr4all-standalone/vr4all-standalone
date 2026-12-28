const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { runCreatorBuilder, prepareBuilder } = require('../src/creator-builder');
const { platformSupport } = require('../src/platform-support');
const { getCatalog } = require('../src/catalog');
const { buildCatalog } = require('../quest/catalog');
const { verifyGameFile } = require('../src/file-verification');
const { selectRelease, buildInstallPlan } = require('../src/core');
const { ensureRacerFolder, verifyRacerCartridge, copyRacerBook } = require('../src/racer-n64');
const builders = require('../src/creator-builders.json');
const catalog = getCatalog();
const byId = id => catalog.find(g => g.id === id);
const quest = buildCatalog(catalog);

test('creator tools are pinned, PC-only for headset updates and platform-specific', () => {
  for (const [id, assets] of Object.entries(builders)) {
    const game = byId(id);
    assert.ok(game.interactiveBuild && game.creatorBuilder && game.video.youtubeId);
    const card = quest.find(c => c.id === id);
    assert.equal(card.updates.length, 0);
    assert.equal(card.pc.length, 1);
    assert.equal(card.install, undefined);
    assert.equal(platformSupport(game, 'linux').supported, false);
    assert.equal(platformSupport(game, 'darwin', { arch: 'x64' }).supported, false);
    assert.equal(platformSupport(game, 'darwin', { arch: 'arm64' }).supported, ['repo-quest-vr', 'peak-quest-vr'].includes(id));
    assert.equal(platformSupport(game, 'win32').supported, true);
    for (const [platform, asset] of Object.entries(assets)) {
      assert.equal(asset.downloadUrl, game.projectUrl + '/releases/download/' + asset.tag + '/' + asset.assetName);
      assert.match(asset.digest, /^sha256:[a-f0-9]{64}$/);
      assert.match(asset.exeSha256, /^[a-f0-9]{64}$/);
      assert.equal(platformSupport(game, platform, { arch: 'arm64' }).builderName, asset.assetName);
    }
  }
  assert.match(builders['vampire-survivors-vr'].win32.assetName, /Pico4-test41/);
});

test('misdirected, changed or unverified installer downloads cannot start a builder', async () => {
  const game = byId('vampire-survivors-vr');
  const options = { game, serial: 'Q', platform: 'win32', onLog: () => {},
    releases: { downloadPackage: async () => { throw new Error('unexpected download'); } },
    adb: { listDevices: async () => [{serial: 'other', state: 'device'}] } };
  await assert.rejects(runCreatorBuilder(options), /only the selected/);
  await assert.rejects(runCreatorBuilder({ ...options, platform: 'darwin', arch: 'arm64' }), /No verified/);
  await assert.rejects(prepareBuilder(builders[game.id].win32, __filename, os.tmpdir()), /failed verification/);
});

test('ViiSports uses the existing verified builder without Steam flags and keeps user backups', async t => {
  const game = byId('viisports-resort');
  const card = quest.find(c => c.id === game.id);
  assert.deepEqual(card.pc, ['org.viisports.quest']);
  assert.equal(game.console, 'Wii');
  assert.equal(game.genre, 'Sports');
  const asset = builders[game.id].win32;
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-resort-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const folder = path.join(root, 'viisports-resort-' + asset.tag, 'ViiSportsBuilder');
  const exe = path.join(folder, 'ViiSportsBuilder.exe');
  await fs.mkdir(path.join(folder, 'kit'), { recursive: true });
  await fs.writeFile(path.join(folder, '..', '.vr4all-kit'), asset.digest);
  await fs.writeFile(exe, 'fixture');
  const keep = path.join(folder, 'save-backups');
  await fs.mkdir(keep);
  await fs.writeFile(path.join(keep, 'test.zip'), 'saves');
  const calls = [];
  const options = { game, platform: 'win32', workspaceRoot: root, serial: 'Q', onLog() {},
    adb: { listDevices: async () => [{serial: 'Q', state: 'device'}], run: async args => args.includes('dumpsys') ? 'lastUpdateTime=unchanged' : '' },
    launch: async (file, args, opts) => { calls.push([file, args, opts.cwd, opts.env.ANDROID_SERIAL]); } };
  await assert.rejects(runCreatorBuilder(options), /verified release/);
  assert.equal(calls.length, 0);
  const original = asset.exeSha256;
  try {
    asset.exeSha256 = createHash('sha256').update('fixture').digest('hex');
    await runCreatorBuilder(options);
    assert.deepEqual(calls, [[exe, [], folder, 'Q']]);
    assert.equal(await fs.readFile(path.join(keep, 'test.zip'), 'utf8'), 'saves');
  } finally { asset.exeSha256 = original; }
});

test('N64 Racer takes the Quest ZIP and USA cartridge separately from GOG RacerQuest', async t => {
  const game = byId('swe1r-n64-vr');
  const [item] = game.data;
  assert.equal(item.n64Sha1, '3542d5597c8a56ea8f5c63bceae97a24c4c08d58');
  const card = quest.find(c => c.id === game.id);
  assert.equal(card.install, undefined);
  const [update] = card.updates;
  assert.equal(update.pkg, 'net.gameordie.swe1rn64');
  assert.notEqual(update.pkg, quest.find(c => c.id === 'racerquest').updates[0].pkg);
  const assets = ['SWE1R-N64-1.0.4-Windows.zip', 'Star.Wars.Episode.I.Racer.N64.Installer.exe', path.basename(update.url)]
    .map(name => ({ name, browser_download_url: new URL(name, update.url).href, size: 12345 }));
  const release = selectRelease([{tag_name: update.tag, assets}], game.source);
  assert.equal(release.downloadUrl, update.url);
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-swe-'));
  t.after(() => fs.rm(tmp, {recursive:true, force:true}));
  const serial = 'Q3';
  const apkPath = 'SWE1R-N64.apk';
  assert.throws(() => buildInstallPlan(game, {serial, apkPath}), /cartridge/);
  assert.equal(buildInstallPlan(game, {serial, apkPath, reuseExistingData:true}).length, 1);
  const rom = Buffer.alloc(64);
  rom.writeUInt32BE(0x80371240);
  const fixture = { ...item, bytes: rom.length, n64Sha1: createHash('sha1').update(rom).digest('hex') };
  for (const [ext, bytes] of [['z64',rom], ['v64', Buffer.from(rom).swap16()], ['n64', Buffer.from(rom).swap32()]]) {
    const file = path.join(tmp, 'my cart.' + ext);
    await fs.writeFile(file, bytes);
    await assert.rejects(verifyGameFile(game, item, file), /33554432/);
    assert.equal((await verifyGameFile(game, fixture, file)).level, 'hash');
    const plan = buildInstallPlan(game, {serial, apkPath, files: {rom: file}});
    const remote = plan.at(-1).args.at(-1);
    assert.equal(remote, item.destination + 'Racer-USA.' + ext);
    const digest = createHash('sha1').update(bytes).digest('hex');
    await verifyRacerCartridge({run: async () => digest + '  ' + remote}, serial, file, remote);
    await assert.rejects(verifyRacerCartridge({run: async () => 'wrong'}, serial, file, remote), /did not match/);
  }
});

test('N64 Racer leaves an initialized app alone and cleans its own staging directory on failed book copy', async () => {
  const calls = [];
  const adb = {run: async args => {
    calls.push(args);
    if (args.includes('cp')) throw new Error('device offline');
    return 'ready';
  }};
  await ensureRacerFolder(adb, 'Q3', () => {});
  assert.equal(calls.length, 1);
  await assert.rejects(copyRacerBook(adb, 'Q3', '/bundle', () => {}), /device offline/);
  assert.ok(calls.some(args => args.includes('push') && args.at(-1).endsWith('/controllers')));
  assert.equal(calls.at(-1).at(-1), calls[1].at(-1));
  assert.match(calls.at(-1).at(-1), /^\/data\/local\/tmp\/vr4all-swe1r-[a-f0-9-]+$/);
});
