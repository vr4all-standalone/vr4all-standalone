// Android sometimes defers creating an app's storage until its first launch.
async function ensureQuestAppFolder(adb, serial, log, title, packageName, activity) {
  const root = '/sdcard/Android/data/' + packageName + '/files';
  const shell = (...args) => adb.run(['-s', serial, 'shell', ...args]);
  const ready = async () => (await shell('test -d ' + root + ' && echo ready || echo waiting')).trim() === 'ready';
  if (await ready()) return;
  log('Starting ' + title + ' to initialize storage. Keep the Quest awake.');
  await shell('am', 'start', '-W', '-n', packageName + '/' + activity);
  for (let i = 0; i < 30; ++i) {
    if (await ready()) {
      await shell('am', 'force-stop', packageName);
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error('Open ' + title + ' on the Quest once, then retry the transfer.');
}

module.exports = { ensureQuestAppFolder };
