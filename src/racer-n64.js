const path = require('node:path');
const fs = require('node:fs/promises');
const { createHash, randomUUID } = require('node:crypto');

const root = '/sdcard/Android/data/net.gameordie.swe1rn64/files';

// Android sometimes defers creating an app's storage until its first launch.
async function ensureRacerFolder(adb, serial, log) {
  const shell = (...args) => adb.run(['-s', serial, 'shell', ...args]);
  const ready = async () => (await shell('test -d ' + root + ' && echo ready || echo waiting')).trim() === 'ready';
  if (await ready()) return;
  log('Starting SWE1R N64 to initialize storage. Keep the Quest awake.');
  await shell('am', 'start', '-W', '-n', 'net.gameordie.swe1rn64/android.app.NativeActivity');
  for (let i = 0; i < 30; ++i) {
    if (await ready()) {
      await shell('am', 'force-stop', 'net.gameordie.swe1rn64');
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error('Open SWE1R N64 on the Quest once, then retry the cartridge transfer.');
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
