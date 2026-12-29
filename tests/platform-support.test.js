const test = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const { platformSupport, EXPERIMENTAL_NOTE } = require('../src/platform-support');
const { getCatalog } = require('../src/catalog');
const { createApp } = require('../server');

const byId = (id) => getCatalog().find((entry) => entry.id === id);

// Ports without a Linux install path. Each port task removes its id from this list.
const LINUX_REFUSED = ['bioshock-vr', 'jurassic-park-arcade-vr', 'forsaken-gameordie', 'unreal-gold-gameordie', 'ut99-gameordie'];

// Ports with a Linux path that needs an x86-64 host. Each port task adds its id.
const LINUX_EXPERIMENTAL = ['crazy-taxi-vr', 'magic-carpet-vr', 'rdr1-vr', 'vice-city-vr', 'victory-heat-rally-vr'];

// Ports with a Linux path that runs on any architecture (Node or Python). Each port task adds its id.
// Ports with a Linux path that needs an x86-64 host and Wine. Each port task adds its id.
const LINUX_EXPERIMENTAL_WINE = ['fzero-x-virtuavr', 'harry-potter-vr'];
const WINE = () => ({ kind: 'wine', path: '/usr/bin/wine' });

const LINUX_EXPERIMENTAL_ANY_ARCH = ['galaxyquest', 'gt2-vr', 'descent12-vr', 'road-rash-vr', 'gothic2-vr'];

test('Linux ports installed end to end from Linux carry no experimental note, and keep their host limits', () => {
  assert.deepEqual(platformSupport(byId('animal-crossing-vr'), 'linux', { arch: 'arm64' }), { supported: true });
  assert.deepEqual(platformSupport(byId('gta-sa-vr'), 'linux', { arch: 'x64' }), { supported: true });
  const arm = platformSupport(byId('gta-sa-vr'), 'linux', { arch: 'arm64' });
  assert.equal(arm.supported, false);
  assert.match(arm.reason, /x64/);
});

test('the published Windows x64 build supports every port', () => {
  for (const game of getCatalog()) assert.equal(platformSupport(game, 'win32', { arch: 'x64' }).supported, true, game.id);
});

test('Left 4 Dead 2 requires the Windows x64 converter even when the test host is ARM', () => {
  const game = byId('l4d2-vr-standalone');
  assert.equal(platformSupport(game, 'win32', { arch: 'arm64' }).supported, false);
  assert.equal(platformSupport(game, 'darwin', { arch: 'arm64' }).supported, false);
});

test('macOS gates a Windows-only builder with a Mac-specific reason', () => {
  const result = platformSupport(byId('gta-sa-vr'), 'darwin', { arch: 'arm64' });
  assert.equal(result.supported, false);
  assert.match(result.reason, /macOS/);
  assert.doesNotMatch(result.reason, /Linux/);
});

test('macOS keeps direct Quest APK installs available', () => {
  assert.deepEqual(platformSupport(byId('silent-hill-3-quest-vr'), 'darwin', { arch: 'arm64' }), { supported: true });
});

test('macOS offers the creator-supported Mario 64 MR build on Intel and Apple Silicon', () => {
  for (const arch of ['x64', 'arm64']) {
    const result = platformSupport(byId('mario64mr'), 'darwin', { arch });
    assert.equal(result.supported, true, arch);
    assert.equal(result.experimental, true, arch);
    assert.match(result.note, /Python|Mac/i);
  }
});

test('macOS offers Animal Crossing through the platform-neutral verified transfer path', () => {
  for (const arch of ['x64', 'arm64']) {
    const result = platformSupport(byId('animal-crossing-vr'), 'darwin', { arch });
    assert.equal(result.supported, true, arch);
    assert.equal(result.experimental, true, arch);
  }
});

test('macOS offers Descent 1 & 2 through the Node data transfer path', () => {
  for (const arch of ['x64', 'arm64']) {
    const result = platformSupport(byId('descent12-vr'), 'darwin', { arch });
    assert.equal(result.supported, true, arch);
    assert.equal(result.experimental, true, arch);
  }
});

