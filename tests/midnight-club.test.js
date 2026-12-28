const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs/promises');
const { createHash } = require('node:crypto');
const { getCatalog } = require('../src/catalog');
const { selectRelease } = require('../src/core');
const { platformSupport } = require('../src/platform-support');
const { installMidnightClub, filesDir, discPath } = require('../src/midnight-club-runner');
const { inspectDevice, packages } = require('../src/device-library');
const { sevenZipBinary } = require('./helpers/seven-zip');
const runFile = require('node:util').promisify(require('node:child_process').execFile);

const game = getCatalog().find(item => item.id === 'midnight-club-3-remix-vr');
const pkg = packages[game.id];
const payload = {
  name: 'MC3-Remix-VR.zip',
  browser_download_url: 'https://github.com/HavelisCZ/midnight-club-3-remix-vr/releases/download/v1.1.0/MC3-Remix-VR.zip',
  digest: 'sha256:ebf50bcf2f0c355c4bccef53d8ddbbd0d743aadebcfc5afb183c894e0acd49fd',
};
const release = selectRelease(['v2.0.0', 'v1.1.0'].map(tag_name => ({ tag_name, assets: [payload] })), game.source);

test('MC3 selects the inspected kit, describes the disc and only offers a Windows build', () => {
  assert.equal(release.tag, 'v1.1.0');
  assert.equal(game.console, 'Xbox');
  assert.equal(game.genre, 'Racing');
  assert.match(game.personalBuild.copyRequirement, /Remix .*Xbox.*Europe.*ISO/);
  assert.match(game.afterInstall, /MC3-Remix\.iso/);
  for (const platform of ['win32', 'darwin', 'linux']) {
    assert.equal(platformSupport(game, platform).supported, platform === 'win32');
  }
});

async function setup(t, flags = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mc3-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const gamePackage = path.join(dir, 'My disc & game.ISO');
  const content = Buffer.alloc(0x10020);
  content.write('MICROSOFT*XBOX*MEDIA', 0x10000);
  await fs.writeFile(gamePackage, content);
  const files = new Map();
  const calls = [];
  const adb = { run: async args => {
    assert.deepEqual(args.slice(0, 2), ['-s', 'selected']);
    const [action, cmd, ...rest] = args.slice(2);
    calls.push(args.slice(2));
    if (action === 'install') {
      assert.equal(cmd, '-r');
      assert.equal(path.basename(rest[0]), 'MC3-Quest.apk');
      return 'Success';
    }
    if (action === 'push') {
      files.set(rest[0], (await fs.stat(cmd)).size);
      return '';
    }
    assert.equal(action, 'shell');
    if (cmd === 'getprop') return 'Quest 3';
    if (cmd === 'pm') return rest[0] === 'path' ? 'package:/base.apk' : 'package:' + pkg;
    if (cmd === 'run-as') return flags.imported ? 'game-abc' : 'game-import-incomplete';
    if (cmd === 'ls') {
      if (rest[0] === '-d') return filesDir;
      return [...files.keys()].filter(f => path.posix.dirname(f) === rest[1]).map(f => path.posix.basename(f)).join('\n');
    }
    if (cmd === 'df' && flags.full) return '/dev/mock 9000 8000 1000 89% /data';
    if (cmd === 'stat' && rest[0] === '-c') {
      const key = rest.at(-1).replaceAll("'", '');
      if (!files.has(key)) return '';
      return flags.truncated ? '1' : String(files.get(key));
    }
    if (cmd === 'mv') {
      assert.ok(files.has(rest[0]));
      files.set(rest[1], files.get(rest[0]));
      files.delete(rest[0]);
    }
    if (cmd === 'rm') {
      assert.match(rest.at(-1), /\.part$/);
      files.delete(rest.at(-1));
    }
    return '';
  } };
  const options = {
    input: { serial: 'selected', gamePackage }, adb, release, workspaceRoot: path.join(dir, 'stage'), onLog() {},
    releases: { downloadPackage: async r => { assert.equal(r.digest, payload.digest); return 'kit.zip'; } },
    extract: async (archive, dest) => {
      assert.equal(archive, 'kit.zip');
      await fs.mkdir(path.join(dest, 'MC3-Remix-VR', 'quest-out'), { recursive: true });
    },
    inspectApk: async () => pkg,
    run: async (exe, args, { cwd }) => {
      assert.equal(exe, path.join(cwd, 'tools', 'python', 'python.exe'));
      const iso = args.at(-2);
      assert.deepEqual(args, ['-E', '-s', '-B', '-X', 'utf8', 'build.py', iso, '--quest']);
      assert.equal(path.basename(iso), path.basename(gamePackage));
      assert.deepEqual(await fs.readFile(iso), content);
      const hash = createHash('sha256').update('lib').digest('hex');
      await fs.writeFile(path.join(cwd, 'quest-out', 'libmain.so'), 'lib');
      await fs.writeFile(path.join(cwd, 'quest-out', 'libmain.txt'), '3bf7479ccea8b9bb ' + hash + ' 3\n');
      return { code: 0 };
    },
  };
  return { options, files, calls };
}

