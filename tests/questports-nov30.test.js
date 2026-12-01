const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { Readable } = require('node:stream');
const { setTimeout: delay } = require('node:timers/promises');
const { createApp } = require('../server');
const { getCatalog } = require('../src/catalog');
const { selectRelease, buildInstallPlan } = require('../src/core');
const { inspectDevice, packages } = require('../src/device-library');
const { sevenZipBinary } = require('./helpers/seven-zip');

const expectedApks = {
  'scp-containment-breach-vr': ['org.scpcb.questvr', 'scp-cb-quest3-vr-2.6.apk'],
  'no-gravity-vr': ['com.bilko.nogravityvr', 'NoGravity-VR-v0.1.1-beta.apk'],
  'warzone-2100-vr': ['net.wz2100.warzone2100.quest', 'Warzone2100-VR-Quest-v0.1.1-beta.apk'],
  '0ad-vr': ['com.bilko.zeroadvr', '0AD-VR-Quest-v0.1.0-beta.apk'],
  'ridge-racer-v-vr': ['com.bilko.rr5vr', 'RidgeRacerV-VR-0.3.0.apk'],
  'jak-and-daxter-vr': ['dev.jakquest.vr', 'JakQuestVR-0.1.9.apk'],
  'forza-horizon-vr': ['studio.deimos.pinyonshift', 'ForzaHorizon-VR-0.4.5-beta.apk'],
  'gt4-online-vr': ['online.portroyale.gt4hd', 'GT4-Online-VR-0.3.2-beta.apk'],
  'gt4-spec-ii-vr': ['online.portroyale.gt4vr', 'GT4-SpecII-VR-0.3.2-beta.apk'],
};
const catalog = getCatalog();
const get = (id) => catalog.find((entry) => entry.id === id);

test('the seven missing games and both GT4 editions select their own Quest APK', () => {
  const assets = Object.values(expectedApks).map(([, name]) => ({
    name, browser_download_url: 'https://github.com/creator/project/releases/download/tag/' + name,
  }));
  for (const [id, [packageId, name]] of Object.entries(expectedApks)) {
    const game = get(id);
    assert.ok(game, id);
    assert.equal(packages[id], packageId);
    assert.equal(selectRelease([{ tag_name: 'creator-release', assets }], game.source)?.assetName, name);
    assert.ok(game.addedAt && game.genre && game.console, id);
  }
  assert.deepEqual(catalog.filter((game) => game.variantOf === 'gt4-revisited').map((game) => game.id),
    ['gt4-online-vr', 'gt4-spec-ii-vr']);
});

test('disc routes keep GT4 editions and the three Jak inputs separated', () => {
  for (const [id, output] of [
    ['gt4-online-vr', '/sdcard/GT4HD/GT4-Online.iso'],
    ['gt4-spec-ii-vr', '/sdcard/GT4SpecII/GT4-SpecII.iso'],
    ['ridge-racer-v-vr', '/sdcard/RidgeRacerV/Ridge-Racer-V.iso'],
  ]) {
    const plan = buildInstallPlan(get(id), { serial: 'Q3', apkPath: '/apk/port.apk', files: { disc: '/game/disc.iso' } });
    assert.equal(plan.at(-1).args.at(-1), output);
  }
  const jak = get('jak-and-daxter-vr');
  const input = { serial: 'Q3', apkPath: '/apk/jak.apk', files: { jak2: '/game/disc.iso' } };
  assert.throws(() => buildInstallPlan(jak, { ...input, files: {} }), /Select one of/);
  assert.equal(buildInstallPlan(jak, input).at(-1).args.at(-1), '/sdcard/Download/VR4ALL-jak-2.iso');
});

test('headset scan leaves an APK-only Ridge Racer and a partial 0 A.D. install incomplete', async () => {
  const selected = ['ridge-racer-v-vr', '0ad-vr', 'jak-and-daxter-vr'].map(get);
  const listings = new Map([
    ['/sdcard/0AD/data/mods/mod', 'mod.zip'],
    ['/sdcard/0AD/data/mods/public', 'mod.json'],
    ['/sdcard/0AD/data/config', 'default.cfg\nkeys.txt'],
    ['/sdcard/0AD/data/l10n', 'messages.json'],
    ['/sdcard/0AD/data/l10n/.tx', 'config'],
    ['/sdcard/Download', 'VR4ALL-jak-3.iso'],
  ]);
  const adb = { async run(args) {
    if (args.includes('pm')) return selected.map((game) => 'package:' + packages[game.id]).join('\n');
    if (args.includes('dumpsys')) return 'versionName=0.1.0';
    return listings.get(args.at(-1).replace(/\/$/, '')) || '';
  } };
  const before = await inspectDevice(adb, 'Q3', selected);
  assert.equal(before['ridge-racer-v-vr'].dataReady, false);
  assert.equal(before['0ad-vr'].dataReady, false);
  assert.equal(before['jak-and-daxter-vr'].dataReady, true);
  listings.set('/sdcard/RidgeRacerV', 'My owned disc.iso');
  listings.set('/sdcard/0AD/data/mods/public', 'mod.json\npublic.zip');
  const after = await inspectDevice(adb, 'Q3', selected);
  assert.equal(after['ridge-racer-v-vr'].dataReady, true);
  assert.equal(after['0ad-vr'].dataReady, true);
});

