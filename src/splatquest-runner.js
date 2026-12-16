const fs = require('node:fs/promises');
const path = require('node:path');
const { questModel } = require('./core');
const { extractZipSafely } = require('./harry-potter-runner');
const { runLogged } = require('./run-logged');
const { missingLocalRequiredPaths } = require('./required-paths');

const packageId = 'com.cpstest.splatquest';
const builderName = 'SplatQuest-Builder-Windows-x64.zip';

async function dumpFolder(folder, label) {
  if (typeof folder !== 'string' || !path.isAbsolute(folder) || !(await fs.lstat(folder).catch(() => null))?.isDirectory()) {
    throw new Error('Choose the unpacked European Splatoon ' + label + ' folder.');
  }
  const missing = await missingLocalRequiredPaths(folder, ['code/Gambit.rpx', 'meta/meta.xml']);
  if (missing.length || !(await fs.lstat(path.join(folder, 'content')).catch(() => null))?.isDirectory()) {
    throw new Error('The Splatoon ' + label + ' folder needs code/Gambit.rpx, meta/meta.xml, and content/.');
  }
  return fs.realpath(folder);
}

async function validateSplatInput({ gamePackage, audioSource, serial }) {
  if (!/^[A-Za-z0-9._:-]+$/.test(serial || '')) throw new Error('Choose a connected Quest.');
  const base = await dumpFolder(gamePackage, 'base or merged');
  const update = audioSource ? await dumpFolder(audioSource, 'update') : '';
  if (base === update) throw new Error('Choose separate base game and update folders.');
  return { gamePackage: base, audioSource: update, serial };
}

async function mergeDumps(base, update, destination) {
  for (const dump of [base, update]) {
    await fs.cp(dump, destination, { recursive: true, filter: async (file) => {
      const entry = await fs.lstat(file);
      if (!entry.isDirectory() && !entry.isFile()) throw new Error('Splatoon dump folders must contain regular files and folders.');
      return true;
    } });
  }
}

async function installSplatQuest({ input, release, releases, adb, workspaceRoot, onLog, run = runLogged }) {
  if (!/^v\d+(?:\.\d+)+$/.test(release?.tag || '') || release.stale || release.assetName !== builderName
      || !/^sha256:[a-f0-9]{64}$/i.test(release.digest || '')
      || release.downloadUrl !== 'https://github.com/cpstest-tech/SplatQuest/releases/download/' + release.tag + '/' + builderName) {
    throw new Error('The current official SplatQuest Windows Builder ZIP could not be verified.');
  }
  const { gamePackage, audioSource, serial } = await validateSplatInput(input);
  const prefix = ['-s', serial];
  const model = questModel(await adb.run([...prefix, 'shell', 'getprop', 'ro.product.model']));
  if (!model) throw new Error('Select a Quest 2, 3 or 3S for SplatQuest.');
  if (model === 'Quest 2') onLog('Experimental Quest 2 install. The SplatQuest builder accepts Quest headsets, but the game targets Quest 3 and 3S. It may not launch.');
  const requested = path.resolve(workspaceRoot);
  const outsideDumps = (target) => [gamePackage, audioSource].filter(Boolean).every((origin) => {
    const relative = path.relative(origin, target);
    return path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep);
  });
  if (!outsideDumps(requested)) throw new Error('Choose a PC build folder outside your Splatoon dumps.');
  await fs.mkdir(requested, { recursive: true });
  const target = await fs.realpath(requested);
  if (!outsideDumps(target)) throw new Error('Choose a PC build folder outside your Splatoon dumps.');
  const stage = await fs.mkdtemp(path.join(target, 'splat-'));
  try {
    const kit = path.join(stage, 'builder');
    await extractZipSafely(await releases.downloadPackage(release), kit, { maxBytes: 130 * 1024 ** 2 });
    const exe = path.join(kit, 'SplatQuest-Builder.exe');
    if (!(await fs.stat(exe)).isFile()) throw new Error('The SplatQuest ZIP is missing its Windows Builder.');
    let merged = gamePackage;
    if (audioSource) {
      onLog('Merging your EU Splatoon base game and update in the PC build folder...');
      merged = path.join(stage, 'merged');
      await mergeDumps(gamePackage, audioSource, merged);
    }
    const live = (await adb.listDevices()).filter((device) => device.state === 'device');
    if (!live.some((device) => device.serial === serial)) throw new Error('The selected Quest disconnected before the SplatQuest build started.');
    onLog('Running the official SplatQuest Builder on the selected Quest...');
    const result = await run(exe, ['--install-quest', '--game', merged, '--auto-deps'],
      { cwd: kit, env: { ...process.env, ANDROID_SERIAL: serial, LOCALAPPDATA: target }, onLine: onLog, timeoutMs: 6 * 60 * 60 * 1000 });
    if (result.code !== 0) throw new Error('SplatQuest Builder failed (exit ' + result.code + '): ' + result.tail.slice(-6).join(' | '));
    const installed = await adb.run([...prefix, 'shell', 'pm', 'path', packageId]);
    if (!/^package:/m.test(installed)) throw new Error('The SplatQuest APK was not found on the selected Quest after the build.');
    return { tag: release.tag, packageId };
  } finally { await fs.rm(stage, { recursive: true, force: true }); }
}

module.exports = { installSplatQuest, validateSplatInput };
