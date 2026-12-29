const fs = require('node:fs/promises');
const { createHash, randomUUID } = require('node:crypto');

const repo = 'bearstonem/openmohaa-vr';
const root = '/sdcard/Android/data/org.openmoh.openmohaa/files/main';
const known = [
  { tag: 'vr-quest3-0.2.0', apk: 'd43d0dccebe45fb27cd34cc51f5848c49b77542d79e092478fa6932c33285d5d',
    digest: 'sha256:942fe03e5354fc5f48ea957aeb0c2dc31c6fd79eb27506454743db0006e93471', size: 20731 },
  { tag: 'vr-quest3-0.1.0', apk: 'bbef2eb2a27d8f7dd0feabc2c80c8a276284c6bb669c07d2743121cf2d297d82',
    digest: 'sha256:ac756001435353f8ebe0fa758d7cf30a9f40ddb9ef336d2d1d51f8bec63d9a1b', size: 7003 },
];

async function configHash(file) {
  const stat = await fs.lstat(file);
  if (!stat.isFile() || !stat.size || stat.size > 1024 * 1024) throw new Error('Invalid OpenMoHAA configuration file.');
  return createHash('sha256').update(await fs.readFile(file)).digest('hex');
}

async function prepareMohaaConfig({ apkPath, releases, tag, localConfig, log }) {
  if (!tag && localConfig) return { file: localConfig, hash: await configHash(localConfig) };
  const apk = createHash('sha256');
  for await (const chunk of require('node:fs').createReadStream(apkPath)) apk.update(chunk);
  const hash = apk.digest('hex');
  const pinned = known.find(row => tag ? row.tag === tag : row.apk === hash);
  if (pinned && pinned.apk !== hash) throw new Error('OpenMoHAA APK differs from the official release. Check for an update and retry.');
  tag ||= pinned?.tag;
  if (!/^vr-quest3-[0-9.]+$/.test(tag || '')) throw new Error('Add the matching autoexec.cfg for your local OpenMoHAA APK or choose GitHub.');
  const downloadUrl = 'https://github.com/' + repo + '/releases/download/' + tag + '/autoexec.cfg';
  const cfg = pinned ? { ...pinned, downloadUrl, assetName: 'autoexec.cfg' }
    : await releases.latest({ repo, assetPattern: '^autoexec\\.cfg$', releasePattern: ' ' + tag.replaceAll('.', '\\.') + '$' });
  if (!cfg || cfg.stale || cfg.tag !== tag || cfg.downloadUrl !== downloadUrl || !/^sha256:[0-9a-f]{64}$/.test(cfg.digest || '')
      || !Number.isSafeInteger(cfg.size) || cfg.size < 1 || cfg.size > 1024 * 1024) {
    throw new Error('Could not verify the matching autoexec.cfg for OpenMoHAA ' + tag + '.');
  }
  log('Checking the creator’s autoexec.cfg for ' + tag + '…');
  const file = await releases.downloadPackage(cfg);
  if ('sha256:' + await configHash(file) !== cfg.digest) throw new Error('OpenMoHAA configuration checksum mismatch.');
  return { file, hash: cfg.digest.slice(7) };
}

async function installMohaaConfig(adb, serial, { file, hash }, log) {
  const target = root + '/autoexec.cfg';
  const temp = target + '.' + randomUUID() + '.part';
  const shell = (...args) => adb.run(['-s', serial, 'shell', ...args]);
  await shell('am', 'force-stop', 'org.openmoh.openmohaa');
  await shell('mkdir', '-p', root);
  const current = (await shell('if [ -f ' + target + ' ]; then sha256sum ' + target + '; else echo missing; fi')).trim().split(/\s/)[0];
  if (current === hash) return log('Matching OpenMoHAA configuration already installed.');
  if (current !== 'missing' && !/^[0-9a-f]{64}$/.test(current)) throw new Error('Could not inspect the existing OpenMoHAA configuration. It was left intact.');
  try {
    await adb.run(['-s', serial, 'push', file, temp]);
    if ((await shell('sha256sum', temp)).trim().split(/\s/)[0] !== hash) throw new Error('OpenMoHAA configuration transfer failed verification.');
    if (current !== 'missing') {
      const backup = target + '.vr4all-' + randomUUID() + '.bak';
      await shell('cp', target, backup);
      if ((await shell('sha256sum', backup)).trim().split(/\s/)[0] !== current) throw new Error('Could not back up autoexec.cfg. Original preserved.');
      log('Previous settings saved to ' + backup);
    }
    await shell('mv', temp, target);
    log('Verified and installed OpenMoHAA autoexec.cfg.');
  } catch (error) {
    await shell('rm', '-f', temp).catch(() => {});
    throw error;
  }
}

module.exports = { prepareMohaaConfig, installMohaaConfig };
