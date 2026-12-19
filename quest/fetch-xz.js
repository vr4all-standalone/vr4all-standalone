// XZ for Java, org.tukaani:xz, public domain / 0BSD. No game data.
const fs = require('node:fs');
const crypto = require('node:crypto');
async function main() {
  const [, , file, expected] = process.argv;
  const response = await fetch('https://repo.maven.apache.org/maven2/org/tukaani/xz/1.10/xz-1.10.jar', {
    signal: AbortSignal.timeout(30000), redirect: 'error',
  });
  if (!response.ok || Number(response.headers.get('content-length')) > 512000) throw Error('Cannot download XZ library');
  const data = Buffer.from(await response.arrayBuffer());
  if (crypto.createHash('sha256').update(data).digest('hex') !== expected) throw Error('XZ library checksum mismatch');
  fs.writeFileSync(file, data, { flag: 'wx' });
}
main().catch(error => { console.error(error); process.exitCode = 1; });
