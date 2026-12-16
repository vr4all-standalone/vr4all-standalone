const fs = require('node:fs/promises');
const path = require('node:path');
const { shellQuote, verifyRequiredRemoteFiles } = require('./transfer-verification');

async function transferBattlefrontData(adb, serial, localRoot, item, log = () => {}) {
  await transferQuestDataDirectories(adb, serial, localRoot, item.destination, item.copyEntries, log);
  const verified = await verifyRequiredRemoteFiles(adb, serial, localRoot, item.destination, item.requiredPaths);
  log(`Verified ${verified.files} Battlefront files on the headset, including missions from both games.`);
}

async function transferQuestDataDirectories(adb, serial, localRoot, remoteRoot, directories, log) {
  const prefix = ['-s', serial];
  const destinations = [];
  const copies = [];
  const files = [];
  for (const name of directories) {
    const local = path.join(localRoot, name);
    const remote = path.posix.join(remoteRoot, name);
    const stat = await fs.lstat(local);
    if (!stat.isDirectory()) throw new Error(`Selected game files need a regular ${name} directory`);
    destinations.push(remote);
    const entries = await fs.readdir(local, { recursive: true, withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() && !entry.isDirectory()) throw new Error(`The selected game folder contains a link or unsupported file: ${entry.name}`);
      const relative = path.relative(local, path.join(entry.parentPath, entry.name)).split(path.sep);
      if (entry.isDirectory()) {
        destinations.push(path.posix.join(remote, ...relative));
      } else {
        files.push(path.posix.join(name, ...relative));
      }
      if (entry.parentPath === local) copies.push({ label: `${name}/${entry.name}`, file: path.join(local, entry.name), to: remote + '/' });
    }
  }

  // The creator pre-creates directories under Android/data and makes the copied trees app-readable.
  for (let i = 0; i < destinations.length; i += 20) {
    await adb.run([...prefix, 'shell', 'mkdir', '-p', ...destinations.slice(i, i + 20).map(shellQuote)]);
  }
  for (const copy of copies) {
    log(`Copying ${copy.label}...`);
    await adb.run([...prefix, 'push', '--sync', copy.file, copy.to]);
  }
  const roots = directories.map((name) => shellQuote(path.posix.join(remoteRoot, name)));
  await adb.run([...prefix, 'shell', 'chmod', '-R', 'a+rX', ...roots]);
  return files;
}

module.exports = { transferBattlefrontData, transferQuestDataDirectories };
