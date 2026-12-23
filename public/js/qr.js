/**
 * Pure-JS Spec-compliant QR Code SVG generator (Byte mode, Error Correction Level L, Versions 1-8).
 * Generates crisp scannable QR codes with zero external dependencies.
 */

// GF(256) with primitive polynomial 0x11D
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
}

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeECC(dataBytes, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(ecCount);
  for (const byte of dataBytes) {
    const factor = byte ^ res[0];
    for (let i = 0; i < ecCount - 1; i += 1) {
      res[i] = res[i + 1] ^ gfMul(gen[i + 1], factor);
    }
    res[ecCount - 1] = gfMul(gen[ecCount], factor);
  }
  return res;
}

// Version specs for EC Level L (Byte mode, capacity = floor((dataBytes*8 - 12)/8) = dataBytes - 2)
const VERSION_SPECS = [
  null,
  { version: 1, size: 21, dataBytes: 19, ecPerBlock: 7, blocks: 1, align: [], verInfo: 0 },
  { version: 2, size: 25, dataBytes: 34, ecPerBlock: 10, blocks: 1, align: [6, 18], verInfo: 0 },
  { version: 3, size: 29, dataBytes: 55, ecPerBlock: 15, blocks: 1, align: [6, 22], verInfo: 0 },
  { version: 4, size: 33, dataBytes: 80, ecPerBlock: 20, blocks: 1, align: [6, 26], verInfo: 0 },
  { version: 5, size: 37, dataBytes: 108, ecPerBlock: 26, blocks: 1, align: [6, 30], verInfo: 0 },
  { version: 6, size: 41, dataBytes: 136, ecPerBlock: 18, blocks: 2, align: [6, 34], verInfo: 0 },
  { version: 7, size: 45, dataBytes: 156, ecPerBlock: 20, blocks: 2, align: [6, 22, 38], verInfo: 0x07c94 },
  { version: 8, size: 49, dataBytes: 194, ecPerBlock: 24, blocks: 2, align: [6, 24, 42], verInfo: 0x085bc }
];

// Format info bits (MSB first, 15 bits) for EC Level L with Mask 0..3
const FORMAT_BITS_EC_L = [0x77c4, 0x72f3, 0x7daa, 0x789d];

function chooseSpec(byteLen) {
  for (let v = 1; v < VERSION_SPECS.length; v += 1) {
    const spec = VERSION_SPECS[v];
    // 4 bits mode + 8 bits length = 12 bits -> max payload = dataBytes - 2
    if (byteLen <= spec.dataBytes - 2) return spec;
  }
  throw new Error('文本过长，超出 QR V8 容量（最大 192 字节）');
}

function encodeDataCodewords(bytes, spec) {
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i -= 1) bits.push((val >> i) & 1);
  };

  // Mode: Byte (0100)
  pushBits(0b0100, 4);
  // Character count (8 bits for V1-V9)
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);

  const totalDataBits = spec.dataBytes * 8;
  const termLen = Math.min(4, totalDataBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let b = 0; b < 8; b += 1) byte = (byte << 1) | bits[i + b];
    codewords.push(byte);
  }

  let padIdx = 0;
  while (codewords.length < spec.dataBytes) {
    codewords.push(padIdx % 2 === 0 ? 0xec : 0x11);
    padIdx += 1;
  }

  const blockSize = spec.dataBytes / spec.blocks;
  const dataBlocks = [];
  const ecBlocks = [];
  for (let b = 0; b < spec.blocks; b += 1) {
    const slice = codewords.slice(b * blockSize, (b + 1) * blockSize);
    dataBlocks.push(slice);
    ecBlocks.push(rsComputeECC(slice, spec.ecPerBlock));
  }

  const interleaved = [];
  for (let i = 0; i < blockSize; i += 1) {
    for (let b = 0; b < spec.blocks; b += 1) interleaved.push(dataBlocks[b][i]);
  }
  for (let i = 0; i < spec.ecPerBlock; i += 1) {
    for (let b = 0; b < spec.blocks; b += 1) interleaved.push(ecBlocks[b][i]);
  }
  return interleaved;
}

function buildBaseMatrix(spec) {
  const n = spec.size;
  const modules = Array.from({ length: n }, () => new Uint8Array(n));
  const isFunc = Array.from({ length: n }, () => new Uint8Array(n));

  const setFunc = (r, c, val) => {
    if (r < 0 || r >= n || c < 0 || c >= n) return;
    modules[r][c] = val ? 1 : 0;
    isFunc[r][c] = 1;
  };

  const drawFinder = (topR, leftC) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const r = topR + dr;
        const c = leftC + dc;
        if (r < 0 || r >= n || c < 0 || c >= n) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunc(r, c, inOuter && (onBorder || inCenter));
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, n - 7);
  drawFinder(n - 7, 0);

  // Timing patterns
  for (let i = 8; i < n - 8; i += 1) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const pos = spec.align;
  for (const rCenter of pos) {
    for (const cCenter of pos) {
      if ((rCenter === 6 && cCenter === 6) ||
          (rCenter === 6 && cCenter === n - 7) ||
          (rCenter === n - 7 && cCenter === 6)) {
        continue;
      }
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) === 2 || (dr === 0 && dc === 0);
          setFunc(rCenter + dr, cCenter + dc, dark);
        }
      }
    }
  }

  // Dark module
  setFunc(n - 8, 8, true);

  // Reserve format areas
  for (let i = 0; i < 9; i += 1) {
    if (i !== 6) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i += 1) {
    setFunc(8, n - 1 - i, false);
    if (i < 7) setFunc(n - 1 - i, 8, false);
  }

  // Version info for V7+
  if (spec.verInfo) {
    for (let i = 0; i < 18; i += 1) {
      const bit = ((spec.verInfo >> i) & 1) === 1;
      const r = Math.floor(i / 3);
      const c = n - 11 + (i % 3);
      setFunc(r, c, bit);
      setFunc(c, r, bit);
    }
  }

  return { modules, isFunc };
}

