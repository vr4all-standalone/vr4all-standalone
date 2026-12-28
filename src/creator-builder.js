const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { extractPlayerZip, removeWork } = require('./official-player-runner');
const { packages, inspectDevice } = require('./device-library');
const builders = require('./creator-builders.json');

// Only launch reviewed, versioned releases. The public catalog and user source
// overrides must never supply an executable path, command line or digest.
const digest = async file => createHash('sha256').update(await fs.readFile(file)).digest('hex');

async function verifyBuilder(asset, work) {
  const exe = path.join(work, asset.exe);
  if (!(await fs.lstat(exe)).isFile() || await digest(exe) !== asset.exeSha256) {
    throw new Error('The creator builder did not match its verified release. Nothing was launched.');
  }
  return exe;
}

async function prepareBuilder(asset, archive, work) {
  if ((await fs.stat(archive)).size !== asset.size || 'sha256:' + await digest(archive) !== asset.digest) {
    throw new Error('Creator builder ZIP failed verification. Nothing was launched.');
  }
  await extractPlayerZip(archive, work);
  const exe = await verifyBuilder(asset, work);
  if (asset.exe.includes('.app/')) await fs.chmod(exe, 0o755);
  return exe;
}

// ViiSports stores the built game, reusable disc extraction, Miis and save
// backups beside the executable. It has no --workspace argument.
async function viiSportsBuilder(asset, releases, workspaceRoot, onLog) {
  const work = path.join(workspaceRoot, 'viisports-resort-' + asset.tag);
  const ready = path.join(work, '.vr4all-kit');
  const existing = await fs.lstat(work).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!existing) {
    onLog('Downloading and verifying ' + asset.assetName + '…');
    const archive = await releases.downloadPackage(asset);
    // Windows scanners may hold the unpacked EXE open. Extract in place into
    // a new folder, marking it reusable only once verification has finished.
    await fs.mkdir(work);
    try {
      await prepareBuilder(asset, archive, work);
      await fs.writeFile(ready, asset.digest, { flag: 'wx' });
    } catch (error) {
      await fs.rm(work, { recursive: true, force: true, maxRetries: 3 });
      throw error;
    }
  } else if (!existing.isDirectory() || await fs.readFile(ready, 'utf8').catch(() => '') !== asset.digest) {
    throw new Error('Incomplete ViiSports Builder folder. Move it aside to keep any backups, then retry: ' + work);
  }
  const home = path.join(work, path.dirname(asset.exe));
  for (const folder of [work, home, path.join(home, 'kit')]) {
    if (!(await fs.lstat(folder)).isDirectory()) throw new Error('Choose a regular PC build folder for ViiSports Resort.');
  }
  const exe = await verifyBuilder(asset, work);
  onLog('ViiSports build files and backups are kept in ' + home);
  return exe;
}

async function runCreatorBuilder({ game, releases, workspaceRoot, adb, serial, platform, arch = process.arch,
  onLog, launch = promisify(execFile) }) {
  const asset = builders[game.id]?.[platform];
  if (!asset || (platform === 'darwin' && arch !== 'arm64')) throw new Error('No verified creator builder for this computer.');
  const phone = game.id === 'vampire-survivors-vr';
  const resort = game.id === 'viisports-resort';
  async function checkTarget() {
    const devices = await adb.listDevices();
    if (devices.length !== 1 || !serial || devices[0].serial !== serial || devices[0].state !== 'device') {
      throw new Error('Start with only the selected Quest connected and USB debugging approved.' +
        (phone ? ' Connect the phone when Laffer’s setup opens.' : ''));
    }
  }
  await checkTarget();
  await fs.mkdir(workspaceRoot, { recursive: true });
  const work = resort ? null : await fs.mkdtemp(path.join(workspaceRoot, 'vr4all-player-'));
  try {
    if (!resort) onLog('Downloading and verifying ' + asset.assetName + '…');
    const exe = resort ? await viiSportsBuilder(asset, releases, workspaceRoot, onLog)
      : await prepareBuilder(asset, await releases.downloadPackage(asset), work);
    await checkTarget();
    const stamp = async () => (await adb.run(['-s', serial, 'shell', 'dumpsys', 'package', packages[game.id]])
      .catch(() => '')).match(/lastUpdateTime=([^\r\n]+)/)?.[1];
    const before = await stamp();
    const repairing = resort && before && !(await inspectDevice(adb, serial, [game]))[game.id]?.dataReady;
    const args = phone || resort ? [] : ['--workspace', path.join(workspaceRoot, game.id)];
    onLog(phone ? 'Connect the Android phone for Copy the game. Reconnect your selected Quest for Install, then close setup.'
      : resort ? 'Choose Quest in ViiSports Builder. Add the PAL Rev 0 disc and both Wii fonts. Enable Install on the headset and Copy the game data. Close the builder after Build finishes.'
      : 'Complete the Steam and Unity steps in the creator’s window. Close the builder after it finishes installing to the Quest.');
    try {
      // The phone step must be free to address a different USB device.
      const env = { ...process.env };
      if (phone) delete env.ANDROID_SERIAL;
      else env.ANDROID_SERIAL = serial;
      await launch(exe, args, { cwd: resort ? path.dirname(exe) : work, env, maxBuffer: 16 * 1024 * 1024 });
    } catch (error) {
      throw new Error(game.title + ' builder stopped. ' + (error.stderr || error.message).trim().slice(-400), { cause: error });
    }
    await checkTarget();
    if (!repairing && before && before === await stamp()) throw new Error('The builder closed without a new install. Your existing app is still on the Quest.');
  } finally {
    if (work) await removeWork(work, workspaceRoot);
  }
}

module.exports = { runCreatorBuilder, prepareBuilder };
