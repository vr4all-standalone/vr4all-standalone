const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { sevenZipBinary } = require('./helpers/seven-zip');
const { Readable } = require('node:stream');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { createApp } = require('../server');
const { getCatalog } = require('../src/catalog');
const runFile = promisify(execFile);

function request(app, method, url, payload) {
  return new Promise((resolve) => {
    const req = Readable.from(payload === undefined ? [] : [JSON.stringify(payload)]);
    req.method = method;
    req.url = url;
    req.headers = { host: '127.0.0.1:4173', 'content-type': 'application/json', 'x-questdesk-token': app.token };
    const res = { writeHead(status) { this.status = status; }, end(body) { resolve({ status: this.status, body: body ? JSON.parse(body) : null }); } };
    app.server.emit('request', req, res);
  });
}

async function settledJob(app, id, attempts = 40) {
  for (let tries = 0; tries < attempts; tries++) {
    const response = await request(app, 'GET', `/api/jobs/${id}`);
    if (!['queued', 'running'].includes(response.body?.job?.status)) return response.body.job;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('Job did not settle');
}

test('Allied Assault installs the matching config from the same release and leaves saves alone', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-allied-'));
  const main = path.join(root, 'main');
  await fs.mkdir(main);
  const apk = path.join(root, 'openmohaa-vr-quest3-0.3.0.apk');
  const cfg = path.join(root, 'autoexec.cfg');
  const tag = 'vr-quest3-0.3.0';
  const calls = [];
  for (const f of [apk, cfg, path.join(main, 'pak0.pk3'), path.join(main, 'pak1.pk3'), path.join(main, 'autoexec.cfg'), path.join(main, 'save')]) await fs.writeFile(f, 'fixture');
  const hash = require('node:crypto').createHash('sha256').update('fixture').digest('hex');
  const app = createApp({ settingsPath: path.join(root, 'settings.json'),
    adb: { listDevices: async () => [{serial: 'QB', state:'device'}], run:async args=>{
      calls.push(args);
      if (args.includes('stat')) return args.slice(6).map(()=>'7').join('\n');
      if (args.at(-1).startsWith('if [ -f')) return 'missing';
      if (args.includes('sha256sum')) return hash;
      return args.includes('install') ? 'Success' : '';
    }},
    inspectApkPackage: async () => 'org.openmoh.openmohaa',
    releases: { latest:async src => new RegExp(src.assetPattern).test('autoexec.cfg') ?
      { tag, assetName:'autoexec.cfg', size:7, digest:'sha256:'+hash, downloadUrl:'https://github.com/bearstonem/openmohaa-vr/releases/download/'+tag+'/autoexec.cfg' }
      : { tag, assetName:path.basename(apk) }, download:async()=>apk, downloadPackage:async()=>cfg } });
  t.after(async()=>{app.server.close(); await fs.rm(root,{recursive:true,force:true});});
  const res = await request(app, 'POST', '/api/install', { gameId:'openmohaa-vr', serial:'QB', apkMode:'github',
    files:{game:main,config:path.join(root,'stale.cfg')} });
  assert.equal(res.status,202,JSON.stringify(res.body));
  const job = await settledJob(app, res.body.job.id, 200);
  assert.equal(job.status,'success',JSON.stringify(job.log));
  assert.deepEqual(calls.filter(c=>c.includes('push')).map(c=>c.at(-2)).sort(),[path.join(main,'pak0.pk3'),path.join(main,'pak1.pk3'),cfg].sort());
  assert.ok(calls.some(c=>c.includes('mv') && c.at(-1).endsWith('/main/autoexec.cfg')));
});

for (const platform of ['linux', 'darwin']) test('MC3 permits only a verified launcher update without Windows on ' + platform, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-launcher-'));
  const hash = 'a'.repeat(64);
  const pkg = 'com.mcder.HaveliSkywalker';
  const actions = [];
  const app = createApp({
    platform, settingsPath: path.join(root, 'settings.json'), builderRoots: { workRoot: root, cacheRoot: root },
    inspectApkPackage: async () => pkg,
    adb: { listDevices: async () => [{ serial: 'Q3', state: 'device' }], run: async args => {
      assert.deepEqual(args.slice(0, 2), ['-s', 'Q3']);
      if (args[2] === 'install') { actions.push(args.slice(2)); return 'Success'; }
      const replies = { getprop: 'Quest 3', pidof: '', dumpsys: 'versionName=1.2.2', cat: '110c8bc5b2f577b1 ' + hash + ' 123',
        stat: '123', sha256sum: hash, 'run-as': 'game-local', pm: 'package:/base.apk' };
      assert.equal(args[2], 'shell');
      assert.ok(Object.hasOwn(replies, args[3]));
      return replies[args[3]];
    } },
    releases: { latest: async () => ({tag:'v1.2.6', assetName:'MC3-Quest.apk', digest:'sha256:09a6a3689626cadcef41174f7735ee6f4df27af2dc8bbbf876b583aa1887c0fb',
      downloadUrl:'https://github.com/HavelisCZ/midnight-club-3-remix-vr/releases/download/v1.2.6/MC3-Quest.apk'}),
      download: async () => 'MC3-Quest.apk' },
  });
  t.after(async () => { app.server.close(); await fs.rm(root, { recursive: true, force: true }); });
  const payload = { serial: 'Q3', gameId: 'midnight-club-3-remix-vr' };
  const build = await request(app, 'POST', '/api/personal-build', payload);
  assert.equal(build.status, 400);
  assert.match(build.body.error, /Windows/);
  const update = await request(app, 'POST', '/api/personal-build', { ...payload, mc3Update: true });
  assert.equal(update.status, 202, JSON.stringify(update.body));
  const job = await settledJob(app, update.body.job.id);
  assert.equal(job.status, 'success', job.error);
  assert.deepEqual(actions, [['install', '-r', 'MC3-Quest.apk']]);
  assert.equal(job.afterInstall, undefined);
});

test('LMQuest initializes its storage once and verifies the USA disc on the selected headset', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-lmquest-'));
  const apk = path.join(root,'LMQuest-release.apk');
  const disc = path.join(root,'game.iso');
  const header = Buffer.alloc(128);
  header.write('GLME01');
  header.writeUInt32BE(0xc2339f3d,28);
  await fs.writeFile(disc,header);
  await fs.writeFile(apk,'fixture');
  const calls=[];
  let ready=false;
  const app=createApp({settingsPath:path.join(root,'settings.json'),inspectApkPackage:async ()=>'com.luigiquest',
    releases:{latest:async src=>{
      assert.equal(src.repo,'myaistuff86-source/LMQuest');
      return {tag:'v0.83',assetName:'LMQuest-release.apk'};
    },download:async()=>apk},
    adb:{listDevices:async()=>[{serial:'Q3S',state:'device'}],run:async args=>{
      calls.push(args);
      if(args[2]==='install')return 'Success';
      if(args.at(-1).startsWith('test -d '))return ready?'ready':'waiting';
      if(args.includes('start'))ready=true;
      return args.includes('stat')?'128':'';
    }}});
  t.after(async()=>{app.server.close();await fs.rm(root,{recursive:true,force:true});});
  const res=await request(app,'POST','/api/install',{gameId:'lmquest',serial:'Q3S',apkMode:'github',files:{disc}});
  assert.equal(res.status,202,JSON.stringify(res.body));
  const job=await settledJob(app,res.body.job.id,200);
  assert.equal(job.status,'success',JSON.stringify(job.log));
  assert.match(job.afterInstall,/Make the game code here/);
  assert.ok(calls.every(args=>args[0]==='-s' && args[1]==='Q3S'));
  const launch=calls.findIndex(args=>args.includes('com.luigiquest/com.luigiquest.LuigiActivity'));
  const closed=calls.findIndex(args=>args.includes('force-stop'));
  const transfer=calls.findIndex(args=>args[2]==='push' && args.at(-1)==='/sdcard/Android/data/com.luigiquest/files/GLME01.iso');
  assert.ok(launch>0 && launch<closed && closed<transfer && calls.slice(transfer).some(args=>args.includes('stat')));
});

