function createClipboardHandler({ origin, clipboard }) {
  return (_event, value) => {
    if (!_event.senderFrame?.url?.startsWith(`${origin}/`)) throw new Error('Clipboard request must come from the VR4ALL app page');
    // The Battlefront log viewer can display up to 16 KiB of startup output.
    if (typeof value !== 'string' || !value || value.length > 16384) throw new Error('Invalid clipboard text');
    clipboard.writeText(value);
    return true;
  };
}

module.exports = { createClipboardHandler };
