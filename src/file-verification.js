const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { readManifestPackage } = require('./apk-verification');
const { inspectRomArchive, testRomArchive, runSevenZip, sevenZipPath } = require('./archive-conversion');

const pokemonGen1Hashes = new Set([
  'ea9bcae617fdf159b045185467ae58b2e4a48b9a', // Pokémon Red US
  'd7037c83e1ae5b39bde3c30787637ba1d4c48ce2', // Pokémon Blue US
]);

const n64Games = {
  'sm64-vr': { name: 'Super Mario 64', codes: ['NSME'] },
  'oot-vr': { name: 'Ocarina of Time', codes: ['CZLE', 'CZLP', 'CZLJ'] },
  'mm-vr': { name: 'Majora’s Mask', codes: ['NZSE', 'NZSP', 'NZSJ'] },
  'goldeneye-vr': { name: 'GoldenEye 007', codes: ['NGEE', 'NGEP', 'NGEJ'] },
  'perfect-dark-vr': { name: 'Perfect Dark', codes: ['NPDE', 'NPDP', 'NPDJ'] },
  'xrkart-64': { name: 'Mario Kart 64', codes: ['NKTE', 'NKTP', 'NKTJ'] },
  'mega-man-64-vr': { name: 'Mega Man 64', codes: ['NM6E'] },
};

function normalizeN64(bytes) {
  const magic = bytes.readUInt32BE(0);
  if (magic === 0x80371240) return bytes;
  const result = Buffer.from(bytes);
  if (magic === 0x37804012) {
    for (let i = 0; i + 1 < result.length; i += 2) [result[i], result[i + 1]] = [result[i + 1], result[i]];
  } else if (magic === 0x40123780) {
    for (let i = 0; i + 3 < result.length; i += 4) {
      [result[i], result[i + 1], result[i + 2], result[i + 3]] = [result[i + 3], result[i + 2], result[i + 1], result[i]];
    }
  } else throw new Error('File is not a Nintendo 64 ROM');
  return result;
}

async function verifyZipStructure(file) {
  const handle = await fs.open(file, 'r');
  try {
    const { size } = await handle.stat();
    if (size < 52) throw new Error('ZIP archive is incomplete');
    const tail = Buffer.alloc(Math.min(size, 65557));
    await handle.read(tail, 0, tail.length, size - tail.length);
    let end = -1;
    for (let i = tail.length - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === 0x06054b50 && i + 22 + tail.readUInt16LE(i + 20) === tail.length) { end = i; break; }
    }
    if (end < 0 || tail.readUInt16LE(end + 10) < 1) throw new Error('ZIP archive has no readable directory');
    const directorySize = tail.readUInt32LE(end + 12);
    const directoryOffset = tail.readUInt32LE(end + 16);
    if (directoryOffset + directorySize > size || directorySize < 46) throw new Error('ZIP archive directory is invalid');
    const signature = Buffer.alloc(4);
    await handle.read(signature, 0, 4, directoryOffset);
    if (signature.readUInt32LE(0) !== 0x02014b50) throw new Error('ZIP archive directory is invalid');
  } finally { await handle.close(); }
}

async function verifyArcadeRomSet(item, file) {
  const requirement = item.romRequirement;
  const entries = await inspectRomArchive(file);
  for (const [index, chip] of requirement.chips.entries()) {
    const candidates = entries.filter((entry) => !chip.name || path.posix.basename(entry.name).toLowerCase() === chip.name.toLowerCase());
    const match = candidates.find((entry) => entry.size === chip.size &&
      (entry.crc === chip.crc || (chip.legacyCrc && entry.crc === chip.legacyCrc)));
    if (!match) {
      const detail = chip.name || `ROM chip ${index + 1}`;
      throw new Error(`${requirement.set} ${requirement.revision} requires ${detail} (size ${chip.size}, CRC ${chip.crc}); the selected archive has a different or missing revision`);
    }
  }
  await testRomArchive(file);
  return requirement.partial
    ? { level: 'rom-partial', message: `${requirement.set} ${requirement.revision}: ${requirement.chips.length} required ROM chip${requirement.chips.length === 1 ? '' : 's'} and ZIP payloads verified; other game files, firmware or disc are checked by the port` }
    : { level: 'rom-set', message: `${requirement.set} ${requirement.revision}: ${requirement.chips.length} required ROM chips and ZIP payloads verified` };
}

