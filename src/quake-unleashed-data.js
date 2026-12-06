const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { extractDirectoryArchive, removeConversionDirectory } = require('./archive-conversion');
const { verifyPushedFile, verifyRequiredRemoteFiles } = require('./transfer-verification');

const quakeUnleashedApkSource = { repo: 'vittorioromeo/quakevr', assetPattern: '^QuakeVR\\.apk$' };
const quakeUnleashedRemoteRoot = '/sdcard/Android/data/com.vittorioromeo.quakevr/files';
const requiredCreatorFiles = ['quakevr/default.cfg', 'quakevr/progs/v_spear.mdl'];
const windowsDirectories = new Set(['tools', 'xr_layers']);
const digestPattern = /^sha256:[a-f0-9]{64}$/i;
const rereleaseMinimum = 100 * 1024 ** 2;

async function verifyPak(file) {
  const pak = await fs.open(file, 'r');
  try {
    const { size } = await pak.stat();
    const header = Buffer.alloc(12);
    const { bytesRead } = await pak.read(header, 0, header.length, 0);
    const offset = header.readUInt32LE(4);
    const length = header.readUInt32LE(8);
    const invalid = `${path.basename(file)} is an invalid Quake PAK archive`;
    if (bytesRead !== header.length || header.toString('ascii', 0, 4) !== 'PACK' || offset < header.length
        || !length || length % 64 || length > 65536 * 64 || offset + length > size) {
      throw new Error(invalid);
    }
    const entries = Buffer.alloc(length);
    if ((await pak.read(entries, 0, length, offset)).bytesRead !== length) throw new Error(invalid);
    for (let entry = 0; entry < entries.length; entry += 64) {
      const dataOffset = entries.readUInt32LE(entry + 56);
      const dataLength = entries.readUInt32LE(entry + 60);
      if (!entries[entry] || dataOffset + dataLength > size) throw new Error(invalid);
    }
    return size;
  } finally {
    await pak.close();
  }
}

async function verifyQuakeUnleashedPaks(localId1) {
  const paks = new Map();
  for (const entry of await fs.readdir(localId1, { withFileTypes: true })) {
    const name = entry.name.toLowerCase();
    if (name !== 'pak0.pak' && name !== 'pak1.pak') continue;
    if (!entry.isFile() || paks.has(name)) throw new Error(`Choose one regular ${name} in the Quake id1 folder`);
    paks.set(name, path.join(localId1, entry.name));
  }
  if (!paks.has('pak0.pak')) throw new Error('The Quake id1 folder is missing pak0.pak');
  const baseSize = await verifyPak(paks.get('pak0.pak'));
  if (paks.has('pak1.pak')) {
    await verifyPak(paks.get('pak1.pak'));
    return { format: 'original', message: 'Found valid original Quake PAK0 and PAK1 archive directories.' };
  }
  if (baseSize >= rereleaseMinimum) return { format: 'rerelease', message: 'Found the large Quake rerelease PAK0 with a valid archive directory.' };
  throw new Error('The Quake id1 folder is missing pak1.pak. Choose the full original game or the 2021 rerelease. Shareware cannot be used.');
}

async function localReleaseTag(releases, apkPath) {
  const apk = apkPath && await releases.latest(quakeUnleashedApkSource);
  const reason = 'Local Quake APK must match the current creator release so its game files can be paired. Choose GitHub mode to download both.';
  if (!apk || apk.stale || !digestPattern.test(apk.digest || '')) throw new Error(reason);
  const sha256 = createHash('sha256');
  const file = await fs.open(apkPath, 'r');
  try {
    for await (const chunk of file.createReadStream()) sha256.update(chunk);
  } finally {
    await file.close();
  }
  if (`sha256:${sha256.digest('hex')}` !== apk.digest.toLowerCase()) throw new Error(reason);
  return apk.tag;
}

