function reading(total, used, free) {
  if (![total, used, free].every(Number.isSafeInteger) || total <= 0 || used < 0 || free < 0 || used + free > total) return null;
  return { totalBytes: total, usedBytes: used, freeBytes: free };
}

function parseDeviceStorage(output) {
  // Horizon OS can print the emulated Android/data bind mount for df -k /data.
  for (const line of String(output || '').split(/\r?\n/)) {
    const match = line.trim().match(/(?:^|\s)(\d+)\s+(\d+)\s+(\d+)\s+\d+%\s+\/(?:data|storage\/emulated(?:\/\d+(?:\/Android\/data)?)?)$/);
    if (!match) continue;
    const result = reading(...match.slice(1).map(value => Number(value) * 1024));
    if (result) return result;
  }
  return null;
}

async function readDeviceStorage(adb, serial) {
  const shell = (...args) => adb.run(['-s', serial, 'shell', ...args], undefined, { timeoutMs: 5000 });
  const storage = parseDeviceStorage(await shell('df', '-k', '/data').catch(() => ''));
  if (storage) return storage;
  // statfs distinguishes unused blocks from those actually available to apps.
  const output = await shell('stat', '-f', '-c', '%S:%b:%f:%a', '/data').catch(() => '');
  if (!/^\d+:\d+:\d+:\d+$/.test(output.trim())) return null;
  const [block, total, unused, available] = output.trim().split(':').map(Number);
  return reading(block * total, block * (total - unused), block * available);
}

module.exports = { parseDeviceStorage, readDeviceStorage };
