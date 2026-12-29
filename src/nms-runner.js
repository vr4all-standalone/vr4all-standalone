const path = require('node:path');
const fs = require('node:fs/promises');
const crypto = require('node:crypto');
const { questModel } = require('./core');
const { extractZipSafely } = require('./harry-potter-runner');
const { readDeviceStorage } = require('./device-storage');
const { runLogged } = require('./run-logged');
const { verifyRequiredRemoteFiles, verifyPushedFile } = require('./transfer-verification');

const revision = 'ffc3838e7365b8c322f5fa8b2200943172c7167d';
const archiveSha = 'ad6d66a257c18573a8e8352863c288a93fed7bb23993fab27868ab1d0cecb516';
const runtime = {
  assetName: 'WinlatorXR-dawn-42.apk', size: 971495156,
  digest: 'sha256:94416eafc629a3a6a8937d0098c577b6020f7a5f9e25f47e3338d5accdf7eedb',
  downloadUrl: 'https://github.com/WinlatorXR/WinlatorXR/releases/download/winlatorxr_dawn42/WinlatorXR-dawn-42.apk',
};
const launcher = 'io.github.obeypalantir.nmsvr';
const winlator = 'com.winlator.cmod';
const gameDir = 'NMS-Standalone-Test';
const supportDir = 'NMS-Steam-Client-Startup-02';
const downloads = '/sdcard/Download/';
const config = downloads + 'Winlator/oxrwxr/conf.txt';
const setupHint = 'In WinlatorXR, start Container 1 in VR once with proton-9.0-x86_64, classic Box64 0.4.2 and Turnip. Allow file access, close it, then choose Build and install.';
const regular = async file => (await fs.lstat(file).catch(() => null))?.isFile();
const directory = async file => (await fs.lstat(file).catch(() => null))?.isDirectory();

async function validateNmsInput(input, folderOnly = false) {
  const { serial, gamePackage } = input;
  if (typeof serial !== 'string' || !/^[A-Za-z0-9._:-]+$/.test(serial)) throw new Error('Select an authorized Quest 3.');
  if (!folderOnly && input.nmsSetupOnly === true) return { serial, nmsSetupOnly: true };
  if (typeof gamePackage !== 'string' || !path.isAbsolute(gamePackage) || !await directory(gamePackage))
    throw new Error("Choose the installed Windows No Man's Sky folder.");
  const root = await fs.realpath(gamePackage);
  const bin = path.join(root, 'Binaries');
  const data = path.join(root, 'GAMEDATA');
  const banks = path.join(data, 'PCBANKS');
  if (!await directory(bin) || !await regular(path.join(bin, 'NMS.exe')) || !await directory(data)
    || !await directory(banks) || !(await fs.readdir(banks, { withFileTypes: true })).some(f => f.isFile() && /\.pak$/i.test(f.name)))
    throw new Error('Select the complete Windows game folder with Binaries/NMS.exe and GAMEDATA/PCBANKS/*.pak.');
  const result = { serial, gamePackage: root };
  if ((await fs.readdir(root, { withFileTypes: true })).some(f => f.isFile() && /^goggame-.+\.info$/i.test(f.name)))
    return { ...result, store: 'gog' };
  if (!await regular(path.join(bin, 'steam_api64.dll'))) throw new Error('Cannot identify the Steam or GOG installation.');
  if (folderOnly) return { ...result, store: 'steam' };
  const account = String(input.account || '').trim();
  const steamId = String(input.steamId || '').trim();
  if (!/^[A-Za-z0-9_]{2,64}$/.test(account) || !/^7656119\d{10}$/.test(steamId))
    throw new Error('Enter your Steam login name and the 17-digit SteamID64 from Steam account details. Never enter your password here.');
  return { ...result, store: 'steam', account, steamId };
}

async function sourceTree(temp, request) {
  const response = await request('https://codeload.github.com/OBEYPALANTIR/nms-standalone-vr/zip/' + revision,
    { redirect: 'error', signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error('NMS source download failed (HTTP ' + response.status + ').');
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 2 * 1024 * 1024) throw new Error('NMS source archive exceeds the expected size.');
    chunks.push(chunk);
  }
  const zip = Buffer.concat(chunks);
  if (crypto.createHash('sha256').update(zip).digest('hex') !== archiveSha)
    throw new Error('NMS source archive checksum mismatch. No build was started.');
  const archive = path.join(temp, 'source.zip');
  const tree = path.join(temp, 'source');
  await fs.writeFile(archive, zip, { flag: 'wx' });
  await extractZipSafely(archive, tree, { maxBytes: 16 * 1024 * 1024 });
  return path.join(tree, 'nms-standalone-vr-' + revision);
}

