const fs = require('node:fs/promises');
const path = require('node:path');
const { copiesEntry } = require('./core');
const { inspectDirectoryArchive, inspectSingleFileArchive } = require('./archive-conversion');

// Some public release pages omit the size. Ask only for headers of the
// server-resolved asset, never for a URL supplied by the renderer.
async function downloadBytes(releases, source) {
  try {
    const release = await releases.latest(source);
    if (release?.size > 0) return release.size;
    const url = new URL(release.downloadUrl);
    if (url.protocol !== 'https:' || !['github.com', 'gitlab.com', 'projecthoneydew.com'].includes(url.host)) return null;
    const response = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(7500) });
    if (!response.ok || /text\/html/i.test(response.headers.get('content-type'))) return null;
    const size = Number(response.headers.get('content-length'));
    return Number.isSafeInteger(size) && size > 0 ? size : null;
  } catch { return null; }
}

async function measureInstallInputs(game, input, apkItem, wrappedGameFile) {
  let localBytes = 0;
  let partial = false;
  let remaining = 25000;
  const deadline = Date.now() + 5000;
  async function measure(local, item, root = true) {
    if (!path.isAbsolute(local) || path.parse(local).root === local || --remaining < 0 || Date.now() > deadline) {
      throw new Error('Size unavailable');
    }
    const stat = await fs.lstat(local);
    if (stat.isDirectory()) {
      if (root && item.kind !== 'directory') throw new Error('Packed folder size varies');
      const dir = await fs.opendir(local);
      for await (const entry of dir) {
        const alliedSound = game.id === 'openmohaa-vr' && /^sound$/i.test(entry.name);
        if (root && (!copiesEntry(item, entry.name) && !alliedSound || game.id === 'stalker-cop-vr' && /^_userda[rt]a$/i.test(entry.name))) continue;
        await measure(path.join(local, entry.name), item, false);
      }
    } else if (!stat.isFile()) {
      throw new Error('Cannot measure linked files');
    } else if (root && item.kind === 'directory') {
      if (item.copyEntries || item.copyExtensions) throw new Error('Selected archive subset');
      localBytes += (await inspectDirectoryArchive(item, local, { maxEntries: item.maxArchiveEntries })).unpackedBytes;
    } else if (root && wrappedGameFile(item, local)) {
      localBytes += (await inspectSingleFileArchive(item, local)).memberBytes;
    } else {
      localBytes += stat.size;
    }
  }
  const inputs = game.data.map(item => [input.files?.[item.id], item]);
  if (input.apkPath) inputs.push([input.apkPath, apkItem]);
  for (const [local, item] of inputs) {
    if (!local) continue;
    try { await measure(local, item); }
    catch { partial = true; }
  }
  return { localBytes, partial };
}

module.exports = { measureInstallInputs, downloadBytes };
