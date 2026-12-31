// Only reviewed projects have a lock entry. Adding a desktop card alone never
// enables downloads on the headset. Keep this allowlist free of device state.
const fs = require('node:fs');
const path = require('node:path');
const lock = require('./catalog-lock.json');
const { packages } = require('../src/device-library');

const zipPatterns = {
  'gta4-quest': 'gta4-quest-[0-9.]+\\.apk',
  'descent12-vr': '(?:.*/)?files/DescentVR\\.apk',
  'animal-crossing-vr': '(?:.*/)?AnimalCrossing-Quest/AnimalCrossing-Quest\\.apk',
  'gothic2-vr': '(?:.*/)?Quest/Gothic-II-VR-[0-9.]+\\.apk',
  'gt2-vr': '(?:.*/)?GT2-VR-[0-9.]+\\.apk',
};
const notes = {
  'tasm2-quest-vr': 'Allow 3.5 GB free. Open TASM2 Quest VR and choose Play in VR. First launch takes a minute or two.',
  'wolfsharp': 'Includes shareware. Full game files are optional.',
  'homeworld-unbound': 'Includes the demo. The full game needs your PC files.',
  'unreal-gold-vr': 'Choose the in-headset download on first launch.',
  'skate3-quest-ar': 'Alpha build. Optional retail assets need a PC.',
  'ua-reforged-vr': 'Download the game content in the headset on first launch.',
  'questcraft': 'Launcher. Sign in with a Minecraft: Java Edition account.',
  'mitaxr': 'MitaXR launcher. Finish setup in the headset.',
  'urban-terror-vr': 'Approve the data download on first launch.',
  'wing-commander-saga-vr': 'Use the in-game downloader on first launch.',
  'fate-of-the-galaxy-vr': 'Use the in-game downloader on first launch.',
};

function route(g, companion = false) {
  const id = g.id + (companion ? '.companion' : '');
  const asset = lock[id];
  // MC3 builds its initial native library on Windows. Matching launchers can
  // then update in place. Never offer the launcher by itself as a new game.
  const launcherOnly = g.id === 'midnight-club-3-remix-vr' && asset?.gameLibrary;
  if (!asset || (g.personalBuild && !launcherOnly) || g.interactiveBuild || g.buildFromSource || g.buildApkOnWindows) return;
  const src = companion ? (g.companionSource || (g.id === 'jkxr' &&
    {repo:g.source.repo, assetPattern:'^jkxrcompanion_[a-z0-9.]+meta\\.apk$'})) : g.source;
  if (!src || src.provider === 'pinned') return;
  const provider = src.provider || 'github';
  const prefix = provider === 'project-honeydew-2' ? 'https://projecthoneydew.com/downloads/'
    : provider === 'gitlab' ? 'https://gitlab.com/' + src.repo + '/-/releases/'
    : 'https://github.com/' + src.repo + '/releases/download/';
  if (!asset.url.toLowerCase().startsWith(prefix.toLowerCase()) ||
      !new RegExp(src.assetPattern || '\\.apk$', 'i').test(decodeURIComponent(asset.url.split('/').pop()))) {
    throw new Error('Review Quest download for ' + id);
  }
  const archive = /\.(zip|vrmod)$/.test(asset.url);
  const zip = archive ? (zipPatterns[g.id] || (g.sourceArchive === 'single-apk' && '.+\\.apk')) : undefined;
  if (archive && !zip) throw new Error('Missing ZIP recipe ' + id);
  return { id, ...asset, provider, repo:src.repo, pattern:src.assetPattern, release:src.releasePattern, zip,
    companion, label:companion ? 'Companion' : g.portLabel || g.title };
}

function buildCatalog(games) {
  const cards = new Map();
  for (const g of games.filter(g => !g.variantOf)) {
    cards.set(g.id, { id:g.id, name:g.catalogGroup === 'emulator' ? g.title : g.gameName || g.title, genre:g.genre, tool:g.catalogGroup === 'emulator',
      updates:[], pc:[] });
  }
  for (const g of games) {
    const c = cards.get(g.variantOf || g.id);
    if (g.purchaseRequired) {
      c.purchaseUrl = g.projectUrl;
      continue;
    }
    const update = route(g);
    if (!update) {
      if (packages[g.id]) c.pc.push(packages[g.id]);
      continue;
    }
    c.updates.push(update);
    const other = route(g, true);
    if (other) c.updates.push(other);
    // Optional fields can represent required alternatives (disc OR folder).
    // Permit only explicit demos, headset downloads, or single self-contained APKs.
    if (!c.install && !g.personalBuild && !other && !update.zip && g.id !== '0ad-vr' &&
        (g.data.length === 0 || (notes[g.id] && g.data.every(d => d.optional)))) {
      c.install = g.id;
      c.note = c.tool ? 'Tool only. Supply your own games.' : notes[g.id] || 'No game files needed.';
      if (g.variantOf) c.note = (g.portLabel || g.title) + ' · ' + c.note;
    }
  }
  return [...cards.values()].sort((a,b) => Number(a.tool)-Number(b.tool) || a.name.localeCompare(b.name, 'en'));
}

if (require.main === module) {
  const cards = buildCatalog(require('../src/catalog').getCatalog());
  const dir = process.argv[2];
  const ids = [...new Set(cards.flatMap(c => [...c.updates.map(x => x.pkg), ...c.pc]))].sort();
  if (ids.some(id => !/^[\w.]+$/.test(id))) throw Error('Invalid package');
  const manifest = fs.readFileSync(path.join(__dirname, 'AndroidManifest.xml'), 'utf8');
  fs.mkdirSync(path.join(dir,'assets'), {recursive:true});
  fs.writeFileSync(path.join(dir,'assets/catalog.json'),JSON.stringify(cards));
  fs.writeFileSync(path.join(dir,'AndroidManifest.xml'), manifest.replace('<!-- packages -->',
    ids.map(pkg => '<package android:name="' + pkg + '" />').join('\n')));
  console.log(cards.length,'cards,',cards.filter(c=>c.updates.length).length,'with updates,',
    cards.filter(c=>c.install && !c.tool).length,'direct games,',cards.filter(c=>c.install && c.tool).length,'tools');
}
module.exports = { buildCatalog };