function applyFormatAndMask(baseModules, isFunc, codewords, maskId) {
  const n = baseModules.length;
  const grid = baseModules.map((row) => new Uint8Array(row));

  const maskBit = (r, c) => {
    if (maskId === 0) return (r + c) % 2 === 0;
    if (maskId === 1) return r % 2 === 0;
    if (maskId === 2) return c % 3 === 0;
    return (r + c) % 3 === 0;
  };

  // Place data bits in zigzag upward/downward
  let byteIdx = 0;
  let bitIdx = 7;
  const nextBit = () => {
    if (byteIdx >= codewords.length) return 0;
    const bit = (codewords[byteIdx] >> bitIdx) & 1;
    bitIdx -= 1;
    if (bitIdx < 0) {
      bitIdx = 7;
      byteIdx += 1;
    }
    return bit;
  };

  let upward = true;
  for (let col = n - 1; col >= 1; col -= 2) {
    if (col === 6) col -= 1;
    for (let step = 0; step < n; step += 1) {
      const r = upward ? n - 1 - step : step;
      for (let dc = 0; dc < 2; dc += 1) {
        const c = col - dc;
        if (!isFunc[r][c]) {
          const bit = nextBit();
          grid[r][c] = bit ^ (maskBit(r, c) ? 1 : 0);
        }
      }
    }
    upward = !upward;
  }

  // Write format bits
  const fmt = FORMAT_BITS_EC_L[maskId];
  for (let i = 0; i < 15; i += 1) {
    const bit = ((fmt >> (14 - i)) & 1);
    // Horizontal
    if (i < 6) grid[8][i] = bit;
    else if (i === 6) grid[8][7] = bit;
    else if (i === 7) grid[8][8] = bit;
    else grid[8][n - 15 + i] = bit;

    // Vertical
    if (i < 7) grid[n - 1 - i][8] = bit;
    else if (i === 7) grid[7][8] = bit;
    else grid[14 - i][8] = bit;
  }

  return grid;
}

function penaltyScore(grid) {
  const n = grid.length;
  let penalty = 0;
  for (let r = 0; r < n; r += 1) {
    let run = 1;
    for (let c = 1; c < n; c += 1) {
      if (grid[r][c] === grid[r][c - 1]) run += 1;
      else {
        if (run >= 5) penalty += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) penalty += 3 + (run - 5);
  }
  for (let c = 0; c < n; c += 1) {
    let run = 1;
    for (let r = 1; r < n; r += 1) {
      if (grid[r][c] === grid[r - 1][c]) run += 1;
      else {
        if (run >= 5) penalty += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) penalty += 3 + (run - 5);
  }
  return penalty;
}

/**
 * Encode text into a 2D boolean QR matrix.
 * @param {string} text
 * @returns {boolean[][]}
 */
export function encodeQRMatrix(text) {
  const utf8 = new TextEncoder().encode(String(text || ''));
  const spec = chooseSpec(utf8.length);
  const codewords = encodeDataCodewords(utf8, spec);
  const { modules, isFunc } = buildBaseMatrix(spec);

  let bestGrid = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 4; mask += 1) {
    const candidate = applyFormatAndMask(modules, isFunc, codewords, mask);
    const score = penaltyScore(candidate);
    if (score < bestScore) {
      bestScore = score;
      bestGrid = candidate;
    }
  }

  return bestGrid.map((row) => Array.from(row, (v) => v === 1));
}

/**
 * Render a scannable SVG QR Code for a URL or short string.
 * @param {string} text
 * @param {{ size?: number, margin?: number, darkColor?: string, lightColor?: string }} [options]
 * @returns {string}
 */
export function renderQRSvg(text, options = {}) {
  const matrix = encodeQRMatrix(text);
  const margin = Number.isInteger(options.margin) ? options.margin : 3;
  const size = Number(options.size) || 200;
  const darkColor = options.darkColor || '#2c2520';
  const lightColor = options.lightColor || '#ffffff';

  const dim = matrix.length + margin * 2;
  let paths = '';
  for (let r = 0; r < matrix.length; r += 1) {
    for (let c = 0; c < matrix.length; c += 1) {
      if (matrix[r][c]) {
        paths += `M${c + margin},${r + margin}h1v1h-1z`;
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" width="${size}" height="${size}" shape-rendering="crispEdges" role="img" aria-label="QR Code"><rect width="${dim}" height="${dim}" fill="${lightColor}"/><path d="${paths}" fill="${darkColor}"/></svg>`;
}
