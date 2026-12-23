const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { getCatalog } = require('../src/catalog');
const { selectRelease } = require('../src/core');
const { createApp } = require('../server');
const { inspectDevice } = require('../src/device-library');
const { sevenZipBinary } = require('./helpers/seven-zip');
const { validateLibertyInput, checkedRelease, buildManagerRequest, invokeCreatorManager, installLibertyCity } = require('../src/liberty-city-runner');
const { prepareMediaTools, managerEnvironment } = require('../src/liberty-media');

test('Liberty uses both local media tools or stages a complete verified pair if only ffmpeg is available', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'liberty test '));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const staging = path.join(root, 'new build');
  await fs.mkdir(staging);
  let downloads = 0;
  const params = { root, staging, searchPath: root, onLog: () => {},
    check: async file => (await fs.readFile(file, 'utf8').catch(() => '')) === 'ok',
    download: async options => {
      assert.match(options.url, /GyanD\/codexffmpeg\/releases\/download\/9.1\//);
      assert.match(options.sha256, /^[0-9a-f]{64}$/);
      downloads++;
      return options.destination;
    },
    unpack: async (_, dir) => {
      for (const name of ['ffmpeg.exe', 'ffprobe.exe']) await fs.writeFile(path.join(dir, name), 'ok');
    } };
  await fs.writeFile(path.join(root, 'ffmpeg.exe'), 'ok');
  const pair = await prepareMediaTools(params);
  assert.equal(downloads, 1);
  assert.equal(pair.Ffprobe, path.join(staging, 'media', 'ffprobe.exe'));
  assert.equal(pair.Ffmpeg, path.join(staging, 'media', 'ffmpeg.exe'));
  const env = managerEnvironment({ Path: 'original', OTHER: 'untouched' }, root, pair);
  assert.equal(env.Path, path.dirname(pair.Ffprobe) + path.delimiter + 'original');
  assert.equal(env.OTHER, 'untouched');
  assert.equal(env.LCVR_SETTINGS_DIR, root);
  await fs.writeFile(path.join(root, 'ffprobe.exe'), 'ok');
  assert.deepEqual(await prepareMediaTools(params), { Ffmpeg: path.join(root, 'ffmpeg.exe'), Ffprobe: path.join(root, 'ffprobe.exe') });
  assert.equal(downloads, 1);
});
const { prepareQuestManager, managerProject } = require('../src/liberty-headset');

test('Liberty City reports the manager cause instead of hiding it behind download progress', async () => {
  const script = 'console.log("Cloning into " + "x".repeat(800)); console.log("Manager failed: missing test resource"); process.exitCode = 1';
  await assert.rejects(invokeCreatorManager(process.execPath, ['-e', script], () => {}, os.tmpdir()), {
    message: 'Official Liberty City VR build failed (exit 1): Manager failed: missing test resource',
  });
});

test('Liberty City adapted builds include the resources read by AuxiliaryTools and OriginalXboxModels', () => {
  // The ordinary Quest 3 uses the vendor DLL. Only the rebuilt manager links sources
  // outside its project, where SDK resource auto-discovery cannot find EmbeddedTools.
  assert.match(managerProject, /<EmbeddedResource Include="\.\.\/tools\/manager\/EmbeddedTools\.resx" LogicalName="LibertyManager\.EmbeddedTools\.resources"/);
  assert.match(managerProject, /LogicalName="LibertyManager\.VehicleBridge\.py"/);
  assert.match(managerProject, /Link="xbox-disc\.json"/);
});

