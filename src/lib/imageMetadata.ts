// Removes hidden data from uploaded images: GPS position, time, camera and phone details, comments,
// embedded thumbnails and videos. Pixels are not touched, so there is no quality loss, and no native
// library is needed (which matters on shared hosting).
//
// Kept: what is needed to show the image correctly (colour profile, rotation, animation).
// Returns null when the file is not a well-formed image of the given type.

export function stripImageMetadata(file: Buffer, mime: string): Buffer | null {
  try {
    if (mime === 'image/jpeg') return stripJpeg(file);
    if (mime === 'image/png') return stripPng(file);
    if (mime === 'image/webp') return stripWebp(file);
    if (mime === 'image/gif') return stripGif(file);
  } catch (err) {
    if (!(err instanceof RangeError)) throw err; // read past the end: a cut-off file
  }
  return null;
}

// ---------------- JPEG ----------------

/** The rotation (2-8) stored in an EXIF block, or 1. */
function exifOrientation(tiff: Buffer): number {
  try {
    const little = tiff.toString('latin1', 0, 2) === 'II';
    const u16 = (o: number) => (little ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o));
    const u32 = (o: number) => (little ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));
    const ifd = u32(4);
    for (let i = 0; i < u16(ifd); i++) {
      const entry = ifd + 2 + i * 12;
      if (u16(entry) === 0x0112) {
        const value = u16(entry + 8);
        return value >= 1 && value <= 8 ? value : 1;
      }
    }
  } catch { /* broken EXIF: treat as not rotated */ }
  return 1;
}

/** An EXIF block that says nothing but the rotation. */
function orientationTiff(orientation: number): Buffer {
  const b = Buffer.alloc(26);
  b.write('MM\0*', 0, 'latin1');
  b.writeUInt32BE(8, 4);
  b.writeUInt16BE(1, 8);
  b.writeUInt16BE(0x0112, 10);
  b.writeUInt16BE(3, 12);
  b.writeUInt32BE(1, 14);
  b.writeUInt16BE(orientation, 18);
  return b;
}

const EXIF_HEADER = Buffer.from('Exif\0\0', 'latin1');

function stripJpeg(file: Buffer): Buffer | null {
  if (file.readUInt16BE(0) !== 0xffd8) return null;
  const out: Buffer[] = [];
  let orientation = 1;
  let scans = 0;
  let pos = 2;
  for (;;) {
    if (file.readUInt8(pos) !== 0xff) return null;
    while (file.readUInt8(pos + 1) === 0xff) pos++; // padding
    const marker = file.readUInt8(pos + 1);
    // Anything after the end marker (a second picture, a motion-photo video) is dropped.
    if (marker === 0xd9) break;
    const end = pos + 2 + file.readUInt16BE(pos + 2);
    if (end > file.length || end < pos + 4) return null;
    const segment = file.subarray(pos, end);
    const data = segment.subarray(4);
    if (marker === 0xe1 && data.subarray(0, 6).equals(EXIF_HEADER)) {
      orientation = exifOrientation(data.subarray(6));
    } else if (marker === 0xe0 && data.toString('latin1', 0, 4) === 'JFIF' && data.length >= 14) {
      const jfif = Buffer.from(segment.subarray(0, 18)); // without its thumbnail
      jfif.writeUInt16BE(16, 2);
      jfif.writeUInt16BE(0, 16);
      out.push(jfif);
    } else if (marker === 0xee || (marker === 0xe2 && data.toString('latin1', 0, 11) === 'ICC_PROFILE')) {
      out.push(segment); // colour handling
    } else if (!(marker >= 0xe0 && marker <= 0xef) && marker !== 0xfe) {
      out.push(segment);
    }
    pos = end;
    if (marker !== 0xda) continue;
    // Compressed data runs until the next marker that is not a stuffed byte or a restart.
    scans++;
    let next = pos;
    for (;;) {
      next = file.indexOf(0xff, next);
      if (next < 0 || next + 1 >= file.length) { next = file.length; break; }
      const m = file[next + 1];
      if (m === 0 || (m >= 0xd0 && m <= 0xd7)) next += 2;
      else if (m === 0xff) next++;
      else break;
    }
    out.push(file.subarray(pos, next));
    pos = next;
    if (pos >= file.length) break; // cut off at the end: browsers still show it
  }
  if (!scans) return null;
  const head = [Buffer.from([0xff, 0xd8])];
  if (orientation > 1) {
    const exif = Buffer.concat([EXIF_HEADER, orientationTiff(orientation)]);
    const intro = Buffer.from([0xff, 0xe1, 0, 0]);
    intro.writeUInt16BE(exif.length + 2, 2);
    head.push(intro, exif);
  }
  return Buffer.concat([...head, ...out, Buffer.from([0xff, 0xd9])]);
}

