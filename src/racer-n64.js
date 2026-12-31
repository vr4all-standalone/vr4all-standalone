const path = require('node:path');
const fs = require('node:fs/promises');
const { createHash, randomUUID } = require('node:crypto');

const root = '/sdcard/Android/data/net.gameordie.swe1rn64/files';

const { ensureQuestAppFolder } = require('./quest-app-folder');

function ensureRacerFolder(adb, serial, log) {
  return ensureQuestAppFolder(adb, serial, log, 'SWE1R N64', 'net.gameordie.swe1rn64', 'android.app.NativeActivity');
}

async function verifyRacerCartridge(adb, serial, file, remote) {
  const local = createHash('sha1').update(await fs.readFile(file)).digest('hex');
  const result = await adb.run(['-s', serial, 'shell', 'sha1sum', remote]);
  if (result.trim().split(/\s+/)[0] !== local) throw new Error('The Racer cartridge transfer did not match the selected file. Retry with the headset awake.');
}

// Match the creator's Game Tome layout without copying their PC tools, syncing
// PC saves, or clearing any existing settings on the headset.
async function copyRacerBook(adb, serial, bundle, log) {
  const run = (...args) => adb.run(['-s', serial, ...args]);
  const stage = '/data/local/tmp/vr4all-swe1r-' + randomUUID();
  const dest = root + '/gametome';
  log('Copying the N64 manual and controller models…');
  await run('shell', 'mkdir', stage);
  try {
    await run('push', path.join(bundle, 'gt', 'tome'), stage + '/tome');
    await run('push', path.join(bundle, 'gt', 'c'), stage + '/controllers');
    await run('shell', 'mkdir', '-p', dest);
    await run('shell', 'cp', '-R', stage + '/.', dest + '/');
    await run('shell', 'test', '-s', dest + '/tome/tome.txt');
  } finally {
    await run('shell', 'rm', '-rf', stage).catch(() => log('Could not clear the temporary manual transfer.'));
  }
}

module.exports = { ensureRacerFolder, verifyRacerCartridge, copyRacerBook };
