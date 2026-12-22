const fs = require('node:fs/promises');
const path = require('node:path');

// Match the editions and identity checks used by RanchoQuest's Lanzador/Originals.java.
async function findRegular(root, relative, directory = false) {
  let local = root;
  const parts = relative.split('/');
  for (const [i, part] of parts.entries()) {
    local = path.join(local, part);
    const info = await fs.lstat(local).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (!info) return;
    if (info.isSymbolicLink()) throw new Error('Choose original Slime Rancher files without links.');
    if (directory || i < parts.length - 1 ? !info.isDirectory() : !info.isFile()) return;
  }
  return local;
}

async function readPrefix(root, relative, limit, unity = false) {
  const local = await findRegular(root, relative);
  if (!local) throw new Error('Slime Rancher is missing ' + relative);
  const file = await fs.open(local, 'r');
  try {
    const { size } = await file.stat();
    const data = Buffer.alloc(Math.min(limit, size));
    const { bytesRead } = await file.read(data, 0, data.length, 0);
    if (!bytesRead || bytesRead !== data.length) throw new Error('Empty or incomplete Slime Rancher file ' + relative);
    if (unity) {
      const format = data.length >= 20 && data.readUInt32BE(8);
      const expected = format >= 22 ? data.length >= 48 && Number(data.readBigUInt64BE(24)) : format && data.readUInt32BE(4);
      if (expected !== size) throw new Error('Incomplete Slime Rancher asset ' + relative);
    }
    return data;
  } finally { await file.close(); }
}

async function slimeRancherDataRoot(folder) {
  let root;
  for (const dir of ['', 'SlimeRancher_Data', 'Slime Rancher_Data', 'Contents/Resources/Data',
    'SlimeRancher.app/Contents/Resources/Data', 'Slime Rancher.app/Contents/Resources/Data']) {
    const candidate = dir ? await findRegular(folder, dir, true) : folder;
    if (candidate && (await findRegular(candidate, 'globalgamemanagers') || await findRegular(candidate, 'mainData'))) {
      root = candidate;
      break;
    }
  }
  if (!root) throw new Error('Select the original SlimeRancher_Data folder or its parent with globalgamemanagers or mainData.');
  const hasInfo = await findRegular(root, 'app.info');
  const global = await findRegular(root, 'globalgamemanagers') ? 'globalgamemanagers' : 'mainData';
  const header = await readPrefix(root, global, hasInfo ? 64 : 4194304, true);
  const wrongGame = 'Select the first Slime Rancher PC game. Slime Rancher 2 and other Unity games cannot be used.';
  if (hasInfo) {
    const [company, game] = (await readPrefix(root, 'app.info', 4096)).toString('utf8').trim().split(/\r?\n/);
    if (company.trim().toLowerCase() !== 'monomi park' || game?.trim().toLowerCase() !== 'slime rancher') throw new Error(wrongGame);
  } else if (!header.includes('Monomi Park') || !header.includes('Slime Rancher') || header.includes('Slime Rancher 2')) {
    throw new Error(wrongGame);
  }
  const dll = 'Managed/Assembly-CSharp.dll';
  if (await findRegular(root, dll) || !(await findRegular(root, 'il2cpp_data', true))) {
    const code = await readPrefix(root, dll, 16777216);
    if (code.length < 512 || code.readUInt16BE(0) !== 0x4d5a) throw new Error('Incomplete Slime Rancher file ' + dll);
    if (!code.includes('WeaponVacuum') || !code.includes('SlimeEat')) throw new Error(wrongGame);
  } else {
    const meta = await readPrefix(root, 'il2cpp_data/Metadata/global-metadata.dat', 16);
    if (meta.length < 8 || meta.readUInt32LE(0) !== 0xfab11baf) throw new Error('Invalid Slime Rancher metadata.');
  }
  for (const name of ['resources.assets', 'level0', 'sharedassets0.assets']) await readPrefix(root, name, 64, true);
  return root;
}

module.exports = { slimeRancherDataRoot };