// ---------------- PNG ----------------

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'cHRM', 'gAMA', 'iCCP', 'sBIT', 'sRGB', 'cICP', 'bKGD', 'pHYs', 'acTL', 'fcTL', 'fdAT']);

function stripPng(file: Buffer): Buffer | null {
  if (!file.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  const out = [PNG_SIGNATURE];
  for (let pos = 8, first = true; ; first = false) {
    const end = pos + 12 + file.readUInt32BE(pos);
    const type = file.toString('latin1', pos + 4, pos + 8);
    if (end > file.length || (first && type !== 'IHDR')) return null;
    if (PNG_KEEP.has(type)) out.push(file.subarray(pos, end));
    if (type === 'IEND') return Buffer.concat(out);
    pos = end;
  }
}

// ---------------- WebP ----------------

const WEBP_KEEP = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ANIM', 'ANMF', 'ICCP']);

function stripWebp(file: Buffer): Buffer | null {
  if (file.toString('latin1', 0, 4) !== 'RIFF' || file.toString('latin1', 8, 12) !== 'WEBP') return null;
  const out: Buffer[] = [];
  const total = Math.min(file.length, 8 + file.readUInt32LE(4));
  let pictures = 0;
  for (let pos = 12; pos + 8 <= total;) {
    const type = file.toString('latin1', pos, pos + 4);
    const size = file.readUInt32LE(pos + 4);
    if (pos + 8 + size > total) return null;
    if (WEBP_KEEP.has(type)) {
      const chunk = Buffer.alloc(8 + size + (size % 2));
      file.copy(chunk, 0, pos, pos + 8 + size);
      if (type === 'VP8X') chunk[8] &= ~0x0c; // no EXIF, no XMP
      if (type.startsWith('VP8') && type !== 'VP8X' || type === 'ANMF') pictures++;
      out.push(chunk);
    }
    pos += 8 + size + (size % 2);
  }
  if (!pictures) return null;
  const body = Buffer.concat(out);
  const head = Buffer.from('RIFF\0\0\0\0WEBP', 'latin1');
  head.writeUInt32LE(body.length + 4, 4);
  return Buffer.concat([head, body]);
}

// ---------------- GIF ----------------

function stripGif(file: Buffer): Buffer | null {
  if (!/^GIF8[79]a$/.test(file.toString('latin1', 0, 6))) return null;
  const tableSize = (flags: number) => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);
  /** The position after a run of data sub-blocks. */
  const skipBlocks = (pos: number) => {
    while (file.readUInt8(pos) !== 0) pos += file[pos] + 1;
    return pos + 1;
  };
  let pos = 13 + tableSize(file.readUInt8(10));
  const out = [file.subarray(0, pos)];
  let pictures = 0;
  while (pos < file.length) {
    const kind = file[pos];
    if (kind === 0x3b) break;
    let end: number;
    if (kind === 0x2c) {
      end = skipBlocks(pos + 10 + tableSize(file.readUInt8(pos + 9)) + 1);
      out.push(file.subarray(pos, end));
      pictures++;
    } else if (kind === 0x21) {
      const label = file.readUInt8(pos + 1);
      end = skipBlocks(pos + 2);
      const app = label === 0xff ? file.toString('latin1', pos + 3, pos + 14) : '';
      // Frame timing and looping stay; comments, captions and XMP go.
      if (label === 0xf9 || app === 'NETSCAPE2.0' || app === 'ANIMEXTS1.0') out.push(file.subarray(pos, end));
    } else return null;
    pos = end;
  }
  if (!pictures) return null;
  return Buffer.concat([...out, Buffer.from([0x3b])]);
}