test('Outlast prevents local and remote installation attempts on the server', async t => {
  const app = createApp({adb:{run:()=>assert.fail('No device action for purchase links')}});
  t.after(()=>app.server.close());
  for(const apkMode of ['local','github']){
    const result=await request(app,'POST','/api/install',{gameId:'outlast-vr',serial:'Q3',apkMode,files:{}});
    assert.equal(result.status,400);
    assert.match(result.body.error,/Purchase required/);
  }
});

test('MC3 routes the selected ISO through the Windows personal build queue and rejects a changed kit', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-mc3-api-'));
  const gamePackage = path.join(root, 'Remix.iso');
  const bytes = Buffer.alloc(0x10020);
  bytes.write('MICROSOFT*XBOX*MEDIA', 0x10000);
  await fs.writeFile(gamePackage, bytes);
  const calls = [];
  const app = createApp({
    platform: 'win32', settingsPath: path.join(root, 'settings.json'), builderRoots: { workRoot: root, cacheRoot: root },
    adb: { listDevices: async () => [{ serial: 'Q3', state: 'device' }], run: async () => { throw new Error('Unexpected transfer'); } },
    releases: { latest: async source => { calls.push(source.repo); return { tag: 'v1.1.0', digest: 'untrusted' }; } },
  });
  t.after(async () => { app.server.close(); await fs.rm(root, { recursive: true, force: true }); });
  const payload = { serial: 'Q3', gameId: 'midnight-club-3-remix-vr', gamePackage };
  assert.equal((await request(app, 'POST', '/api/personal-build', { ...payload, gamePackage: root })).status, 400);
  const started = await request(app, 'POST', '/api/personal-build', payload);
  assert.equal(started.status, 202, JSON.stringify(started.body));
  const job = await settledJob(app, started.body.job.id);
  assert.equal(job.status, 'error');
  assert.match(job.error, /verify HavelisCZ/);
  assert.deepEqual(calls, ['HavelisCZ/midnight-club-3-remix-vr']);
});

for (const gameId of ['stalker-cop-vr', 'mafia-vr']) {
  test(gameId + ' checks PC data and installs through the app on only the selected Quest', async t => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-pc-'));
    t.after(() => fs.rm(root, { recursive: true, force: true }));
    const mafia = gameId === 'mafia-vr';
    const outer = path.join(root, 'PC');
    const folder = mafia ? path.join(outer, 'Mafia') : outer;
    const item = getCatalog().find(g => g.id === gameId).data[0];
    const apk = path.join(root, 'test.apk');
    const write = async (relative, content = 'fixture') => {
      const file = path.join(folder, relative);
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, content);
    };
    for (const name of [...item.requiredEntries, ...item.requiredPaths]) await write(name);
    await write('_userdata/user.ltx');
    const calls = [];
    const app = createApp({ settingsPath: path.join(root, 'settings.json'),
      adb: { listDevices: async () => ['QA', 'QB'].map(serial => ({ serial, state: 'device' })),
        run: async args => {
          calls.push(args);
          if (args.includes('find')) return '7 ' + item.destination + 'sounds/00010010.wav\n'; // lost OGG must be retried
          if (args.includes('stat')) return args.slice(6).map(() => '7').join('\n');
          return args[2] === 'install' ? 'Success' : '';
        } },
      inspectApkPackage: async () => require('../src/device-library').packages[gameId],
      releases: { latest: async () => ({ tag: 'v0.1.0', assetName: 'test.apk' }), download: async () => apk },
    });
    const post = () => request(app, 'POST', '/api/install', { gameId, serial: 'QB', apkMode: 'github', files: { game: outer } });
    if (mafia) {
      const assets = path.join(root, 'assets');
      await fs.mkdir(assets);
      const sha256 = require('node:crypto').createHash('sha256').update('fixture').digest('hex');
      const modules = item.requiredEntries.filter(name => /\.(exe|dll)$/i.test(name)).map(file => ({ file, sha256 }));
      const steam = Object.fromEntries(item.requiredEntries.map(name => [name, [7]]));
      await fs.writeFile(path.join(assets, 'modules.json'), JSON.stringify(modules));
      await fs.writeFile(path.join(assets, 'steam.json'), JSON.stringify({ ...steam, wav: [1], ogg: [1] }));
      await runFile(sevenZipBinary(), ['a', '-tzip', apk, 'assets'], { cwd: root });
      await write('Game.exe', 'different');
      const bad = await post();
      assert.equal(bad.status, 202, bad.body.error);
      const failed = await settledJob(app, bad.body.job.id, 500);
      assert.equal(failed.status, 'error');
      assert.match(failed.error, /Game.exe/);
      await write('Game.exe');
    } else {
      await fs.writeFile(apk, 'test');
      await write('localization/xefis_movies.db');
      const missing = await post();
      assert.equal(missing.status, 400);
      assert.match(missing.body.error, /language pack/);
      await write('localization/xenglish.db');
    }
    assert.ok(!calls.some(args => args[2] === 'install'));
    const response = await post();
    assert.equal(response.status, 202, response.body.error);
    const job = await settledJob(app, response.body.job.id, 500);
    assert.equal(job.status, 'success', job.error);
    assert.ok(calls.every(args => args[1] === 'QB'));
    const pushes = calls.filter(args => args[2] === 'push');
    assert.ok(pushes.some(args => args.at(-1) === item.destination));
    assert.ok(!pushes.some(args => args.at(-2).includes('_userdata')));
    if (mafia) {
      assert.equal(pushes.filter(args => args.at(-2) === path.join(folder, 'sounds')).length, 1);
      assert.ok(pushes.some(args => args.at(-1) === item.destination + 'sounds/MUSIC/01 - Main Theme.ogg'));
    } else assert.ok(calls.some(args => args.includes('stat') && args.includes('/sdcard/stalker_cop/localization/xenglish.db')));
  });
}