// Match RacerQuest v1.0.0's ZipImporter. The executable is a data source, never run.
async function verifyRacerQuest(file, item) {
  const entries = await inspectRomArchive(file, item.maxArchiveEntries);
  const files = new Map(entries.map(entry => [entry.name.toLowerCase(), entry]));
  const executables = entries.filter(e => path.posix.basename(e.name).toLowerCase() === 'swep1rcr.exe');
  if (executables.length !== 1) throw new Error('Choose one installed GOG Racer folder containing SWEP1RCR.EXE beside data.');
  const [exe] = executables;
  const prefix = exe.name.slice(0, -'swep1rcr.exe'.length).toLowerCase();
  let total = 0;
  for (const [name, entry] of files) {
    total += entry.size;
    if (entry.size > 256 * 1024 ** 2 || total > 3 * 1024 ** 3) throw new Error('RacerQuest allows 256 MiB per file and 3 GiB total. Choose only the installed GOG game folder.');
    const dataIndex = ('/' + name).indexOf('/data/');
    if (dataIndex >= 0 && name.slice(0, dataIndex) !== prefix) throw new Error('RacerQuest needs a single data folder beside SWEP1RCR.EXE.');
  }
  const required = ['data/sounds.map', ...['model', 'texture', 'spline', 'sprite'].map(type => 'data/lev01/out_' + type + 'block.bin')];
  for (const name of required) {
    if (!(files.get(prefix + name)?.size >= 16)) throw new Error('Missing or incomplete RacerQuest file: ' + name + '. Choose the complete installed GOG folder.');
  }
  const { stdout } = await runSevenZip(await sevenZipPath(), ['x', '-so', '-spd', '-p-', file, exe.name], {
    encoding: 'buffer', maxBuffer: 256 * 1024 ** 2,
  });
  if (crypto.createHash('md5').update(stdout).digest('hex') !== item.gogExeMd5) {
    throw new Error('SWEP1RCR.EXE does not match RacerQuest’s required GOG edition. Choose the unmodified installed GOG PC game.');
  }
  await testRomArchive(file);
  return { level: 'title', message: 'RacerQuest GOG executable, required data files and ZIP integrity checked' };
}

