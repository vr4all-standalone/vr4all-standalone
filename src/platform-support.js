const { findWineLauncher } = require('./wine');
const creatorBuilders = require('./creator-builders.json');

// Install flows that shell out to Windows PowerShell kits or Windows-only executables.
// official-zip: PowerShell installer kit. road-rash / harry-potter: PowerShell installer.
// galaxyquest: Windows converter .exe. magic-carpet: mgc-import.exe.
const WINDOWS_PLAYER_INSTALLS = new Set(['official-zip', 'road-rash', 'harry-potter', 'galaxyquest', 'magic-carpet']);

const WINDOWS_ONLY_REASON = 'This port installs through a Windows-only tool. It is not available on Linux yet.';
const MAC_ONLY_REASON = 'This port does not have a verified macOS installer in VR4ALL yet.';
const MAC_MARIO_NOTE = 'macOS Mario 64 MR builds use the creator’s Python tool. Python 3, Git, make, patch and Apple command line developer tools are required; Quest installation from VR4ALL on Mac still needs a headset test.';
const MAC_ANIMAL_NOTE = 'The Animal Crossing Mac installer verifies the official APK and disc copy on the headset. This route still needs a physical Mac and Quest install test.';
const MAC_DESCENT_NOTE = 'Descent 1 & 2 on macOS uses VR4ALL’s Node installer to copy your game files and verify their sizes on the headset. A physical Mac and Quest install test is still needed.';
const MAC_GOTHIC_NOTE = 'Gothic II on macOS uses the creator’s Python game-data packager and VR4ALL’s verified Quest transfer. Python 3.10 or newer is required; a physical Mac and Quest install test is still needed.';
const MAC_ROAD_RASH_NOTE = 'Road Rash on macOS verifies the official player ZIP and your disc, then checks the copied disc hash on the Quest. A physical Mac and Quest install test is still needed.';
const MAC_GALAXY_NOTE = 'GalaxyQuest on macOS uses the creator’s Python converter and Dolphin to prepare your own disc, then installs and transfers it to the Quest. Python 3.8 or newer is required; a physical Mac and Quest install test is still needed.';
const MAC_CRAZY_TAXI_NOTE = 'Crazy Taxi VR on macOS uses the official xdelta decoder for your Mac to patch the required APKM. A physical Mac and Quest install test is still needed.';
const EXPERIMENTAL_NOTE = 'Linux support for this port is experimental: VR4ALL has not yet completed this install end to end from Linux. If it fails, report the activity log.';
const ARCH_REASON = 'On Linux this port needs a 64-bit x86 (x64) PC.';
const WINE_REASON = 'On Linux this port runs the creator’s Windows tools through Wine. Install Wine, then reopen this game.';
const NOT_ON_LINUX = Object.freeze({
  'bioshock-vr': 'BioShock VR installs through the creator’s 1 GB Windows installer, which carries Windows-only tools. It is not available on Linux.',
  'bioshock-infinite-vr': 'BioShock Infinite Quest currently uses the creator’s Windows PowerShell installer. Linux installation is not available in VR4ALL yet.',
  'liberty-city-vr': 'Liberty City VR currently uses the creator’s Windows setup kit in VR4ALL. Linux installation is not available here yet.',
});
// Ports whose Linux install path exists. x64: the Linux artifacts are x86-64 only.
// wine: the creator's Windows helper tools run through Wine, so it must be installed.
// tested: a user has completed this install end to end from Linux, so it carries no experimental note.
const LINUX_PORTS = Object.freeze({
  'balatro-vr': { x64: true },
  mario64mr: {},
  'crazy-taxi-vr': { x64: true },
  'magic-carpet-vr': { x64: true },
  'galaxyquest': {},
  'gt2-vr': {},
  'descent12-vr': {},
  'animal-crossing-vr': { tested: true },
  'road-rash-vr': {},
  'gothic2-vr': {},
  'gta-sa-vr': { x64: true, tested: true },
  'rdr1-vr': { x64: true },
  'vice-city-vr': { x64: true },
  'victory-heat-rally-vr': { x64: true },
  'fzero-x-virtuavr': { x64: true, wine: true },
  'harry-potter-vr': { x64: true, wine: true },
});

// personalBuild covers the creator PowerShell kits (GTA SA, RDR, Vice City), the BioShock
// installer EXE, the Victory Heat PowerShell kit, the F-Zero X gdx-extract.exe tool and the
// Crazy Taxi xdelta3.exe patcher.
function needsWindows(game) {
  return Boolean(game.personalBuild || WINDOWS_PLAYER_INSTALLS.has(game.playerInstall));
}