test('Urban Assault validates the optional game directories without changing their case', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-ua-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const app = createApp({ settingsPath: path.join(root, 'settings.json') });
  const game = path.join(root, 'Urban Assault');
  for (const dir of ['Data/set1', 'Data/SCRIPTS', 'Data/Sounds', 'levels/single']) {
    await fs.mkdir(path.join(game, dir), { recursive: true });
  }
  const validate = () => request(app, 'POST', '/api/validate-file', { gameId: 'ua-reforged-vr', itemId: 'game', path: game });
  const missing = await validate();
  assert.equal(missing.status, 400);
  assert.match(missing.body.error, /world\.ini/i);
  await fs.writeFile(path.join(game, 'Data', 'WORLD.INI'), 'fixture');
  assert.equal((await validate()).status, 200);
});

test('the community APK cannot be requested as an unattended download', async () => {
  const app = createApp({ adb: { listDevices: async () => { throw new Error('Should not reach the headset'); } } });
  const response = await request(app, 'POST', '/api/install', { gameId: 'lsd-vr-beta', serial: 'QA', apkMode: 'github', files: {} });
  assert.equal(response.status, 400);
  assert.match(response.body.error, /Confirm the community APK/);
});

test('CoD 4 recognizes the Steam folder, names the checked data and rejects empty or missing files', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-cod-data-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const app = createApp({ settingsPath: path.join(root, 'settings.json') });
  const game = path.join(root, 'steamapps', 'common', 'Call of Duty 4');
  const input = { gameId: 'cod4-vrports', itemId: 'game', path: game };
  const validate = () => request(app, 'POST', '/api/validate-file', input);
  const remember = () => request(app, 'POST', '/api/local-paths', { gameId: input.gameId, key: 'game', path: game });
  await fs.mkdir(path.join(game, 'main'), { recursive: true });
  await fs.mkdir(path.join(game, 'zone'));
  await fs.writeFile(path.join(game, 'main', 'other.iwd'), 'other');
  await fs.writeFile(path.join(game, 'zone', 'file.ff'), 'fixture');
  assert.match((await validate()).body.error, /main\/iw_00\.iwd/);
  const data = path.join(game, 'main', 'iw_00.iwd');
  await fs.writeFile(data, '');
  assert.equal((await validate()).status, 400);
  assert.equal((await remember()).body.available, false);
  await fs.writeFile(data, 'fixture');
  const valid = await validate();
  assert.equal(valid.status, 200, valid.body.error);
  assert.match(valid.body.verification.message, /main\/iw_00\.iwd.*zone/);
  assert.doesNotMatch(valid.body.verification.message, /\b0 (required|checked)/);
  assert.equal((await remember()).body.available, true);
  await fs.unlink(path.join(game, 'zone', 'file.ff'));
  assert.match((await validate()).body.error, /empty zone folder/);
  assert.equal((await remember()).body.available, false);
});

test('CoD 4 XR validates owned PC data before extracting the real APK and copying to the selected Quest', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-cod-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const bin = await sevenZipBinary();
  const game = path.join(root, 'Data');
  const zip = path.join(root, 'quest.zip');
  await fs.mkdir(path.join(root, '__MACOSX'));
  await fs.writeFile(path.join(root, '__MACOSX', '._quest.apk'), 'metadata');
  await fs.writeFile(path.join(root, 'quest.apk'), 'actual');
  await runFile(bin, ['a', zip, 'quest.apk', '__MACOSX'], { cwd: root });
  await fs.mkdir(path.join(game, 'main'), { recursive: true });
  await fs.writeFile(path.join(game, 'main', 'iw_00.iwd'), 'fixture');
  const calls = [];
  const app = createApp({ settingsPath: path.join(root, 'settings.json'),
    adb: { listDevices: async () => [{ serial: 'QA', state: 'device' }, { serial: 'QB', state: 'device' }],
      run: async (args) => { calls.push(args); return args.includes('stat') ? '7' : args[2] === 'install' ? 'Success' : ''; } },
    inspectApkPackage: async (file) => {
      assert.equal(await fs.readFile(file, 'utf8'), 'actual');
      return 'com.cod4.firstmission.xr';
    },
    releases: {
      latest: async (source) => require('../src/creator-downloads').creatorRelease(source.key),
      downloadPackage: async () => zip,
    },
  });
  const post = () => request(app, 'POST', '/api/install', { gameId: 'cod4-vrports', serial: 'QB', apkMode: 'github', files: { game } });
  assert.equal((await post()).status, 400);
  assert.ok(!calls.some((args) => args[2] === 'install'));
  await fs.mkdir(path.join(game, 'zone'));
  await fs.writeFile(path.join(game, 'zone', 'file.ff'), 'fixture');
  const start = await post();
  assert.equal(start.status, 202, start.body.error);
  const job = await settledJob(app, start.body.job.id);
  assert.equal(job.status, 'success', job.error);
  assert.match(job.afterInstall, /import Download\/COD4\/Data/);
  assert.ok(job.log.some(line => line.includes('Checking MediaFire')));
  assert.ok(calls.every((args) => args[1] === 'QB'));
  assert.equal(calls.filter((args) => args[2] === 'install').length, 1);
  assert.equal(calls.filter((args) => args[2] === 'push' && args.at(-1) === '/sdcard/Download/COD4/Data/').length, 2);
});

test('Lunacid build requires consent, uses the selected Quest and verifies the installed APK and OBB', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-luna-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const calls = [];
  let hasData = false;
  const app = createApp({ settingsPath: path.join(root, 'settings.json'), platform: 'win32',
    adb: { listDevices: async () => [{ serial: 'QA', state: 'device' }, { serial: 'QB', state: 'device' }],
      run: async (args) => {
        assert.equal(args[1], 'QB');
        if (args.includes('pm')) return 'package:com.AkumaKira.LunacidVR';
        if (args.includes('ls') && hasData) return 'main.1.com.AkumaKira.LunacidVR.obb';
        return '';
      } },
    lunacidBuilder: async ({ serial }) => { calls.push(serial); },
  });
  const input = { gameId: 'lunacid-vr', serial: 'QB', apkMode: 'interactive' };
  const post = (body) => request(app, 'POST', '/api/install', body);
  assert.equal((await post(input)).status, 400);
  input.acceptBuildTools = true;
  assert.equal((await post({ ...input, gameId: 'ut99-quest' })).status, 400);
  assert.deepEqual(calls, []);
  const first = await post(input);
  assert.equal(first.status, 202, first.body.error);
  assert.match((await settledJob(app, first.body.job.id)).error, /OBB/);
  hasData = true;
  const second = await post(input);
  assert.equal(second.status, 202, second.body.error);
  assert.equal((await settledJob(app, second.body.job.id)).status, 'success');
  assert.deepEqual(calls, ['QB', 'QB']);
});