async function verifyGameFile(game, item, file) {
  if (item.kind !== 'file') throw new Error('Choose a regular game file');
  const extension = path.extname(file).toLowerCase();
  if (!item.extensions?.map((value) => value.toLowerCase()).includes(extension)) throw new Error(`${item.label} must be ${item.extensions.join(', ')}`);
  if (item.sha256) {
    if (!/^[a-f0-9]{64}$/i.test(item.sha256)) throw new Error('Invalid expected file SHA-256');
    if (item.bytes && (await fs.stat(file)).size !== item.bytes) throw new Error(item.label + ' must be ' + item.bytes + ' bytes. ' + (item.note || ''));
    const hash = crypto.createHash('sha256');
    for await (const chunk of require('node:fs').createReadStream(file)) hash.update(chunk);
    if (hash.digest('hex') !== item.sha256.toLowerCase()) throw new Error(item.label + ' SHA-256 mismatch. ' + (item.note || ''));
    return { level: 'hash', message: item.label + ' matches the creator’s SHA-256' };
  }
  if (item.sha1) {
    if (!/^[a-f0-9]{40}$/i.test(item.sha1)) throw new Error('Invalid expected ROM SHA-1');
    const size = (await fs.stat(file)).size;
    const start = item.copierHeaderBytes && size === item.bytes + item.copierHeaderBytes ? item.copierHeaderBytes : 0;
    if (item.bytes && size - start !== item.bytes) throw new Error(item.label + ' must be ' + item.bytes + ' bytes' + (item.copierHeaderBytes ? ' before adding the optional copier header' : ''));
    const hash = crypto.createHash('sha1');
    for await (const chunk of require('node:fs').createReadStream(file, { start })) hash.update(chunk);
    if (hash.digest('hex') !== item.sha1.toLowerCase()) throw new Error(`${item.label} SHA-1 does not match the creator’s required ROM revision`);
    return { level: 'hash', message: `${item.label} SHA-1 matches the creator’s required ROM revision` };
  }
  const handle = await fs.open(file, 'r');
  let bytes;
  try {
    const buffer = Buffer.alloc(['wii-compiled', 'umbrella-chronicles-vr'].includes(game.id) && extension === '.wbfs' ? 520 : item.romRequirement?.discSha1 ? 124 : 64);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    bytes = buffer.subarray(0, bytesRead);
    if (game.id === 'nfs5-vr') {
      const signature = Buffer.alloc(5);
      for (const [sector, offset] of [[2048, 0], [2352, 16], [2352, 24]]) {
        const read = await handle.read(signature, 0, 5, sector * 16 + offset + 1);
        if (read.bytesRead === 5 && signature.toString('ascii') === 'CD001')
          return { level: 'format', message: 'PC CD image format verified. The NFS5 launcher checks the game during import.' };
      }
      throw new Error('Choose a single-track Porsche Unleashed PC CD image (2048-byte ISO or 2352-byte BIN).');
    }
    if (game.id === 'lmquest' && extension === '.rvz') {
      if (bytes.toString('latin1', 0, 4) !== 'RVZ\x01') throw new Error('Invalid RVZ disc image.');
      // RVZ places the uncompressed disc header 16 bytes into the second header.
      const { bytesRead: discBytes } = await handle.read(buffer, 0, 32, 0x48 + 0x10);
      bytes = buffer.subarray(0, discBytes);
    } else if (['wakerquest', 'lmquest'].includes(game.id) && (extension === '.ciso' || bytes.toString('ascii', 0, 4) === 'CISO')) {
      if (bytes.length < 9 || bytes.toString('ascii', 0, 4) !== 'CISO' || bytes.readUInt32LE(4) < 32 || bytes[8] !== 1) throw new Error('Invalid GameCube CISO disc header');
      const { bytesRead: discBytes } = await handle.read(buffer, 0, 32, 0x8000);
      if (discBytes !== 32 || buffer.readUInt32BE(0x1c) !== 0xc2339f3d) throw new Error('Invalid GameCube header in CISO disc');
      bytes = buffer.subarray(0, discBytes);
    }
  } finally { await handle.close(); }
  if (item.ndsCode) {
    if (extension !== '.nds' || bytes.length < 64 || bytes.toString('ascii', 12, 16) !== item.ndsCode) {
      throw new Error(`${item.label} requires Nintendo DS game code ${item.ndsCode}`);
    }
    return { level: 'title', message: `Nintendo DS game code ${item.ndsCode} matches. The port checks the complete ROM on launch.` };
  }
  if (game.id === 'umbrella-chronicles-vr' && item.id === 'key') {
    if ((await fs.stat(file)).size !== 16) throw new Error('Wii common-key.bin must be exactly 16 bytes');
    return { level: 'size', message: 'Wii common-key.bin has the required 16-byte length; key validity is checked by the port on launch' };
  }
  if (game.id === 'bully-vr' && item.id === 'disc') {
    if (bytes.toString('ascii', 0, 6) !== 'RB7E54' || bytes.length < 28 || bytes.readUInt32BE(24) !== 0x5d1c9ea3) {
      throw new Error('Bully VR requires the USA Scholarship Edition Wii ISO (RB7E54).');
    }
    return { level: 'title', message: 'Bully US Wii disc header matches RB7E54. The full disc has not been checked.' };
  }
  if (game.id === 'umbrella-chronicles-vr' && item.id === 'disc') {
    const wbfs = extension === '.wbfs';
    const offset = wbfs ? 512 : 0;
    if (wbfs && bytes.toString('ascii', 0, 4) !== 'WBFS' || bytes.toString('ascii', offset, offset + 6) !== 'RBUE08') {
      throw new Error('Umbrella Chronicles VR requires the NTSC-U RBUE08 Wii image');
    }
    return { level: 'title', message: 'Umbrella Chronicles NTSC-U RBUE08 disc header matches; the port checks the complete encrypted image on launch' };
  }
  if (extension === '.chd' && item.romRequirement?.discSha1) {
    const requirement = item.romRequirement;
    if (bytes.length < 108 || bytes.toString('ascii', 0, 8) !== 'MComprHD') throw new Error(`${requirement.set} needs a readable CHD header`);
    const version = bytes.readUInt32BE(12);
    const length = { 3: 120, 4: 108, 5: 124 }[version];
    if (!length || bytes.length < length || bytes.readUInt32BE(8) !== length || (await fs.stat(file)).size <= length) throw new Error(`${requirement.set} needs a complete supported CHD header`);
    const shaOffset = version === 3 ? 80 : version === 4 ? 48 : 84;
    const expected = version === 3 ? requirement.discRawSha1 : requirement.discSha1;
    const actual = bytes.toString('hex', shaOffset, shaOffset + 20);
    const parentOffset = version === 3 ? 100 : version === 4 ? 68 : 104;
    if (bytes.subarray(parentOffset, parentOffset + 20).some((byte) => byte !== 0)) throw new Error(`${requirement.set} needs a standalone CHD without a parent`);
    if (!expected || actual !== expected) {
      // Fighting Mania can verify the extracted data even if the CHD was re-packed.
      // Reject known swapped discs before trying that fallback.
      if (requirement.allowRepacked && path.basename(file).toLowerCase() === requirement.set &&
          !game.data.some(other => other.romRequirement?.discSha1 === actual)) {
        return { level: 'format', message: 'CHD header differs from MAME. The game will check the disc contents on first launch.' };
      }
      throw new Error(`${requirement.set} does not match the required ${requirement.revision} revision`);
    }
    if (version === 5 && requirement.checkRawSha1 && bytes.toString('hex', 64, 84) !== requirement.discRawSha1) throw new Error(`${requirement.set} does not match the required ${requirement.revision} raw disc hash`);
    if (requirement.logicalBytes && bytes.readBigUInt64BE(version < 5 ? 28 : 32) !== BigInt(requirement.logicalBytes)) throw new Error(`${requirement.set} has the wrong disc size for ${requirement.revision}`);
    return { level: 'disc-header', message: `${requirement.set} ${requirement.revision}: CHD identity header matches; the port checks the complete disc on launch` };
  }
  if (game.id === 'max-payne-nightmare-vr' || game.id === 'max-payne-mpvr') {
    if (item.id === 'mobileApk') {
      const packageId = await readManifestPackage(file);
      if (packageId !== 'com.rockstar.maxpayne') throw new Error('Select the original Max Payne Mobile APK (com.rockstar.maxpayne)');
      return { level: 'package', message: 'Max Payne Mobile APK package matches; version and game data are checked by the port on first launch' };
    }
    if (item.id === 'obb') {
      if (!/^main\.\d+\.com\.rockstar\.maxpayne\.obb$/i.test(path.basename(file))) throw new Error('Select main.<number>.com.rockstar.maxpayne.obb from the matching mobile installation');
      return { level: 'filename', message: 'Max Payne Mobile OBB filename matches; contents are checked by the port on first launch' };
    }
  }
  if (game.id === 'pokemon-gen1-vr') {
    const stat = await fs.stat(file);
    if (stat.size !== 1024 * 1024) throw new Error('Pokémon Red or Blue US ROM must be 1 MiB');
    const hash = crypto.createHash('sha1');
    const input = require('node:fs').createReadStream(file);
    for await (const chunk of input) hash.update(chunk);
    if (!pokemonGen1Hashes.has(hash.digest('hex'))) throw new Error('ROM does not match the supported US Pokémon Red or Blue revision');
    return { level: 'hash', message: 'Pokémon Red or Blue US ROM SHA-1 matches the supported release' };
  }
  if (item.gameCubeCode) {
    const code = bytes.toString('ascii', 0, 6);
    if (code !== item.gameCubeCode) throw new Error(`${item.label} requires disc code ${item.gameCubeCode}`);
    if (item.gameCubeRevision !== undefined && bytes[7] !== item.gameCubeRevision) throw new Error(`${item.label} requires Rev ${item.gameCubeRevision}`);
    if (bytes.length < 32 || bytes.readUInt32BE(0x1c) !== 0xc2339f3d) throw new Error('Invalid GameCube disc header');
    return { level: 'title', message: `${item.copyRequirement} disc header matches; the full disc has not been checked` };
  }
  if (game.id === 'wakerquest' || ['.iso', '.gcm'].includes(extension) && ['xelee', 'twilight-vr', 'wii-compiled', 'mareshinequest', 'mario-party-4-vr', 'project-honeydew'].includes(game.id)) {
    const code = bytes.toString('ascii', 0, 6);
    if (game.id === 'project-honeydew') {
      if (code !== 'GPIE01') throw new Error('Project Honeydew requires a USA Pikmin disc (GPIE01)');
      if (bytes[7] !== 1) throw new Error('Project Honeydew requires Pikmin USA Rev 1');
      return { level: 'title', message: 'Pikmin USA GPIE01 Rev 1 disc header matches; full disc identity is not independently verified' };
    }
    if (game.id === 'wakerquest') {
      if (code !== 'GZLP01') throw new Error('WakerQuest requires a PAL Wind Waker disc (GZLP01)');
      if (bytes[7] !== 0) throw new Error('WakerQuest requires PAL Wind Waker Rev 0');
      if (bytes.length < 32 || bytes.readUInt32BE(0x1c) !== 0xc2339f3d) throw new Error('Invalid GameCube disc header');
      return { level: 'title', message: 'Wind Waker PAL GZLP01 Rev 0 disc header matches; full ISO identity is not independently verified' };
    }
    if (game.id === 'mario-party-4-vr') {
      if (!['GMPE01', 'GMPP01'].includes(code)) throw new Error('Mario Party 4 requires a supported USA or Europe disc');
      return { level: 'title', message: 'Mario Party 4 disc header matches; exact revision is not independently verified' };
    }
    if (game.id === 'xelee') {
      if (code !== 'GALE01' || bytes[7] !== 2) throw new Error('Xelee requires the NTSC-U Melee 1.02 disc (revision 2)');
      return { level: 'title', message: 'Melee NTSC-U 1.02 disc header matches' };
    }
    if (game.id === 'twilight-vr') {
      if (!/^(?:GZ2|RZD)[EPJ]01$/.test(code)) throw new Error('Disc does not match Twilight Princess');
      return { level: 'title', message: 'Twilight Princess disc header matches; exact edition is not independently verified' };
    }
    if (code !== 'RMCP01') throw new Error('WiiCompiled requires a clean PAL Mario Kart Wii disc (RMCP01)');
    return { level: 'title', message: 'PAL Mario Kart Wii RMCP01 disc header matches; exact dump is not independently verified' };
  }
  if (game.id === 'wii-compiled' && extension === '.wbfs') {
    if (bytes.toString('ascii', 0, 4) !== 'WBFS' || bytes.toString('ascii', 512, 518) !== 'RMCP01') throw new Error('WiiCompiled requires a clean PAL Mario Kart Wii disc (RMCP01)');
    return { level: 'title', message: 'PAL Mario Kart Wii RMCP01 WBFS header matches; exact dump is not independently verified' };
  }
  if (['.z64', '.n64', '.v64'].includes(extension)) {
    if (bytes.length < 64) throw new Error('Nintendo 64 ROM is too small');
    const code = normalizeN64(bytes).toString('ascii', 0x3b, 0x3f);
    if (item.n64Sha1) {
      if (!/^[a-f0-9]{40}$/i.test(item.n64Sha1)) throw new Error('Invalid expected N64 ROM SHA-1');
      if (item.bytes && (await fs.stat(file)).size !== item.bytes) throw new Error(item.label + ' must be ' + item.bytes + ' bytes.');
      const rom = await fs.readFile(file);
      const digest = crypto.createHash('sha1').update(normalizeN64(rom)).digest('hex');
      if (digest !== item.n64Sha1.toLowerCase()) throw new Error(`${item.label} SHA-1 does not match the creator’s required ROM revision`);
      return { level: 'hash', message: `${item.label} SHA-1 matches the creator’s required ROM revision` };
    }
    if (game.id === 'fzero-x-virtuavr') {
      const rom = await fs.readFile(file);
      if (rom.length !== 16 * 1024 * 1024) throw new Error('F-Zero X VR requires an unmodified 16 MiB US Rev 0 ROM');
      const digest = crypto.createHash('sha1').update(normalizeN64(rom)).digest('hex');
      if (digest !== '5f658e88ffa9de23cba6986a8fd3d3a90d7b4340') throw new Error('F-Zero X ROM does not match the required US Rev 0 release (SHA-1)');
      return { level: 'hash', message: 'F-Zero X US Rev 0 SHA-1 matches the port requirement' };
    }
    const expected = n64Games[game.id];
    if (expected && !expected.codes.includes(code)) throw new Error(`ROM does not match ${expected.name} (${code || 'unknown'} found)`);
    return { level: expected ? 'title' : 'format', message: expected ? `${expected.name} cartridge header matches; exact revision is not verified` : 'Nintendo 64 ROM format matches; game identity is not verified' };
  }
  if (extension === '.zip') {
    if (bytes.length < 4 || bytes.toString('hex', 0, 4) !== '504b0304') throw new Error('File is not a readable ZIP archive');
    await verifyZipStructure(file);
    if (game.id === 'racerquest') return verifyRacerQuest(file, item);
    if (item.romRequirement?.chips?.length) return verifyArcadeRomSet(item, file);
    return { level: 'format', message: 'ZIP structure matches; ROM set contents are not independently verified' };
  }
  if (extension === '.7z') {
    if (bytes.toString('hex', 0, 6) !== '377abcaf271c') throw new Error('File is not a 7-Zip archive');
    return { level: 'format', message: '7-Zip format matches; game identity is not independently verified' };
  }
  return { level: 'extension', message: `${extension.toUpperCase()} extension matches; game identity is not independently verified` };
}

module.exports = { verifyGameFile };
