const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { extractZipSafely } = require('./harry-potter-runner');
const { runLogged } = require('./run-logged');

async function buildQuestGp({ files, acceptSdkLicenses, release, releases, workspaceRoot, onLog, run = runLogged }) {
  const version = /^v(\d+(?:\.\d+)+)$/.exec(release?.tag || '')?.[1];
  const name = `OpenGP-Quest-${version}-compilador.zip`;
  if (!version || release.stale || release.assetName !== name || !/^sha256:[a-f0-9]{64}$/i.test(release.digest || '')
      || release.downloadUrl !== `https://github.com/Trastorillo/QuestGP/releases/download/${release.tag}/${name}`) {
    throw new Error('The latest official OpenGP Quest compiler ZIP could not be verified.');
  }
  const discs = [files?.gp1, files?.gp2].filter(Boolean);
  if (!discs.length) throw new Error('Add the owned USA disc for at least one Mario Kart Arcade GP game.');
  const home = [workspaceRoot, os.tmpdir()].find((directory) => directory && path.join(directory, 'gp-XXXXXX', 'src').length <= 95);
  if (!home) throw new Error('The creator’s compiler requires a short path. Choose a shorter PC build folder in VR4ALL.');
  await fs.mkdir(home, { recursive: true });
  const stage = await fs.mkdtemp(path.join(home, 'gp-'));
  const cleanup = () => fs.rm(stage, { recursive: true, force: true });
  try {
    const unpacked = path.join(stage, 'kit');
    const root = path.join(stage, 'src');
    await extractZipSafely(await releases.downloadPackage(release), unpacked, { maxBytes: 80 * 1024 ** 2 });
    await fs.cp(path.join(unpacked, `OpenGP-Quest-${version}`), root, { recursive: true, force: false, errorOnExist: true });
    const script = path.join(root, 'tools', 'build-apk', 'compilar-apk.ps1');
    if (!(await fs.stat(script)).isFile()) throw new Error('The official compiler ZIP is missing its build script.');
    const requestPath = path.join(stage, 'request.json');
    const launcher = path.join(stage, 'build.ps1');
    const output = path.join(stage, 'out');
    await fs.writeFile(requestPath, JSON.stringify({ discs, output, acceptSdkLicenses: acceptSdkLicenses === true }), { flag: 'wx' });
    await fs.writeFile(launcher, [
      '$ErrorActionPreference = "Stop"',
      '$request = Get-Content -LiteralPath (Join-Path $PSScriptRoot "request.json") -Raw -Encoding UTF8 | ConvertFrom-Json',
      '$options = @{ Iso = [string[]]$request.discs; Salida = $request.output; SinPreguntas = $true }',
      'if ($request.acceptSdkLicenses) { $options.AceptoLicenciasAndroid = $true }',
      '& (Join-Path $PSScriptRoot "src/tools/build-apk/compilar-apk.ps1") @options',
      'exit $LASTEXITCODE',
    ].join('\r\n'), { flag: 'wx' });
    onLog('Running the official OpenGP Quest compiler. The first build may download Android and compiler tools.');
    const result = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', launcher],
      { cwd: root, onLine: onLog, timeoutMs: 6 * 60 * 60 * 1000 });
    if (result.code !== 0) throw new Error(`OpenGP Quest compiler failed (exit ${result.code}): ${result.tail.slice(-6).join(' | ')}`);
    const apk = path.join(output, `OpenGP-Quest-${version}-debug.apk`);
    if (!(await fs.stat(apk).catch(() => null))?.isFile()) throw new Error('The compiler did not produce a Quest APK.');
    return { path: apk, cleanup };
  } catch (error) { await cleanup(); throw error; }
}

module.exports = { buildQuestGp };