test('Open AC builds the Quest APK from the installer and transfers only to the selected headset', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-open-ac-source-'));
  const game = path.join(root, 'Assetto Corsa');
  const fixtureFiles = ['system/data/surfaces.ini', 'cfg/audio.ini', 'content/sfx/common.bank', 'content/sfx/GUIDs.txt',
    'content/fonts/font', 'content/weather/default', 'content/cars/abarth500/car', 'content/tracks/magione/track'];
  for (const file of fixtureFiles) {
    const local = path.join(game, file);
    await fs.mkdir(path.dirname(local), { recursive: true });
    await fs.writeFile(local, 'fixture');
  }
  const apk = path.join(root, 'app-debug.apk');
  const calls = [];
  let builds = 0;
  const app = createApp({ settingsPath: path.join(root, 'settings.json'),
    adb: { listDevices: async () => [{ serial: 'QA', state: 'device' }, { serial: 'QB', state: 'device' }],
      run: async (args) => { calls.push(args); return args.includes('stat') ? '7' : args[2] === 'install' ? 'Success' : ''; } },
    inspectApkPackage: async (file) => { assert.equal(file, apk); return 'org.openac.app'; },
    openAcBuilder: async () => { builds++; return { path: apk, sha: 'a'.repeat(40) }; },
  });
  try {
    const missing = await request(app, 'POST', '/api/install', { gameId: 'open-ac', serial: 'QB', apkMode: 'source', files: {} });
    assert.equal(missing.status, 400);
    const job = await request(app, 'POST', '/api/install', { gameId: 'open-ac', serial: 'QB', apkMode: 'source', files: { game } });
    assert.equal(job.status, 202, job.body.error);
    const finished = await settledJob(app, job.body.job.id);
    assert.equal(finished.status, 'success', finished.error);
    assert.equal(finished.sourceCommit, 'a'.repeat(40));
    assert.equal(builds, 1);
    assert.ok(calls.every((args) => args[0] === '-s' && args[1] === 'QB'));
    assert.ok(calls.some((args) => args[2] === 'install' && args.at(-1) === apk));
    assert.ok(calls.some((args) => args[2] === 'push' && args[3].endsWith('abarth500') && args[4] === '/sdcard/Documents/open-ac/cars/'));
    assert.ok(calls.some((args) => args[2] === 'push' && args[3].endsWith('magione') && args[4] === '/sdcard/Documents/open-ac/tracks/'));
  } finally { app.server.close(); await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
});

test('BioShock card uses the official Quest 3/3S installer and validates the owned PC game before queueing', async () => {
  const card = getCatalog().find((game) => game.id === 'bioshock-vr');
  assert.equal(card.source.repo, 'terx1232/BioShock-Quest-VR');
  assert.equal(card.source.assetPattern, '^BioShockVR-Setup\\.exe$');
  assert.ok(card.personalBuild);
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-bioshock-api-'));
  const gamePackage = path.join(root, 'BioShock');
  await fs.mkdir(path.join(gamePackage, 'Builds', 'Release'), { recursive: true });
  await fs.mkdir(path.join(gamePackage, 'Content'));
  await fs.writeFile(path.join(gamePackage, 'Builds', 'Release', 'Bioshock.exe'), 'fixture');
  const calls = [];
  const app = createApp({ platform: 'win32', settingsPath: path.join(root, 'settings.json'),
    adb: { listDevices: async () => [{ serial: 'Q3S-ONE', state: 'device' }], run: async () => 'Quest 3S' },
    releases: { latest: async () => ({ tag: 'initial-release' }) },
    bioshockInstaller: async (input) => { calls.push(input); return { tag: 'initial-release', packageId: 'com.winlator.cmod', version: 'initial-release' }; },
  });
  try {
    assert.equal((await request(app, 'POST', '/api/personal-build', { gameId: 'bioshock-vr', serial: 'Q3S-ONE', gamePackage: root })).status, 400);
    const started = await request(app, 'POST', '/api/personal-build', { gameId: 'bioshock-vr', serial: 'Q3S-ONE', gamePackage });
    assert.equal(started.status, 202, JSON.stringify(started.body));
    assert.equal((await settledJob(app, started.body.job.id)).status, 'success');
    assert.equal(calls[0].gamePath, gamePackage);
    assert.equal(calls[0].model, 'Quest 3S');
  } finally { app.server.close(); await fs.rm(root, { recursive: true, force: true }); }
});

test('Vice City accepts one owned game folder and builds only for the selected Quest', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-vc-api-'));
  const gamePackage = path.join(root, 'Grand Theft Auto Vice City');
  await fs.mkdir(path.join(gamePackage, 'data'), { recursive: true });
  await fs.mkdir(path.join(gamePackage, 'TEXT'));
  await fs.mkdir(path.join(gamePackage, 'anim'));
  await fs.mkdir(path.join(gamePackage, 'txd'));
  await fs.mkdir(path.join(gamePackage, 'models'));
  await fs.mkdir(path.join(gamePackage, 'Audio'));
  await fs.mkdir(path.join(gamePackage, 'movies'));
  await fs.mkdir(path.join(gamePackage, 'mp3'));
  await fs.mkdir(path.join(gamePackage, 'skins'));
  await fs.writeFile(path.join(gamePackage, 'models', 'gta3.img'), 'owned fixture');
  await fs.writeFile(path.join(gamePackage, 'data', 'gta.dat'), 'owned fixture');
  const calls = [];
  await fs.writeFile(path.join(root, 'settings.json'), JSON.stringify({ buildToolsLocations: { 'vice-city-vr': root } }));
  const app = createApp({ platform: 'win32', settingsPath: path.join(root, 'settings.json'),
    adb: { listDevices: async () => [{ serial: 'Q3A', state: 'device' }, { serial: 'Q3B', state: 'device' }] },
    viceCityBuilder: async (input, _roots, log) => { calls.push(input); log('Official Vice City builder finished'); return { sha: 'a'.repeat(40) }; },
  });
  try {
    const wrong = await request(app, 'POST', '/api/personal-build', { gameId: 'vice-city-vr', serial: 'OTHER', gamePackage });
    assert.equal(wrong.status, 400);
    const started = await request(app, 'POST', '/api/personal-build', { gameId: 'vice-city-vr', serial: 'Q3B', gamePackage });
    assert.equal(started.status, 202, JSON.stringify(started.body));
    const job = await settledJob(app, started.body.job.id);
    assert.equal(job.status, 'success', job.error);
    assert.equal(calls[0].serial, 'Q3B');
    assert.equal(calls[0].gamePackage, gamePackage);
    const saved = JSON.parse(await fs.readFile(path.join(root, 'settings.json'), 'utf8'));
    assert.equal(saved.installed.Q3B['vice-city-vr'].sourceCommit, 'a'.repeat(40));
    assert.equal(saved.jobHistory.find(entry => entry.id === job.id)?.status, 'success');
    assert.equal(await fs.readFile(path.join(calls[0].gamePackage, 'models', 'gta3.img'), 'utf8'), 'owned fixture');
  } finally { app.server.close(); await fs.rm(root, { recursive: true, force: true }); }
});