test('Liberty City stops before modifying the manager or downloading an SDK if the tool resource is missing or empty', async t => {
  const kit = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-liberty-tools-'));
  t.after(() => fs.rm(kit, { recursive: true, force: true }));
  const dir = path.join(kit, 'tools', 'manager');
  await fs.mkdir(dir, { recursive: true });
  const source = 'model.Output.Trim().Equals("Quest 3", StringComparison.OrdinalIgnoreCase)';
  await fs.writeFile(path.join(dir, 'Execution.cs'), source);
  for (const model of ['Quest 3S', 'Quest 2']) {
    await assert.rejects(prepareQuestManager({ kit, serial: 'test', model }), /EmbeddedTools\.resx/);
    assert.equal(await fs.readFile(path.join(dir, 'Execution.cs'), 'utf8'), source);
    await fs.writeFile(path.join(dir, 'EmbeddedTools.resx'), '');
  }
});

async function ownedPcFolder(root) {
  const game = path.join(root, 'GTA III');
  for (const name of ['data', 'TEXT', 'anim', 'models', 'movies', 'Audio']) await fs.mkdir(path.join(game, name), { recursive: true });
  for (const relative of ['data/main.scm', 'data/default.dat', 'data/gta3.dat', 'data/handling.cfg', 'data/weapon.dat',
    'models/gta3.img', 'models/gta3.dir', 'models/frontend.txd', 'models/menu.txd', 'models/fonts.txd',
    'anim/ped.ifp', 'anim/cuts.img', 'anim/cuts.dir', 'TEXT/american.gxt', 'Audio/sfx.RAW', 'Audio/sfx.SDT']) {
    await fs.writeFile(path.join(game, relative), 'owned game file');
  }
  return game;
}

test('Liberty City VR is a buildable GTA III card with the official Windows kit', () => {
  const game = getCatalog().find((entry) => entry.id === 'liberty-city-vr');
  assert.equal(game.gameName, 'Grand Theft Auto III');
  assert.equal(game.personalBuild.specialInstaller, true);
  assert.equal(game.source.repo, 'kornacious/liberty-city-vr');
  assert.match(game.source.assetPattern, /Windows-PCVR/);
  const current = { tag_name: 'v0.9.15', assets: [{ name: 'Liberty-City-VR-v0.9.15-Windows-PCVR-x64.zip', browser_download_url: 'https://github.com/kornacious/liberty-city-vr/releases/download/v0.9.15/Liberty-City-VR-v0.9.15-Windows-PCVR-x64.zip' }] };
  const kit = { tag_name: 'v0.9.5-setup.2', assets: [{ name: 'Liberty-City-VR-0.9.5-setup.2-Windows-PCVR-x64.zip', browser_download_url: 'https://github.com/kornacious/liberty-city-vr/releases/download/v0.9.5-setup.2/Liberty-City-VR-0.9.5-setup.2-Windows-PCVR-x64.zip' }] };
  assert.equal(selectRelease([current, kit], game.source)?.tag, kit.tag_name);
  assert.match(game.addedAt, /^2026-/);
});

test('Liberty City accepts a complete PC install or Xbox ISO, but rejects missing audio', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-liberty-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const game = await ownedPcFolder(root);
  assert.deepEqual(await validateLibertyInput({ gamePackage: game, serial: 'Quest-test' }), { gamePackage: game, serial: 'Quest-test', variant: 'pc', acceptSdkLicenses: false });
  const iso = path.join(root, 'owned-us-xbox.iso');
  await fs.writeFile(iso, 'disc');
  assert.equal((await validateLibertyInput({ gamePackage: iso, serial: 'Quest-test' })).variant, 'xbox');
  await fs.rm(path.join(game, 'Audio', 'sfx.SDT'));
  await assert.rejects(validateLibertyInput({ gamePackage: game, serial: 'Quest-test' }), /sfx.RAW.*sfx.SDT/);
});

test('Liberty City accepts an archive wrapping the complete owned PC game', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-liberty-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await ownedPcFolder(root);
  const archive = path.join(root, 'owned-gta3.zip');
  await promisify(execFile)(sevenZipBinary(), ['a', '-tzip', archive, 'GTA III'], { cwd: root, windowsHide: true });
  assert.equal((await validateLibertyInput({ gamePackage: archive, serial: 'QUEST3' })).variant, 'pc');
});

