const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const { execFile } = require('node:child_process');
const { sevenZipBinary } = require('./helpers/seven-zip');
const { runAlienIsolation, setupName } = require('../src/alien-isolation-runner');
const { creatorRelease, openCreatorAsset } = require('../src/creator-downloads');

test('Alien: Isolation accepts the pinned public attachment only from the Patreon CDN', async () => {
  const release = creatorRelease('alien-isolation-setup');
  const redirect = location => async () => new Response(null, { status: 302, headers: { location } });
  const cdn = 'https://c10.patreonusercontent.com/example.zip';
  await assert.rejects(openCreatorAsset({ ...release, digest: 'bad' }, redirect(cdn)), /verified build/);
  for (const url of ['https://c10.patreonusercontent.com.example.org/test', 'https://www.patreon.com/login', 'http://c10.patreonusercontent.com/']) {
    await assert.rejects(openCreatorAsset(release, redirect(url)), /unavailable/);
  }
  const download = size => openCreatorAsset(release, async (url, options) => {
    if (url === release.downloadUrl) {
      assert.equal(options.redirect, 'manual');
      return redirect(cdn)();
    }
    assert.equal(url.href, cdn);
    assert.equal(options.redirect, 'error');
    return new Response(null, { headers: { 'content-length': String(size) } });
  });
  await assert.rejects(download(1), /expected/);
  assert.ok((await download(release.size)).ok);
});

test('Alien: Isolation blocks unsupported hosts, ambiguous devices and a modified setup file', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-alien-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const work = path.join(root, 'work');
  const devices = [{ serial: 'QA', state: 'device' }];
  const input = { platform: 'win32', workspaceRoot: work, serial: 'QA', adb: { listDevices: async () => devices },
    onLog() {}, launch: async () => assert.fail('unexpected launch'),
    releases: { downloadPackage: async () => path.join(root, 'test.zip') } };
  await assert.rejects(runAlienIsolation({ ...input, platform: 'linux' }), /Windows/);
  await assert.rejects(runAlienIsolation({ ...input, serial: 'QB' }), /only the selected/);
  devices.push({ serial: 'QB', state: 'device' });
  await assert.rejects(runAlienIsolation(input), /only the selected/);
  devices.pop();
  await fs.writeFile(path.join(root, setupName), 'not the verified installer');
  await promisify(execFile)(await sevenZipBinary(), ['a', 'test.zip', setupName], { cwd: root });
  await assert.rejects(runAlienIsolation(input), /did not match/);
  assert.deepEqual(await fs.readdir(work), []);
});
