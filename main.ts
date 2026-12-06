// news-image-20261205, round 4: ships the front-page image for Saturday 5 December 2026.
// The program copies the entry.png beside this file into the output directory and
// checks it against the competition's gate limits before it reports success.
//
// Run it locally with:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// In the grader MAKEFUN_OUTPUT_DIR is unset and the image lands in /output.

import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const GATE = { maxBytes: 1048576, maxWidth: 1024, maxHeight: 1024 } as const;

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

type Dims = { width: number; height: number };
type PictureKind = 'png' | 'jpeg';

function here(): string {
  return dirname(fileURLToPath(import.meta.url));
}

function kindOf(bytes: Buffer): PictureKind | null {
  if (PNG_MAGIC.every((v, i) => bytes[i] === v)) return 'png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  return null;
}

function pngDims(bytes: Buffer): Dims | null {
  if (bytes.length < 24) return null;
  if (bytes.toString('ascii', 12, 16) !== 'IHDR') return null;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function jpegDims(bytes: Buffer): Dims | null {
  let pos = 2;
  while (pos + 9 < bytes.length && bytes[pos] === 0xff) {
    const marker = bytes[pos + 1]!;
    if (marker === 0xd9 || marker === 0xda) return null;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      pos += 2;
      continue;
    }
    const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) return { height: bytes.readUInt16BE(pos + 5), width: bytes.readUInt16BE(pos + 7) };
    pos += 2 + bytes.readUInt16BE(pos + 2);
  }
  return null;
}

function measure(bytes: Buffer): { kind: PictureKind; dims: Dims } | null {
  const kind = kindOf(bytes);
  if (kind === null) return null;
  const dims = kind === 'png' ? pngDims(bytes) : jpegDims(bytes);
  if (dims === null) return null;
  return { kind, dims };
}

function gateProblems(bytes: Buffer, found: ReturnType<typeof measure>): string[] {
  const problems: string[] = [];
  if (bytes.length > GATE.maxBytes) {
    problems.push(`size ${bytes.length.toLocaleString('en-US')} bytes exceeds ${GATE.maxBytes.toLocaleString('en-US')}`);
  }
  if (found === null) {
    problems.push('not a PNG or JPEG image');
    return problems;
  }
  if (found.dims.width > GATE.maxWidth || found.dims.height > GATE.maxHeight) {
    problems.push(`dimensions ${found.dims.width}x${found.dims.height} exceed ${GATE.maxWidth}x${GATE.maxHeight}`);
  }
  if (found.dims.width < 1 || found.dims.height < 1) {
    problems.push(`dimensions ${found.dims.width}x${found.dims.height} are not a real image`);
  }
  return problems;
}

function main(): void {
  const source = join(here(), 'entry.png');
  if (!existsSync(source)) {
    console.error(`main.ts: entry.png is missing next to this program (${source})`);
    process.exitCode = 1;
    return;
  }

  const bytes = readFileSync(source);
  const measured = measure(bytes);
  const problems = gateProblems(bytes, measured);
  if (problems.length > 0) {
    for (const problem of problems) console.error(`main.ts: gate problem: ${problem}`);
    console.error('main.ts: refusing to write an image the gate would reject');
    process.exitCode = 1;
    return;
  }

  const outDir = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');
  mkdirSync(outDir, { recursive: true });
  const target = join(outDir, 'entry.png');
  writeFileSync(target, bytes);

  const written = statSync(target).size;
  if (written !== bytes.length) {
    console.error(`main.ts: wrote ${written} bytes but the source holds ${bytes.length}; output is incomplete`);
    process.exitCode = 1;
    return;
  }
  const label = measured === null ? 'unknown format' : `${measured.kind} ${measured.dims.width}x${measured.dims.height}`;
  console.log(`main.ts: wrote ${target} (${written.toLocaleString('en-US')} bytes, ${label})`);
}

main();
