const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { sevenZipPath, runSevenZip } = require('./archive-conversion');

// Steam sometimes nests the actual install in a second Mafia directory.
async function mafiaGameRoot(folder) {
  const entries = await fs.readdir(folder, { withFileTypes: true });
  if (entries.some(e => e.name === 'Game.exe' && e.isFile())) return folder;
  const child = entries.find(e => e.name.toLowerCase() === 'mafia' && e.isDirectory());
  return child ? path.join(folder, child.name) : folder;
}

// Follow the creator's USB route. Only open known game paths, never a path supplied
// by the APK. Check the four translated modules against the exact build being installed.
async function verifyMafiaData(folder, apk, item) {
  const binary = await sevenZipPath();
  async function manifest(name) {
    const { stdout } = await runSevenZip(binary, ['e', '-so', '-p-', apk, 'assets/' + name], { maxBuffer: 256 * 1024 });
    try { return JSON.parse(stdout); }
    catch { throw new Error('Mafia VR APK is missing a valid ' + name + '. Choose the official Quest release.'); }
  }
  const modules = await manifest('modules.json');
  const steam = await manifest('steam.json');
  for (const name of item.requiredEntries) {
    const file = path.join(folder, name);
    const stat = await fs.lstat(file);
    const isModule = /\.(exe|dll)$/i.test(name);
    const matches = stat.isFile() && stat.size > 0 && (isModule
      ? stat.size <= 16 * 1024 * 1024 && crypto.createHash('sha256').update(await fs.readFile(file)).digest('hex') === modules.find(part => part.file === name)?.sha256
      : stat.size === steam[name]?.[0]);
    if (!matches) {
      throw new Error(name + ' does not match the Mafia VR APK. Select an unmodified Steam installation of Mafia (2002) version 1.2.');
    }
  }
  for (const [dir, ext] of [['sounds', 'wav'], ['sounds/MUSIC', 'ogg']]) {
    const entries = await fs.readdir(path.join(folder, dir), { withFileTypes: true });
    const count = entries.filter(e => e.isFile() && e.name.toLowerCase().endsWith('.' + ext)).length;
    const required = steam[ext]?.[0];
    if (!Number.isSafeInteger(required) || required <= 0) throw new Error('Invalid Mafia VR audio manifest.');
    if (count < required) throw new Error('Incomplete Mafia audio in ' + dir + '. Found ' + count + ' of ' + required + ' .' + ext + ' files. Verify the Steam game files and retry.');
  }
}

module.exports = { mafiaGameRoot, verifyMafiaData };