for (const imported of [false, true]) test('MC3 installs in place, checks transfers and detects ' + (imported ? 'an imported game' : 'a staged ISO'), async t => {
  const { options, files, calls } = await setup(t, { imported });
  const ready = async () => (await inspectDevice(options.adb, 'selected', [game]))[game.id].dataReady;
  assert.equal(await ready(), false);
  assert.deepEqual(await installMidnightClub(options), { packageId: pkg, tag: 'v1.1.0' });
  assert.ok(calls.some(([cmd]) => cmd === 'install'));
  assert.deepEqual([...files.keys()], [...(imported ? [] : [discPath]), filesDir + '/libmain.so', filesDir + '/libmain.txt']);
  assert.equal(await ready(), true);
  files.delete(filesDir + '/libmain.so');
  assert.equal(await ready(), false);
  assert.deepEqual(await fs.readdir(options.workspaceRoot), []);
  assert.ok((await fs.stat(options.input.gamePackage)).size);
});

test('MC3 rejects unexpected downloads, a wrong launcher, a failed build and non-Xbox input before install', async t => {
  const { options, calls } = await setup(t);
  for (const override of [{ stale: true }, { digest: null }, { downloadUrl: 'https://example.org/kit' }]) {
    await assert.rejects(installMidnightClub({ ...options, release: { ...release, ...override } }), /verify HavelisCZ/);
  }
  await assert.rejects(installMidnightClub({ ...options, inspectApk: async () => 'other' }), /launcher package/);
  await assert.rejects(installMidnightClub({ ...options, run: async () => ({ code: 1, tail: ['wrong disc'] }) }), /wrong disc/);
  await fs.writeFile(options.input.gamePackage, 'not a disc');
  await assert.rejects(installMidnightClub(options), /original Xbox disc/);
  assert.ok(!calls.some(([cmd]) => cmd === 'install'));
});

test('MC3 stops before install if the headset is full or the target ISO conflicts', async t => {
  const { options, files, calls } = await setup(t, { full: true });
  await assert.rejects(installMidnightClub(options), /Free at least/);
  files.set(discPath, 99);
  await assert.rejects(installMidnightClub(options), /already in Download/);
  assert.equal(files.get(discPath), 99);
  assert.ok(!calls.some(([cmd]) => cmd === 'install'));
});

test('MC3 never promotes partial data to a real game file', async t => {
  const { options, files } = await setup(t, { truncated: true });
  await assert.rejects(installMidnightClub(options), /incomplete|expected/);
  assert.equal(files.size, 0);
});

test('MC3 builds from a single archived disc without changing the source archive', async t => {
  const { options, files } = await setup(t);
  const iso = options.input.gamePackage;
  const archive = path.join(path.dirname(iso), 'Remix.zip');
  await runFile(sevenZipBinary(), ['a', '-tzip', archive, path.basename(iso)], { cwd: path.dirname(iso) });
  const original = await fs.readFile(archive);
  options.input.gamePackage = archive;
  await installMidnightClub(options);
  assert.equal(files.get(discPath), (await fs.stat(iso)).size);
  assert.deepEqual(await fs.readFile(archive), original);
  assert.deepEqual(await fs.readdir(options.workspaceRoot), []);
});