test('Vice City accepts a RAR export and remembers the archive while building from a temporary ZIP', { skip: process.platform !== 'win32' }, async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-vc-rar-'));
  const rarTool = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'WinRAR', 'Rar.exe');
  if (!(await fs.stat(rarTool).catch(() => null))?.isFile()) { await fs.rm(root, { recursive: true, force: true }); return; }
  const sevenZip = sevenZipBinary();
  let receivedListing = '';
  await fs.writeFile(path.join(root, 'settings.json'), JSON.stringify({ buildToolsLocations: { 'vice-city-vr': root } }));
  const app = createApp({ settingsPath: path.join(root, 'settings.json'),
    adb: { listDevices: async () => [{ serial: 'Q3A', state: 'device' }] },
    viceCityBuilder: async (input) => { receivedListing = (await runFile(sevenZip, ['l', input.gamePackage])).stdout; return { sha: 'a'.repeat(40) }; },
  });
  try {
    await fs.writeFile(path.join(root, 'owned.dat'), 'owned game fixture');
    const archive = path.join(root, 'Vice City files.rar');
    await runFile(rarTool, ['a', '-idq', archive, 'owned.dat'], { cwd: root, windowsHide: true });
    const started = await request(app, 'POST', '/api/personal-build', { gameId: 'vice-city-vr', serial: 'Q3A', gamePackage: archive });
    assert.equal(started.status, 202, started.body?.error);
    assert.equal((await settledJob(app, started.body.job.id)).status, 'success');
    assert.match(receivedListing, /owned\.dat/);
    const saved = await request(app, 'GET', '/api/local-paths');
    assert.equal(saved.body.paths['vice-city-vr'].gamePackage, archive);
  } finally { app.server.close(); await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
});

test('Beef Raider installs the official APK, then copies extracted data after first launch', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-beef-api-'));
  const apk = path.join(root, 'beefraiderxr-1.0.0.apk');
  await fs.writeFile(apk, Buffer.from('PK\u0003\u0004fixture'));
  const extractedPath = path.join(root, 'extracted');
  for (const name of ['Audio', 'FMV', 'DATA']) {
    await fs.mkdir(path.join(extractedPath, name), { recursive: true });
    await fs.writeFile(path.join(extractedPath, name, 'owned.dat'), 'fixture');
  }
  const release = { tag: '1.0.0', assetName: 'beefraiderxr-1.0.0.apk',
    downloadUrl: 'https://github.com/Team-Beef-Studios/BeefRaiderXR/releases/download/1.0.0/beefraiderxr-1.0.0.apk' };
  const calls = [];
  let fresh = true;
  const app = createApp({ settingsPath: path.join(root, 'settings.json'),
    adb: { listDevices: async () => [{ serial: 'Q3A', state: 'device' }] },
    releases: { latest: async () => release, download: async () => apk },
    beefRaiderInstaller: async (input) => { calls.push({ step: 'apk', input }); return { installed: fresh, launchRequired: fresh }; },
    beefRaiderTransfer: async (input) => { calls.push({ step: 'data', input }); return { filesCopied: 3 }; },
  });
  try {
    const first = await request(app, 'POST', '/api/beef-raider-install', { gameId: 'beef-raider-xr', serial: 'Q3A', gamePath: extractedPath });
    assert.equal(first.status, 202, JSON.stringify(first.body));
    const firstJob = await settledJob(app, first.body.job.id);
    assert.equal(firstJob.status, 'success', firstJob.error);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].input.serial, 'Q3A');
    fresh = false;
    // Poll while the install record is being saved, before the final history write.
    let activeId;
    let statusDuringSave;
    const write = fs.writeFile;
    t.mock.method(fs, 'writeFile', async (file, contents, ...args) => {
      if (file === path.join(root, 'settings.json') && activeId && !statusDuringSave) {
        const data = JSON.parse(contents);
        if (data.installed?.Q3A?.['beef-raider-xr'] && !data.jobHistory?.some(job => job.id === activeId)) {
          statusDuringSave = (await request(app, 'GET', '/api/jobs/' + activeId)).body.job.status;
        }
      }
      return write(file, contents, ...args);
    });
    const second = await request(app, 'POST', '/api/beef-raider-install', { gameId: 'beef-raider-xr', serial: 'Q3A', gamePath: extractedPath });
    assert.equal(second.status, 202, JSON.stringify(second.body));
    activeId = second.body.job.id;
    const secondJob = await settledJob(app, second.body.job.id);
    assert.equal(secondJob.status, 'success', secondJob.error);
    assert.equal(statusDuringSave, 'running');
    assert.equal(calls[2].step, 'data');
    assert.equal(calls[2].input.extractedPath, extractedPath);
    assert.equal(await fs.readFile(path.join(calls[2].input.extractedPath, 'DATA', 'owned.dat'), 'utf8'), 'fixture');
  } finally { app.server.close(); await fs.rm(root, { recursive: true, force: true }); }
});

test('Crazy Taxi accepts one owned Android package and patches only for the selected Quest', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-taxi-api-'));
  const gamePackage = path.join(root, 'com.sega.CrazyTaxiplayhaven_6.0-80_2arch_7dpi_24lang_1feat_017e8b1c582569ff9682193551b7e22c_apkmirror.com.apkm');
  await fs.writeFile(gamePackage, Buffer.from('PK\u0003\u0004owned fixture'));
  const calls = [];
  const app = createApp({ platform: 'win32', settingsPath: path.join(root, 'settings.json'),
    adb: { listDevices: async () => [{ serial: 'Q3A', state: 'device' }, { serial: 'Q3B', state: 'device' }] },
    crazyTaxiInstaller: async (input) => { calls.push(input); await fs.writeFile(input.outputPath, Buffer.from('PK\u0003\u0004personal APK')); input.onLog('Patched Crazy Taxi APK installed'); return { tag: 'v0.1-beta', apkPath: input.outputPath }; },
  });
  try {
    const wrong = await request(app, 'POST', '/api/personal-build', { gameId: 'crazy-taxi-vr', serial: 'OTHER', gamePackage });
    assert.equal(wrong.status, 400);
    const started = await request(app, 'POST', '/api/personal-build', { gameId: 'crazy-taxi-vr', serial: 'Q3B', gamePackage });
    assert.equal(started.status, 202, JSON.stringify(started.body));
    const job = await settledJob(app, started.body.job.id);
    assert.equal(job.status, 'success', job.error);
    assert.equal(calls[0].serial, 'Q3B');
    assert.equal(calls[0].originalPath, gamePackage);
    assert.deepEqual(await fs.readFile(calls[0].originalPath), Buffer.from('PK\u0003\u0004owned fixture'));
    const saved = await request(app, 'GET', '/api/local-paths');
    assert.equal(saved.body.paths['crazy-taxi-vr'].gamePackage, gamePackage);
    assert.equal(saved.body.paths['crazy-taxi-vr'].apkPath, undefined);
    const apkPath = path.join(root, 'already-patched-crazy-taxi.apk');
    await fs.copyFile(gamePackage, apkPath);
    const direct = await request(app, 'POST', '/api/personal-build', { gameId: 'crazy-taxi-vr', serial: 'Q3A', gamePackage: apkPath });
    assert.equal(direct.status, 202, JSON.stringify(direct.body));
    assert.equal((await settledJob(app, direct.body.job.id)).status, 'success');
    assert.equal(calls[1].originalPath, apkPath);
  } finally { app.server.close(); await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
});

