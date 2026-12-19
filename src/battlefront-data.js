const fs = require('node:fs/promises');
const path = require('node:path');
const { shellQuote, verifyRequiredRemoteFiles } = require('./transfer-verification');

async function transferBattlefrontData(adb, serial, localRoot, item, log = () => {}) {
  const files = await transferQuestDataDirectories(adb, serial, localRoot, item.destination, item.copyEntries, log, item.requiredPaths);
  log(`Verified the sizes of ${files.length} Battlefront files on the headset, including missions from both games.`);
}

async function verifyAndRepair(adb, serial, localRoot, remoteRoot, roots, files, log) {
  if (!files.length) return;
  log(`Checking ${files.length} file sizes on the headset...`);
  const prefix = ['-s', serial];
  // One device-side scan instead of thousands of adb round trips. Read only the
  // requested trees and never use paths from the device as copy destinations.
  const output = await adb.run([...prefix, 'shell', 'find', ...roots, '-type', 'f', '-exec', 'stat', '-c', "'%s %n'", "'{}'", '+'],
    undefined, { timeoutMs: 180000 });
  const sizes = new Map();
  for (const line of output.split(/\r?\n/)) {
    if (!line) continue;
    const match = /^(\d+) (.+)$/.exec(line);
    if (!match) throw new Error('Could not read game file sizes on the headset. Reconnect and retry the install.');
    sizes.set(match[2], Number(match[1]));
  }
  const retry = [];
  for (let i = 0; i < files.length; i += 32) {
    const batch = files.slice(i, i + 32);
    const stats = await Promise.all(batch.map((name) => fs.stat(path.join(localRoot, name))));
    batch.forEach((name, index) => {
      if (sizes.get(path.posix.join(remoteRoot, name)) !== stats[index].size) retry.push(name);
    });
  }
  if (!retry.length) return;
  log(`Retrying ${retry.length} missing or incomplete files individually...`);
  for (const name of retry) {
    await adb.run([...prefix, 'push', path.join(localRoot, name), path.posix.join(remoteRoot, name)]);
  }
  await verifyRequiredRemoteFiles(adb, serial, localRoot, remoteRoot, retry);
}

async function transferQuestDataDirectories(adb, serial, localRoot, remoteRoot, directories, log = () => {}, requiredPaths = [], { pushWholeTree = false } = {}) {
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
    // Mafia has over 9,000 loose sounds. Push the directory once, then check and
    // repair missing files individually as for the other Quest data transfers.
    if (pushWholeTree) copies.push({ label: name, file: local, to: remoteRoot });
    for (const entry of entries) {
      if (/[\\\u0000-\u001f\u007f]/.test(entry.name)) throw new Error('Unsupported character in game file name');
      if (!entry.isFile() && !entry.isDirectory()) throw new Error(`The selected game folder contains a link or unsupported file: ${entry.name}`);
      const relative = path.relative(local, path.join(entry.parentPath, entry.name)).split(path.sep);
      if (entry.isDirectory()) {
        destinations.push(path.posix.join(remote, ...relative));
      } else {
        files.push(path.posix.join(name, ...relative));
      }
      if (!pushWholeTree && entry.parentPath === local) copies.push({ label: `${name}/${entry.name}`, file: path.join(local, entry.name), to: remote + '/' });
    }
  }

  for (const name of requiredPaths) {
    if (!files.includes(name)) throw new Error(`Missing required game file: ${name}`);
  }
  // The creator pre-creates directories under Android/data and makes the copied trees app-readable.
  for (let i = 0; i < destinations.length; i += 20) {
    await adb.run([...prefix, 'shell', 'mkdir', '-p', ...destinations.slice(i, i + 20).map(shellQuote)]);
  }
  for (const copy of copies) {
    log(`Copying ${copy.label}...`);
    try {
      await adb.run([...prefix, 'push', '--sync', copy.file, copy.to]);
    } catch (error) {
      if (/offline|unauthorized|insufficient|no space|device .*not found|disconnected|read-only|permission denied/i.test(error.message)) throw error;
      log(`Copy interrupted for ${copy.label}. Checking for files to retry. ${error.message}`);
    }
  }
  const roots = directories.map((name) => shellQuote(path.posix.join(remoteRoot, name)));
  await verifyAndRepair(adb, serial, localRoot, remoteRoot, roots, files, log);
  await adb.run([...prefix, 'shell', 'chmod', '-R', 'a+rX', ...roots]);
  return files;
}

module.exports = { transferBattlefrontData, transferQuestDataDirectories };
