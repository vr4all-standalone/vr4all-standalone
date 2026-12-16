const fs = require('node:fs/promises');
const path = require('node:path');
const { runLogged } = require('./run-logged');
const { removeWork } = require('./official-player-runner');
const { verifyRequiredRemoteFiles } = require('./transfer-verification');

const overlayTool = {
  assetName: 'SimpsonsHitRun-DioramaMR-Installer-v1.00.exe',
  downloadUrl: 'https://github.com/galateainteractive/Diorama-MR-Mods-Releases/releases/download/simpsons-hit-and-run-v1.00/SimpsonsHitRun-DioramaMR-Installer-v1.00.exe',
  digest: 'sha256:d8d1a7e4ccad86725c8c6e19eead0c1881b2f987a14f963561b7199149ceda04',
  size: 61816832,
};

// Invoke only Galatea's offline patch step. VR4ALL owns device selection and transfer.
async function installSimpsonsEffects({ releases, workspaceRoot, adb, serial, folder, onLog, run = runLogged }) {
  onLog('Preparing corrected passthrough effects with Galatea’s Windows tool…');
  const tool = await releases.downloadTool(overlayTool);
  await fs.mkdir(workspaceRoot, { recursive: true });
  const work = await fs.mkdtemp(path.join(workspaceRoot, 'vr4all-player-'));
  try {
    const art = path.join(folder, 'art');
    const output = path.join(work, 'overlay');
    const result = await run(tool, ['--build-additive-overlay', art, output, path.join(work, 'report.txt')],
      { cwd: work, timeoutMs: 15 * 60 * 1000, onLine: onLog });
    if (result.code !== 0) throw new Error('Galatea’s passthrough correction failed. Check your original PC art folder.');
    const files = [];
    const nested = (await fs.readdir(output, { withFileTypes: true })).find((entry) => entry.isDirectory() && entry.name.toLowerCase() === 'art');
    const root = nested ? path.join(output, nested.name) : output;
    async function collect(dir) {
      for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
        const local = path.join(dir, entry.name);
        if (entry.isSymbolicLink()) throw new Error('Unexpected link in Galatea overlay');
        if (entry.isDirectory()) await collect(local);
        if (!entry.isFile() || !/\.p3d$/i.test(entry.name)) continue;
        const name = path.relative(root, local).replaceAll('\\', '/');
        if (!(await fs.stat(path.join(art, name))).isFile() || !(await fs.stat(local)).size) {
          throw new Error('Invalid patched game file: ' + name);
        }
        files.push({ name, local });
      }
    }
    await collect(root);
    if (!files.length) throw new Error('No corrected effects were produced. Check your PC game files.');
    const remote = '/sdcard/SimpsonsHitRun/art/';
    for (const { name, local } of files) await adb.run(['-s', serial, 'push', local, remote + name]);
    await verifyRequiredRemoteFiles(adb, serial, root, remote, files.map(({ name }) => name));
    onLog('Verified ' + files.length + ' corrected game files on the Quest.');
  } finally { await removeWork(work, workspaceRoot); }
}

module.exports = { installSimpsonsEffects, overlayTool };