test('Crazy Taxi accepts an APK inside a ZIP and keeps the archive as the remembered source', { skip: process.platform !== 'win32' }, async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-taxi-wrapped-'));
  const sevenZip = sevenZipBinary();
  let received = '';
  const app = createApp({ settingsPath: path.join(root, 'settings.json'),
    adb: { listDevices: async () => [{ serial: 'Q3A', state: 'device' }] },
    crazyTaxiInstaller: async (input) => {
      received = await fs.readFile(input.originalPath, 'utf8');
      await fs.writeFile(input.outputPath, 'patched fixture');
      return { tag: null, kind: 'vr-apk', apkPath: input.outputPath };
    },
  });
  try {
    await fs.writeFile(path.join(root, 'Crazy Taxi VR.apk'), 'provided VR APK fixture');
    const archive = path.join(root, 'Crazy Taxi package.zip');
    await runFile(sevenZip, ['a', '-tzip', archive, 'Crazy Taxi VR.apk'], { cwd: root, windowsHide: true });
    const started = await request(app, 'POST', '/api/personal-build', { gameId: 'crazy-taxi-vr', serial: 'Q3A', gamePackage: archive });
    assert.equal(started.status, 202, started.body?.error);
    assert.equal((await settledJob(app, started.body.job.id)).status, 'success');
    assert.equal(received, 'provided VR APK fixture');
    const saved = await request(app, 'GET', '/api/local-paths');
    assert.equal(saved.body.paths['crazy-taxi-vr'].gamePackage, archive);
  } finally { app.server.close(); await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
});

test('special installer inputs accept a RAR and pass a temporary ZIP to the creator workflow', { skip: process.platform !== 'win32' }, async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-special-rar-'));
  const rarTool = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'WinRAR', 'Rar.exe');
  if (!(await fs.stat(rarTool).catch(() => null))?.isFile()) { await fs.rm(root, { recursive: true, force: true }); return; }
  const sevenZip = sevenZipBinary();
  const calls = [];
  const app = createApp({ settingsPath: path.join(root, 'settings.json'),
    adb: { listDevices: async () => [{ serial: 'Q3A', state: 'device' }] },
    releases: { latest: async () => ({ tag: '1.0.0', url: 'https://example.test/release', assetName: 'player.zip' }) },
    roadRashInstaller: async (input) => { calls.push({ kind: 'road', path: input.discImage, listing: (await runFile(sevenZip, ['l', input.discImage])).stdout }); return { tag: '1.0.0' }; },
    harryPotterInstaller: async (input) => { calls.push({ kind: 'potter', path: input.gamePath, listing: (await runFile(sevenZip, ['l', input.gamePath])).stdout }); },
  });
  try {
    await fs.writeFile(path.join(root, 'game.bin'), 'owned disc fixture');
    const archive = path.join(root, 'owned-game.rar');
    await runFile(rarTool, ['a', '-idq', archive, 'game.bin'], { cwd: root, windowsHide: true });
    for (const [gameId, field] of [['road-rash-vr', 'discImage'], ['harry-potter-vr', 'gamePath']]) {
      const started = await request(app, 'POST', gameId === 'road-rash-vr' ? '/api/road-rash-install' : '/api/harry-potter-install', { gameId, serial: 'Q3A', [field]: archive });
      assert.equal(started.status, 202, started.body?.error);
      assert.equal((await settledJob(app, started.body.job.id)).status, 'success');
    }
    assert.deepEqual(calls.map((call) => call.kind), ['road', 'potter']);
    for (const call of calls) { assert.equal(path.extname(call.path), '.zip'); assert.match(call.listing, /game\.bin/); }
    const saved = await request(app, 'GET', '/api/local-paths');
    assert.equal(saved.body.paths['road-rash-vr'].discImage, archive);
    assert.equal(saved.body.paths['harry-potter-vr'].gamePath, archive);
  } finally { app.server.close(); await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
});

test('official player setup accepts an archive containing one disc and remembers its source', { skip: process.platform !== 'win32' }, async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-official-archive-'));
  const sevenZip = sevenZipBinary();
  let received = '';
  const app = createApp({ settingsPath: path.join(root, 'settings.json'),
    adb: { listDevices: async () => [{ serial: 'Q3A', state: 'device', model: 'Quest 3' }], run: async (args) => args.includes('pm') ? 'package:com.liquidazir.animalcrossingquest' : '' },
    releases: { latest: async () => ({ tag: 'v1', assetName: 'creator.zip' }), downloadPackage: async () => path.join(root, 'creator.zip') },
    officialPlayerInstaller: async (input) => { received = await fs.readFile(input.gamePath, 'utf8'); },
  });
  try {
    await fs.writeFile(path.join(root, 'game.iso'), 'owned Animal Crossing disc');
    const archive = path.join(root, 'Animal Crossing.zip');
    await runFile(sevenZip, ['a', '-tzip', archive, 'game.iso'], { cwd: root, windowsHide: true });
    const started = await request(app, 'POST', '/api/official-player-install', { gameId: 'animal-crossing-vr', serial: 'Q3A', gamePath: archive });
    assert.equal(started.status, 202, started.body?.error);
    const job = await settledJob(app, started.body.job.id);
    assert.equal(job.status, 'error');
    assert.match(job.error, /game files|disc|rom/i);
    assert.equal(received, 'owned Animal Crossing disc');
    const saved = await request(app, 'GET', '/api/local-paths');
    assert.equal(saved.body.paths['animal-crossing-vr'].gamePath, archive);
  } finally { app.server.close(); await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
});

test('AstroQuest setup accepts a ZIP of the extracted game tree', { skip: process.platform !== 'win32' }, async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-astro-archive-'));
  const sevenZip = sevenZipBinary();
  let received = '';
  const app = createApp({ settingsPath: path.join(root, 'settings.json'),
    adb: { listDevices: async () => [{ serial: 'Q3A', state: 'device', model: 'Quest 3' }], run: async () => '' },
    releases: { latest: async () => ({ tag: 'v1', assetName: 'creator.apk' }), download: async () => path.join(root, 'creator.apk') },
    astroQuestInstaller: async (input) => { received = await fs.readFile(path.join(input.gamePath, 'eboot.bin'), 'utf8'); },
  });
  try {
    const game = path.join(root, 'CUSA12392');
    await fs.mkdir(path.join(game, 'sce_sys'), { recursive: true });
    await fs.mkdir(path.join(game, 'sce_module'));
    await fs.writeFile(path.join(game, 'eboot.bin'), 'owned Astro game');
    await fs.writeFile(path.join(game, 'sce_sys', 'param.sfo'), 'TITLE_ID\0CUSA12392\0');
    const archive = path.join(root, 'Astro Bot.zip');
    await runFile(sevenZip, ['a', '-tzip', archive, 'CUSA12392'], { cwd: root, windowsHide: true });
    const started = await request(app, 'POST', '/api/astroquest-install', { gameId: 'astroquest', serial: 'Q3A', gamePath: archive });
    assert.equal(started.status, 202, started.body?.error);
    await settledJob(app, started.body.job.id);
    assert.equal(received, 'owned Astro game');
  } finally { app.server.close(); await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
});

