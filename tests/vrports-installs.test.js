const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { getCatalog } = require('../src/catalog');
const { packages, inspectDevice } = require('../src/device-library');
const { buildInstallPlan } = require('../src/core');
const { GitHubReleases } = require('../src/releases');
const { creatorRelease, openCreatorAsset } = require('../src/creator-downloads');
const { installSimpsonsEffects } = require('../src/simpsons-mr');
const { launchBuilder } = require('../src/lunacid-runner');
const { platformSupport } = require('../src/platform-support');

const catalog = getCatalog();
const game = (id) => catalog.find((item) => item.id === id);

test('pinned downloads use known URLs, filenames, sizes and digests for cache and refresh', async () => {
  const releases = new GitHubReleases(os.tmpdir());
  for (const id of ['ut99-quest', 'ppsspp-vr', 'cod4-vrports', 'paper-mario-online-vr', 'lsd-vr-beta']) {
    const port = game(id);
    const latest = await releases.latest(port.source);
    assert.equal((await releases.cachedLatest(port.source)).assetName, latest.assetName);
    assert.match(latest.digest, /^sha256:[a-f0-9]{64}$/);
    assert.ok(latest.size > 0 && packages[id]);
    const zip = port.sourceArchive === 'single-apk';
    assert.ok(releases.targetFor(latest, zip).endsWith(latest.assetName));
    for (const field of ['downloadUrl', 'assetName', 'digest', 'size']) {
      assert.throws(() => releases.targetFor({ ...latest, [field]: 'changed' }, zip), /verified build/);
    }
  }
  assert.throws(() => creatorRelease('random'), /Unknown/);
});

test('CoD 4 and Paper Mario accept a MediaFire 302 straight to the pinned ZIP', async () => {
  for (const key of ['cod4-xr', 'paperboat-online']) {
    const release = creatorRelease(key);
    const url = 'https://download2276.mediafire.com/token/' + release.id + '/' + release.assetName;
    const response = await openCreatorAsset(release, async (target, options) => {
      if (String(target) === release.downloadUrl) {
        if (options.redirect === 'error') throw new TypeError('fetch failed');
        assert.equal(options.redirect, 'manual');
        return Response.redirect(url, 302);
      }
      assert.equal(String(target), url);
      assert.equal(options.redirect, 'error');
      return new Response('zip', { headers: { 'content-length': String(release.size) } });
    });
    assert.equal(await response.text(), 'zip');
  }
});

test('MediaFire redirects cannot switch protocol, credentials, port, host or file', async () => {
  const release = creatorRelease('cod4-xr');
  const url = 'https://download123.mediafire.com/token/' + release.id + '/' + release.assetName;
  for (const target of [url.replace('https:', 'http:'), url.replace('//', '//user@'),
    url.replace('.com/', '.com:8080/'), url.replace('.com/', '.com.example.org/'),
    url.replace(release.id, 'other'), url + '.exe', 'invalid', null]) {
    await assert.rejects(openCreatorAsset(release, async (source) => {
      assert.equal(String(source), release.downloadUrl);
      return new Response(null, { status: 302, headers: target ? { location: target } : {} });
    }), /verified Quest/);
  }
});

test('MediaFire connection failures identify the service, cause and local alternative', async () => {
  await assert.rejects(openCreatorAsset(creatorRelease('paperboat-online'), async () => {
    throw new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } });
  }), /MediaFire.*ENOTFOUND.*Local APK/);
});

test('VRPorts allows only the expected MediaFire archive and refuses unexpected redirects or sizes', async () => {
  const release = creatorRelease('cod4-xr');
  const valid = 'https://download123.mediafire.com/temporary/' + release.id + '/' + release.assetName;
  const get = (link, size = release.size) => openCreatorAsset(release, async (url, options) => {
    if (String(url) === release.downloadUrl) return new Response('<a href="' + link + '" id="downloadButton">');
    assert.equal(String(url), valid);
    assert.equal(options.redirect, 'error');
    return { ok: true, headers: { get: () => String(size) } };
  });
  assert.ok((await get(valid)).ok);
  await assert.rejects(get(valid.replace('mediafire.com', 'mediafire.com.example.org')), /verified Quest/);
  await assert.rejects(get(valid.replace(release.id, 'another')), /verified Quest/);
  await assert.rejects(get(valid, 1), /Unexpected/);
});

