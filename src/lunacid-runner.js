const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { setTimeout: delay } = require('node:timers/promises');
const { extractPlayerZip, findRecipeFile, removeWork } = require('./official-player-runner');

const revision = 'c334654cf49c81d30ab0b1217ecb7d52ab0f7d47';
const lunacidSource = {
  assetName: 'lunacid-' + revision + '.zip',
  downloadUrl: 'https://github.com/felipevc13/lunacid-vr/archive/' + revision + '.zip',
  size: 444415,
  digest: 'sha256:c143d67a76f3d8f46fb49cd8971d6cd4fd5b79d6d3d7350010a2ac83bab330ca',
};

// Keep Steam and Unity prompts entirely in the creator's terminal. Never pipe them to job history.
async function launchBuilder(root, platform, serial, run = promisify(execFile)) {
  if (!/^[A-Za-z0-9_.:-]+$/.test(serial)) throw new Error('Invalid Quest serial');
  if (platform === 'win32') {
    const shell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const command = [
      "$ErrorActionPreference = 'Stop'",
      "$p = Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -WorkingDirectory $PWD.Path -PassThru -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', '.\\vr4all.ps1')",
      '$p.WaitForExit()', 'exit $p.ExitCode',
    ].join('\n');
    await fs.writeFile(path.join(root, 'vr4all.ps1'), [
      "$ErrorActionPreference = 'Stop'",
      '$global:LASTEXITCODE = 1',
      'try { & .\\setup.ps1; if ($LASTEXITCODE -eq 0) { exit 0 } } catch { Write-Host $_ }',
      "Read-Host 'Lunacid build stopped. Press Enter to return to VR4ALL'", 'exit 1',
    ].join('\r\n'), { flag: 'wx' });
    await run(shell, ['-NoProfile', '-NonInteractive', '-Command', command],
      { windowsHide: true, cwd: root, env: { ...process.env, ANDROID_SERIAL: serial } });
    return;
  }
  if (platform !== 'darwin') throw new Error('Use a local Lunacid APK and OBB on this platform.');
  const script = path.join(root, 'vr4all.command');
  await fs.writeFile(script, [
    '#!/bin/bash', 'cd "$(dirname "$0")" || exit 1', "export ANDROID_SERIAL='" + serial + "'",
    'trap \'echo "$?" > .vr4all-result\' EXIT', 'trap "exit 1" HUP INT TERM',
    '/bin/bash ./setup.sh', 'exit $?',
  ].join('\n'), { flag: 'wx', mode: 0o700 });
  await run('/usr/bin/open', ['-a', 'Terminal', script]);
  // Terminal can remain open after the script exits. Wait for the actual build instead.
  const deadline = Date.now() + 12 * 60 * 60 * 1000;
  while (Date.now() < deadline) {
    const result = await fs.readFile(path.join(root, '.vr4all-result'), 'utf8').catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (result?.trim()) {
      if (result.trim() !== '0') throw new Error('Lunacid builder stopped');
      return;
    }
    await delay(1500);
  }
  throw new Error('Timed out waiting for the Lunacid builder');
}

async function runLunacid({ releases, workspaceRoot, platform, serial, onLog, launch = launchBuilder }) {
  if (!['win32', 'darwin'].includes(platform)) throw new Error('Use a local Lunacid APK and OBB on this platform.');
  onLog('Downloading and checking the official Lunacid builder…');
  const zip = await releases.downloadPackage(lunacidSource);
  await fs.mkdir(workspaceRoot, { recursive: true });
  const work = await fs.mkdtemp(path.join(workspaceRoot, 'vr4all-player-'));
  try {
    await extractPlayerZip(zip, work);
    const root = path.dirname(await findRecipeFile(work, 'lunacid_vr.py'));
    await fs.access(path.join(root, platform === 'win32' ? 'setup.ps1' : 'setup.sh'));
    onLog('Complete Steam and Unity prompts in the builder window. Keep your Quest connected while the game builds and installs.');
    try { await launch(root, platform, serial); }
    catch { throw new Error('Lunacid build did not finish. Check the creator’s terminal for the last step and retry in VR4ALL.'); }
  } finally {
    // Only the extracted scripts are temporary. The creator stores builds, saves and keys in ~/lunacid-work.
    await removeWork(work, workspaceRoot);
  }
}

module.exports = { runLunacid, lunacidSource, launchBuilder };
