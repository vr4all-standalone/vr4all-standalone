const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { extractZipSafely } = require('./harry-potter-runner');
const { readDeviceStorage } = require('./device-storage');
const { questModel } = require('./core');
const { runLogged } = require('./run-logged');

const pkg = 'com.l4d2vrport.left4dead2vr';
const kit = {
  tag: 'v0.1', assetName: 'L4D2VR-Converter-0.1.zip',
  downloadUrl: 'https://github.com/Charliebear31/l4d2-vr-standalone/releases/download/v0.1/L4D2VR-Converter-0.1.zip',
  digest: 'sha256:164cac3ab1aa689da4baafa506d10290a7a7a7d6eda5e34ac089b0968d2a078b', size: 10439254,
};
// Representative files from the converter's required-files.txt, including all DLC and the last update.
const markers = {
  'left4dead2.exe': 365056, 'left4dead2/gameinfo.txt': 1670,
  'left4dead2/pak01_000.vpk': 211160311, 'left4dead2/pak01_dir.vpk': 3798698,
  'left4dead2_dlc1/pak01_dir.vpk': 107444, 'left4dead2_dlc2/pak01_dir.vpk': 427141,
  'left4dead2_dlc3/pak01_dir.vpk': 567741, 'update/pak01_dir.vpk': 859687,
};

async function validateL4d2Input({ gamePackage, serial }) {
  if (typeof serial !== 'string' || !/^[A-Za-z0-9._:-]+$/.test(serial)) throw new Error('Choose a connected Quest.');
  if (typeof gamePackage !== 'string' || !path.isAbsolute(gamePackage)
    || !(await fs.lstat(gamePackage).catch(() => null))?.isDirectory()) throw new Error('Select the Left 4 Dead 2 Steam folder.');
  for (const name of Object.keys(markers)) {
    const file = await fs.lstat(path.join(gamePackage, name)).catch(() => null);
    if (!file?.isFile() || !file.size) throw new Error('Missing ' + name + '. Select the complete Left 4 Dead 2 Steam folder or verify the game in Steam.');
  }
  return { gamePackage: await fs.realpath(gamePackage), serial };
}

async function hasL4d2Data(adb, serial) {
  const paths = Object.keys(markers).map(name => '/sdcard/L4D2VR/' + name);
  const result = await adb.run(['-s', serial, 'shell', 'stat', '-c', '%s', ...paths], undefined, { timeoutMs: 15000 }).catch(() => '');
  const sizes = result.trim().split(/\s+/);
  return sizes.length === paths.length && Object.values(markers).every((size, i) => Number(sizes[i]) === size);
}

async function checkKitFiles(source, destination) {
  // Reuse the converter's work, tools and signing key, but check every shipped file against the verified ZIP.
  for (const entry of await fs.readdir(source, { withFileTypes: true })) {
    const src = path.join(source, entry.name), dest = path.join(destination, entry.name);
    const info = await fs.lstat(dest).catch(() => null);
    if (entry.isDirectory() && info?.isDirectory()) await checkKitFiles(src, dest);
    else if (!entry.isFile() || !info?.isFile() || info.size !== (await fs.stat(src)).size
      || !(await fs.readFile(src)).equals(await fs.readFile(dest))) {
      throw new Error('The saved converter differs from the creator release. Preserve your work folder and signing key, then move the changed kit aside: ' + dest);
    }
  }
}

async function prepareL4d2Kit(archive, workspaceRoot) {
  if ((await fs.stat(archive)).size !== kit.size || 'sha256:' + createHash('sha256').update(await fs.readFile(archive)).digest('hex') !== kit.digest) {
    throw new Error('Left 4 Dead 2 converter ZIP failed verification.');
  }
  const target = path.join(workspaceRoot, 'l4d2-01');
  const home = path.join(target, 'l4d2vr');
  if (/[\s()&;]/.test(home)) throw new Error('Choose a short PC build folder without spaces, parentheses, & or ; in the top menu. Your Steam game path can contain spaces.');
  const existing = await fs.lstat(target).catch(error => { if (error.code !== 'ENOENT') throw error; });
  if (!existing) await extractZipSafely(archive, target, { maxBytes: 120 * 1024 ** 2 });
  else {
    if (!existing.isDirectory()) throw new Error('Choose a regular PC build folder for Left 4 Dead 2.');
    const check = await fs.mkdtemp(path.join(workspaceRoot, 'verify-'));
    try {
      const ref = await extractZipSafely(archive, path.join(check, 'kit'), { maxBytes: 120 * 1024 ** 2 });
      await checkKitFiles(ref, target);
    } finally { await fs.rm(check, { recursive: true, force: true }); }
  }
  return home;
}