test('ROM imports and PC folders target the right location and require original game data', async () => {
  for (const [id, destination] of [
    ['paper-mario-online-vr', '/sdcard/Download/Paper-Mario-USA.z64'],
    ['wario-land-4-vr', '/sdcard/Download/Wario-Land-4.gba'],
    ['lunacid-vr', '/sdcard/Android/obb/com.AkumaKira.LunacidVR/main.1.com.AkumaKira.LunacidVR.obb'],
    ['cod4-vrports', '/sdcard/Download/COD4/Data/'],
    ['simpsons-hit-run-diorama-mr', '/sdcard/SimpsonsHitRun/'],
  ]) {
    const port = game(id);
    const item = port.data[0];
    const input = { serial: 'Q3', apkPath: path.resolve('mod.apk'), files: {}, directoryEntries: { game: item.requiredDirectories } };
    assert.throws(() => buildInstallPlan(port, input), /Select/);
    if (item.id === 'rom') assert.match(item.sha1, /^[a-f0-9]{40}$/);
    input.files[item.id] = path.resolve('owned' + (item.extensions?.[0] || ''));
    const steps = buildInstallPlan(port, input);
    assert.ok(steps.some(({ args }) => args[2] === 'push' && args.at(-1) === destination), id);
    assert.ok(steps.every(({ args }) => args[0] === '-s' && args[1] === 'Q3'));
    const missing = await inspectDevice({ run: async (args) => args.includes('pm') ? 'package:' + packages[id] : '' }, 'Q3', [port]);
    assert.equal(missing[id].dataReady, false, id);
  }
});

test('Galatea correction only transfers generated P3D files and checks the copies', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'simpsons-mr-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, 'art', 'cars'), { recursive: true });
  const source = path.join(root, 'art', 'cars', 'test.p3d');
  await fs.writeFile(source, 'original');
  const pushed = [];
  await installSimpsonsEffects({ folder: root, serial: 'chosen', workspaceRoot: root, onLog() {},
    releases: { downloadTool: async (tool) => { assert.match(tool.digest, /^sha256:[a-f0-9]{64}$/); return 'builder'; } },
    run: async (tool, [flag, art, output]) => {
      assert.equal(flag, '--build-additive-overlay');
      assert.equal(art, path.join(root, 'art'));
      await fs.mkdir(path.join(output, 'cars'), { recursive: true });
      await fs.writeFile(path.join(output, 'cars', 'test.p3d'), 'corrected');
      await fs.writeFile(path.join(output, 'report.txt'), 'local only');
      return { code: 0 };
    },
    adb: { run: async (args) => {
      assert.equal(args[1], 'chosen');
      if (args.includes('stat')) return '9';
      pushed.push(args.at(-1));
    } },
  });
  assert.deepEqual(pushed, ['/sdcard/SimpsonsHitRun/art/cars/test.p3d']);
  assert.equal(await fs.readFile(source, 'utf8'), 'original');
  assert.deepEqual(await fs.readdir(root), ['art']);
});

test('Lunacid uses only the selected device, launches the local verified scripts and leaves sign-in outside the app', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'luna test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  assert.equal(platformSupport(game('lunacid-vr'), 'linux').localApkOnly, true);
  await assert.rejects(launchBuilder(root, 'darwin', "bad'serial"), /serial/);
  await launchBuilder(root, 'win32', 'Selected', async (_, args, options) => {
    assert.equal(options.cwd, root);
    assert.equal(options.env.ANDROID_SERIAL, 'Selected');
    assert.match(args.at(-1), /WaitForExit/);
    assert.match(await fs.readFile(path.join(root, 'vr4all.ps1'), 'utf8'), /setup\.ps1/);
  });
  await launchBuilder(root, 'darwin', 'Selected', async (_, args) => {
    const wrapper = await fs.readFile(args.at(-1), 'utf8');
    assert.match(wrapper, /ANDROID_SERIAL='Selected'/);
    assert.match(wrapper, /bash \.\/setup\.sh/);
    await fs.writeFile(path.join(root, '.vr4all-result'), '0');
  });
});