async function buildNms(source, input, platform, run, log) {
  const windows = platform === 'win32';
  let game = input.gamePackage;
  const env = { ...process.env };
  if (platform === 'darwin') env.PATH = '/opt/homebrew/bin:/usr/local/bin:' + env.PATH;
  if (windows) {
    const location = await run('wsl.exe', ['--cd', game, '--exec', 'pwd'], { captureStdout: true, timeoutMs: 30000 })
      .catch(() => null);
    if (!location || location.code !== 0 || !/^\/[^\r\n]+$/.test(location.stdout.trim()))
      throw new Error('WSL could not open the game folder. Install WSL 2 with a Linux distribution and keep the game on a mounted drive.');
    game = location.stdout.trim();
  }
  // Leave adb out of the creator build. Only the desktop process addresses the selected Quest.
  const args = ['build.py', '--game', game, '--store', input.store];
  if (input.store === 'steam') args.push('--account', input.account, '--steam-id', input.steamId);
  const redact = line => input.account ? String(line).replaceAll(input.account, '[account]').replaceAll(input.steamId, '[ID]') : String(line);
  const report = line => { if (!/storepass|keypass|--ks-pass/.test(line)) log(redact(line)); };
  const result = await run(windows ? 'wsl.exe' : 'python3', windows ? ['--cd', source, '--exec', 'python3', ...args] : args,
    { cwd: source, env, onLine: report, timeoutMs: 45 * 60000 });
  if (result.code !== 0) throw new Error('NMS build failed. ' + redact(result.tail.slice(-3).join(' | ')));
  const output = path.join(source, 'build');
  if (!await regular(path.join(output, 'NMS-VR.apk')) || !await regular(path.join(output, 'app.keystore')))
    throw new Error('No signed NMS VR app was built. Install a JDK with keytool and jarsigner in your build environment.');
  return output;
}

function mergeConfig(text) {
  const kept = text.split(/\r?\n/).filter(line => !/^\s*(eye_size|tracking_source|text_priority_right_poses)\s*=/.test(line));
  if (!kept.at(-1)) kept.pop();
  return [...kept, 'eye_size=640x720', 'tracking_source=merge', 'text_priority_right_poses=true', ''].join('\n');
}

async function manifest(root, relative = '') {
  const files = [];
  let size = 0;
  for (const entry of await fs.readdir(path.join(root, relative), { withFileTypes: true })) {
    const name = relative + entry.name;
    if (/[\x00-\x1f\\]/.test(name) || (!entry.isFile() && !entry.isDirectory()))
      throw new Error('Use a game folder without links, special files or unsupported paths.');
    if (entry.isDirectory()) {
      const nested = await manifest(root, name + '/');
      files.push(...nested.files);
      size += nested.size;
    } else {
      files.push(name);
      size += (await fs.stat(path.join(root, name))).size;
    }
  }
  return { files, size };
}

async function runtimeReady(shell) {
  const packages = await shell('pm', 'list', 'packages', winlator);
  if (!String(packages).split(/\r?\n/).some(row => row.trim() === 'package:' + winlator)) return false;
  const info = await shell('dumpsys', 'package', winlator);
  if (!/\bversionCode=24\b/.test(info) || !/\bversionName=dawn-42(?:\s|$)/.test(info))
    throw new Error('An existing Winlator installation uses another version. NMS needs WinlatorXR dawn-42. VR4ALL left your existing app and containers untouched.');
  return true;
}

async function hasNmsData(adb, serial) {
  const shell = (...args) => adb.run(['-s', serial, 'shell', ...args]);
  try {
    if (!await runtimeReady(shell)) return false;
    const files = [config, downloads + gameDir + '/Binaries/NMS.exe', downloads + gameDir + '/Binaries/vulkan-1.dll',
      downloads + supportDir + '/nms-vr.desktop', downloads + supportDir + '/openxr_wxr_64.0319.dll'];
    return String(await shell('stat', '-c', '%s', ...files)).trim().split(/\r?\n/).filter(size => Number(size) > 0).length === files.length;
  } catch { return false; }
}