test('Liberty City manager request keeps build files separate and passes explicit SDK consent', () => {
  const request = buildManagerRequest({ gamePackage: 'C:\\Games\\GTA III', variant: 'pc', acceptSdkLicenses: true }, 'C:\\Kit', 'C:\\VR4ALL-build', 'C:\\adb.exe');
  assert.equal(request.Settings.Repository, 'C:\\Kit');
  assert.equal(request.Settings.Workplace, 'C:\\VR4ALL-build');
  assert.equal(request.Settings.GameDirectory, 'C:\\Games\\GTA III');
  assert.equal(request.Options.Target, 0);
  assert.equal(request.Options.InstallPcVariant, true);
  assert.equal(request.Options.AcceptSdkLicenses, true);
  assert.equal(request.Options.BuildOnly, false);
  const xbox = buildManagerRequest({ gamePackage: 'C:\\Games\\GTA3.iso', variant: 'xbox', acceptSdkLicenses: false }, 'C:\\Kit', 'C:\\VR4ALL-build', 'C:\\adb.exe');
  assert.equal(xbox.Options.InstallXboxVariant, true);
  assert.equal(xbox.Options.XboxIsoPath, 'C:\\Games\\GTA3.iso');
  assert.equal(xbox.Options.AcceptSdkLicenses, false);
});

test('Liberty City only runs the official digest-verified Windows kit', () => {
  const release = { tag: 'v0.9.5-setup.2', assetName: 'Liberty-City-VR-0.9.5-setup.2-Windows-PCVR-x64.zip',
    downloadUrl: 'https://github.com/kornacious/liberty-city-vr/releases/download/v0.9.5-setup.2/Liberty-City-VR-0.9.5-setup.2-Windows-PCVR-x64.zip', digest: `sha256:${'a'.repeat(64)}`, size: 105733780 };
  assert.deepEqual(checkedRelease(release), release);
  assert.throws(() => checkedRelease({ ...release, digest: null }), /SHA-256/);
  assert.throws(() => checkedRelease({ ...release, downloadUrl: release.downloadUrl.replace('kornacious', 'someone-else') }), /official/);
});

test('Liberty City runs the creator manager for one selected Quest 3 and checks installed data', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-liberty-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const gamePackage = await ownedPcFolder(root);
  const release = { tag: 'v0.9.5-setup.2', assetName: 'Liberty-City-VR-0.9.5-setup.2-Windows-PCVR-x64.zip',
    downloadUrl: 'https://github.com/kornacious/liberty-city-vr/releases/download/v0.9.5-setup.2/Liberty-City-VR-0.9.5-setup.2-Windows-PCVR-x64.zip', digest: `sha256:${'a'.repeat(64)}`, size: 105733780 };
  let request;
  const result = await installLibertyCity({ gamePackage, serial: 'Quest-test', acceptSdkLicenses: true, release,
    releases: { downloadPackage: async () => path.join(root, 'official.zip') },
    adb: { listDevices: async () => [{ serial: 'Quest-test', state: 'device' }], run: async () => 'Quest 3', getPath: () => path.join(root, 'adb.exe') },
    workspaceRoot: path.join(root, 'workspace'), platform: 'win32',
    extract: async (_archive, dest) => {
      const kit = path.join(dest, 'Liberty City VR Setup');
      await fs.mkdir(path.join(kit, 'Setup'), { recursive: true });
      await fs.mkdir(path.join(kit, 'overlay', 'android', 'app'), { recursive: true });
      await fs.writeFile(path.join(kit, 'Setup', 'LibertyManager.exe'), 'binary');
      await fs.writeFile(path.join(kit, 'overlay', 'android', 'app', 'build.gradle.kts'), 'source');
    },
    prepareMedia: async () => ({ Ffmpeg: 'test ffmpeg.exe', Ffprobe: 'test ffprobe.exe' }),
    invoke: async (_exe, args) => { request = JSON.parse(await fs.readFile(args[2], 'utf8')); return { code: 0, tail: [] }; },
    inspect: async () => ({ 'liberty-city-vr': { packageId: 'com.libertyvr.quest', dataReady: true } }) });
  assert.equal(request.Options.AcceptSdkLicenses, true);
  assert.equal(request.Settings.GameDirectory, gamePackage);
  assert.equal(request.Settings.Ffprobe, 'test ffprobe.exe');
  assert.equal(request.Settings.Ffmpeg, 'test ffmpeg.exe');
  assert.equal(result.packageId, 'com.libertyvr.quest');
  assert.equal(result.tag, release.tag);
});