test('macOS offers Gothic II through the creator Python packager and verified Node transfer', () => {
  for (const arch of ['x64', 'arm64']) {
    const result = platformSupport(byId('gothic2-vr'), 'darwin', { arch });
    assert.equal(result.supported, true, arch);
    assert.equal(result.experimental, true, arch);
    assert.match(result.note, /Python 3\.10/);
  }
});

test('macOS offers Road Rash through the verified Node disc installer', () => {
  for (const arch of ['x64', 'arm64']) {
    const result = platformSupport(byId('road-rash-vr'), 'darwin', { arch });
    assert.equal(result.supported, true, arch);
    assert.equal(result.experimental, true, arch);
  }
});

test('macOS offers GalaxyQuest through the creator Python converter on both architectures', () => {
  for (const arch of ['x64', 'arm64']) {
    const result = platformSupport(byId('galaxyquest'), 'darwin', { arch });
    assert.equal(result.supported, true, arch);
    assert.equal(result.experimental, true, arch);
    assert.match(result.note, /Python.*Dolphin/i);
  }
});

test('Linux refuses ports that need PowerShell kits or Windows executables, with a reason', () => {
  for (const id of LINUX_REFUSED) {
    const game = byId(id);
    assert.ok(game, id);
    const result = platformSupport(game, 'linux');
    assert.equal(result.supported, false, id);
    assert.match(result.reason, /Windows/);
  }
});

test('Linux enables the ports that have a Linux install path, as experimental', () => {
  for (const id of LINUX_EXPERIMENTAL) {
    assert.deepEqual(platformSupport(byId(id), 'linux', { arch: 'x64' }), { supported: true, experimental: true, note: EXPERIMENTAL_NOTE }, id);
    const arm = platformSupport(byId(id), 'linux', { arch: 'arm64' });
    assert.equal(arm.supported, false, id);
    assert.match(arm.reason, /x64/, id);
  }
});

test('Linux enables the architecture-independent ports as experimental on every host', () => {
  for (const id of LINUX_EXPERIMENTAL_ANY_ARCH) {
    for (const arch of ['x64', 'arm64']) assert.deepEqual(platformSupport(byId(id), 'linux', { arch }), { supported: true, experimental: true, note: EXPERIMENTAL_NOTE }, `${id} ${arch}`);
  }
});

test('Linux enables the Wine ports as experimental only when Wine is found', () => {
  for (const id of LINUX_EXPERIMENTAL_WINE) {
    const result = platformSupport(byId(id), 'linux', { arch: 'x64', findWine: WINE });
    assert.equal(result.supported, true, id);
    assert.equal(result.experimental, true, id);
    assert.ok(result.note.startsWith(EXPERIMENTAL_NOTE), id);
    assert.match(result.note, /Wine/, id);
    const none = platformSupport(byId(id), 'linux', { arch: 'x64', findWine: () => null });
    assert.equal(none.supported, false, id);
    assert.match(none.reason, /Wine/, id);
    const arm = platformSupport(byId(id), 'linux', { arch: 'arm64', findWine: WINE });
    assert.equal(arm.supported, false, id);
    assert.match(arm.reason, /x64/, id);
  }
});

test('BioShock VR stays unsupported on Linux with its own reason', () => {
  const result = platformSupport(byId('bioshock-vr'), 'linux');
  assert.equal(result.supported, false);
  assert.match(result.reason, /BioShock/);
});

test('Linux accepts a plain creator-APK port', () => {
  const plain = getCatalog().find((game) => !game.personalBuild && !game.playerInstall && !game.externalInstaller && !game.manualBuild && !game.releaseKind);
  assert.ok(plain);
  assert.deepEqual(platformSupport(plain, 'linux'), { supported: true });
});

test('Linux accepts Node-only player installs and link-only external installers', () => {
  for (const id of ['jkxr', 'descent3-vr', 'beef-raider-xr', 'astroquest', 'sclerosis-vr']) {
    assert.ok(byId(id), id);
    assert.deepEqual(platformSupport(byId(id), 'linux'), { supported: true }, id);
  }
});

test('every catalog game carries its support state for this platform', () => {
  for (const game of getCatalog()) assert.equal(typeof game.support.supported, 'boolean', game.id);
});