// Give SDK Manager a real console for its licence prompt. Neither the Steam path nor the
// serial is interpolated into PowerShell. The converter and its ADB inherit ANDROID_SERIAL.
async function runConverter(home, game, serial, onLog, run = runLogged) {
  const powershell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const launcher = 'vr4all-' + randomUUID() + '.ps1';
  const log = path.join(home, launcher + '.log');
  const file = path.join(home, launcher);
  await fs.writeFile(file, [
    "$ErrorActionPreference = 'Stop'",
    "Start-Transcript -LiteralPath ($PSCommandPath + '.log') -Force | Out-Null",
    'try {',
    '  & "$PSScriptRoot\\convert.ps1" -Game $env:VR4ALL_GAME -Install',
    '  exit $LASTEXITCODE',
    '} catch { Write-Host $_.Exception.Message; exit 1 }',
    'finally { Stop-Transcript | Out-Null }',
  ].join('\r\n'), { flag: 'wx' });
  try {
    onLog('Answer the tool and license prompts in the converter window. The first build may take two hours. Log: ' + log);
    const result = await run(powershell, ['-NoProfile', '-NonInteractive', '-Command',
      "$ErrorActionPreference='Stop'; $p = Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') " +
      "-WorkingDirectory (Get-Location).Path -ArgumentList '-NoProfile -ExecutionPolicy Bypass -File .\\" + launcher +
      "' -Wait -PassThru; exit $p.ExitCode"],
    { cwd: home, env: { ...process.env, VR4ALL_GAME: game, ANDROID_SERIAL: serial }, onLine: onLog });
    if (result.code !== 0) {
      const text = await fs.readFile(log, 'utf8').catch(() => '');
      const reason = text.split(/\r?\n/).filter(line => line.trim() && !/^\*+|^Windows PowerShell transcript|^End time:/.test(line)).slice(-4).join(' ');
      throw new Error('Left 4 Dead 2 converter stopped. ' + (reason || result.tail.slice(-2).join(' ')).slice(-340) + ' Log: ' + log);
    }
  } finally { await fs.unlink(file).catch(() => {}); }
}

async function installL4d2({ input, release, releases, adb, workspaceRoot, onLog, prepare = prepareL4d2Kit, launch = runConverter }) {
  if (!release || release.stale || ['tag','downloadUrl','assetName'].some(key => release[key] !== kit[key])
    || release.digest && release.digest !== kit.digest) throw new Error('Could not verify the Left 4 Dead 2 converter release. Check for VR4ALL updates.');
  const { gamePackage, serial } = await validateL4d2Input(input);
  const shell = (...args) => adb.run(['-s', serial, 'shell', ...args]);
  if (!questModel(await shell('getprop', 'ro.product.model'))) throw new Error('Select a connected Quest headset.');
  if (await shell('pidof', pkg).catch(() => '')) throw new Error('Close Left 4 Dead 2 on the headset first.');
  const space = await readDeviceStorage(adb, serial);
  if (space && space.freeBytes < 15 * 1024 ** 3 && !await hasL4d2Data(adb, serial)) throw new Error('Allow 15 GB free on the Quest for Left 4 Dead 2.');
  await fs.mkdir(workspaceRoot, { recursive: true });
  onLog('Downloading and verifying the official Left 4 Dead 2 converter v0.1…');
  const home = await prepare(await releases.downloadPackage(kit), workspaceRoot);
  await launch(home, gamePackage, serial, onLog);
  if (!/^package:/m.test(await shell('pm', 'path', pkg)) || !await hasL4d2Data(adb, serial)) {
    throw new Error('Could not verify the Left 4 Dead 2 app and game files. Reconnect the same Quest and retry to resume the transfer.');
  }
  onLog('Verified the Quest app and checked the base game, all three DLC archives and update files.');
  return { sha: kit.digest.slice(7), tag: kit.tag, packageId: pkg };
}

module.exports = { validateL4d2Input, installL4d2, hasL4d2Data, prepareL4d2Kit, runConverter };
