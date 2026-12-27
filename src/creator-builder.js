const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { extractPlayerZip, removeWork } = require('./official-player-runner');
const { packages } = require('./device-library');
const builders = require('./creator-builders.json');

// Only launch reviewed, versioned releases. The public catalog and user source
// overrides must never supply an executable path, command line or digest.
async function prepareBuilder(asset, archive, work) {
  const digest = async file => createHash('sha256').update(await fs.readFile(file)).digest('hex');
  if ((await fs.stat(archive)).size !== asset.size || 'sha256:' + await digest(archive) !== asset.digest) {
    throw new Error('Creator builder ZIP failed verification. Nothing was launched.');
  }
  await extractPlayerZip(archive, work);
  const exe = path.join(work, asset.exe);
  if (!(await fs.lstat(exe)).isFile() || await digest(exe) !== asset.exeSha256) {
    throw new Error('The unpacked creator builder did not match its verified release. Nothing was launched.');
  }
  if (asset.exe.includes('.app/')) await fs.chmod(exe, 0o755);
  return exe;
}

async function runCreatorBuilder({ game, releases, workspaceRoot, adb, serial, platform, arch = process.arch,
  onLog, launch = promisify(execFile) }) {
  const asset = builders[game.id]?.[platform];
  if (!asset || (platform === 'darwin' && arch !== 'arm64')) throw new Error('No verified creator builder for this computer.');
  const phone = game.id === 'vampire-survivors-vr';
  async function checkTarget() {
    const devices = await adb.listDevices();
    if (devices.length !== 1 || !serial || devices[0].serial !== serial || devices[0].state !== 'device') {
      throw new Error('Start with only the selected Quest connected and USB debugging approved.' +
        (phone ? ' Connect the phone when Laffer’s setup opens.' : ''));
    }
  }
  await checkTarget();
  onLog('Downloading and verifying ' + asset.assetName + '…');
  const archive = await releases.downloadPackage(asset);
  await fs.mkdir(workspaceRoot, { recursive: true });
  const work = await fs.mkdtemp(path.join(workspaceRoot, 'vr4all-player-'));
  try {
    const exe = await prepareBuilder(asset, archive, work);
    await checkTarget();
    const stamp = async () => (await adb.run(['-s', serial, 'shell', 'dumpsys', 'package', packages[game.id]])
      .catch(() => '')).match(/lastUpdateTime=([^\r\n]+)/)?.[1];
    const before = await stamp();
    const args = phone ? [] : ['--workspace', path.join(workspaceRoot, game.id)];
    onLog(phone ? 'Connect the Android phone for Copy the game. Reconnect your selected Quest for Install, then close setup.'
      : 'Complete the Steam and Unity steps in the creator’s window. Close the builder after it finishes installing to the Quest.');
    try {
      // The phone step must be free to address a different USB device.
      const env = { ...process.env };
      if (phone) delete env.ANDROID_SERIAL;
      else env.ANDROID_SERIAL = serial;
      await launch(exe, args, { cwd: work, env, maxBuffer: 16 * 1024 * 1024 });
    } catch (error) {
      throw new Error(game.title + ' builder stopped. ' + (error.stderr || error.message).trim().slice(-400), { cause: error });
    }
    await checkTarget();
    if (before && before === await stamp()) throw new Error('The builder closed without a new install. Your existing app is still on the Quest.');
  } finally {
    await removeWork(work, workspaceRoot);
  }
}

module.exports = { runCreatorBuilder, prepareBuilder };
