const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { findOnPath } = require('./find-tool');
const { runLogged } = require('./run-logged');
const { findSharedJavaHome } = require('./shared-build-tools');
const { withShortBuildPath } = require('./build-path');

const repo = 'https://github.com/rhythmerc/open-ac.git';
const revision = '42e12218028aab6d4cb11d8232b7987782c456ac';

async function fixWindowsClangDriver(source) {
  const file = path.join(source, 'CMakeLists.txt');
  const original = await fs.readFile(file, 'utf8');
  const target = '  add_library(main SHARED ${OPENAC_APP_SOURCES})';
  const option = '  target_link_options(main PRIVATE --driver-mode=g++)';
  if (original.includes(option)) return;
  if (!original.includes(target)) throw new Error('The Open AC Android target changed. The Windows build needs an updated integration.');
  // CMake can use clang++.exe's DOS alias on Windows. Its alias does not select the C++ runtime.
  const newline = original.includes('\r\n') ? '\r\n' : '\n';
  await fs.writeFile(file, original.replace(target, () => target + newline + option));
}

async function existing(candidates, predicate) {
  for (const candidate of candidates.filter(Boolean)) {
    if (await predicate(candidate)) return candidate;
  }
  return null;
}

async function regularFile(file) {
  const stat = await fs.stat(file).catch(() => null);
  return Boolean(stat?.isFile() && stat.size > 0);
}

async function openAcBuildTools({ platform, workspaceRoot, sharedBuildRoots = [], env = process.env }) {
  const windows = platform === 'win32';
  const executable = (name) => windows ? name + '.exe' : name;
  const home = os.homedir();
  const programGit = env.ProgramFiles && path.join(env.ProgramFiles, 'Git');
  const git = await existing([findOnPath([executable('git')], env), windows && programGit && path.join(programGit, 'cmd', 'git.exe')], regularFile);
  if (!git) throw new Error('The Open AC build needs Git. Install Git and reopen VR4ALL.');
  const shell = windows
    ? await existing([path.join(path.dirname(git), '..', 'bin', 'bash.exe'), programGit && path.join(programGit, 'bin', 'bash.exe')], regularFile)
    : findOnPath(['sh'], env);
  if (!shell) throw new Error('The Open AC build needs the shell bundled with Git for Windows.');
  const sharedTools = [...sharedBuildRoots, workspaceRoot].map((root) => path.join(root, 'shared'));
  const defaultSdk = windows ? env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Android', 'Sdk')
    : platform === 'darwin' ? path.join(home, 'Library', 'Android', 'sdk') : path.join(home, 'Android', 'Sdk');
  const sdk = await existing([env.ANDROID_HOME, env.ANDROID_SDK_ROOT, ...sharedTools.map((root) => path.join(root, '.android-sdk')), defaultSdk],
    async (root) => (await fs.stat(root).catch(() => null))?.isDirectory());
  if (!sdk) throw new Error('Android SDK tools are missing. Set them up in VR4ALL for an Android build or install the Android SDK and set ANDROID_HOME.');
  const java = findOnPath([executable('java')], env);
  const systemJava = java && path.dirname(path.dirname(await fs.realpath(java).catch(() => java)));
  const sharedJava = await Promise.all(sharedTools.map((root) => findSharedJavaHome(root, { platform })));
  const studioJava = windows ? env.ProgramFiles && path.join(env.ProgramFiles, 'Android', 'Android Studio', 'jbr')
    : platform === 'darwin' ? '/Applications/Android Studio.app/Contents/jbr/Contents/Home' : null;
  const javaHome = await existing([env.JAVA_HOME, ...sharedJava, studioJava, systemJava],
    async (root) => await regularFile(path.join(root, 'bin', executable('java'))) && await regularFile(path.join(root, 'bin', executable('javac'))));
  if (!javaHome) throw new Error('The Open AC build needs JDK 17 or 21. Set JAVA_HOME to a JDK, or use VR4ALL’s existing Android build tools.');
  return { git, shell, sdk, javaHome, java: path.join(javaHome, 'bin', executable('java')) };
}

async function buildOpenAcApk({ workspaceRoot, sharedBuildRoots, platform = process.platform, onLog = () => {},
  run = runLogged, resolveTools = openAcBuildTools, shorten = withShortBuildPath }) {
  const tools = await resolveTools({ platform, workspaceRoot, sharedBuildRoots });
  const work = path.join(workspaceRoot, 'open-ac');
  await fs.mkdir(work, { recursive: true });
  return shorten(work, async (root) => {
    const source = path.join(root, 'source');
    const android = path.join(source, 'android');
    const env = {
      ...process.env, GIT_TERMINAL_PROMPT: '0', JAVA_HOME: tools.javaHome, ANDROID_HOME: tools.sdk, ANDROID_SDK_ROOT: tools.sdk,
      GRADLE_USER_HOME: path.join(root, 'gradle'), PATH: path.dirname(tools.git) + path.delimiter + (process.env.PATH || ''),
    };
    const checked = async (command, args, cwd, label, timeoutMs, captureStdout = false) => {
      const result = await run(command, args, { cwd, env, onLine: onLog, timeoutMs, captureStdout });
      if (result.code !== 0) throw new Error(label + ' failed: ' + (result.tail || []).slice(-8).join(' | ').slice(-1300));
      return result.stdout?.trim();
    };
    const git = (args, cwd, label, capture) => checked(tools.git, ['-c', 'core.longpaths=true', ...args], cwd, label, 20 * 60 * 1000, capture);
    await fs.mkdir(source, { recursive: true });
    if (!(await fs.lstat(path.join(source, '.git')).catch(() => null))?.isDirectory()) {
      if ((await fs.readdir(source)).length) throw new Error('The Open AC source folder already contains unrelated files. Choose another PC build folder.');
      await git(['init', '-q'], source, 'Open AC source setup');
    }
    const current = await git(['rev-parse', '--quiet', '--verify', 'HEAD'], source, 'Checking the Open AC source revision', true).catch(() => '');
    if (current !== revision) {
      onLog('Downloading the pinned Open AC source from the creator’s repository...');
      await git(['fetch', '--depth=1', repo, revision], source, 'Downloading Open AC');
      await git(['checkout', '--detach', revision], source, 'Selecting the Open AC revision');
    }
    await git(['submodule', 'update', '--init', '--depth', '1', '--recursive'], source, 'Preparing the creator’s engine');
    if (platform === 'win32') await fixWindowsClangDriver(source);
    onLog('Preparing the creator’s Quest-specific SDL patches...');
    await checked(tools.shell, ['android/fetch-sdl.sh'], source, 'Preparing Open AC SDL', 20 * 60 * 1000);
    onLog('Building Open AC’s Quest APK. Gradle can download the matching Android tools on the first build.');
    const wrapper = path.join(android, 'gradle', 'wrapper', 'gradle-wrapper.jar');
    await checked(tools.java, ['-classpath', wrapper, 'org.gradle.wrapper.GradleWrapperMain', '--no-daemon', '--console=plain', 'assembleDebug'], android, 'Building Open AC', 2 * 60 * 60 * 1000);
    const apk = path.join(android, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
    if (!await regularFile(apk)) throw new Error('Open AC did not produce the Quest APK.');
    // The Windows short-drive alias is disconnected when the build exits.
    return { path: path.join(work, path.relative(root, apk)), sha: revision };
  }, onLog, { platform });
}

module.exports = { buildOpenAcApk, openAcBuildTools, fixWindowsClangDriver };