async function installNms({ input, workspaceRoot, releases, inspectApk, adb, onLog = () => {},
  platform = process.platform, request = fetch, run = runLogged, getSource = sourceTree }) {
  const validated = await validateNmsInput(input);
  const { serial, gamePackage } = validated;
  const device = (...args) => adb.run(['-s', serial, ...args], undefined, { timeoutMs: args[0] === 'push' ? 3 * 3600000 : 180000 });
  const shell = (...args) => device('shell', ...args);
  if (questModel(await shell('getprop', 'ro.product.model')) !== 'Quest 3') throw new Error('This experimental build requires a Quest 3.');
  const ready = await runtimeReady(shell);
  if (validated.nmsSetupOnly) {
    if (!ready) {
      onLog('Downloading verified WinlatorXR dawn-42 (971 MB)...');
      const apk = await releases.download(runtime);
      if (await inspectApk(apk, adb.getPath?.()) !== winlator) throw new Error('Unexpected WinlatorXR package.');
      await device('install', '-R', apk);
      if (!await runtimeReady(shell)) throw new Error('WinlatorXR installation could not be confirmed.');
    } else onLog('WinlatorXR dawn-42 is already installed.');
    onLog(setupHint);
    return { runtimeOnly: true };
  }
  if (!ready) throw new Error('Click Install WinlatorXR on this card first. ' + setupHint);
  const profiler = String(await shell('getprop', 'debug.egl.profiler')).trim();
  if (profiler && profiler !== '0') throw new Error('Turn off Quest GPU profiling before building NMS.');
  const readConfig = async () => {
    const text = String(await device('exec-out', 'cat', config).catch(() => ''));
    if (!text.trim() || /^(?:cat:|.*No such file or directory|.*Permission denied)/i.test(text) || !text.includes('=')) throw new Error(setupHint);
    return text;
  };
  await readConfig();
  await fs.mkdir(workspaceRoot, { recursive: true });
  const root = path.join(await fs.realpath(workspaceRoot), 'nms-standalone-vr');
  const inside = (a, b) => { const rel = path.relative(a, b); return !rel || (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep)); };
  if (inside(gamePackage, root) || inside(root, gamePackage)) throw new Error('Keep the PC build folder separate from your game.');
  await fs.mkdir(root, { recursive: true, mode: 0o700 });
  if (!await directory(root)) throw new Error('Choose a PC build folder without links.');
  const inventory = await manifest(gamePackage);
  const storage = await readDeviceStorage(adb, serial);
  if (storage && storage.freeBytes < inventory.size + 512 * 1024 ** 2)
    throw new Error('Free at least ' + Math.ceil(inventory.size / 1e9 + 0.54) + ' GB on the Quest for the full game and runtime.');
  const temp = await fs.mkdtemp(path.join(root, 'run-'));
  try {
    onLog('Checking the pinned NMS standalone source and building the runtime...');
    const source = await getSource(temp, request);
    const key = path.join(root, 'app.keystore');
    const localKey = path.join(source, 'build', 'app.keystore');
    const reuse = await regular(key);
    await fs.mkdir(path.dirname(localKey), { recursive: true });
    if (reuse) await fs.copyFile(key, localKey, fs.constants.COPYFILE_EXCL);
    const output = await buildNms(source, validated, platform, run, onLog);
    const apk = path.join(output, 'NMS-VR.apk');
    if (await inspectApk(apk, adb.getPath?.()) !== launcher) throw new Error('Unexpected NMS VR launcher package.');
    const extras = path.join(output, 'headset');
    const overlay = await manifest(extras);
    const required = [gameDir + '/Binaries/vulkan-1.dll', ...['nms-vr.desktop', 'run-nms-vr.cmd', 'openxr_wxr_64.0319.dll',
      'vk_shim.cfg', ...(validated.store === 'steam' ? ['SteamSetup.exe', 'steam-signin.desktop', 'steam-signin.cmd', 'ipc_helper32.exe'] : [])
    ].map(name => supportDir + '/' + name)];
    if (required.some(name => !overlay.files.includes(name)) || overlay.files.some(name => !name.startsWith(gameDir + '/') && !name.startsWith(supportDir + '/')))
      throw new Error('The NMS build produced incomplete or unexpected launcher files.');
    if (!reuse) {
      await fs.copyFile(localKey, key, fs.constants.COPYFILE_EXCL);
      await fs.chmod(key, 0o600);
    }
    onLog('Installing your signed NMS VR launcher and transferring the Windows game...');
    await device('install', '-r', apk);
    await shell('mkdir', '-p', downloads + gameDir);
    await device('push', gamePackage + path.sep + '.', downloads + gameDir + '/');
    await verifyRequiredRemoteFiles(adb, serial, gamePackage, downloads + gameDir, inventory.files);
    await device('push', extras + path.sep + '.', downloads);
    await verifyRequiredRemoteFiles(adb, serial, extras, downloads, overlay.files);
    const current = await readConfig();
    const merged = mergeConfig(current);
    if (merged.trimEnd() !== current.trimEnd()) {
      const local = path.join(temp, 'conf.txt');
      await fs.writeFile(local, merged, { flag: 'wx' });
      const staged = config + '.vr4all-' + crypto.randomUUID();
      await device('push', local, staged);
      await verifyPushedFile(adb, serial, local, staged);
      if (await readConfig() !== current) throw new Error('WinlatorXR settings changed. Close WinlatorXR and retry.');
      await shell('cp', config, config + '.vr4all-' + Date.now() + '.bak');
      await shell('mv', staged, config);
    }
    return { packageId: launcher, sha: revision };
  } finally {
    await fs.rm(temp, { recursive: true, force: true, maxRetries: 3 });
  }
}

module.exports = { validateNmsInput, installNms, hasNmsData, sourceTree, mergeConfig, buildNms };