async function prepareQuakeUnleashedData(releases, apkTag, tempRoot, log = () => {}, apkPath) {
  const tag = apkTag || await localReleaseTag(releases, apkPath);
  if (!/^v?\d+\.\d+\.\d+(?:-[a-z0-9.-]+)?$/i.test(tag || '')) throw new Error('Could not select the matching Quake VR creator release');
  const release = await releases.latest({
    repo: quakeUnleashedApkSource.repo,
    assetPattern: '^QuakeVR\\.zip$',
    releasePattern: `(?:^| )${tag.replaceAll('.', '\\.')}$`,
  });
  if (!release || release.stale || release.tag !== tag || !digestPattern.test(release.digest || '')) {
    throw new Error('Could not verify the matching Quake VR game-data ZIP and SHA-256 on GitHub');
  }
  log('Downloading the matching Quake VR game files...');
  let lastPercent = -10;
  const archive = await releases.downloadPackage(release, (done, total) => {
    const percent = total ? Math.floor(done / total * 100) : 0;
    if (total && percent >= lastPercent + 10) {
      log(`Quake VR game data download ${percent}%`);
      lastPercent = percent;
    }
  });
  const extracted = await extractDirectoryArchive({
    kind: 'directory', label: 'Official Quake VR game data', requiredPaths: ['manifest.json', ...requiredCreatorFiles],
  }, archive, { tempRoot, maxEntries: 20000 });
  const cleanup = () => removeConversionDirectory(extracted.directory, tempRoot);
  try {
    const manifestPath = path.join(extracted.path, 'manifest.json');
    if ((await fs.stat(manifestPath)).size > 8 * 1024 ** 2) throw new Error('Quake VR release manifest exceeds its size limit');
    const { version } = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
    if (typeof version !== 'string' || !/^[\x20-\x7e]{1,120}$/.test(version) || version.split(' ')[0] !== tag.replace(/^v/i, '')) {
      throw new Error('Quake VR game-data version does not match the Quest APK release');
    }
    await fs.writeFile(path.join(extracted.path, 'data_version.txt'), `${version}\n`, { flag: 'wx' });
    return { path: extracted.path, cleanup, release };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

async function transferQuakeUnleashedData(adb, serial, localRoot, log = () => {}) {
  if (!/^[A-Za-z0-9._:-]+$/.test(serial || '')) throw new Error('Choose a connected Quest');
  const prefix = ['-s', serial];
  const transferId = randomUUID();
  const staging = `/data/local/tmp/vr4all-quake-${transferId}`;
  const remoteRoot = quakeUnleashedRemoteRoot;
  const gameDirectory = path.join(localRoot, 'quakevr');
  const sourcePaths = (await fs.readdir(gameDirectory)).filter((name) => !windowsDirectories.has(name.toLowerCase()))
    .map((name) => path.join(gameDirectory, name));
  const localStamp = path.join(localRoot, 'data_version.txt');
  const newStamp = `${remoteRoot}/quakevr/.vr4all-${transferId}.tmp`;
  const remoteStamp = `${remoteRoot}/quakevr/data_version.txt`;
  try {
    await adb.run([...prefix, 'shell', 'mkdir', '-p', `${staging}/quakevr`, `${remoteRoot}/quakevr`]);
    log('Copying the creator’s Quake VR game files...');
    // ADB can fail to create nested directories directly under Android/data. Stage in shell storage first.
    await adb.run([...prefix, 'push', ...sourcePaths, `${staging}/quakevr/`]);
    await adb.run([...prefix, 'shell', 'chmod', '-R', 'a+rX', `${staging}/quakevr`]);
    await adb.run([...prefix, 'shell', 'cp', '-R', `${staging}/quakevr/.`, `${remoteRoot}/quakevr/`]);
    await verifyRequiredRemoteFiles(adb, serial, localRoot, remoteRoot, requiredCreatorFiles);
    await adb.run([...prefix, 'push', localStamp, `${staging}/data_version.txt`]);
    await verifyPushedFile(adb, serial, localStamp, `${staging}/data_version.txt`);
    await adb.run([...prefix, 'shell', 'cp', `${staging}/data_version.txt`, newStamp, '&&', 'mv', '-f', newStamp, remoteStamp]);
    await verifyPushedFile(adb, serial, localStamp, remoteStamp);
    log('Verified the Quake VR game-data version stamp and required game files on the headset.');
  } finally {
    await adb.run([...prefix, 'shell', 'rm', '-f', newStamp]).catch(() => {});
    await adb.run([...prefix, 'shell', 'rm', '-rf', staging]).catch(() => {});
  }
}

module.exports = {
  quakeUnleashedApkSource, quakeUnleashedRemoteRoot, verifyQuakeUnleashedPaks, prepareQuakeUnleashedData, transferQuakeUnleashedData,
};
