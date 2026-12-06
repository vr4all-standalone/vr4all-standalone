const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { sevenZipBinary } = require('./helpers/seven-zip');
const {
  prepareQuakeUnleashedData, transferQuakeUnleashedData, verifyQuakeUnleashedPaks,
} = require('../src/quake-unleashed-data');

const runFile = promisify(execFile);
const sevenZip = sevenZipBinary();

async function workspace(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-quake-test-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  return directory;
}

async function writePak(file, size = 77) {
  const headerAndDirectory = Buffer.alloc(77);
  headerAndDirectory.write('PACK', 0, 'ascii');
  headerAndDirectory.writeUInt32LE(13, 4);
  headerAndDirectory.writeUInt32LE(64, 8);
  headerAndDirectory.write('gfx.wad', 13, 'ascii');
  headerAndDirectory.writeUInt32LE(12, 69);
  headerAndDirectory.writeUInt32LE(1, 73);
  await fs.writeFile(file, headerAndDirectory);
  if (size > headerAndDirectory.length) await fs.truncate(file, size);
}

test('accepts mixed-case retail PAKs or a rerelease PAK at the upstream size threshold', async (t) => {
  const root = await workspace(t);
  await writePak(path.join(root, 'PAK0.PAK'));
  await writePak(path.join(root, 'Pak1.Pak'));
  assert.equal((await verifyQuakeUnleashedPaks(root)).format, 'original');
  await fs.unlink(path.join(root, 'Pak1.Pak'));
  await assert.rejects(verifyQuakeUnleashedPaks(root), /shareware|pak1/i);
  await writePak(path.join(root, 'PAK0.PAK'), 100 * 1024 ** 2);
  assert.equal((await verifyQuakeUnleashedPaks(root)).format, 'rerelease');
  await fs.writeFile(path.join(root, 'pak1.pak'), 'not a Quake PAK');
  await assert.rejects(verifyQuakeUnleashedPaks(root), /invalid Quake PAK/i);
  const badPak = path.join(root, 'pak1.pak');
  await writePak(badPak);
  const bytes = await fs.readFile(badPak);
  bytes.writeUInt32LE(1024, 69);
  await fs.writeFile(badPak, bytes);
  await assert.rejects(verifyQuakeUnleashedPaks(root), /invalid Quake PAK/i);
});

test('rejects mismatched companion tags or a local APK with an unknown digest', async (t) => {
  const root = await workspace(t);
  const local = path.join(root, 'QuakeVR.apk');
  await fs.writeFile(local, 'local APK fixture');
  const releases = {
    latest: async () => ({ tag: 'v1.2.0-beta8', digest: `sha256:${'a'.repeat(64)}` }),
    downloadPackage: () => assert.fail('must fail before downloading'),
  };
  await assert.rejects(prepareQuakeUnleashedData(releases, 'v1.2.0-beta9', root), /matching/i);
  await assert.rejects(prepareQuakeUnleashedData(releases, undefined, root, () => {}, local), /GitHub mode/i);
});

test('extracts verified, version-matched creator files and publishes the stamp after transferring the assets', { skip: !sevenZip }, async (t) => {
  const root = await workspace(t);
  const assetRoot = path.join(root, 'fixture');
  const archive = path.join(root, 'QuakeVR.zip');
  const apk = path.join(root, 'QuakeVR.apk');
  const version = '1.2.0-beta9 (2026-12-05 3d50114d)';
  const apkContents = 'creator APK fixture';
  const apkDigest = createHash('sha256').update(apkContents).digest('hex');
  await fs.writeFile(apk, apkContents);
  for (const name of ['progs', 'tools', 'xr_layers']) await fs.mkdir(path.join(assetRoot, 'quakevr', name), { recursive: true });
  await fs.writeFile(path.join(assetRoot, 'manifest.json'), JSON.stringify({ version }));
  await fs.writeFile(path.join(assetRoot, 'quakevr', 'default.cfg'), 'defaults');
  await fs.writeFile(path.join(assetRoot, 'quakevr', 'progs', 'v_spear.mdl'), 'spear');
  await fs.writeFile(path.join(assetRoot, 'quakevr', 'tools', 'pc.exe'), 'PC tool');
  await fs.writeFile(path.join(assetRoot, 'quakevr', 'xr_layers', 'pc.dll'), 'PC library');
  await runFile(sevenZip, ['a', '-tzip', archive, 'manifest.json', 'quakevr'], { cwd: assetRoot, windowsHide: true });
  const releases = {
    latest: async (source) => {
      if (/apk/i.test(source.assetPattern)) return { tag: 'v1.2.0-beta9', digest: `sha256:${apkDigest}` };
      assert.match('Quake VR: UNLEASHED v1.2.0-beta9', new RegExp(source.releasePattern));
      assert.doesNotMatch('Quake VR: UNLEASHED v1.2.0-beta90', new RegExp(source.releasePattern));
      return { tag: 'v1.2.0-beta9', assetName: 'QuakeVR.zip', digest: `sha256:${'a'.repeat(64)}` };
    },
    downloadPackage: async () => archive,
  };
  const prepared = await prepareQuakeUnleashedData(releases, undefined, root, () => {}, apk);
  t.after(prepared.cleanup);
  assert.equal(await fs.readFile(path.join(prepared.path, 'data_version.txt'), 'utf8'), `${version}\n`);
  const commands = [];
  const adb = {
    async run(args) {
      commands.push(args);
      if (args.includes('stat')) {
        if (args.at(-1).includes('data_version.txt')) return String(Buffer.byteLength(`${version}\n`));
        return '8\n5';
      }
      return '';
    },
  };
  await transferQuakeUnleashedData(adb, 'QUEST', prepared.path);
  assert.ok(commands.some((args) => args.includes('push') && args.includes(path.join(prepared.path, 'quakevr', 'progs'))));
  assert.ok(!commands.some((args) => args.includes(path.join(prepared.path, 'quakevr', 'tools')) || args.includes(path.join(prepared.path, 'quakevr', 'xr_layers'))));
  const statIndex = commands.findIndex((args) => args.includes('stat') && args.at(-1).includes('v_spear.mdl'));
  const stampIndex = commands.findIndex((args) => args.includes('mv') && args.at(-1).includes('data_version.txt'));
  assert.ok(statIndex >= 0 && statIndex < stampIndex);
  assert.ok(commands.at(-1).includes('rm'));
});
