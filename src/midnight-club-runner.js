const fs = require('node:fs/promises');
const { createReadStream } = require('node:fs');
const { createHash, randomUUID } = require('node:crypto');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { questModel } = require('./core');
const { extractSingleFileArchive, inspectSingleFileArchive } = require('./archive-conversion');
const { extractZipSafely } = require('./harry-potter-runner');
const { readDeviceStorage } = require('./device-storage');
const { verifyPushedFile } = require('./transfer-verification');
const { runLogged } = require('./run-logged');

// The creator publishes the compiler and launcher separately. Both must agree
// on assets/gamelib.txt (build.py quest_mark) before using a disc-built library.
const libraryMark = '110c8bc5b2f577b1';
const downloadBase = 'https://github.com/HavelisCZ/midnight-club-3-remix-vr/releases/download/';
const buildKit = Object.freeze({
  tag: 'v1.2.2', assetName: 'MC3-Remix-VR.zip', size: 1244672310,
  downloadUrl: downloadBase + 'v1.2.2/MC3-Remix-VR.zip',
  digest: 'sha256:1008e9eeab7bf3dea0f7cd06fcf359a74a94c3c728f7f9cda59d05fbdd27c075',
});
const digest = 'sha256:09a6a3689626cadcef41174f7735ee6f4df27af2dc8bbbf876b583aa1887c0fb';
const packageId = 'com.mcder.HaveliSkywalker';
const filesDir = '/sdcard/Android/data/' + packageId + '/files';
const discPath = '/sdcard/Download/MC3-Remix.iso';
const disc = { label: 'Xbox Remix ISO', extensions: ['.iso'], destination: '/sdcard/Download/' };
const GiB = 1024 ** 3;

async function validateMidnightClubInput({ gamePackage, serial, mc3Update }) {
  if (typeof serial !== 'string' || !/^[A-Za-z0-9._:-]+$/.test(serial)) throw new Error('Choose a connected Quest.');
  if (mc3Update === true) return { serial, mc3Update: true };
  if (typeof gamePackage !== 'string' || !path.isAbsolute(gamePackage) || !/\.(iso|zip|7z|rar)$/i.test(gamePackage)
      || !(await fs.lstat(gamePackage).catch(() => null))?.isFile()) {
    throw new Error('Choose your original Xbox Midnight Club 3: DUB Edition Remix ISO or an archive containing it.');
  }
  if (/\.iso$/i.test(gamePackage)) await checkDisc(gamePackage);
  else await inspectSingleFileArchive(disc, gamePackage);
  return { gamePackage, serial };
}

async function checkDisc(file) {
  const handle = await fs.open(file, 'r');
  try {
    const magic = Buffer.alloc(20);
    // The creator accepts XISO and full discs with an Xbox partition at one of these offsets.
    for (const offset of [0, 0x18300000, 0xfd90000, 0x2080000]) {
      const { bytesRead } = await handle.read(magic, 0, magic.length, offset + 0x10000);
      if (bytesRead === magic.length && magic.toString('latin1') === 'MICROSOFT*XBOX*MEDIA') return (await handle.stat()).size;
    }
    throw new Error('This is not an original Xbox disc image. Choose the Xbox DUB Edition Remix ISO.');
  } finally { await handle.close(); }
}

