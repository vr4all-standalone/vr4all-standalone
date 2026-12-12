const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { verifyGameFile } = require('../src/file-verification');
const { getCatalog } = require('../src/catalog');

async function disc(root, name, code, revision = 0, wbfs = false) {
  const local = path.join(root, name);
  const bytes = Buffer.alloc(wbfs ? 520 : 64);
  if (wbfs) bytes.write('WBFS', 0);
  bytes.write(code, wbfs ? 512 : 0);
  bytes[wbfs ? 519 : 7] = revision;
  if (!wbfs) bytes.writeUInt32BE(0xc2339f3d, 0x1c);
  await fs.writeFile(local, bytes);
  return local;
}

test('Melee disc validation rejects revision 0 and accepts NTSC-U 1.02', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-disc-'));
  const game = getCatalog().find((entry) => entry.id === 'xelee');
  try {
    await assert.rejects(verifyGameFile(game, game.data[0], await disc(root, 'old.iso', 'GALE01', 0)), /1\.02|revision 2/i);
    assert.match((await verifyGameFile(game, game.data[0], await disc(root, 'new.iso', 'GALE01', 2))).message, /Melee/i);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('Twilight Princess rejects a different game despite generic game.iso filename', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-disc-'));
  const game = getCatalog().find((entry) => entry.id === 'twilight-vr');
  try {
    await assert.rejects(verifyGameFile(game, game.data[0], await disc(root, 'game.iso', 'GALE01')), /Twilight Princess/i);
    assert.match((await verifyGameFile(game, game.data[0], await disc(root, 'game.iso', 'GZ2E01'))).message, /Twilight Princess/i);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('WiiCompiled rejects a USA WBFS and accepts a PAL RMCP01 WBFS', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-disc-'));
  const game = getCatalog().find((entry) => entry.id === 'wii-compiled');
  try {
    await assert.rejects(verifyGameFile(game, game.data[0], await disc(root, 'RMCE01.wbfs', 'RMCE01', 0, true)), /PAL|RMCP01/i);
    assert.match((await verifyGameFile(game, game.data[0], await disc(root, 'RMCP01.wbfs', 'RMCP01', 0, true))).message, /PAL|RMCP01/i);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('WakerQuest accepts only the current PAL Rev 0 disc', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-disc-'));
  const game = getCatalog().find((entry) => entry.id === 'wakerquest');
  try {
    await assert.rejects(verifyGameFile(game, game.data[0], await disc(root, 'wind.iso', 'GZLE01')), /PAL|GZLP01/i);
    await assert.rejects(verifyGameFile(game, game.data[0], await disc(root, 'wind.iso', 'GZLP01', 1)), /Rev 0/i);
    assert.match((await verifyGameFile(game, game.data[0], await disc(root, 'wind.iso', 'GZLP01'))).message, /Wind Waker/i);
    assert.match((await verifyGameFile(game, game.data[0], await disc(root, 'wind.nkit.iso', 'GZLP01'))).message, /Wind Waker/i);
    const compressed = path.join(root, 'wind.ciso');
    const ciso = Buffer.alloc(0x8000 + 64);
    ciso.write('CISO');
    ciso.writeUInt32LE(0x200000, 4);
    ciso[8] = 1;
    ciso.write('GZLP01', 0x8000);
    ciso.writeUInt32BE(0xc2339f3d, 0x801c);
    await fs.writeFile(compressed, ciso);
    assert.match((await verifyGameFile(game, game.data[0], compressed)).message, /Wind Waker/i);
    ciso.write('GZLE01', 0x8000);
    await fs.writeFile(compressed, ciso);
    await assert.rejects(verifyGameFile(game, game.data[0], compressed), /GZLP01/);
    ciso[8] = 0;
    await fs.writeFile(compressed, ciso);
    await assert.rejects(verifyGameFile(game, game.data[0], compressed), /CISO/);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('Mareshine accepts only the USA Rev 0 Sunshine boot disc', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-sunshine-disc-'));
  const game = getCatalog().find((entry) => entry.id === 'mareshinequest');
  try {
    assert.ok(game);
    await assert.rejects(verifyGameFile(game, game.data[0], await disc(root, 'PAL.iso', 'GMSP01')), /GMSE01/);
    await assert.rejects(verifyGameFile(game, game.data[0], await disc(root, 'new.iso', 'GMSE01', 1)), /Rev 0/);
    assert.match((await verifyGameFile(game, game.data[0], await disc(root, 'game.iso', 'GMSE01'))).message, /Sunshine/);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('Mario Party 4 rejects unrelated GameCube discs', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-disc-'));
  const game = getCatalog().find((entry) => entry.id === 'mario-party-4-vr');
  try {
    await assert.rejects(verifyGameFile(game, game.data[0], await disc(root, 'party.iso', 'GALE01')), /Mario Party 4/i);
    assert.match((await verifyGameFile(game, game.data[0], await disc(root, 'party.iso', 'GMPE01'))).message, /Mario Party 4/i);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('Project Honeydew accepts only the USA Rev 1 Pikmin disc in ISO or GCM form', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vr4all-disc-'));
  const game = getCatalog().find((entry) => entry.id === 'project-honeydew');
  try {
    await assert.rejects(verifyGameFile(game, game.data[0], await disc(root, 'game.iso', 'GPIE01', 0)), /Rev 1/i);
    await assert.rejects(verifyGameFile(game, game.data[0], await disc(root, 'game.iso', 'GPIP01', 1)), /USA|GPIE01/i);
    assert.match((await verifyGameFile(game, game.data[0], await disc(root, 'pikmin.gcm', 'GPIE01', 1))).message, /Pikmin/i);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
