const test = require('node:test');
const assert = require('node:assert/strict');
const { parseDevices, buildInstallPlan } = require('../src/core');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { confirmRdrQuest2, withRdrInstaller } = require('../src/rdr-headset');
const { getCatalog } = require('../src/catalog');
const { requireSinglePlayerQuest, recipes } = require('../src/official-player-runner');

test('each standard APK update plan stays on the selected Quest 2, 3 or 3S', () => {
  const profiles = getCatalog().filter(game => !(game.purchaseRequired || game.playerInstall || game.personalBuild ||
    game.localPlayerInstall || game.interactiveBuild || game.buildApkOnWindows || game.buildFromSource));
  assert.ok(profiles.some(game => game.id === 'mitaxr'));
  const devices = parseDevices('List of devices attached\nQ2 device model:Quest_2\nQ3 device model:Quest_3\nQ3S device model:Quest_3S\n');
  assert.equal(devices.length, 3);
  for (const game of profiles) {
    for (const { serial } of devices) {
      const steps = buildInstallPlan(game, { serial, apkPath: 'fixture.apk', files: {}, reuseExistingData: true });
      assert.ok(steps.some(step => step.args[2] === 'install'), game.id);
      for (const step of steps) assert.deepEqual(step.args.slice(0, 2), ['-s', serial], game.id);
    }
  }
});

test('Quest 2, 3 and 3S names normalize for all installers without folding phones or other headsets into the family', async () => {
  for (const [name, model] of [['Meta_Quest_3s', 'Quest 3S'], ['Oculus_Quest_2', 'Quest 2'], ['Quest3', 'Quest 3'],
    ['Quest_3_S', 'Quest 3S'], ['Quest_2', 'Quest 2']]) {
    const listDevices = async () => parseDevices('List of devices attached\nABC device model:' + name + ' transport_id:1\n');
    assert.equal((await listDevices())[0].model, model);
    assert.equal((await requireSinglePlayerQuest({ listDevices }, 'ABC')).model, model);
  }
  for (const model of ['My Quest 3 Phone', 'Quest 3 Lite', 'Quest Pro', 'Quest 20', 'Quest headset']) {
    await assert.rejects(requireSinglePlayerQuest({ listDevices: async () => [{ serial: 'ABC', model, state: 'device' }] }, 'ABC'));
  }
});

test('Gran Turismo 2 accepts both the current VR archive layout and the older native folder', () => {
  const game = getCatalog().find((item) => item.id === 'gt2-vr');
  const source = game.source;
  for (const [asset, folder] of [['GT2-VR-1.2.0.zip', 'GT2-VR-1.2.0/'], ['GT2-0.9.0.zip', 'GT2-0.9.0/native/']]) {
    assert.match(asset, new RegExp(source.assetPattern));
    assert.match(folder + 'gt2-vr-1.2.0.apk', recipes['gt2-vr'].apk);
  }
  assert.doesNotMatch('GT2-1.2.0-windows-x64.zip', new RegExp(source.assetPattern));
});

test('RDR requires the creator confirmation on the selected Quest 2 and keeps other models unchanged', () => {
  const device = { serial: 'TEST2', state: 'device', model: 'Quest 2' };
  for (const confirmation of [undefined, 'yes', 'install', { serial: 'OTHER', text: 'INSTALL' }]) {
    assert.throws(() => confirmRdrQuest2(device, confirmation), /INSTALL/);
  }
  const approval = { serial: 'TEST2', text: 'INSTALL' };
  assert.equal(confirmRdrQuest2(device, approval), true);
  assert.equal(confirmRdrQuest2({ ...device, model: 'Quest 3S' }, approval), false);
  assert.equal(confirmRdrQuest2({ ...device, model: 'phone' }, approval), false);
});

test('RDR Quest 2 approval applies only to a temporary installer and leaves other checks intact', async (t) => {
  const kit = await fs.mkdtemp(path.join(os.tmpdir(), 'rdr-model-'));
  t.after(() => fs.rm(kit, { recursive: true, force: true }));
  const tools = path.join(kit, 'tools');
  await fs.mkdir(tools);
  for (const [platform, ext, check] of [
    ['win32', 'ps1', "$isSupported = $isMeta -and $model -match '(?i)^quest\\s*3s?$'"],
    ['linux', 'sh', "! printf '%s\\n' \"$model\" | grep -Eqi '^quest[[:space:]]*3s?$'; then"],
  ]) {
    const file = path.join(tools, 'build-and-install.' + ext);
    const source = 'manufacturer\n' + check + '\nUNINSTALL';
    await fs.writeFile(file, source);
    await assert.rejects(withRdrInstaller(kit, 'Q2', platform, async (copy) => {
      assert.notEqual(copy, file);
      const temp = await fs.readFile(copy, 'utf8');
      assert.match(temp, /manufacturer/);
      assert.match(temp, /Q2/);
      assert.match(temp, /Quest 2/);
      assert.match(temp, /UNINSTALL/);
      throw new Error('test stop');
    }), /test stop/);
    assert.equal(await fs.readFile(file, 'utf8'), source);
    assert.deepEqual((await fs.readdir(tools)).filter((name) => name.endsWith(ext)), [path.basename(file)]);
    await fs.writeFile(file, 'new upstream script');
    await assert.rejects(withRdrInstaller(kit, 'Q2', platform, () => assert.fail()), /model check has changed/);
  }
});