async function sha256(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function hasImportedDisc(adb, serial) {
  const files = await adb.run(['-s', serial, 'shell', 'run-as', packageId, 'ls', 'files'], undefined, { timeoutMs: 10000 }).catch(() => '');
  return /^game-(?!import)\S+/m.test(files);
}

async function verifyExistingGame(shell, adb, serial) {
  const dump = await shell('dumpsys', 'package', packageId);
  const version = dump.match(/\bversionName=(\d+)\.(\d+)\.(\d+)(?=\s|$)/)?.slice(1).map(Number);
  const rebuild = 'Close MC3 Remix VR and rebuild with your Xbox Remix ISO on Windows. The installed game data could not be verified for an APK-only update.';
  if (!version || version[0] < 1 || (version[0] === 1 && (version[1] < 1 || (version[1] === 1 && version[2] < 1)))) throw new Error(rebuild);
  if (version[0] > 1 || version[1] > 2 || (version[1] === 2 && version[2] >= 6)) throw new Error('MC3 Remix VR is current or newer. Rescan the headset.');
  const info = (await shell('cat', filesDir + '/libgame.txt').catch(() => '')).trim();
  const [mark, hash, size] = info.split(' ');
  if (mark !== libraryMark || !/^[a-f0-9]{64}$/.test(hash) || !/^[1-9]\d*$/.test(size)
      || (await shell('stat', '-c', '%s', filesDir + '/libgame.so').catch(() => '')).trim() !== size
      || (await shell('sha256sum', filesDir + '/libgame.so').catch(() => '')).split(/\s/)[0] !== hash
      || (!await hasImportedDisc(adb, serial) && !(Number(await shell('stat', '-c', '%s', discPath).catch(() => '')) > 0))) {
    throw new Error(rebuild);
  }
}

async function sendFile(adb, serial, source, target) {
  const part = target + '.' + randomUUID() + '.part';
  const prefix = ['-s', serial];
  try {
    await adb.run([...prefix, 'push', source, part], undefined, { timeoutMs: 3600000 });
    await verifyPushedFile(adb, serial, source, part);
    await adb.run([...prefix, 'shell', 'mv', part, target]);
  } catch (error) {
    await adb.run([...prefix, 'shell', 'rm', '-f', part]).catch(() => {});
    throw error;
  }
}

async function installMidnightClub({ input, release, releases, adb, inspectApk, workspaceRoot, onLog,
  run = runLogged, extract = extractZipSafely }) {
  if (release?.tag !== 'v1.2.6' || release.stale || release.assetName !== 'MC3-Quest.apk' || release.digest !== digest
      || release.downloadUrl !== downloadBase + 'v1.2.6/MC3-Quest.apk') {
    throw new Error('Could not verify HavelisCZ’s official Midnight Club 3 Remix v1.2.6 launcher. Check for VR4ALL updates and retry.');
  }
  const { gamePackage, serial, mc3Update } = await validateMidnightClubInput(input);
  const shell = (...args) => adb.run(['-s', serial, 'shell', ...args], undefined, { timeoutMs: 15000 });
  const checkHeadset = async () => {
    const model = questModel(await shell('getprop', 'ro.product.model'));
    if (!model) throw new Error('Select a connected Quest headset.');
    if (await shell('pidof', packageId).catch(() => '')) throw new Error('Close MC3 Remix VR on the Quest before installing.');
    return model;
  };
  if (await checkHeadset() !== 'Quest 3') onLog('The creator targets Quest 3. Other headset models are untested.');
  const downloadLauncher = async () => {
    onLog('Downloading and verifying the MC3 Remix VR v1.2.6 Quest launcher…');
    const apk = await releases.download(release);
    if (await inspectApk(apk, adb.getPath?.()) !== packageId) throw new Error('The MC3 Remix VR launcher package could not be verified.');
    return apk;
  };
  const installLauncher = async apk => {
    await checkHeadset();
    onLog('Installing MC3 Remix VR on the selected Quest and keeping existing saves…');
    const installed = await adb.run(['-s', serial, 'install', '-r', apk], undefined, { timeoutMs: 600000 });
    if (!/\bSuccess\b/.test(installed) || !/^package:/m.test(await shell('pm', 'path', packageId))) throw new Error('Could not confirm MC3 Remix VR installation. ' + installed);
  };
  if (mc3Update) {
    const apk = await downloadLauncher();
    await verifyExistingGame(shell, adb, serial);
    await installLauncher(apk);
    return { tag: release.tag, packageId };
  }
  await fs.mkdir(workspaceRoot, { recursive: true });
  const stage = await fs.mkdtemp(path.join(workspaceRoot, 'mc-'));
  try {
    const iso = /\.iso$/i.test(gamePackage) ? gamePackage : (await extractSingleFileArchive(disc, gamePackage, { tempRoot: stage })).path;
    const bytes = await checkDisc(iso);
    const imported = await hasImportedDisc(adb, serial);
    let sendDisc = !imported;
    if (!imported) {
      const existing = await shell('stat', '-c', '%s', discPath).catch(() => '');
      if (existing) {
        const remote = await shell('sha256sum', discPath).catch(() => '');
        if (Number(existing) !== bytes || remote.split(/\s/)[0] !== await sha256(iso)) {
          throw new Error('A different or unreadable MC3-Remix.iso is already in Download on the headset. Move it before retrying.');
        }
        sendDisc = false;
      }
    }
    const storage = await readDeviceStorage(adb, serial);
    const required = (sendDisc ? bytes : 0) + (imported ? 1 : 6) * GiB;
    if (storage && storage.freeBytes < required) throw new Error('Free at least ' + Math.ceil(required / GiB) + ' GB on the selected Quest before building.');
    onLog('Downloading and verifying HavelisCZ’s v1.2.2 Windows kit (about 1.25 GB)…');
    const archive = await releases.downloadPackage(buildKit);
    const dir = path.join(stage, 'kit');
    onLog('Extracting the verified compiler and Quest launcher…');
    await extract(archive, dir, { maxBytes: 6 * GiB });
    const root = path.join(dir, 'MC3-Remix-VR');
    const apk = await downloadLauncher();
    onLog('Building the Quest library from your Xbox disc. This may take several minutes…');
    const result = await run(path.join(root, 'tools', 'python', 'python.exe'), ['-E', '-s', '-B', '-X', 'utf8', 'build.py', iso, '--quest'],
      { cwd: root, onLine: onLog, timeoutMs: 6 * 3600000 });
    if (result.code !== 0) throw new Error('MC3 Remix build failed. Check the Xbox Remix edition. ' + result.tail.slice(-6).join(' | '));
    const library = path.join(root, 'quest-out', 'libgame.so');
    const manifest = path.join(root, 'quest-out', 'libgame.txt');
    const info = (await fs.readFile(manifest, 'utf8')).trim();
    const size = (await fs.stat(library)).size;
    if (!size || info !== libraryMark + ' ' + await sha256(library) + ' ' + size) {
      throw new Error('The generated game library does not match the launcher or its build manifest. Rebuild from the original Xbox Remix ISO.');
    }
    await installLauncher(apk);
    // Android must let the app create its own external files directory.
    const launch = () => shell('am', 'start', '-n', packageId + '/io.github.laureladastra.mcdub3.QuestLauncher');
    const ready = () => shell('ls', '-d', filesDir).then(value => value.trim() === filesDir).catch(() => false);
    if (!await ready()) {
      onLog('Opening MC3 Remix VR to initialize its folder. Put on your Quest if it is asleep.');
      await launch();
      for (let i = 0; i < 60 && !await ready(); i++) await delay(2000);
      if (!await ready()) throw new Error('Start MC3 Remix VR once on the Quest, close it and retry.');
    }
    if (sendDisc) {
      onLog('Sending your disc to Download/MC3-Remix.iso…');
      await sendFile(adb, serial, iso, discPath);
    } else onLog('Your game is already on the headset. Skipping the disc transfer.');
    onLog('Transferring the verified Quest library and manifest…');
    await sendFile(adb, serial, library, filesDir + '/libgame.so');
    await sendFile(adb, serial, manifest, filesDir + '/libgame.txt');
    await launch();
    return { tag: release.tag, packageId };
  } finally { await fs.rm(stage, { recursive: true, force: true, maxRetries: 3 }); }
}

module.exports = { installMidnightClub, validateMidnightClubInput, hasImportedDisc, filesDir, discPath };
