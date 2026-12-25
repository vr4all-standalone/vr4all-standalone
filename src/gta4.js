// Implements the documented PC handoff for GTA IV VR for Quest by Yevhen Dubrovskyi.
// https://github.com/dubrovskiy-yevhen-stakelogic/gta4-quest/blob/v0.1.1/INSTALL.sh
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');
const { questModel } = require('./core');
const { readDeviceStorage } = require('./device-storage');

const pkg = 'io.github.gta4.quest';
const root = '/sdcard/Android/data/' + pkg + '/files';
const stage = root + '/install';
const game = root + '/gta4-quest/game';
const helperName = '/data/local/tmp/gta4-boost.sh';
const helperHash = '7ae31c1f0e8b4cd044fea7cdd4b9827079fa341321f0f38df4918c3679314f32';
const shell = (adb, serial, cmd) => adb.run(['-s', serial, 'shell', cmd], undefined, { timeoutMs: 30000 });

async function checkModel(adb, serial) {
  const model = questModel(await shell(adb, serial, 'getprop ro.product.model'));
  if (model !== 'Quest 3' && model !== 'Quest 3S') throw new Error('GTA IV VR requires a Quest 3 or Quest 3S. Check the selected headset.');
}

async function isInstalled(adb, serial) {
  const result = await shell(adb, serial, 'if [ -f ' + game + '/default.xex ] && [ -d ' + game + '/update ]; then echo ready; else echo missing; fi');
  return result.trim() === 'ready';
}

async function checkSpace(adb, serial, items) {
  const storage = await readDeviceStorage(adb, serial);
  if (!storage) throw new Error('Could not check free storage for GTA IV. Reconnect the headset and retry.');
  let needed = 9 * 1024 ** 3;
  for (const item of items) {
    const size = await shell(adb, serial, 'stat -c %s ' + item.destination + ' 2>/dev/null || echo 0');
    if (size.trim() !== String(item.bytes)) needed += item.bytes;
  }
  if (storage.freeBytes < needed) throw new Error('GTA IV needs ' + Math.ceil(needed / 1024 ** 3) + ' GB free for setup. The headset has ' + (storage.freeBytes / 1024 ** 3).toFixed(1) + ' GB available.');
}

async function prepareImport(adb, serial) {
  await shell(adb, serial, 'am force-stop ' + pkg + ' && mkdir -p ' + stage + ' && chmod 2777 ' + stage +
    ' && rm -f ' + stage + '/from-pc ' + stage + '/status.txt');
}

async function unpack(adb, serial, items, log, sleep = wait) {
  // Only signal the launcher once both transfers have passed their size checks.
  await shell(adb, serial, 'chmod 666 ' + items.map(i => i.destination).join(' ') +
    ' && echo 1 > ' + stage + '/from-pc && chmod 666 ' + stage + '/from-pc');
  const started = await shell(adb, serial, 'am start -n ' + pkg + '/.LauncherActivity');
  if (/error|exception/i.test(started)) throw new Error('GTA IV could not start. ' + started.slice(0, 320));
  log('Unpacking GTA IV on your Quest. Keep the headset awake and connected.');
  const deadline = Date.now() + 45 * 60 * 1000;
  let last = '';
  while (Date.now() < deadline) {
    await sleep(3000);
    const output = await shell(adb, serial, 'cat ' + stage + '/status.txt 2>/dev/null; echo; if [ -e ' + stage + '/from-pc ]; then echo WAITING; else echo FINISHED; fi');
    const lines = output.trim().split(/\r?\n/);
    const marker = lines.pop();
    const message = lines.join(' ').trim().slice(0, 420);
    if (/^FAILED\b/.test(message)) throw new Error('GTA IV on the headset reported ' + message);
    if (marker === 'FINISHED') {
      if (!await isInstalled(adb, serial)) throw new Error('GTA IV setup stopped before the game and Title Update 8 were installed. Check the headset and retry.');
      log('Verified the installed GTA IV game and update folder.');
      return;
    }
    if (marker !== 'WAITING') throw new Error('Lost contact with GTA IV setup. Check your USB connection and the headset.');
    if (message && message !== last) { log(message); last = message; }
  }
  throw new Error('GTA IV setup did not finish within 45 minutes. Check the headset before retrying.');
}

// Fetch the original unmodified helper only when the player opts in.
async function startBoost(adb, serial, request = fetch) {
  const response = await request('https://raw.githubusercontent.com/dubrovskiy-yevhen-stakelogic/gta4-quest/v0.1.1/tools/pc/gta4-boost.sh',
    { signal: AbortSignal.timeout(20000), redirect: 'error' });
  if (!response.ok) throw new Error('GTA IV performance helper download failed (HTTP ' + response.status + ').');
  const script = Buffer.from(await response.arrayBuffer());
  if (crypto.createHash('sha256').update(script).digest('hex') !== helperHash) throw new Error('The GTA IV performance helper failed its SHA-256 check.');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-gta4-'));
  try {
    const file = path.join(dir, 'gta4-boost.sh');
    await fs.writeFile(file, script, { flag: 'wx' });
    await adb.run(['-s', serial, 'push', file, helperName]);
    await shell(adb, serial, 'sh ' + helperName + ' start');
    await wait(2000);
    const status = await shell(adb, serial, 'sh ' + helperName + ' status');
    if (!status.includes('helper: running')) throw new Error('GTA IV performance helper did not start. Reconnect the Quest and retry.');
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
}

module.exports = { checkModel, isInstalled, checkSpace, prepareImport, unpack, startBoost };
