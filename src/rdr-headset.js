const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { questModel } = require('./core');

// The creator permits an experimental install after typing INSTALL. Only
// accept it for this request and this connected Quest 2, never as a preference.
function confirmRdrQuest2(device, confirmation) {
  if (questModel(device?.model) !== 'Quest 2') return false;
  if (device.state !== 'device' || confirmation?.serial !== device.serial || confirmation.text !== 'INSTALL') {
    throw new Error('Quest 2 is untested for Red Dead Redemption. Open the game card and type INSTALL to try it on this headset.');
  }
  return true;
}

// Carry the model confirmation into a single non-interactive run. The creator
// reads the actual manufacturer, serial and model again. Its separate license,
// signature, save and uninstall checks must keep their original behavior.
async function withRdrInstaller(kit, serial, platform, run) {
  if (!/^[A-Za-z0-9._:-]{1,200}$/.test(serial || '')) throw new Error('Invalid Quest serial');
  const windows = platform === 'win32';
  const ext = windows ? '.ps1' : '.sh';
  const tools = path.join(kit, 'tools');
  const source = await fs.readFile(path.join(tools, 'build-and-install' + ext), 'utf8');
  const original = windows
    ? "$isSupported = $isMeta -and $model -match '(?i)^quest\\s*3s?$'"
    : "! printf '%s\\n' \"$model\" | grep -Eqi '^quest[[:space:]]*3s?$'; then";
  if (source.split(original).length !== 2) throw new Error('The creator’s RDR model check has changed. Quest 2 installation stopped.');
  const adapted = windows
    ? original + " -or ($isMeta -and $model -eq 'Quest 2' -and $script:SelectedSerial -ceq '" + serial + "')"
    : "! { " + original.slice(2, -6) + " || { [ \"$model\" = 'Quest 2' ] && [ \"$SERIAL\" = '" + serial + "' ]; }; }; then";
  const copy = path.join(tools, 'vr4all-' + randomUUID() + ext);
  await fs.writeFile(copy, source.replace(original, () => adapted), { flag: 'wx' });
  try { return await run(copy); }
  finally { await fs.rm(copy, { force: true }); }
}

module.exports = { confirmRdrQuest2, withRdrInstaller };
