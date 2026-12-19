const fs = require("node:fs/promises");
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { readManifestPackage } = require('./apk-verification');
const { version, sha256 } = require('./quest-app.json');
const packageId = 'app.vr4all.quest';
const releaseUrl = 'https://github.com/vr4all-standalone/vr4all-quest/releases/download/v' + version + '/VR4ALL-Quest.apk';

async function installed(adb, serial) {
  const raw = await adb.run(['-s', serial, 'shell', 'pm', 'list', 'packages', '--user', 'current', packageId]);
  const rows = raw.trim().split(/\r?\n/).filter(Boolean);
  if (rows.some(line => !line.startsWith('package:'))) throw new Error('Could not check VR4ALL on the active headset profile.');
  return rows.includes('package:' + packageId);
}

async function verifiedBytes() {
  // Only local pre-release builds include the test APK. Published builds fetch
  // one pinned release asset on explicit install, never when plugging in.
  const bytes = await fs.readFile(path.join(__dirname,'quest-app.apk')).catch(async error => {
    if (error.code !== 'ENOENT') throw error;
    const response = await fetch(releaseUrl, { signal: AbortSignal.timeout(60000) });
    if (!response.ok) throw new Error('VR4ALL Quest download failed (HTTP ' + response.status + ')');
    const parts = [];
    let size = 0;
    for await (const part of response.body) {
      size += part.length;
      if (size > 16 * 1024 * 1024) throw new Error('Unexpected VR4ALL Quest download size.');
      parts.push(part);
    }
    return Buffer.concat(parts);
  });
  if (crypto.createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error('VR4ALL Quest checksum mismatch. Nothing installed.');
  return bytes;
}

async function install(adb, serial, log) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-quest-'));
  try {
    log('Checking VR4ALL Quest v' + version + '…');
    const file = path.join(dir, 'VR4ALL-Quest.apk');
    await fs.writeFile(file, await verifiedBytes(), { flag: 'wx' });
    if (await readManifestPackage(file) !== packageId) throw new Error('Wrong VR4ALL Quest APK identity.');
    if (await installed(adb, serial)) throw new Error('VR4ALL is already installed on this headset.');
    log('Installing VR4ALL on your headset…');
    const result = await adb.run(['-s', serial, 'install', '--user', 'current', file]);
    if (!/\bSuccess\b/.test(result) || !(await installed(adb, serial))) throw new Error('Could not verify VR4ALL installation. ' + result.trim());
    log('Open VR4ALL from Unknown Sources on the headset.');
  } finally {
    await fs.rm(dir, {recursive:true, force:true});
  }
}
module.exports = { installed, install, releaseUrl };
