const path = require('node:path');
const { extractSingleFileArchive, extractDirectoryArchive } = require('./archive-conversion');

const apkInput = { kind: 'file', label: 'Quest APK', extensions: ['.apk'], destination: '/sdcard/Download/' };

async function prepareReleaseApk(game, releases, release, onProgress = () => {}, extract = extractSingleFileArchive) {
  if (game.sourceArchive === 'dead-space') {
    if (!/^DeadSpaceVR-\d+(?:\.\d+)+\.zip$/i.test(release.assetName)) throw new Error('Choose the official Dead Space VR ZIP.');
    const archive = await releases.downloadPackage(release, onProgress);
    const unpacked = await extractDirectoryArchive({
      label: 'Dead Space VR release', requiredDirectories: ['shadercache'],
      requiredEntries: ['DeadSpaceVR.apk', 'engine.env', 'source_mode', 'quest-caps.json', 'settings.txt', 'ds1_vr_settings.ini'],
    }, archive);
    return { path: path.join(unpacked.path, 'DeadSpaceVR.apk'), directory: unpacked.directory, bundle: unpacked.path };
  }
  if (game.sourceArchive === 'single-apk') {
    if (!/\.zip$/i.test(release.assetName || '')) throw new Error('The creator release is not a Quest ZIP');
    const archive = await releases.downloadPackage(release, onProgress);
    const extracted = await extract(apkInput, archive);
    return { path: extracted.path, directory: extracted.directory };
  }
  return { path: await releases.download(release, onProgress), directory: null };
}

module.exports = { prepareReleaseApk };