function request(app, url, payload) {
  return new Promise((resolve) => {
    const req = Readable.from([JSON.stringify(payload)]);
    req.method = 'POST';
    req.url = url;
    req.headers = { 'content-type': 'application/json', host: '127.0.0.1:4173', 'x-questdesk-token': app.token };
    const res = { writeHead(status) { this.status = status; }, end(body) { resolve({ status: this.status, body: JSON.parse(body) }); } };
    app.server.emit('request', req, res);
  });
}

test('Linux server refuses an enabled port on a non-x64 host before any device work', async () => {
  const touched = [];
  const app = createApp({ platform: 'linux', arch: 'arm64', adb: { listDevices: async () => { touched.push('adb'); return []; } } });
  const response = await request(app, '/api/magic-carpet-install', { gameId: 'magic-carpet-vr', serial: 'Q3' });
  assert.equal(response.status, 400);
  assert.match(response.body.error, /x64/);
  assert.deepEqual(touched, []);
});

test('Linux server refuses the creator-script builds and their tool setup on a non-x64 host', async () => {
  const touched = [];
  const app = createApp({ platform: 'linux', arch: 'arm64', adb: { listDevices: async () => { touched.push('adb'); return []; } },
    personalBuilder: async () => { touched.push('build'); }, viceCityBuilder: async () => { touched.push('vice'); }, victoryHeatBuilder: async () => { touched.push('victory'); }, sdkSetup: async () => { touched.push('sdk'); } });
  const attempts = [['/api/personal-build', { gameId: 'gta-sa-vr', serial: 'Q3' }], ['/api/personal-build', { gameId: 'rdr1-vr', serial: 'Q3' }],
    ['/api/personal-build', { gameId: 'vice-city-vr', serial: 'Q3' }], ['/api/personal-build', { gameId: 'victory-heat-rally-vr', serial: 'Q3' }], ['/api/build-tools', { gameId: 'vice-city-vr', downloadLocation: '/tmp' }]];
  for (const [url, payload] of attempts) {
    const response = await request(app, url, payload);
    assert.equal(response.status, 400, `${url} ${payload.gameId}`);
    assert.match(response.body.error, /x64/, `${url} ${payload.gameId}`);
  }
  assert.deepEqual(touched, []);
});

test('Linux server refuses a Wine port before any device, download or spawn when Wine is missing', async () => {
  const touched = [];
  const app = createApp({ platform: 'linux', arch: 'x64', findWine: () => null, adb: { listDevices: async () => { touched.push('adb'); return []; } },
    releases: { latest: async () => { touched.push('releases'); return null; } },
    fzeroVirtuaInstaller: async () => { touched.push('fzero'); }, harryPotterInstaller: async () => { touched.push('harry'); } });
  for (const [url, payload] of [['/api/personal-build', { gameId: 'fzero-x-virtuavr', serial: 'Q3' }], ['/api/harry-potter-install', { gameId: 'harry-potter-vr', serial: 'Q3' }]]) {
    const response = await request(app, url, payload);
    assert.equal(response.status, 400, payload.gameId);
    assert.match(response.body.error, /Wine/, payload.gameId);
  }
  assert.deepEqual(touched, []);
});

test('Linux server refuses Windows-only installs before any device, download or spawn', async () => {
  const touched = [];
  const app = createApp({ platform: 'linux', adb: { listDevices: async () => { touched.push('adb'); return []; } },
    releases: { latest: async () => { touched.push('releases'); return null; } },
    personalBuilder: async () => { touched.push('build'); }, sdkSetup: async () => { touched.push('sdk'); },
    jurassicBuilder: async () => { touched.push('jurassic'); } });
  const attempts = [['/api/personal-build', { gameId: 'bioshock-vr', serial: 'Q3' }],
    ['/api/install', { gameId: 'bioshock-vr', serial: 'Q3', apkMode: 'github' }],
    ['/api/personal-build', { gameId: 'jurassic-park-arcade-vr', serial: 'Q3' }],
    ['/api/official-player-install', { gameId: 'forsaken-gameordie', serial: 'Q3' }]];
  for (const [url, payload] of attempts) {
    const response = await request(app, url, payload);
    assert.equal(response.status, 400, `${url} ${payload.gameId}`);
    assert.match(response.body.error, /Windows-only/, `${url} ${payload.gameId}`);
  }
  assert.deepEqual(touched, []);
});
