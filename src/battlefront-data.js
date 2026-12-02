const fs = require('node:fs/promises');
const path = require('node:path');
const { shellQuote, verifyRequiredRemoteFiles } = require('./transfer-verification');

async function transferBattlefrontData(adb, serial, localRoot, item, log = () => {}) {
  const prefix = ['-s', serial];
  const destinations = [];
  const copies = [];
  for (const name of item.copyEntries) {
    const local = path.join(localRoot, name);
    const remote = path.posix.join(item.destination, name);
    const stat = await fs.lstat(local);
    if (!stat.isDirectory()) throw new Error(`The prepared Battlefront folder needs a regular ${name} directory`);
    destinations.push(remote);
    const entries = await fs.readdir(local, { recursive: true, withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() && !entry.isDirectory()) throw new Error(`The prepared Battlefront folder contains a link or unsupported file: ${entry.name}`);
      if (entry.isDirectory()) {
        const relative = path.relative(local, path.join(entry.parentPath, entry.name));
        destinations.push(path.posix.join(remote, ...relative.split(path.sep)));
      }
      if (entry.parentPath === local) copies.push({ label: `${name}/${entry.name}`, file: path.join(local, entry.name), to: remote + '/' });
    }
  }

  // The creator pre-creates directories under Android/data and makes the copied trees app-readable.
  for (let i = 0; i < destinations.length; i += 20) {
    await adb.run([...prefix, 'shell', 'mkdir', '-p', ...destinations.slice(i, i + 20).map(shellQuote)]);
  }
  for (const copy of copies) {
    log(`Copying Battlefront ${copy.label}...`);
    await adb.run([...prefix, 'push', '--sync', copy.file, copy.to]);
  }
  const roots = item.copyEntries.map((name) => shellQuote(path.posix.join(item.destination, name)));
  await adb.run([...prefix, 'shell', 'chmod', '-R', 'a+rX', ...roots]);
  const verified = await verifyRequiredRemoteFiles(adb, serial, localRoot, item.destination, item.requiredPaths);
  log(`Verified ${verified.files} Battlefront files on the headset, including missions from both games.`);
}

module.exports = { transferBattlefrontData };
