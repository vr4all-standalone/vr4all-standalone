const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { acquireSourceKit, runAuthorScript, runPersonalBuild, validatePersonalBuildInput } = require('../src/personal-build');

const gameId = 'gta-sa-diorama-mr';
const kitCommit = 'e16c959c099fbf757c4d274166b6b53b2be17730';

test('Diorama MR uses the pinned Windows kit, original split export and distinct Quest package', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-gta-diorama-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const gamePackage = path.join(root, 'play-export');
  const audioSource = path.join(root, 'owned-original-plan.7z');
  await fs.mkdir(gamePackage);
  const baseApk = path.join(gamePackage, 'base.apk');
  await fs.writeFile(baseApk, 'owned source fixture');
  await fs.writeFile(audioSource, 'audio fixture');
  await assert.rejects(validatePersonalBuildInput(gameId, { gamePackage, serial: 'Q3S' }, { platform: 'win32' }), /audio/i);
  const input = await validatePersonalBuildInput(gameId, { gamePackage, audioSource, serial: 'Q3S' }, { platform: 'win32' });
  const roots = { cacheRoot: path.join(root, 'cache'), workRoot: path.join(root, 'work') };
  const workDir = path.join(roots.workRoot, gameId);
  const urls = [];
  let invocation;
  const kit = await runPersonalBuild(gameId, input, roots, () => {}, {
    platform: 'win32',
    fetchImpl: async (url) => {
      urls.push(url);
      return new Response('zip fixture');
    },
    extract: async (_file, destination) => {
      const tools = path.join(destination, 'creator-source', 'tools');
      await fs.mkdir(tools, { recursive: true });
      await fs.writeFile(path.join(tools, 'build-and-install.ps1'), 'param([switch]$DioramaPackage)');
    },
    withBuildPath: async (resolved, operation) => operation(resolved),
    spawnImpl: (executable, args) => {
      invocation = { executable, args };
      const child = new EventEmitter();
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      queueMicrotask(() => child.emit('close', 0));
      return child;
    },
  });
  assert.equal(kit.sha, kitCommit);
  assert.deepEqual(urls, [`https://codeload.github.com/galateainteractive/gta-sa-diorama-mr-quest/zip/${kitCommit}`]);
  assert.equal(invocation.executable, 'powershell.exe');
  const { args } = invocation;
  assert.ok(args.includes('-DioramaPackage'));
  assert.ok(args.includes('-NonInteractive'));
  for (const flag of ['-ApproveSignatureReplacement', '-ReplaceSignatureMismatch', '-Keystore', '-AcceptAndroidLicenses']) {
    assert.ok(!args.includes(flag), flag);
  }
  for (const [flag, expected] of Object.entries({ '-GamePackage': baseApk, '-AudioSource': audioSource, '-Serial': 'Q3S',
    '-WorkDir': workDir, '-AndroidSdk': path.join(workDir, '.android-sdk') })) {
    assert.ok(args.includes(flag), flag);
    assert.equal(args[args.indexOf(flag) + 1], expected, flag);
  }
});

test('Diorama MR refuses Linux and macOS before downloading or invoking the stock package script', async () => {
  for (const platform of ['linux', 'darwin']) {
    const input = { serial: 'Q3' };
    const invoked = () => assert.fail('A non-Windows Diorama build must not download or execute a source kit');
    await assert.rejects(validatePersonalBuildInput(gameId, input, { platform }), /requires Windows/i);
    await assert.rejects(acquireSourceKit(gameId, '', () => {}, { platform, fetchImpl: invoked }), /requires Windows/i);
    await assert.rejects(async () => runAuthorScript(gameId, input, '', '', () => {}, {
      platform, withBuildPath: invoked, spawnImpl: invoked,
    }), /requires Windows/i);
  }
});
