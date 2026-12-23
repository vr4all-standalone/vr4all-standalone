const fs = require('node:fs/promises');
const path = require('node:path');
const { readDeviceStorage } = require('./device-storage');
const { transferQuestDataDirectories } = require('./battlefront-data');
const { shellQuote, verifyPushedFile } = require('./transfer-verification');

const pkg = 'com.ds1vr.xr';
const files = '/sdcard/Android/data/' + pkg + '/files';
const drive = files + '/prefix/drive_c';
const user = drive + '/users/chort';
const config = user + '/AppData/Local/Electronic Arts/Dead Space';
const prefixSetting = 'DS1_WINE_PREFIX=' + files + '/prefix';
const startup = ['quest-caps.json', 'engine.env', 'source_mode'];

// Follow chortdev's installer without running scripts from the archive.
async function checkDeadSpace(adb, serial, bundle, game, item) {
  if (!bundle) throw new Error('Dead Space requires the complete creator ZIP. Choose Download & install.');
  const env = await fs.readFile(path.join(bundle, 'engine.env'), 'utf8');
  if (!env.split(/\r?\n/).includes(prefixSetting)) throw new Error('The Dead Space release uses a different game folder. Check for a VR4ALL update.');
  if (!(await fs.readdir(path.join(bundle, 'shadercache'))).length) throw new Error('Dead Space shader cache missing.');
  const shell = command => adb.run(['-s', serial, 'shell', command]);
  const old = await shell('if [ -f ' + files + '/engine.env ]; then grep ^DS1_WINE_PREFIX= ' + files + '/engine.env || true; fi');
  if (old.trim() && old.trim() !== prefixSetting) throw new Error('Custom Dead Space save location detected. Installation stopped to preserve your saves.');
  if (!game) {
    const installed = await shell('test -s ' + files + '/source_mode && ' +
      item.copyEntries.map(name => 'test -d ' + drive + '/' + name).join(' && ') + ' && echo ready || echo incomplete');
    if (installed.trim() !== 'ready') throw new Error('Re-select the original Dead Space (2008) PC folder to finish installing the game data.');
    return;
  }
  let need = 512000 * 1024;
  for (const name of item.copyEntries) {
    const root = path.join(game, name);
    for (const entry of await fs.readdir(root, { recursive: true, withFileTypes: true })) {
      if (entry.isDirectory()) continue;
      if (!entry.isFile()) throw new Error('Choose a regular Dead Space folder without links.');
      need += (await fs.stat(path.join(entry.parentPath, entry.name))).size;
    }
  }
  const storage = await readDeviceStorage(adb, serial);
  if (storage && storage.freeBytes < need) {
    const existing = await shell('du -sk ' + drive + ' 2>/dev/null || true');
    const extra = need - storage.freeBytes - (Number.parseInt(existing, 10) || 0) * 1024;
    if (extra > 0) throw new Error('Free at least ' + (Math.ceil(extra / 1e8) / 10) + ' GB more on your Quest for Dead Space.');
  }
}

async function transferDeadSpace(adb, serial, bundle, game, item, log) {
  const run = (...args) => adb.run(['-s', serial, ...args]);
  const exists = async (kind, remote) => (await run('shell', 'if [ ' + kind + ' ' + shellQuote(remote) + ' ]; then echo yes; else echo no; fi')).trim() === 'yes';
  if (!await exists('-d', files)) {
    log('Starting Dead Space once to initialize storage. Keep the headset awake.');
    await run('shell', 'am', 'start', '-n', pkg + '/android.app.NativeActivity');
    await run('shell', 'i=0; while [ ! -d ' + files + ' ] && [ "$i" -lt 60 ]; do sleep 2; i=$((i+1)); done');
    if (!await exists('-d', files)) throw new Error('Open Dead Space VR in Unknown Sources, then retry to finish the data transfer.');
  }
  await run('shell', 'am', 'force-stop', pkg);
  await run('shell', 'mkdir', '-p', shellQuote(user + '/Documents/Electronic Arts/Dead Space'),
    shellQuote(config), user + '/AppData/Roaming', files + '/shadercache');
  if (game) {
    const copied = await transferQuestDataDirectories(adb, serial, game, item.destination, item.copyEntries, log, [], { pushWholeTree: true });
    log('Verified ' + copied.length + ' Dead Space game files.');
  }
  await transferQuestDataDirectories(adb, serial, bundle, files + '/', ['shadercache'], log, [], { pushWholeTree: true });
  async function push(name, target) {
    const local = path.join(bundle, name);
    await run('push', local, target);
    await verifyPushedFile(adb, serial, local, target);
  }
  for (const [name, dest] of [['settings.txt', config], ['ds1_vr_settings.ini', files]]) {
    const target = dest + '/' + name;
    if (!await exists('-f', target)) await push(name, target);
  }
  // The creator uses source_mode as the final marker for a completed installation.
  for (const name of startup) await push(name, files + '/' + name);
  log('Verified shaders and startup files. Existing settings and calibration preserved.');
}

module.exports = { checkDeadSpace, transferDeadSpace };
