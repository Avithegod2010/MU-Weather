// Reads APK zip entries and groups compressed sizes by category.
//   node scripts/measure/apk-breakdown.cjs <apk> [<apk> ...]
// Emits a compact table plus a JSON file under docs/v1.7.0/measurements/.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

// Minimal zip central-directory reader: no dependency, no temp extraction.
function entries(file) {
  const buf = fs.readFileSync(file);
  const out = [];
  // Locate the end-of-central-directory record, then read from the central
  // directory offset it points to. Scanning from byte 0 would stop at the
  // first local file header.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('no EOCD record');
  let offset = buf.readUInt32LE(eocd + 16);
  while (offset + 46 <= buf.length && buf.readUInt32LE(offset) === 0x02014b50) {
    const method = buf.readUInt16LE(offset + 10);
    const compressed = buf.readUInt32LE(offset + 20);
    const uncompressed = buf.readUInt32LE(offset + 24);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const name = buf.toString('utf8', offset + 46, offset + 46 + nameLen);
    out.push({ name, method, compressed, uncompressed });
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

function category(name) {
  if (/^classes\d*\.dex$/.test(name)) return 'dex';
  if (/^lib\/[^/]+\/.*\.so$/.test(name)) {
    const lib = name.split('/').pop();
    return `so:${lib}`;
  }
  if (name === 'assets/index.android.bundle') return 'hermes-bundle';
  if (name.startsWith('assets/')) return `assets:${name.split('/')[1] || 'other'}`;
  if (name.startsWith('res/')) return 'res';
  if (name.startsWith('META-INF/')) return 'meta';
  return 'other';
}

for (const file of process.argv.slice(2)) {
  const list = entries(file);
  const totals = new Map();
  let sum = 0;
  for (const entry of list) {
    const key = category(entry.name);
    totals.set(key, (totals.get(key) || 0) + entry.compressed);
    sum += entry.compressed;
  }
  console.log(`\n${path.basename(file)} — ${(fs.statSync(file).size / 1048576).toFixed(1)} MB, ${list.length} entries (zip central dir)`);
  for (const [key, size] of [...totals].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${key.padEnd(28)} ${(size / 1048576).toFixed(2).padStart(7)} MB  ${((size / sum) * 100).toFixed(1)}%`);
  }
  const top = list.slice().sort((a, b) => b.compressed - a.compressed).slice(0, 12);
  console.log('  largest entries:');
  for (const e of top) {
    console.log(`    ${(e.compressed / 1048576).toFixed(2).padStart(7)} MB  ${e.name}`);
  }
}
void zlib;
