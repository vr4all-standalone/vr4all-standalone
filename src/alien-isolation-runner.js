const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { creatorRelease } = require('./creator-downloads');
const { extractPlayerZip, removeWork } = require('./official-player-runner');

const setupName = 'AlienIsolationVR_Native_Setup_Beta2.exe';
const setupHash = '2b96710f5507f4dbd3976ed88d2cb2e1f73354ff5262aaedfbb655843ce6e6bb';

async function runAlienIsolation({ releases, workspaceRoot, adb, serial, platform, onLog, launch = promisify(execFile) }) {
  if (platform !== 'win32') throw new Error('Alien: Isolation setup requires Windows.');
  // The external wizard may select the first ADB target. Check again immediately before launch.
  async function checkTarget() {
    const devices = await adb.listDevices();
    if (!serial || devices.length !== 1 || devices[0].serial !== serial || devices[0].state !== 'device') {
      throw new Error('Connect only the selected Quest, approve USB debugging and retry Alien: Isolation setup.');
    }
  }
  await checkTarget();
  onLog('Downloading and checking AMP GameDev’s Alien: Isolation Beta 2 installer…');
  const zip = await releases.downloadPackage(creatorRelease('alien-isolation-setup'));
  await fs.mkdir(workspaceRoot, { recursive: true });
  const work = await fs.mkdtemp(path.join(workspaceRoot, 'vr4all-player-'));
  try {
    await extractPlayerZip(zip, work);
    const exe = path.join(work, setupName);
    const entries = await fs.readdir(work, { withFileTypes: true });
    if (entries.length !== 1 || entries[0].name !== setupName || !entries[0].isFile()
      || (await fs.stat(exe)).size !== 26677758 || createHash('sha256').update(await fs.readFile(exe)).digest('hex') !== setupHash) {
      throw new Error('The Alien: Isolation setup file did not match the verified Beta 2 installer. Nothing was started.');
    }
    await checkTarget();
    onLog('Finish the Steam build and USB transfer in the creator’s setup window. Keep your Quest connected.');
    try {
      await launch(exe, [], { cwd: work, env: { ...process.env, ANDROID_SERIAL: serial } });
    } catch (error) {
      throw new Error('Alien: Isolation setup stopped (code ' + (error.code ?? 'unknown') + '). Check the setup window and retry.', { cause: error });
    }
  } finally {
    await removeWork(work, workspaceRoot);
  }
}

module.exports = { runAlienIsolation, setupName };