test('GalaxyQuest setup accepts a 7z containing its disc image', { skip: process.platform !== 'win32' }, async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-galaxy-archive-'));
  const sevenZip = sevenZipBinary();
  let received = '';
  let workspaceCandidate = '';
  const app = createApp({ settingsPath: path.join(root, 'settings.json'),
    adb: { listDevices: async () => [{ serial: 'Q3A', state: 'device', model: 'Quest 3' }], run: async (args) => args.includes('pm') ? 'package:com.galaxy.quest' : '' },
    releases: { latest: async () => ({ tag: 'v1', assetName: 'creator.apk' }), download: async () => path.join(root, 'creator.apk'), downloadTool: async () => path.join(root, 'converter.exe') },
    galaxyWorkspacePicker: async (_gamePath, candidate) => { workspaceCandidate = candidate; return root; },
    galaxyQuestInstaller: async (input) => { received = await fs.readFile(input.gamePath, 'utf8'); return { packageId: 'com.galaxy.quest' }; },
  });
  try {
    await fs.writeFile(path.join(root, 'Galaxy.rvz'), 'owned Galaxy disc');
    const archive = path.join(root, 'Super Mario Galaxy.7z');
    await runFile(sevenZip, ['a', '-t7z', archive, 'Galaxy.rvz'], { cwd: root, windowsHide: true });
    const builds = path.join(root, 'my build folder');
    await fs.mkdir(builds);
    assert.equal((await request(app, 'POST', '/api/settings', { adbPath: '', sources: {}, buildWorkspace: builds })).status, 200);
    const started = await request(app, 'POST', '/api/galaxyquest-install', { gameId: 'galaxyquest', serial: 'Q3A', gamePath: archive });
    assert.equal(started.status, 202, started.body?.error);
    const job = await settledJob(app, started.body.job.id);
    assert.equal(job.status, 'error');
    assert.match(job.error, /game files|disc|conversion/i);
    assert.equal(received, 'owned Galaxy disc');
    assert.equal(workspaceCandidate, path.join(builds, 'galaxyquest'));
  } finally { app.server.close(); await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
});

test('Descent 3 setup accepts a ZIP of the owned game folder', { skip: process.platform !== 'win32' }, async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-descent-archive-'));
  const sevenZip = sevenZipBinary();
  let received = '';
  const app = createApp({ settingsPath: path.join(root, 'settings.json'),
    adb: { listDevices: async () => [{ serial: 'Q3A', state: 'device', model: 'Quest 3' }], run: async () => '' },
    releases: { latest: async () => ({ tag: 'v1', assetName: 'creator.apk' }), download: async () => path.join(root, 'creator.apk') },
    descent3Installer: async (input) => { received = await fs.readFile(path.join(input.gamePath, 'd3.hog'), 'utf8'); },
  });
  try {
    const game = path.join(root, 'Descent 3');
    await fs.mkdir(game);
    await fs.writeFile(path.join(game, 'd3.hog'), 'owned Descent data');
    const archive = path.join(root, 'Descent 3.zip');
    await runFile(sevenZip, ['a', '-tzip', archive, 'Descent 3'], { cwd: root, windowsHide: true });
    const started = await request(app, 'POST', '/api/descent3-install', { gameId: 'descent3-vr', serial: 'Q3A', gamePath: archive });
    assert.equal(started.status, 202, started.body?.error);
    await settledJob(app, started.body.job.id);
    assert.equal(received, 'owned Descent data');
  } finally { app.server.close(); await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
});

test('Beef Raider transfers creator-extracted data from a ZIP', { skip: process.platform !== 'win32' }, async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-beef-archive-'));
  const sevenZip = sevenZipBinary();
  let received = '';
  const app = createApp({ settingsPath: path.join(root, 'settings.json'),
    adb: { listDevices: async () => [{ serial: 'Q3A', state: 'device', model: 'Quest 3' }], run: async () => '' },
    releases: { latest: async () => ({ tag: 'v1', assetName: 'creator.apk' }), download: async () => path.join(root, 'creator.apk') },
    beefRaiderInstaller: async () => ({ launchRequired: false }),
    beefRaiderTransfer: async (input) => { received = await fs.readFile(path.join(input.extractedPath, 'DATA', 'game.dat'), 'utf8'); },
  });
  try {
    const game = path.join(root, 'Tomb Raider');
    for (const folder of ['Audio', 'FMV', 'DATA']) {
      await fs.mkdir(path.join(game, folder), { recursive: true });
      await fs.writeFile(path.join(game, folder, 'part.dat'), 'owned game part');
    }
    await fs.writeFile(path.join(game, 'DATA', 'game.dat'), 'owned Tomb Raider data');
    const archive = path.join(root, 'Beef Raider data.zip');
    await runFile(sevenZip, ['a', '-tzip', archive, 'Tomb Raider'], { cwd: root, windowsHide: true });
    const started = await request(app, 'POST', '/api/beef-raider-install', { gameId: 'beef-raider-xr', serial: 'Q3A', gamePath: archive });
    assert.equal(started.status, 202, started.body?.error);
    await settledJob(app, started.body.job.id);
    assert.equal(received, 'owned Tomb Raider data');
  } finally { app.server.close(); await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
});

test('Magic Carpet setup accepts an archived owned game folder', { skip: process.platform !== 'win32' }, async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-magic-archive-'));
  const sevenZip = sevenZipBinary();
  let received = '';
  const app = createApp({ settingsPath: path.join(root, 'settings.json'),
    adb: { listDevices: async () => [{ serial: 'Q3A', state: 'device', model: 'Quest 3' }], run: async () => '' },
    releases: { latest: async () => ({ tag: 'v1', assetName: 'creator.apk' }), download: async () => path.join(root, 'creator.apk'), downloadPackage: async () => path.join(root, 'importer.zip') },
    magicCarpetInstaller: async (input) => { received = await fs.readFile(path.join(input.gamePath, 'CARPET.DAT'), 'utf8'); return { packageId: 'com.mgcarpet.vr' }; },
  });
  try {
    const game = path.join(root, 'Magic Carpet');
    await fs.mkdir(game);
    await fs.writeFile(path.join(game, 'CARPET.DAT'), 'owned Magic Carpet data');
    const archive = path.join(root, 'Magic Carpet.zip');
    await runFile(sevenZip, ['a', '-tzip', archive, 'Magic Carpet'], { cwd: root, windowsHide: true });
    const started = await request(app, 'POST', '/api/magic-carpet-install', { gameId: 'magic-carpet-vr', serial: 'Q3A', gamePath: archive });
    assert.equal(started.status, 202, started.body?.error);
    await settledJob(app, started.body.job.id);
    assert.equal(received, 'owned Magic Carpet data');
  } finally { app.server.close(); await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
});

