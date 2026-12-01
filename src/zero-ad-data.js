const path = require('node:path');
const { extractDirectoryArchive, removeConversionDirectory } = require('./archive-conversion');
const { verifyRequiredRemoteFiles } = require('./transfer-verification');

const zeroAdRemoteRoot = '/sdcard/0AD';
const zeroAdRequiredPaths = [
  'data/mods/public/mod.json',
  'data/mods/public/public.zip',
  'data/mods/mod/mod.zip',
  'data/config/default.cfg',
  'data/config/keys.txt',
  'data/l10n/.tx/config',
  'data/l10n/messages.json',
];

async function prepareZeroAdData(releases, apkTag, tempRoot, onLog = () => {}) {
  if (apkTag && !/^[a-z0-9.-]+$/i.test(apkTag)) throw new Error('Could not select the matching 0 A.D. creator data release');
  const release = await releases.latest({
    repo: 'SgtBilko76/0AD-VR',
    assetPattern: '^0AD-VR-Quest-data-v?[0-9.]+(?:-[a-z0-9.]+)?\\.zip$',
    ...(apkTag && { releasePattern: ' ' + apkTag.replaceAll('.', '\\.') + '$' }),
  });
  if (!release || release.stale || apkTag && release.tag !== apkTag || !/^sha256:[a-f0-9]{64}$/i.test(release.digest || '')) {
    throw new Error('Could not confirm the matching 0 A.D. data ZIP and its SHA-256 on GitHub');
  }
  onLog('Downloading the creator’s 0 A.D. game data (about 2 GB)...');
  let lastPercent = -10;
  const archive = await releases.downloadPackage(release, (done, total) => {
    const percent = total ? Math.floor(done / total * 100) : 0;
    if (total && percent >= lastPercent + 10) {
      onLog('Game data download ' + percent + '%');
      lastPercent = percent;
    }
  });
  onLog('Extracting the verified 0 A.D. data ZIP...');
  const extracted = await extractDirectoryArchive({
    kind: 'directory', label: 'Official 0 A.D. game data', requiredPaths: zeroAdRequiredPaths,
  }, archive, { tempRoot });
  return { path: extracted.path, cleanup: () => removeConversionDirectory(extracted.directory, tempRoot) };
}

async function transferZeroAdData(adb, serial, localRoot, onLog = () => {}) {
  if (!/^[A-Za-z0-9._:-]+$/.test(serial || '')) throw new Error('Choose a connected Quest');
  await adb.run(['-s', serial, 'shell', 'mkdir', '-p', zeroAdRemoteRoot]);
  onLog('Copying 0 A.D. game data to the headset...');
  await adb.run(['-s', serial, 'push', path.join(localRoot, 'data'), zeroAdRemoteRoot + '/']);
  const verified = await verifyRequiredRemoteFiles(adb, serial, localRoot, zeroAdRemoteRoot, zeroAdRequiredPaths);
  onLog('Verified ' + verified.files + ' 0 A.D. game files on the headset.');
}

module.exports = { zeroAdRemoteRoot, zeroAdRequiredPaths, prepareZeroAdData, transferZeroAdData };
