const path = require('node:path');
const { extractSingleFileArchive, extractDirectoryArchive } = require('./archive-conversion');

const apkInput = { kind: 'file', label: 'Quest APK', extensions: ['.apk'], destination: '/sdcard/Download/' };

async function prepareReleaseApk(game, releases, release, onProgress = () => {}, extract = extractSingleFileArchive) {
  if (game.id === 'swe1r-n64-vr') {
    if (!new RegExp(game.source.assetPattern, 'i').test(release.assetName) || !/^sha256:[a-f0-9]{64}$/i.test(release.digest || '')) {
      throw new Error('Expected Game Or Die’s verified N64 Racer Quest ZIP.');
    }
    const archive = await releases.downloadPackage(release, onProgress);
    const unpacked = await extractDirectoryArchive({
      label: 'SWE1R N64', requiredEntries: ['SWE1R-N64.apk'], requiredPaths: ['gt/tome/tome.txt'], requiredDirectories: ['gt'],
    }, archive);
    return { path: path.join(unpacked.path, 'SWE1R-N64.apk'), directory: unpacked.directory, bundle: unpacked.path };
  }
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
    // The GTA IV Hub package is a ZIP containing the creator's signed APK.
    // Preserve the URL and digest. Only the local cache name needs a ZIP suffix.
    if (game.id === 'gta4-quest') {
      if (!new RegExp(game.source.assetPattern).test(release.assetName) ||
          !/^sha256:[a-f0-9]{64}$/i.test(release.digest || '') ||
          release.downloadUrl !== 'https://github.com/' + game.source.repo + '/releases/download/' + release.tag + '/' + release.assetName ||
          !/^v?[0-9]+(?:\.[0-9]+)+$/.test(release.tag)) throw new Error('Expected a verified GTA IV VR release from Yevhen Dubrovskyi.');
      release = { ...release, assetName: release.assetName + '.zip' };
    }
    if (!/\.zip$/i.test(release.assetName || '')) throw new Error('The creator release is not a Quest ZIP');
    const archive = await releases.downloadPackage(release, onProgress);
    const extracted = await extract(apkInput, archive);
    return { path: extracted.path, directory: extracted.directory };
  }
  return { path: await releases.download(release, onProgress), directory: null };
}

module.exports = { prepareReleaseApk };
