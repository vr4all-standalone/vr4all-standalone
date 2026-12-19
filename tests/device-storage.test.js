const test = require('node:test');
const assert = require('node:assert/strict');
const { parseDeviceStorage } = require('../src/device-storage');

test('reads Quest internal storage from Android df output', () => {
  const output = 'Filesystem     1K-blocks     Used Available Use% Mounted on\n/dev/block/dm-8  112345678 50345678  62000000  45% /data';
  assert.deepEqual(parseDeviceStorage(output), {
    totalBytes: 112345678 * 1024,
    usedBytes: 50345678 * 1024,
    freeBytes: 62000000 * 1024,
  });
});

test('Quest 3 reports the data volume using its emulated Android/data mount', () => {
  const row = '/dev/block/dm-62 107584204 73341736 34095012 69% /storage/emulated/0/Android/data';
  assert.deepEqual(parseDeviceStorage('Filesystem 1K-blocks Used Available Use% Mounted on\r\n' + row), {
    totalBytes: 107584204 * 1024, usedBytes: 73341736 * 1024, freeBytes: 34095012 * 1024,
  });
  assert.equal(parseDeviceStorage(row.replace('/storage/emulated/0/Android/data', '/system')), null);
});

test('rejects incomplete storage readings instead of showing misleading figures', () => {
  assert.equal(parseDeviceStorage('Filesystem 1K-blocks Used Available Use% Mounted on\n'), null);
  assert.equal(parseDeviceStorage('/dev/block/dm-8 10 20 1 90% /data'), null);
});
