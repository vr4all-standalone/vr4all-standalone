const fs = require('node:fs/promises');
const path = require('node:path');
const { promisify } = require('node:util');
const execFile = promisify(require('node:child_process').execFile);
const { downloadPinned } = require('./pinned-download');
const { sevenZipPath, runSevenZip } = require('./archive-conversion');

const build = 'ffmpeg-9.1-essentials_build';
const executables = ['ffmpeg.exe', 'ffprobe.exe'];

async function works(file) {
  try {
    if (!(await fs.stat(file)).isFile()) return false;
    const { stdout } = await execFile(file, ['-version'], { windowsHide: true, timeout: 10000 });
    return stdout.startsWith(path.basename(file, '.exe') + ' version ');
  } catch { return false; }
}

async function unpackTools(zip, dir) {
  await runSevenZip(await sevenZipPath(), ['e', '-y', '-p-', '-o' + dir, zip,
    ...executables.map(name => build + '/bin/' + name)]);
}

// The manager can invoke ffprobe before its tool downloader runs. Pass explicit
// paths and cover subprocesses that still look up a bare executable name.
async function prepareMediaTools({ root, staging, onLog, searchPath = process.env.PATH || '',
  check = works, download = downloadPinned, unpack = unpackTools }) {
  const dirs = searchPath.split(path.delimiter).map(s => s.trim().replace(/^"|"$/g, '')).filter(path.isAbsolute);
  async function pair(dir) {
    const Ffmpeg = path.join(dir, executables[0]);
    const Ffprobe = path.join(dir, executables[1]);
    return await check(Ffmpeg) && await check(Ffprobe) ? { Ffmpeg, Ffprobe } : null;
  }
  for (const dir of new Set(dirs)) {
    const tools = await pair(dir);
    if (tools) {
      onLog('Found working FFmpeg and ffprobe.');
      return tools;
    }
  }
  const zip = await download({ name: 'FFmpeg and ffprobe for GTA III', log: onLog,
    url: 'https://github.com/GyanD/codexffmpeg/releases/download/9.1/ffmpeg-9.1-essentials_build.zip',
    sha256: 'b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd',
    maxBytes: 125000000, destination: path.join(root, build + '.zip') });
  const dir = path.join(staging, 'media');
  await fs.mkdir(dir);
  await unpack(zip, dir);
  const tools = await pair(dir);
  if (!tools) throw new Error('GTA III requires both FFmpeg and ffprobe. The downloaded tools could not run. Check whether Windows blocked them and retry.');
  onLog('Verified FFmpeg and ffprobe for this build.');
  return tools;
}

function managerEnvironment(env, settingsDir, tools) {
  const result = { ...env, LCVR_SETTINGS_DIR: settingsDir };
  if (tools) {
    const key = Object.keys(result).find(k => k.toLowerCase() === 'path') || 'PATH';
    result[key] = [path.dirname(tools.Ffprobe), result[key]].filter(Boolean).join(path.delimiter);
  }
  return result;
}

module.exports = { prepareMediaTools, managerEnvironment };