function platformSupport(game, platform = process.platform, host = {}) {
  if (game.creatorBuilder) {
    const builds = creatorBuilders[game.id];
    const asset = builds?.[platform];
    const computers = builds?.darwin ? 'Windows or an Apple Silicon Mac' : 'Windows';
    if (!asset || (platform === 'darwin' && (host.arch || process.arch) !== 'arm64')) {
      return { supported: false, reason: 'The creator’s builder requires ' + computers + '.', computers };
    }
    return { supported: true, computers, builderTag: asset.tag, builderName: asset.assetName };
  }
  if (game.id === 'alien-isolation-vr') return platform === 'win32' ? { supported: true }
    : { supported: false, reason: 'Alien: Isolation requires the creator’s Windows installer and your installed Steam copy. Open this card on Windows.' };
  if (game.interactiveBuild) return { supported: true, localApkOnly: !['win32', 'darwin'].includes(platform) };
  if (game.id === 'galaxy-diorama-mr') return { supported: true, experimental: true,
    note: 'Install Python 3.8 or newer and DolphinTool for disc images. This VR4ALL route still needs a headset test.' };
  if (game.id === 'questgp') return { supported: true, localApkOnly: platform !== 'win32' };
  if (game.id === 'nms-standalone-vr') return { supported: true, experimental: true,
    note: (platform === 'win32' ? 'Use WSL 2 with a Linux distribution. Install these tools inside WSL: ' : 'Required build tools: ')
      + 'Python 3, Bash, Git, JDK and MinGW-w64 (64-bit, plus 32-bit for Steam).' };
  if (game.id === 'l4d2-vr-standalone' && (platform !== 'win32' || (host.arch || process.arch) !== 'x64')) return { supported: false,
    reason: 'The Left 4 Dead 2 converter needs 64-bit Windows and the original Steam game folder.' };
  if (game.id === 'midnight-club-3-remix-vr' && platform !== 'win32') return { supported: false,
    reason: 'Midnight Club 3 Remix needs the creator’s 64-bit Windows build tools. Use VR4ALL on Windows with your original Xbox Remix ISO.' };
  if (game.id === 'splatquest' && platform !== 'win32') return { supported: false,
    reason: 'Download the official SplatQuest Builder for Linux or macOS from the release above.' };
  if (platform === 'darwin' && game.id === 'mario64mr') return { supported: true, experimental: true, note: MAC_MARIO_NOTE };
  if (platform === 'darwin' && game.id === 'animal-crossing-vr') return { supported: true, experimental: true, note: MAC_ANIMAL_NOTE };
  if (platform === 'darwin' && game.id === 'descent12-vr') return { supported: true, experimental: true, note: MAC_DESCENT_NOTE };
  if (platform === 'darwin' && game.id === 'gothic2-vr') return { supported: true, experimental: true, note: MAC_GOTHIC_NOTE };
  if (platform === 'darwin' && game.id === 'road-rash-vr') return { supported: true, experimental: true, note: MAC_ROAD_RASH_NOTE };
  if (platform === 'darwin' && game.id === 'galaxyquest') return { supported: true, experimental: true, note: MAC_GALAXY_NOTE };
  if (platform === 'darwin' && game.id === 'crazy-taxi-vr') return { supported: true, experimental: true, note: MAC_CRAZY_TAXI_NOTE };
  if (platform === 'win32' && game.id === 'balatro-vr') return { supported: true, experimental: true,
    note: 'The creator builds Balatro VR in Linux. On Windows, VR4ALL needs WSL2 with Ubuntu, Godot 4.7.2, Android SDK/NDK and JDK 17 configured before Build and install.' };
  if (platform === 'win32' || !needsWindows(game)) return { supported: true };
  if (platform === 'darwin') return { supported: false, reason: MAC_ONLY_REASON };
  if (platform !== 'linux') return { supported: false, reason: WINDOWS_ONLY_REASON };
  if (NOT_ON_LINUX[game.id]) return { supported: false, reason: NOT_ON_LINUX[game.id] };
  const entry = LINUX_PORTS[game.id];
  if (!entry) return { supported: false, reason: WINDOWS_ONLY_REASON };
  if (entry.x64 && (host.arch || process.arch) !== 'x64') return { supported: false, reason: ARCH_REASON };
  if (entry.tested) return { supported: true };
  if (entry.wine) {
    if (!(host.findWine || findWineLauncher)()) return { supported: false, reason: WINE_REASON };
    return { supported: true, experimental: true, note: `${EXPERIMENTAL_NOTE} It runs the creator’s Windows tools through Wine.` };
  }
  return { supported: true, experimental: true, note: EXPERIMENTAL_NOTE };
}

module.exports = { platformSupport, LINUX_PORTS, EXPERIMENTAL_NOTE };
