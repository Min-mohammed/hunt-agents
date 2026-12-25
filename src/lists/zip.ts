/** A .zip file without compression, which is all that a few small text files need. */
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const bytes = (...parts: [size: 2 | 4, value: number][]) => parts.flatMap(([size, v]) => (size === 2 ? [v & 255, (v >>> 8) & 255] : [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]));
export function zip(files: Record<string, string>, now = new Date()): Uint8Array<ArrayBuffer> {
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), day = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const out: Uint8Array[] = [], index: Uint8Array[] = [], text = new TextEncoder();
  let at = 0;
  for (const [name, body] of Object.entries(files)) {
    const n = text.encode(name), b = text.encode(body), sum = crc(b);
    const same = bytes([2, 20], [2, 0x800], [2, 0], [2, time], [2, day], [4, sum], [4, b.length], [4, b.length], [2, n.length], [2, 0]);
    out.push(Uint8Array.from([...bytes([4, 0x04034b50]), ...same]), n, b);
    index.push(Uint8Array.from([...bytes([4, 0x02014b50], [2, 20]), ...same, ...bytes([2, 0], [2, 0], [2, 0], [4, 0], [4, at])]), n);
    at += 30 + n.length + b.length;
  }
  const size = index.reduce((a, x) => a + x.length, 0), count = Object.keys(files).length;
  const all = [...out, ...index, Uint8Array.from(bytes([4, 0x06054b50], [2, 0], [2, 0], [2, count], [2, count], [4, size], [4, at], [2, 0]))];
  const file = new Uint8Array(at + size + 22);
  let i = 0;
  for (const x of all) { file.set(x, i); i += x.length; }
  return file;
}