test('JKXR setup passes a ZIP of Jedi game files to the creator installer', { skip: process.platform !== 'win32' }, async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-jkxr-archive-'));
  const sevenZip = sevenZipBinary();
  let received = '';
  const app = createApp({ settingsPath: path.join(root, 'settings.json'),
    adb: { listDevices: async () => [{ serial: 'Q3A', state: 'device', model: 'Quest 3' }], run: async () => '' },
    releases: { latest: async () => ({ tag: 'v1', assetName: 'creator.apk' }), download: async () => path.join(root, 'creator.apk') },
    jkxrInstaller: async (input) => { received = await fs.readFile(path.join(input.gamePath, 'base', 'assets0.pk3'), 'utf8'); },
  });
  try {
    const game = path.join(root, 'Jedi Outcast');
    await fs.mkdir(path.join(game, 'base'), { recursive: true });
    await fs.writeFile(path.join(game, 'base', 'assets0.pk3'), 'owned Jedi data');
    const archive = path.join(root, 'Jedi Outcast.zip');
    await runFile(sevenZip, ['a', '-tzip', archive, 'Jedi Outcast'], { cwd: root, windowsHide: true });
    const started = await request(app, 'POST', '/api/jkxr-install', { gameId: 'jkxr', serial: 'Q3A', jediGame: 'jk2', gamePath: archive });
    assert.equal(started.status, 202, started.body?.error);
    await settledJob(app, started.body.job.id);
    assert.equal(received, 'owned Jedi data');
  } finally { app.server.close(); await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
});

test('creator builders require consent and a supported host, then verify the app and all PEAK level bundles', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-creator-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  let installed = '', levels = 0, launches = 0;
  const options = {
    settingsPath: path.join(root, 'settings.json'), platform: 'win32',
    adb: { listDevices: async () => [{ serial: 'QUEST', state: 'device', model: 'Quest 3' }],
      run: async args => {
        assert.equal(args[1], 'QUEST');
        if (args.includes('pm')) return 'package:' + installed;
        if (args.includes('ls') && args.at(-1) === '/sdcard/Android/data/io.peakvr.quest/files/maps') {
          return ['.Levels210-239.assetBundle.part', 'levels1-2.assetBundle',
            ...Array.from({ length: levels }, (_, i) => 'Levels' + i * 30 + '-' + (i * 30 + 29) + '.assetBundle')].join('\n');
        }
        return '';
      } },
    creatorBuilder: async ({ serial }) => { assert.equal(serial, 'QUEST'); ++launches; },
  };
  const app = createApp(options);
  const post = (payload = {}, instance = app) => request(instance, 'POST', '/api/install',
    { gameId: 'peak-quest-vr', serial: 'QUEST', apkMode: 'interactive', acceptBuildTools: true, ...payload });
  assert.equal((await post({ acceptBuildTools: false })).status, 400);
  for (const apkMode of ['local', 'github', 'source']) assert.equal((await post({ apkMode })).status, 400);
  for (const platform of ['linux', 'darwin']) {
    assert.equal((await post({}, createApp({ ...options, platform, arch: 'x64' }))).status, 400);
  }
  assert.equal(launches, 0);
  for (const [gameId, pkg, count, status] of [
    ['peak-quest-vr', '', 0, 'error'], ['peak-quest-vr', 'io.peakvr.quest', 6, 'error'],
    ['peak-quest-vr', 'io.peakvr.quest', 7, 'success'], ['repo-quest-vr', 'io.repoxr.quest', 0, 'success'],
    ['lethal-company-vr', 'io.lcvr.quest', 0, 'success'], ['vampire-survivors-vr', 'com.poncle.vampiresurvivors', 0, 'success'],
  ]) {
    installed = pkg;
    levels = count;
    const start = await post({ gameId });
    assert.equal(start.status, 202, start.body.error);
    const job = await settledJob(app, start.body.job.id);
    assert.equal(job.status, status, job.error);
    if (status === 'error') assert.match(job.error, /Could not verify PEAK/);
  }
  assert.equal(launches, 6);
});

test('ViiSports Resort requires the approved builder, Quest package, PAL data and completed transfer', async () => {
  const gameId = 'viisports-resort';
  const root = '/sdcard/Android/data/org.viisports.quest/files/ViiSportsResort';
  let stage = 0;
  let launches = 0;
  const options = {
    platform: 'win32',
    adb: { listDevices: async () => [{ serial: 'QUEST', state: 'device' }], run: async args => {
      assert.deepEqual(args.slice(0, 2), ['-s', 'QUEST']);
      if (args.includes('pm')) return stage ? 'package:org.viisports.quest' : '';
      if (args.at(-1) === root) return stage === 1 ? 'DATA.new' : 'DATA\nConfig.toml';
      if (args.at(-1) === root + '/DATA/files/EN/Message') return stage >= 3 ? 'message.carc' : '';
      if (args.at(-1) === root + '/DATA/sys/main.dol') return stage === 4
        ? '855e4ffe4f8d69d172c44b05ec3a4ddb89645bebfadca41c98effab69111d448  main.dol' : 'mismatch';
      return '';
    } },
    creatorBuilder: async ({ serial }) => { assert.equal(serial, 'QUEST'); ++launches; },
  };
  const app = createApp(options);
  const start = (extra = {}, instance = app) => request(instance, 'POST', '/api/install',
    { gameId, apkMode: 'interactive', serial: 'QUEST', acceptBuildTools: true, ...extra });
  assert.equal((await start({ acceptBuildTools: false })).status, 400);
  assert.equal((await start({ apkMode: 'github' })).status, 400);
  assert.equal((await start({}, createApp({ ...options, platform: 'darwin' }))).status, 400);
  assert.equal(launches, 0);
  for (stage = 0; stage <= 4; stage++) {
    const started = await start();
    assert.equal(started.status, 202, started.body.error);
    const job = await settledJob(app, started.body.job.id);
    assert.equal(job.status, stage === 4 ? 'success' : 'error', job.error);
    if (stage !== 4) assert.match(job.error, /Copy the game data/);
    else assert.match(job.afterInstall, /Unknown Sources/);
  }
  assert.equal(launches, 5);
});

test('Alien: Isolation requires consent and verifies the selected Quest package and data before success', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-aivr-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  let stage = 0;
  const options = { settingsPath: path.join(root, 'settings.json'), platform: 'win32',
    adb: { listDevices: async () => [{ serial: 'QB', state: 'device' }],
      run: async args => {
        assert.equal(args[1], 'QB');
        if (args.includes('pm') && stage >= 2) return 'package:it.ampgames.aivr';
        if (args.includes('ls') && args.at(-1) === '/sdcard/Download/AlienIsolation' && stage === 3) return 'DATA';
        return '';
      } },
    alienIsolationBuilder: async ({ serial }) => { assert.equal(serial, 'QB'); stage++; },
  };
  const app = createApp(options);
  const input = { gameId: 'alien-isolation-vr', serial: 'QB', apkMode: 'interactive', acceptBuildTools: true };
  const post = (payload = {}, instance = app) => request(instance, 'POST', '/api/install', { ...input, ...payload });
  assert.equal((await post({ acceptBuildTools: false })).status, 400);
  for (const apkMode of ['local', 'github', 'source']) assert.equal((await post({ apkMode })).status, 400);
  for (const platform of ['linux', 'darwin']) assert.equal((await post({}, createApp({ ...options, platform }))).status, 400);
  assert.equal(stage, 0);
  for (let i = 1; i <= 3; i++) {
    const start = await post();
    assert.equal(start.status, 202, start.body.error);
    const job = await settledJob(app, start.body.job.id);
    assert.equal(stage, i);
    if (i < 3) assert.match(job.error, /Could not verify AlienIsolationVR/);
    else assert.equal(job.status, 'success');
  }
});
