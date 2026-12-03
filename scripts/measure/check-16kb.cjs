// Checks the ELF PT_LOAD alignment of native libraries packed in an APK.
// Android 15+ 16 KB page-size devices require max PT_LOAD p_align >= 0x4000.
// Usage: node scripts/measure/check-16kb.cjs <apk> [abi]
const fs = require('node:fs');
const zlib = require('node:zlib');

const apk = process.argv[2];
const abi = process.argv[3] || 'arm64-v8a';
if (!apk) {
  console.error('usage: node scripts/measure/check-16kb.cjs <apk> [abi]');
  process.exit(2);
}

// Minimal ZIP central-directory reader (APK uses no ZIP64 for these sizes).
const buf = fs.readFileSync(apk);
let eocd = -1;
for (let i = buf.length - 22; i >= 0; i--) {
  if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
}
if (eocd < 0) throw new Error('no ZIP end-of-central-directory');
const count = buf.readUInt16LE(eocd + 10);
let off = buf.readUInt32LE(eocd + 16);
const entries = [];
for (let i = 0; i < count; i++) {
  if (buf.readUInt32LE(off) !== 0x02014b50) break;
  const method = buf.readUInt16LE(off + 10);
  const csize = buf.readUInt32LE(off + 20);
  const nameLen = buf.readUInt16LE(off + 28);
  const extraLen = buf.readUInt16LE(off + 30);
  const commentLen = buf.readUInt16LE(off + 32);
  const local = buf.readUInt32LE(off + 42);
  const name = buf.toString('utf8', off + 46, off + 46 + nameLen);
  entries.push({ name, method, csize, local });
  off += 46 + nameLen + extraLen + commentLen;
}

function readLocal(e) {
  const nameLen = buf.readUInt16LE(e.local + 26);
  const extraLen = buf.readUInt16LE(e.local + 28);
  const start = e.local + 30 + nameLen + extraLen;
  const raw = buf.subarray(start, start + e.csize);
  return e.method === 0 ? raw : zlib.inflateRawSync(raw);
}

const prefix = `lib/${abi}/`;
const libs = entries.filter((e) => e.name.startsWith(prefix) && e.name.endsWith('.so'));
if (!libs.length) {
  console.error(`no .so found under ${prefix}`);
  process.exit(2);
}

let below = 0;
let maxSeen = 0;
for (const e of libs) {
  const d = readLocal(e);
  if (d.toString('latin1', 0, 4) !== '\x7fELF') {
    console.log(`  ${e.name.replace(prefix, '')}: not ELF`);
    continue;
  }
  const is64 = d[4] === 2;
  const phoff = is64 ? Number(d.readBigUInt64LE(32)) : d.readUInt32LE(28);
  const phentsize = d.readUInt16LE(is64 ? 54 : 42);
  const phnum = d.readUInt16LE(is64 ? 56 : 44);
  let mx = 0;
  for (let i = 0; i < phnum; i++) {
    const o = phoff + i * phentsize;
    if (d.readUInt32LE(o) !== 1) continue; // PT_LOAD
    const align = is64 ? Number(d.readBigUInt64LE(o + 48)) : d.readUInt32LE(o + 28);
    if (align > mx) mx = align;
  }
  maxSeen = Math.max(maxSeen, mx);
  const ok = mx >= 0x4000;
  if (!ok) below++;
  console.log(`  ${ok ? 'OK ' : 'BAD'} 0x${mx.toString(16).padStart(4, '0')}  ${e.name.replace(prefix, '')}`);
}

console.log(`\n${abi}: ${libs.length} libs, ${below} below 16 KB page alignment (max seen 0x${maxSeen.toString(16)})`);
process.exit(below ? 1 : 0);
