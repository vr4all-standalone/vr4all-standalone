const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { removeConversionDirectory } = require('./archive-conversion');

// File sizes and signatures checked by GameData.java in NFS5 VR v0.4.0.
// The launcher also accepts installations without the optional chapter movies.
const required = [
  ['GameData/Render/common.fsh', 1000, 'SHPI'],
  ['GameData/CarModel/carcmn.fsh', 1000, 'SHPI'],
  ['GameData/CarModel/993.crp', 1000, 'packed'],
  ['GameData/CarModel/993.tpg', 100],
  ['GameData/Track/alps.crp', 1000, 'packed'],
  ['GameData/Track/alps.fsh', 1000, 'texture'],
  ['GameData/Track/alps.edg', 100],
  ['GameData/Simulation/CarData/356Acabrio13.sim', 100],
  ['GameData/Simulation/AI/TRAFCFG.DAT', 16],
  ['GameData/Sounds/356Acabrio13.spl', 16],
  ['FEData/Data/nfs5.car', 1000],
  ['FEData/Data/NFS5.CRP', 1000],
  ['FEData/Locale/festrings.loc', 1000, 'LOCH'],
  ['FEData/Layouts/Audio.lay', 16],
];
const paths = required.map(([name]) => name);
const casing = new Map([...paths, 'FEData/Movies/ch1.mad'].flatMap(name => name.split('/')).map(s => [s.toLowerCase(), s]));

async function checkInstallation(root) {
  const seen = new Map();
  for (const [name, minimum, header] of [...required, ['FEData/Movies/ch1.mad', 1000, 'MADk']]) {
    let local = root;
    for (const part of name.split('/')) {
      if (!seen.has(local)) seen.set(local, await fs.readdir(local, { withFileTypes: true }));
      const entry = seen.get(local).find(f => f.name.toLowerCase() === part.toLowerCase());
      if (!entry && header === 'MADk') { local = null; break; }
      if (!entry || entry.isSymbolicLink()) throw new Error('Missing original PC game file: ' + name);
      local = path.join(local, entry.name);
    }
    if (!local) continue;
    const stat = await fs.lstat(local);
    if (!stat.isFile() || stat.size < minimum) throw new Error('Incomplete Porsche Unleashed game file: ' + name);
    if (!header) continue;
    const file = await fs.open(local, 'r');
    const tag = Buffer.alloc(4);
    try { await file.read(tag, 0, 4, 0); } finally { await file.close(); }
    const packed = (tag.readUInt32BE() & 0x7eff0000) === 0x10fb0000;
    const valid = header === 'packed' ? packed : header === 'texture' ? packed || tag.equals(Buffer.from('SHPI')) : tag.equals(Buffer.from(header));
    if (!valid) throw new Error('Invalid Porsche Unleashed file header: ' + name);
  }
}

// Copy only the two asset trees. Normalize the launcher's case-sensitive paths
// in a private staging area, leaving the user's installation and saves alone.
async function stageInstallation(root) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-convert-'));
  const output = path.join(directory, 'game');
  async function copy(source, target) {
    await fs.mkdir(target);
    for (const entry of await fs.readdir(source, { withFileTypes: true })) {
      const name = casing.get(entry.name.toLowerCase()) || entry.name;
      if (target === output && !['GameData', 'FEData'].includes(name)) continue;
      const from = path.join(source, entry.name);
      const to = path.join(target, name);
      if (entry.isDirectory()) await copy(from, to);
      else if (entry.isFile()) await fs.copyFile(from, to, fs.constants.COPYFILE_EXCL);
      else throw new Error('Porsche Unleashed data contains a link or special file.');
    }
  }
  try {
    await copy(root, output);
    await checkInstallation(output);
    return { path: output, directory };
  } catch (error) {
    await removeConversionDirectory(directory);
    throw error;
  }
}

module.exports = { checkInstallation, stageInstallation, paths };
