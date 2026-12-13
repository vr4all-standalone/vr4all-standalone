const fs = require('node:fs/promises');
const path = require('node:path');
const { verifyPushedFile } = require('./transfer-verification');

const packageId = 'org.openac.app';
const assetRoot = `/sdcard/Android/data/${packageId}/files/assettocorsa`;
const libraryRoot = '/sdcard/Documents/open-ac';

async function openAcTransfers(gameRoot) {
  const transfers = [];
  const add = async (relative, destination, required = true) => {
    const source = path.join(gameRoot, ...relative.split('/'));
    const entry = await fs.lstat(source).catch(() => null);
    if (entry?.isFile() && entry.size) transfers.push({ source, destination, directory: false });
    else if (entry?.isDirectory() && (await fs.readdir(source)).length) transfers.push({ source, destination, directory: true });
    else if (required) throw new Error(`The Assetto Corsa folder needs ${relative}.`);
  };
  for (const file of ['system/data/surfaces.ini', 'cfg/audio.ini', 'content/sfx/common.bank', 'content/sfx/GUIDs.txt', 'content/fonts', 'content/weather']) {
    await add(file, `${assetRoot}/${file}`);
  }
  for (const [category, name] of [['cars', 'abarth500'], ['tracks', 'magione']]) {
    await add(`content/${category}/${name}`, `${libraryRoot}/${category}/${name}`);
  }
  const clouds = await fs.readdir(path.join(gameRoot, 'content', 'texture', 'clouds')).catch(() => []);
  for (const file of clouds.filter((name) => /^cloud[A-Za-z0-9_-]*C\.dds$/i.test(name))) {
    await add(`content/texture/clouds/${file}`, `${assetRoot}/content/texture/clouds/${file}`, false);
  }
  for (const model of ['driver', 'driver_no_HANS', 'driver_60', 'driver_70', 'driver_80']) {
    for (const file of [`${model}.kn5`, `${model}_B.kn5`]) await add(`content/driver/${file}`, `${assetRoot}/content/driver/${file}`, false);
  }
  return transfers;
}

async function transferOpenAcData(adb, serial, transfers, log) {
  const prefix = ['-s', serial];
  await adb.run([...prefix, 'shell', 'am', 'start', '-W', '-n', `${packageId}/.LauncherActivity`]);
  const folders = [...new Set(transfers.map(({ destination }) => path.posix.dirname(destination)))];
  await adb.run([...prefix, 'shell', 'mkdir', '-p', ...folders]);
  for (const { source, destination, directory } of transfers) {
    log(`Copying ${path.basename(source)}...`);
    await adb.run([...prefix, 'push', source, directory ? `${path.posix.dirname(destination)}/` : destination]);
    if (!directory) await verifyPushedFile(adb, serial, source, destination);
  }
  await adb.run([...prefix, 'shell', 'touch', `${libraryRoot}/.nomedia`]);
}

module.exports = { openAcTransfers, transferOpenAcData, assetRoot, libraryRoot };
