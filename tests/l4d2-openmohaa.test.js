const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { createHash } = require('node:crypto');
const os = require('node:os');
const path = require('node:path');
const { getCatalog } = require('../src/catalog');
const { inspectDevice } = require('../src/device-library');
const { platformSupport } = require('../src/platform-support');
const { installL4d2, runConverter, validateL4d2Input } = require('../src/l4d2-runner');
const { GitHubReleases } = require('../src/releases');
const { prepareMohaaConfig, installMohaaConfig } = require('../src/openmohaa-config');
const game = getCatalog().find(g => g.id === 'l4d2-vr-standalone');
const mohaa = getCatalog().find(g => g.id === 'openmohaa-vr');
const hash = text => createHash('sha256').update(text).digest('hex');
const getRoot = async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr124-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
};

test('Left 4 Dead 2 is an experimental Windows Steam conversion with the creator preview', () => {
  assert.equal(game.video.youtubeId, '6pyRMWsBQpI');
  assert.equal(game.console, 'PC');
  assert.equal(game.genre, 'Shooter');
  assert.ok(game.personalBuild.foldersOnly);
  for (const platform of ['win32','darwin','linux']) {
    assert.equal(platformSupport(game, platform, { arch:'x64' }).supported, platform === 'win32');
  }
});

test('L4D2 preserves paths and scopes the converter to one serial without auto-accepting licenses', async t => {
  const home = await getRoot(t);
  const source = path.join(home, "Player's $game (Steam) & other");
  await runConverter(home, source, 'Q3-A', () => {}, async (file, args, opts) => {
    assert.match(file, /powershell\.exe$/i);
    assert.equal(opts.env.ANDROID_SERIAL, 'Q3-A');
    assert.equal(opts.env.VR4ALL_GAME, source);
    assert.equal(opts.cwd, home);
    assert.ok(!args.join(' ').includes(source));
    const script = await fs.readFile(path.join(home, (await fs.readdir(home))[0]), 'utf8');
    assert.match(script, /convert\.ps1" -Game \$env:VR4ALL_GAME -Install/);
    assert.doesNotMatch(script, /-Yes| -Install -Force/);
    return { code: 0 };
  });
  assert.deepEqual(await fs.readdir(home), []);
});

test('L4D2 fails closed on changed converters, missing DLC and partial Quest data', async t => {
  const root = await getRoot(t);
  const input = { gamePackage:root, serial:'Q3' };
  const args = { input, workspaceRoot:root, release:{tag:'latest'}, onLog:()=>{} };
  await assert.rejects(installL4d2(args), /verify/);
  await assert.rejects(validateL4d2Input(input), /left4dead2.exe/);
  for (const name of ['left4dead2.exe', 'left4dead2/gameinfo.txt', 'left4dead2/pak01_000.vpk', 'left4dead2/pak01_dir.vpk',
    'left4dead2_dlc1/pak01_dir.vpk', 'left4dead2_dlc2/pak01_dir.vpk', 'left4dead2_dlc3/pak01_dir.vpk', 'update/pak01_dir.vpk']) {
    await fs.mkdir(path.dirname(path.join(root,name)), {recursive:true});
    await fs.writeFile(path.join(root,name),'fixture');
  }
  const release = { tag:'v0.1', assetName:'L4D2VR-Converter-0.1.zip',
    downloadUrl:game.projectUrl + '/releases/download/v0.1/L4D2VR-Converter-0.1.zip' };
  let partial = true;
  const pkg = 'com.l4d2vrport.left4dead2vr';
  const adb = { run:async cmd => {
    assert.equal(cmd[1], 'Q3');
    if (cmd.includes('getprop')) return 'Quest 3S';
    if (cmd.includes('pm')) return 'package:' + pkg;
    if (cmd.includes('stat') && cmd.includes('%s')) return '365056\n1670\n211160311\n3798698\n107444\n427141\n567741\n' + (partial ? '0' : '859687');
    return '';
  }};
  const options = { ...args, release, adb, releases:{downloadPackage:async r=>{assert.match(r.digest,/^sha256:[a-f0-9]{64}$/);return 'kit';}},
    prepare:async()=>root, launch:async (home,folder,serial)=>assert.equal(serial,'Q3') };
  await assert.rejects(installL4d2(options),/resume/);
  assert.equal((await inspectDevice(adb, 'Q3', [game]))[game.id].dataReady, false);
  partial = false;
  assert.equal((await installL4d2(options)).packageId,pkg);
  assert.equal((await inspectDevice(adb, 'Q3', [game]))[game.id].dataReady, true);
  await fs.unlink(path.join(root, 'left4dead2_dlc3/pak01_dir.vpk'));
  await assert.rejects(validateL4d2Input(input), /dlc3/);
});

test('OpenMoHAA fetches only a matching GitHub configuration and verifies its digest', async t => {
  const root = await getRoot(t);
  const file = path.join(root, 'autoexec.cfg');
  await fs.writeFile(file, 'test');
  assert.equal(mohaa.data.filter(d=>!d.optional).length, 1);
  const tag = 'vr-quest3-0.3.0';
  const asset = { tag, assetName:'autoexec.cfg', size:4, digest:'sha256:'+hash('test'),
    downloadUrl:mohaa.projectUrl+'/releases/download/'+tag+'/autoexec.cfg' };
  const github = new GitHubReleases(root);
  assert.throws(()=>github.targetFor(asset));
  assert.throws(()=>github.targetFor({...asset,downloadUrl:asset.downloadUrl.replace('bearstonem','somebody')},true));
  const args = { tag, apkPath:file, log:()=>{}, releases:{ latest:async src=>{
    assert.equal(src.repo,mohaa.source.repo);assert.ok(new RegExp(src.releasePattern).test('Quest '+tag));return asset;
  },downloadPackage:async a=>{assert.match(github.targetFor(a,true), /autoexec\.cfg$/);return file;}} };
  assert.equal((await prepareMohaaConfig(args)).hash,hash('test'));
  await assert.rejects(prepareMohaaConfig({...args,tag:'vr-quest3-0.2.0'}), /differs/);
  asset.digest = 'sha256:'+hash('other');
  await assert.rejects(prepareMohaaConfig(args), /checksum/);
  asset.tag = 'different';
  await assert.rejects(prepareMohaaConfig(args), /matching/);
});

test('OpenMoHAA checks the new CFG and backs up changes before replacing the old file', async () => {
  const cmds = [];
  let current = hash('custom'), corrupt = true;
  const cfg = { file:'cfg',hash:hash('expected') };
  const adb = {run:async cmd=>{
    assert.equal(cmd[1],'Q3');
    cmds.push(cmd);
    if (cmd.at(-1).startsWith('if [ -f')) return current;
    if (cmd.includes('sha256sum')) return cmd.at(-1).endsWith('.bak') ? current : corrupt ? 'bad' : cfg.hash;
    return '';
  }};
  const apply = ()=>installMohaaConfig(adb,'Q3',cfg,()=>{});
  await assert.rejects(apply(), /verification/);
  assert.ok(!cmds.some(c=>c.includes('mv')));
  corrupt = false;
  await apply();
  assert.ok(cmds.some(c=>c.includes('cp') && c.at(-1).endsWith('.bak')));
  assert.ok(cmds.at(-1).includes('mv'));
  current = cfg.hash;
  cmds.length = 0;
  await apply();
  assert.ok(!cmds.some(c=>c.includes('push')));
});