test('Liberty City rejects unsupported headsets before downloading or building', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-liberty-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const gamePackage = await ownedPcFolder(root);
  const release = { tag: 'v0.9.5-setup.2', assetName: 'Liberty-City-VR-0.9.5-setup.2-Windows-PCVR-x64.zip',
    downloadUrl: 'https://github.com/kornacious/liberty-city-vr/releases/download/v0.9.5-setup.2/Liberty-City-VR-0.9.5-setup.2-Windows-PCVR-x64.zip', digest: `sha256:${'a'.repeat(64)}` };
  let downloads = 0;
  await assert.rejects(installLibertyCity({ gamePackage, serial: 'OTHER', release,
    releases: { downloadPackage: async () => { downloads++; } },
    adb: { listDevices: async () => [{ serial: 'OTHER', state: 'device' }], run: async () => 'Android Phone', getPath: () => 'C:\\adb.exe' },
    workspaceRoot: path.join(root, 'work'), platform: 'win32' }), /Quest 2, 3 or 3S/);
  assert.equal(downloads, 0);
});

test('Liberty City prepares the 3S manager for the selected serial and fails if the install was skipped', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-liberty-3s-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const tag = 'v0.9.5-setup.2';
  const assetName = 'Liberty-City-VR-0.9.5-setup.2-Windows-PCVR-x64.zip';
  const digest = 'sha256:4e6e60991f193eada6eb77681f35d67ff022b8d89103b6600b7f9da04c68766b';
  const serial = 'QUEST3S';
  const steps = [];
  const options = {
    gamePackage: await ownedPcFolder(root), serial, platform: 'win32', workspaceRoot: path.join(root, 'work'),
    release: { tag, assetName, digest, downloadUrl: `https://github.com/kornacious/liberty-city-vr/releases/download/${tag}/${assetName}` },
    releases: { downloadPackage: async () => 'verified.zip' },
    adb: { listDevices: async () => [{ serial, state: 'device' }], getPath: () => path.join(root, 'adb.exe'),
      run: async () => 'Quest 3S\r\n' },
    extract: async (_, dest) => {
      const kit = path.join(dest, 'Liberty City VR Setup');
      for (const name of ['Setup/LibertyManager.exe', 'overlay/android/app/build.gradle.kts']) {
        await fs.mkdir(path.dirname(path.join(kit, name)), { recursive: true });
        await fs.writeFile(path.join(kit, name), 'fixture');
      }
    },
    prepareManager: async ({ serial, model }) => steps.push(['prepare', serial, model]),
    prepareMedia: async () => ({ Ffmpeg: 'ffmpeg.exe', Ffprobe: 'ffprobe.exe' }),
    invoke: async (_, args) => {
      const { Options } = JSON.parse(await fs.readFile(args[2], 'utf8'));
      steps.push([args[1], Options.InstallPcVariant, Options.BuildOnly]);
      return { code: 0, tail: ['No authorized, responsive Quest 3 found. Device deployment skipped.'] };
    },
    inspect: async () => ({ 'liberty-city-vr': { packageId: 'com.libertyvr.quest', dataReady: true } }),
  };
  await assert.rejects(installLibertyCity(options), /deployment skipped/i);
  assert.deepEqual(steps, [['prepare', serial, 'Quest 3S'], ['BuildAndInstall', true, false]]);
  options.invoke = async () => ({ code: 0, tail: ['Complete'] });
  assert.equal((await installLibertyCity(options)).packageId, 'com.libertyvr.quest');
  options.adb.run = async () => 'Quest 2';
  await installLibertyCity(options);
  assert.deepEqual(steps.at(-1), ['prepare', serial, 'Quest 2']);
  await assert.rejects(installLibertyCity({ ...options, release: { ...options.release, digest: 'sha256:' + '0'.repeat(64) } }), /not been checked/);
  options.adb.listDevices = async () => [{ serial, state: 'device' }, { serial: 'OTHER', state: 'device' }];
  await assert.rejects(installLibertyCity(options), /exactly one authorized/);
});

