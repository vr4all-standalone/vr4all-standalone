const fs = require('node:fs/promises');
const path = require('node:path');

async function missingLocalRequiredPaths(root, requiredPaths = []) {
  const cache = new Map();
  const entriesIn = (directory) => {
    if (!cache.has(directory)) cache.set(directory, fs.readdir(directory, { withFileTypes: true }).catch(() => []));
    return cache.get(directory);
  };
  const checks = await Promise.all(requiredPaths.map(async (relative) => {
    if (!relative || relative.startsWith('/') || relative.split('/').some((part) => !part || part === '.' || part === '..')) return relative;
    const parts = relative.split('/');
    let current = root;
    for (const [index, part] of parts.entries()) {
      const entry = (await entriesIn(current)).find((candidate) => candidate.name === part);
      if (!entry) return relative;
      if (index === parts.length - 1) {
        const file = await fs.lstat(path.join(current, part)).catch(() => null);
        return entry.isFile() && file?.size > 0 ? null : relative;
      }
      if (!entry.isDirectory()) return relative;
      current = path.join(current, part);
    }
    return relative;
  }));
  return checks.filter(Boolean);
}

// GameFolder.java needs at least one localization database besides the movies.
function isStalkerVoice(name) {
  return /^x[^/\\\u0000-\u001f]*\.db$/.test(name) && name !== 'xefis_movies.db';
}

async function stalkerVoicePath(root) {
  const files = await fs.readdir(path.join(root, 'localization'), { withFileTypes: true });
  for (const file of files) {
    if (!file.isFile() || !isStalkerVoice(file.name)) continue;
    const relative = 'localization/' + file.name;
    if (!(await missingLocalRequiredPaths(root, [relative])).length) return relative;
  }
  throw new Error('Call of Pripyat needs a language pack in localization (x*.db). The movie database alone is insufficient.');
}

module.exports = { missingLocalRequiredPaths, isStalkerVoice, stalkerVoicePath };