test('0 A.D. checks the matching data release, extracts its layout, and rejects a short transfer', async (t) => {
  const { zeroAdRequiredPaths, prepareZeroAdData, transferZeroAdData } = require('../src/zero-ad-data');
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-0ad-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5 }));
  const archive = path.join(root, 'data.zip');
  for (const entry of zeroAdRequiredPaths) {
    const file = path.join(root, '0AD', ...entry.split('/'));
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, 'fixture');
  }
  execFileSync(sevenZipBinary(), ['a', '-tzip', archive, '0AD'], { cwd: root });
  const release = { tag: 'v0.1.0-beta', assetName: '0AD-VR-Quest-data-v0.1.0-beta.zip', digest: 'sha256:' + '1'.repeat(64) };
  const releases = {
    latest: async (source) => {
      assert.equal(source.repo, 'SgtBilko76/0AD-VR');
      assert.match(release.assetName, new RegExp(source.assetPattern, 'i'));
      return release;
    },
    downloadPackage: async () => archive,
  };
  const staged = await prepareZeroAdData(releases, release.tag, root);
  t.after(staged.cleanup);
  const calls = [];
  const adb = { async run(args) {
    calls.push(args);
    if (args.includes('stat')) return zeroAdRequiredPaths.map(() => '7').join('\n');
    return '';
  } };
  await transferZeroAdData(adb, 'Q3', staged.path);
  assert.deepEqual(calls.find((args) => args.includes('push')).slice(0, 3), ['-s', 'Q3', 'push']);
  assert.equal(calls.find((args) => args.includes('push')).at(-1), '/sdcard/0AD/');
  adb.run = async (args) => args.includes('stat') ? zeroAdRequiredPaths.map(() => '6').join('\n') : '';
  await assert.rejects(transferZeroAdData(adb, 'Q3', staged.path), /transfer is incomplete/i);
  await assert.rejects(prepareZeroAdData(releases, 'v9.0.0', root), /matching.*data|data.*matching/i);

  const installed = new Set();
  const runCalls = [];
  let dataDownloads = 0;
  const apkRelease = { tag: release.tag, assetName: expectedApks['0ad-vr'][1] };
  const app = createApp({
    settingsPath: path.join(root, 'settings.json'),
    inspectApkPackage: async () => expectedApks['0ad-vr'][0],
    releases: {
      latest: async (source) => source.assetPattern.includes('-data-') ? release : apkRelease,
      download: async () => path.join(root, apkRelease.assetName),
      downloadPackage: async () => { dataDownloads++; return archive; },
    },
    adb: {
      listDevices: async () => [{ serial: 'Q3', state: 'device' }],
      async run(args) {
        runCalls.push(args);
        if (args.includes('pm')) return installed.has('apk') ? 'package:' + expectedApks['0ad-vr'][0] : '';
        if (args.includes('dumpsys')) return 'versionName=0.1.0';
        if (args.includes('install')) { installed.add('apk'); return 'Success'; }
        if (args.includes('push')) { installed.add('data'); return ''; }
        if (args.includes('ls') && installed.has('data')) {
          return zeroAdRequiredPaths.filter((entry) => path.posix.dirname('/sdcard/0AD/' + entry) === args.at(-1))
            .map((entry) => path.posix.basename(entry)).join('\n');
        }
        if (args.includes('stat')) return zeroAdRequiredPaths.map(() => '7').join('\n');
        return '';
      },
    },
  });
  t.after(() => app.server.close());
  function request(method, url, payload) {
    return new Promise((resolve) => {
      const req = Readable.from(payload ? [JSON.stringify(payload)] : []);
      req.method = method;
      req.url = url;
      req.headers = { host: '127.0.0.1:4173', 'content-type': 'application/json', 'x-questdesk-token': app.token };
      app.server.emit('request', req, {
        writeHead(status) { this.status = status; },
        end(body) { resolve({ status: this.status, body: JSON.parse(body) }); },
      });
    });
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    const { status, body } = await request('POST', '/api/install', {
      gameId: '0ad-vr', serial: 'Q3', apkMode: 'github', files: {},
    });
    assert.equal(status, 202, body.error);
    let job = body.job;
    for (let check = 0; check < 100 && ['queued', 'running'].includes(job.status); check++) {
      await delay(25);
      job = (await request('GET', '/api/jobs/' + job.id)).body.job;
    }
    assert.equal(job.status, 'success', job.error);
  }
  assert.equal(dataDownloads, 1);
  assert.equal(runCalls.filter((args) => args.includes('install')).length, 2);
  assert.equal(runCalls.filter((args) => args.includes('push')).length, 1);
});