test('Liberty City card queues its own installer and records the official build tag', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-liberty-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const gamePackage = await ownedPcFolder(root);
  const calls = [];
  // Reproduce a slow settings write while the UI is polling the job.
  const writeFile = fs.writeFile;
  t.mock.method(fs, 'writeFile', async (file, data, ...args) => {
    if (file === path.join(root, 'settings.json') && String(data).includes('v0.9.5-setup.2')) {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    return writeFile(file, data, ...args);
  });
  const app = createApp({ platform: 'win32', settingsPath: path.join(root, 'settings.json'),
    adb: { listDevices: async () => [{ serial: 'QUEST3', state: 'device' }] },
    releases: { latest: async () => ({ tag: 'v0.9.5-setup.2' }) },
    libertyInstaller: async (input) => { calls.push(input); return { packageId: 'com.libertyvr.quest', tag: input.release.tag }; },
  });
  t.after(() => app.server.close());
  const request = (method, url, payload) => new Promise((resolve) => {
    const req = Readable.from(payload === undefined ? [] : [JSON.stringify(payload)]);
    req.method = method; req.url = url;
    req.headers = { host: '127.0.0.1:4173', 'content-type': 'application/json', 'x-questdesk-token': app.token };
    app.server.emit('request', req, { writeHead(status) { this.status = status; }, end(body) { resolve({ status: this.status, body: body ? JSON.parse(body) : null }); } });
  });
  const started = await request('POST', '/api/personal-build', { gameId: 'liberty-city-vr', serial: 'QUEST3', gamePackage, acceptSdkLicenses: true });
  assert.equal(started.status, 202, JSON.stringify(started.body));
  let job;
  for (let i = 0; i < 50; i++) {
    job = (await request('GET', `/api/jobs/${started.body.job.id}`)).body.job;
    if (!['queued', 'running'].includes(job.status)) break;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.equal(job.status, 'success', job.error);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].serial, 'QUEST3');
  assert.equal(calls[0].acceptSdkLicenses, true);
  assert.equal(calls[0].workspaceRoot, path.join(root, 'builds', 'liberty-city-vr'));
  const saved = JSON.parse(await fs.readFile(path.join(root, 'settings.json'), 'utf8'));
  assert.equal(saved.installed.QUEST3['liberty-city-vr'].tag, 'v0.9.5-setup.2');
  assert.equal(saved.jobHistory.find(entry => entry.id === job.id)?.status, 'success');
});

test('Liberty City is ready only when the Quest has a complete PC or Xbox variant', async () => {
  let hasVariant = false;
  const adb = { run: async (args) => {
    if (args.includes('pm')) return 'package:com.libertyvr.quest';
    if (args.includes('dumpsys')) return 'versionName=0.9.5';
    if (args.includes('ls')) return hasVariant && args.at(-1).endsWith('/pc') ? 'VARIANT_INFO.txt' : '';
    return '';
  } };
  const game = getCatalog().find((entry) => entry.id === 'liberty-city-vr');
  assert.equal((await inspectDevice(adb, 'QUEST3', [game]))[game.id].dataReady, false);
  hasVariant = true;
  assert.equal((await inspectDevice(adb, 'QUEST3', [game]))[game.id].dataReady, true);
});
