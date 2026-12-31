const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { getCatalog } = require('../src/catalog');
const { buildInstallPlan, selectRelease } = require('../src/core');
const { inspectDevice, packages } = require('../src/device-library');
const { verifyGameFile } = require('../src/file-verification');
const { creatorRelease } = require('../src/creator-downloads');
const { buildCatalog } = require('../quest/catalog');
const games = getCatalog();
const [luigi, race, outlast] = ['lmquest','virtua-racing-vr','outlast-vr'].map(id => games.find(g => g.id === id));
const plan = (game,files,extra) => buildInstallPlan(game,{serial:'Q3',apkPath:'game.apk',files,...extra});

test('LMQuest takes the official standalone release, requires a USA image, and keeps optional PAL separate', () => {
  assert.equal(selectRelease([{tag_name:'v0.83',assets:[{name:'LMQuest-release.apk',browser_download_url:'https://github.com/myaistuff86-source/LMQuest/releases/download/v0.83/LMQuest-release.apk'}]}],luigi.source).tag,'v0.83');
  assert.equal(packages.lmquest,'com.luigiquest');
  assert.throws(() => plan(luigi,{pal:'europe.iso'}), /USA/);
  const steps = plan(luigi,{disc:'USA/game.iso',pal:'Europe/game.iso'});
  assert.deepEqual(steps.filter(s=>s.args[2]==='push').map(s=>s.args.at(-1)),[
    '/sdcard/Android/data/com.luigiquest/files/GLME01.iso',
    '/sdcard/Android/data/com.luigiquest/files/GLMP01.iso',
  ]);
  assert.deepEqual(plan(luigi,{}, {reuseExistingData:true}).map(x=>x.args[2]),['install']);
});

test('LMQuest validates region and GameCube header inside all four supported disc formats', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),'lmquest-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  for(const [ext,offset] of [['iso',0],['gcm',0],['ciso',0x8000],['rvz',0x58]]){
    const data=Buffer.alloc(offset+0x80);
    if(ext==='ciso'){data.write('CISO');data.writeUInt32LE(0x200000,4);data[8]=1;}
    if(ext==='rvz'){data.write('RVZ\x01');data.writeUInt32BE(1,0x48);}
    data.write('GLME01',offset);
    data.writeUInt32BE(0xc2339f3d,offset+28);
    const file=path.join(dir,'game.'+ext);
    await fs.writeFile(file,data);
    const check=i=>verifyGameFile(luigi,luigi.data[i],file);
    assert.equal((await check(0)).level,'title');
    await assert.rejects(check(1),/GLMP01/);
    data.write('GLMP01',offset);
    await fs.writeFile(file,data);
    await assert.rejects(check(0),/GLME01/);
    assert.equal((await check(1)).level,'title');
    await fs.writeFile(file,data.subarray(0,16));
    await assert.rejects(check(0));
  }
});

test('Virtua Racing pins the Pixelacos APK and only copies Switch data alongside a required 32X ROM', () => {
  const release=creatorRelease(race.source.key);
  assert.equal(release.size,27350006);
  assert.match(release.downloadUrl,/virtua-racing-quest-standalone\/file\/22308975$/);
  assert.equal(packages[race.id],'es.pixelacos.virtuaracingquest');
  assert.equal(race.data[0].bytes,3145728);
  assert.equal(race.data[0].sha1,'18dfdeb50780c2623e60a6587d7ed701a1cf81f1');
  assert.throws(()=>plan(race,{extras:'folder'}),/32X/);
  const steps=plan(race,{rom:'game.32x',extras:'folder'},{directoryEntries:{extras:['exefs','romfs','other.txt']}});
  const pushes=steps.filter(s=>s.args[2]==='push');
  assert.equal(pushes.length,3);
  assert.equal(pushes[0].args.at(-1),'/sdcard/VirtuaRacingSwitch/VirtuaRacingDeluxe-USA.32x');
  assert.deepEqual(pushes.slice(1).map(s=>path.basename(s.args.at(-2))),['exefs','romfs']);
  assert.ok(pushes.every(s=>s.args.at(-1).startsWith('/sdcard/VirtuaRacingSwitch/')));
});

test('A PAL disc alone or Switch files alone do not count as installed game data', async () => {
  for (const [game,extra,required] of [[luigi,'GLMP01.iso','GLME01.rvz'],[race,'romfs','game.32x']]){
    const names=[extra];
    const adb={run:async args=>args.includes('packages')?'package:'+packages[game.id]:args.includes('ls')?names.join('\n'):''};
    const ready=async()=>(await inspectDevice(adb,'Q3',[game]))[game.id].dataReady;
    assert.equal(await ready(),false);
    names.push(required);
    assert.equal(await ready(),true);
  }
});

test('Outlast is a purchase link only, and only LMQuest can update directly on the headset',()=>{
  assert.equal(outlast.purchaseRequired,true);
  assert.equal(outlast.source,undefined);
  assert.throws(()=>plan(outlast,{}),/Purchase required/);
  const cards=buildCatalog(games);
  for(const game of [luigi,race,outlast]){
    const card=cards.find(c=>c.id===game.id);
    assert.equal(card.install,undefined);
    if(game===luigi)assert.equal(card.updates[0].pkg,'com.luigiquest');
    else assert.deepEqual(card.updates,[]);
    if(game===outlast)assert.equal(card.purchaseUrl,'https://www.patreon.com/ampgamedev/posts/outlast-vr-quest-179676549');
  }
});
