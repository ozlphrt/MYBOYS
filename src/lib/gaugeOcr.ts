/**
 * On-device OCR engine for reading marine dashboard / MFD gauge photos
 * (zero backend, zero external API calls).
 */

export interface OcrBbox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface OcrWord {
  text: string;
  confidence: number;
  bbox: OcrBbox;
}

export interface GaugeScanResult {
  engineHours: number | null;
  rawEngineToken: string | null;
  decimalEngineHoursAlt: number | null;
  fuelLeft: number | null;
  fuelPercent: number | null;
  fuelSource: 'liters' | 'percent' | null;
  exifDate: string | null;
  rawText: string;
}

export interface GaugeScanOptions {
  fuelCapacity: number;
  latestEngineHours: number | null;
}

export interface GaugeScanProgress {
  stage: string;
  progress: number; // 0..100
}

export interface PixelCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/**
 * Pure-JS JPEG APP1 EXIF date extractor (DateTimeOriginal 0x9003,
 * CreateDate 0x9004, ModifyDate 0x0132). Returns YYYY-MM-DD or null.
 */
export async function extractExifDate(file: File): Promise<string | null> {
  try {
    const headerSlice = file.slice(0, 131072);
    const buffer = await headerSlice.arrayBuffer();
    const view = new DataView(buffer);
    if (view.byteLength < 12 || view.getUint16(0, false) !== 0xffd8) {
      return null;
    }

    let offset = 2;
    while (offset + 4 <= view.byteLength) {
      if (view.getUint8(offset) !== 0xff) break;
      const marker = view.getUint16(offset, false);
      offset += 2;

      if (marker === 0xffd9 || marker === 0xffda) break;
      if (offset + 2 > view.byteLength) break;
      const length = view.getUint16(offset, false);
      if (length < 2 || offset + length > view.byteLength) break;

      if (
        marker === 0xffe1 &&
        offset + 8 <= view.byteLength &&
        view.getUint32(offset + 2, false) === 0x45786966 &&
        view.getUint16(offset + 6, false) === 0x0000
      ) {
        const tiffStart = offset + 8;
        if (tiffStart + 8 > view.byteLength) return null;
        const endian = view.getUint16(tiffStart, false);
        const littleEndian = endian === 0x4949;
        if (!littleEndian && endian !== 0x4d4d) return null;

        const firstIfdOffset = view.getUint32(tiffStart + 4, littleEndian);
        const readAscii = (start: number, count: number): string => {
          if (start < 0 || start + count > view.byteLength) return '';
          let s = '';
          for (let i = 0; i < count; i++) {
            const ch = view.getUint8(start + i);
            if (ch === 0) break;
            s += String.fromCharCode(ch);
          }
          return s;
        };

        const parseExifIfd = (ifdAbs: number): string | null => {
          if (ifdAbs + 2 > view.byteLength) return null;
          const entries = view.getUint16(ifdAbs, littleEndian);
          let dateCandidate: string | null = null;
          let exifSubIfdPtr: number | null = null;

          for (let i = 0; i < entries; i++) {
            const entryOffset = ifdAbs + 2 + i * 12;
            if (entryOffset + 12 > view.byteLength) break;
            const tag = view.getUint16(entryOffset, littleEndian);
            const type = view.getUint16(entryOffset + 2, littleEndian);
            const count = view.getUint32(entryOffset + 4, littleEndian);

            if (tag === 0x8769) {
              exifSubIfdPtr =
                tiffStart + view.getUint32(entryOffset + 8, littleEndian);
            } else if (
              (tag === 0x9003 || tag === 0x9004 || tag === 0x0132) &&
              type === 2 &&
              count >= 10
            ) {
              const valOffset =
                count <= 4
                  ? entryOffset + 8
                  : tiffStart + view.getUint32(entryOffset + 8, littleEndian);
              const str = readAscii(valOffset, count);
              const m = str.match(/^(\d{4}):(\d{2}):(\d{2})/);
              if (m) {
                const iso = `${m[1]}-${m[2]}-${m[3]}`;
                if (tag === 0x9003) return iso;
                if (!dateCandidate) dateCandidate = iso;
              }
            }
          }

          if (exifSubIfdPtr !== null) {
            const subDate = parseExifIfd(exifSubIfdPtr);
            if (subDate) return subDate;
          }
          return dateCandidate;
        };

        return parseExifIfd(tiffStart + firstIfdOffset);
      }

      offset += length;
    }
  } catch {
    return null;
  }
  return null;
}

function cleanWordText(t: string): string {
  return t.replace(/[^a-zA-Z0-9.:%]/g, '');
}

function isClockTimestamp(text: string): boolean {
  return /\d{1,2}:\d{2}:\d{2}/.test(text);
}

function isTotalLabelToken(cleaned: string): boolean {
  return /^(total|t0tal|tota1|totai|totalfuel|totalruel|totalfuet|totalfue1|totai.*|tota.*)$/i.test(
    cleaned
  );
}

function isFuelLabelToken(cleaned: string): boolean {
  return /^(fuel|fue1|fuet|euel|ruel|fuer|fuei)$/i.test(cleaned);
}

function isEngHrsLabelToken(cleaned: string): boolean {
  return /^(enghrs?|eng\.?hrs?|enghr|hours|hrs|emghrs?)$/i.test(cleaned);
}

/**
 * Spatial matcher: find words directly below a reference bounding box.
 */
function findWordsBelow(
  words: OcrWord[],
  anchor: OcrBbox,
  maxDownMultiplier = 3.2,
  horizPadMultiplier = 0.8
): OcrWord[] {
  const bw = Math.max(20, anchor.x1 - anchor.x0);
  const bh = Math.max(12, anchor.y1 - anchor.y0);
  const cxAnchor = (anchor.x0 + anchor.x1) / 2;

  return words
    .filter((w) => {
      if (w.bbox.y0 < anchor.y1 - bh * 0.25) return false;
      if (w.bbox.y0 > anchor.y1 + bh * maxDownMultiplier) return false;
      const cxWord = (w.bbox.x0 + w.bbox.x1) / 2;
      return Math.abs(cxWord - cxAnchor) <= bw * (1 + horizPadMultiplier);
    })
    .sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
}

/**
 * Spatial matcher: find words directly above a reference bounding box.
 */
function findWordsAbove(
  words: OcrWord[],
  anchor: OcrBbox,
  maxUpMultiplier = 3.8,
  horizPadMultiplier = 1.0
): OcrWord[] {
  const bw = Math.max(20, anchor.x1 - anchor.x0);
  const bh = Math.max(12, anchor.y1 - anchor.y0);
  const cxAnchor = (anchor.x0 + anchor.x1) / 2;

  return words
    .filter((w) => {
      if (w.bbox.y1 > anchor.y0 + bh * 0.2) return false;
      if (w.bbox.y0 < anchor.y0 - bh * maxUpMultiplier) return false;
      const cxWord = (w.bbox.x0 + w.bbox.x1) / 2;
      return Math.abs(cxWord - cxAnchor) <= bw * (1 + horizPadMultiplier);
    })
    .sort((a, b) => b.bbox.y0 - a.bbox.y0 || a.bbox.x0 - b.bbox.x0);
}

/**
 * Parse engine hours token like "722:18", "722.18", or "722".
 */
function parseEngineToken(rawToken: string): {
  hours: number;
  rawToken: string;
  decimalAlt: number | null;
} | null {
  if (isClockTimestamp(rawToken)) return null;
  const normalized = rawToken.replace(/[^0-9:.,]/g, '');
  const m = normalized.match(/^(\d{1,5})(?:([:.,])(\d{1,2}))?$/);
  if (!m) return null;

  const whole = parseInt(m[1], 10);
  if (isNaN(whole) || whole < 0 || whole > 99999) return null;

  const sep = m[2];
  const fracStr = m[3];
  if (!sep || fracStr === undefined) {
    return { hours: whole, rawToken: m[1], decimalAlt: null };
  }

  const paddedFrac = fracStr.length === 1 ? `${fracStr}0` : fracStr;
  const fracInt = parseInt(paddedFrac, 10);
  const directDecimal = Number(`${whole}.${paddedFrac}`);
  let decimalAlt: number | null = null;
  if (sep === ':' && fracInt < 60) {
    const converted = Number((whole + fracInt / 60).toFixed(2));
    if (converted !== directDecimal) {
      decimalAlt = converted;
    }
  }

  return {
    hours: directDecimal,
    rawToken: `${m[1]}${sep}${fracStr}`,
    decimalAlt,
  };
}

function parsePercentCandidate(text: string): number | null {
  const m = text.match(/(\d{1,3}(?:\.\d{1,2})?)/);
  if (!m) return null;
  const val = parseFloat(m[1]);
  if (!isNaN(val) && val >= 0 && val <= 100) {
    return val;
  }
  // Handle single leading border artifact like "190.5" -> "90.5"
  if (!isNaN(val) && val > 100 && val < 200 && /^1\d{2}\.\d+$/.test(m[1])) {
    const stripped = parseFloat(m[1].slice(1));
    if (!isNaN(stripped) && stripped >= 10 && stripped <= 100) {
      return stripped;
    }
  }
  return null;
}

/**
 * Pure pixel-level adaptive luminance normalization for RGBA buffers.
 * Computes histogram percentiles so dark-screen MFD digits invert cleanly
 * across varying phone exposure / cabin lighting.
 */
export function normalizePixelsForOcr(
  rgba: Uint8ClampedArray | Buffer,
  mode: 'dark_mfd' | 'light_lcd'
): void {
  const hist = new Uint32Array(256);
  const pixelCount = Math.floor(rgba.length / 4);
  let nearBlackCount = 0;

  for (let i = 0; i < rgba.length; i += 4) {
    const lum = Math.min(
      255,
      Math.max(0, Math.round(0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]))
    );
    hist[lum]++;
    if (lum < 30) nearBlackCount++;
  }

  if (mode === 'dark_mfd') {
    // Only filter out near-black padding (lum < 30) when large uniform dark bars frame the photo (e.g. 9:16 portrait)
    const useFiltered = nearBlackCount > pixelCount * 0.35 && nearBlackCount < pixelCount * 0.9;
    const startBin = useFiltered ? 30 : 0;
    const activeTotal = useFiltered ? pixelCount - nearBlackCount : pixelCount;
    const loTarget = activeTotal * 0.62;
    const hiTarget = activeTotal * 0.992;
    let cum = 0;
    let pLo = 95;
    let pHi = 230;
    let foundLo = false;
    for (let v = startBin; v < 256; v++) {
      cum += hist[v];
      if (!foundLo && cum >= loTarget) {
        pLo = v;
        foundLo = true;
      }
      if (cum >= hiTarget) {
        pHi = v;
        break;
      }
    }
    const lo = Math.min(145, Math.max(75, pLo + 18));
    const hi = Math.min(250, Math.max(lo + 48, pHi));
    const span = Math.max(1, hi - lo);

    for (let i = 0; i < rgba.length; i += 4) {
      const lum = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
      let norm = (lum - lo) / span;
      if (norm < 0) norm = 0;
      if (norm > 1) norm = 1;
      const val = Math.round((1 - norm) * 255);
      rgba[i] = val;
      rgba[i + 1] = val;
      rgba[i + 2] = val;
    }
  } else {
    const loTarget = pixelCount * 0.05;
    const hiTarget = pixelCount * 0.95;
    let cum = 0;
    let pLo = 50;
    let pHi = 205;
    let foundLo = false;
    for (let v = 0; v < 256; v++) {
      cum += hist[v];
      if (!foundLo && cum >= loTarget) {
        pLo = v;
        foundLo = true;
      }
      if (cum >= hiTarget) {
        pHi = v;
        break;
      }
    }
    const lo = Math.min(140, Math.max(20, pLo));
    const hi = Math.min(245, Math.max(lo + 50, pHi));
    const span = Math.max(1, hi - lo);

    for (let i = 0; i < rgba.length; i += 4) {
      const lum = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
      let norm = (lum - lo) / span;
      if (norm < 0) norm = 0;
      if (norm > 1) norm = 1;
      const val = Math.round(norm * 255);
      rgba[i] = val;
      rgba[i + 1] = val;
      rgba[i + 2] = val;
    }
  }
}

/**
 * Local dark-screen crop normalization using the ROI's own p72..p97 luminance bounds
 * so glare shifts don't wash out digits or blur stroke edges.
 */
export function normalizeLocalDarkCrop(rgba: Uint8ClampedArray | Buffer): void {
  const hist = new Uint32Array(256);
  const pixelCount = Math.floor(rgba.length / 4);
  if (pixelCount === 0) return;

  for (let i = 0; i < rgba.length; i += 4) {
    const lum = Math.min(
      255,
      Math.max(0, Math.round(0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]))
    );
    hist[lum]++;
  }

  let cum = 0;
  let clo = 60;
  let chi = 240;
  let foundLo = false;
  for (let v = 0; v < 256; v++) {
    cum += hist[v];
    if (!foundLo && cum >= pixelCount * 0.72) {
      clo = v;
      foundLo = true;
    }
    if (cum >= pixelCount * 0.97) {
      chi = v;
      break;
    }
  }

  const span = Math.max(24, chi - clo);
  for (let i = 0; i < rgba.length; i += 4) {
    const lum = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
    const norm = Math.max(0, Math.min(1, (lum - clo) / span));
    const val = Math.round((1 - norm) * 255);
    rgba[i] = val;
    rgba[i + 1] = val;
    rgba[i + 2] = val;
  }
}

/**
 * Local Otsu binarization on an inverted/normalized grayscale RGBA crop
 * so glare-affected 3-digit fuel readouts separate cleanly from background noise.
 */
export function applyLocalOtsuThreshold(rgba: Uint8ClampedArray | Buffer): void {
  const hist = new Uint32Array(256);
  const total = Math.floor(rgba.length / 4);
  if (total === 0) return;

  for (let i = 0; i < rgba.length; i += 4) {
    hist[rgba[i]]++;
  }

  let sumAll = 0;
  for (let t = 0; t < 256; t++) sumAll += t * hist[t];

  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let threshold = 128;

  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;

    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > maxVar) {
      maxVar = between;
      threshold = t;
    }
  }

  for (let i = 0; i < rgba.length; i += 4) {
    const bin = rgba[i] <= threshold ? 0 : 255;
    rgba[i] = bin;
    rgba[i + 1] = bin;
    rgba[i + 2] = bin;
  }
}

/**
 * Compute target resize dimensions preserving aspect ratio so horizontal
 * gauge text stays >= 1600px wide even when framed in portrait, while capping height.
 */
export function computeTargetDimensions(
  naturalW: number,
  naturalH: number
): { w: number; h: number } {
  const nw = naturalW || 1600;
  const nh = naturalH || 900;
  const targetW = nw < 1600 ? 1600 : Math.min(2000, nw);
  const scale = targetW / nw;
  const h = Math.max(1, Math.round(nh * scale));
  if (h > 2850) {
    const capScale = 2850 / h;
    return {
      w: Math.max(1, Math.round(targetW * capScale)),
      h: 2850,
    };
  }
  return { w: targetW, h };
}

/**
 * Find the ENGHRS / HOURS label bbox if present in OCR words.
 */
export function findEngHrsLabelBbox(words: OcrWord[]): OcrBbox | null {
  const w = words.find((wd) => isEngHrsLabelToken(cleanWordText(wd.text)));
  return w ? w.bbox : null;
}

/**
 * Find the TOTAL FUEL combined bounding box if present in OCR words.
 */
export function findTotalFuelLabelBbox(
  words: OcrWord[],
  engBbox?: OcrBbox | null
): OcrBbox | null {
  const totalWord = words.find((w) =>
    isTotalLabelToken(cleanWordText(w.text))
  );
  if (totalWord) {
    const rightFuel = words.find(
      (w) =>
        w !== totalWord &&
        isFuelLabelToken(cleanWordText(w.text)) &&
        Math.abs(w.bbox.y0 - totalWord.bbox.y0) <
          Math.max(25, (totalWord.bbox.y1 - totalWord.bbox.y0) * 1.2) &&
        w.bbox.x0 >= totalWord.bbox.x0 &&
        w.bbox.x0 <= totalWord.bbox.x1 + 140
    );

    if (rightFuel) {
      return {
        x0: Math.min(totalWord.bbox.x0, rightFuel.bbox.x0),
        y0: Math.min(totalWord.bbox.y0, rightFuel.bbox.y0),
        x1: Math.max(totalWord.bbox.x1, rightFuel.bbox.x1),
        y1: Math.max(totalWord.bbox.y1, rightFuel.bbox.y1),
      };
    }
    return totalWord.bbox;
  }

  // Fallback: a standalone "FUEL" word positioned well to the left of ENGHRS (inside center dial)
  if (engBbox) {
    const centerFuel = words.find(
      (w) =>
        isFuelLabelToken(cleanWordText(w.text)) &&
        w.bbox.x1 < engBbox.x0 - Math.max(80, engBbox.x1 - engBbox.x0) &&
        w.bbox.y0 >= engBbox.y0 - 40
    );
    if (centerFuel) {
      const cw = Math.max(30, centerFuel.bbox.x1 - centerFuel.bbox.x0);
      return {
        x0: Math.max(0, centerFuel.bbox.x0 - cw * 1.1),
        y0: centerFuel.bbox.y0,
        x1: centerFuel.bbox.x1,
        y1: centerFuel.bbox.y1,
      };
    }
  }

  return null;
}

/**
 * Pure ROI coordinate helpers shared between browser canvas and Node tests.
 */
export function computeTotalFuelCropBox(
  bbox: OcrBbox,
  imgW: number,
  imgH: number
): PixelCropRect | null {
  const bw = Math.max(30, bbox.x1 - bbox.x0);
  const bh = Math.max(16, bbox.y1 - bbox.y0);
  const sx = Math.max(0, Math.round(bbox.x0 - bw * 0.15));
  const sy = Math.max(0, Math.round(bbox.y1 - 2));
  const sw = Math.min(imgW - sx, Math.round(bw * 1.45));
  const sh = Math.min(imgH - sy, Math.round(bh * 2.15));
  return sw > 10 && sh > 10 ? { sx, sy, sw, sh } : null;
}

export function computeEngHrsValueBox(
  engBbox: OcrBbox,
  imgW: number,
  imgH: number,
  heightScale = 1.95
): PixelCropRect | null {
  const ew = Math.max(40, engBbox.x1 - engBbox.x0);
  const eh = Math.max(16, engBbox.y1 - engBbox.y0);
  const sx = Math.max(0, Math.round(engBbox.x0 + ew * 0.01));
  const sy = Math.max(0, Math.round(engBbox.y1 + 1));
  const sw = Math.min(imgW - sx, Math.round(ew * 2.1));
  const sh = Math.min(imgH - sy, Math.round(eh * heightScale));
  return sw > 10 && sh > 10 ? { sx, sy, sw, sh } : null;
}

export function isPlausibleEngineRoiText(
  text: string,
  latestEngineHours: number | null
): boolean {
  const minPlausible =
    latestEngineHours !== null && latestEngineHours > 10
      ? latestEngineHours * 0.8
      : 1;
  const tokens = text.trim().split(/\s+/);
  for (const tok of tokens) {
    const parsed = parseEngineToken(tok);
    if (parsed && parsed.hours >= minPlausible) {
      return true;
    }
  }
  return false;
}

export function computeFuelPctAboveEngBox(
  engBbox: OcrBbox,
  imgW: number,
  imgH: number
): PixelCropRect | null {
  const ew = Math.max(40, engBbox.x1 - engBbox.x0);
  const eh = Math.max(16, engBbox.y1 - engBbox.y0);
  const sx = Math.max(0, Math.round(engBbox.x0 + ew * 0.06));
  const sy = Math.max(0, Math.round(engBbox.y0 - eh * 2.9));
  const sw = Math.min(imgW - sx, Math.round(ew * 2.0));
  const sh = Math.min(imgH - sy, Math.round(eh * 2.65));
  return sw > 10 && sh > 10 ? { sx, sy, sw, sh } : null;
}

export function computeCenterPanelCropBox(
  engBbox: OcrBbox,
  imgW: number,
  imgH: number
): PixelCropRect | null {
  const ew = Math.max(40, engBbox.x1 - engBbox.x0);
  const eh = Math.max(16, engBbox.y1 - engBbox.y0);
  const sx = Math.max(0, Math.round(engBbox.x0 - ew * 5.8));
  const sy = Math.max(0, Math.round(engBbox.y0 - eh * 0.5));
  const rightEdge = Math.max(sx + 40, Math.round(engBbox.x0 - ew * 1.0));
  const sw = Math.min(imgW - sx, rightEdge - sx);
  const sh = Math.min(imgH - sy, Math.round(eh * 6.5));
  return sw > 20 && sh > 20 ? { sx, sy, sw, sh } : null;
}

export function computeRightSidebarCropBox(
  imgW: number,
  imgH: number
): PixelCropRect | null {
  const sx = Math.max(0, Math.round(imgW * 0.58));
  const sw = imgW - sx;
  return sw > 40 && imgH > 40 ? { sx, sy: 0, sw, sh: imgH } : null;
}

/**
 * Pure parser operating on OCR words + text with multi-signal cross-validation.
 */
export function parseGaugeOcrResult(
  words: OcrWord[],
  rawText: string,
  options: GaugeScanOptions,
  extraRoiTexts?: {
    totalFuelText?: string;
    engHrsText?: string;
    fuelPctText?: string;
  }
): Omit<GaugeScanResult, 'exifDate'> {
  const fuelCap = options.fuelCapacity > 0 ? options.fuelCapacity : 270;

  let engineHours: number | null = null;
  let rawEngineToken: string | null = null;
  let decimalEngineHoursAlt: number | null = null;

  // 1. Engine Hours — spatial lookup below ENGHRS / HOURS / HRS
  const minPlausibleHours =
    options.latestEngineHours !== null ? options.latestEngineHours * 0.8 : 1;

  const engAnchor = words.find((w) =>
    isEngHrsLabelToken(cleanWordText(w.text))
  );
  if (engAnchor) {
    const below = findWordsBelow(words, engAnchor.bbox, 2.1, 1.0);
    // Prefer tokens with an explicit separator (e.g. "722:18" or "722.18") over bare integers
    const sepCandidate = below.find((c) => /[:.,]/.test(c.text));
    const ordered = sepCandidate
      ? [sepCandidate, ...below.filter((c) => c !== sepCandidate)]
      : below;
    for (const candidate of ordered) {
      const parsed = parseEngineToken(candidate.text);
      if (parsed && parsed.hours >= minPlausibleHours) {
        engineHours = parsed.hours;
        rawEngineToken = parsed.rawToken;
        decimalEngineHoursAlt = parsed.decimalAlt;
        break;
      }
    }
  }

  if (engineHours === null && extraRoiTexts?.engHrsText) {
    const tokens = extraRoiTexts.engHrsText.trim().split(/\s+/);
    for (const tok of tokens) {
      const parsed = parseEngineToken(tok);
      if (parsed && parsed.hours >= minPlausibleHours) {
        engineHours = parsed.hours;
        rawEngineToken = parsed.rawToken;
        decimalEngineHoursAlt = parsed.decimalAlt;
        break;
      }
    }
  }

  if (engineHours === null) {
    const engNearMatch = rawText.match(
      /(?:ENG\s*HRS|HOURS|HRS)[\s\S]{0,40}?(\d{1,5}[:.]\d{2})/i
    );
    if (engNearMatch) {
      const parsed = parseEngineToken(engNearMatch[1]);
      if (parsed && parsed.hours >= minPlausibleHours) {
        engineHours = parsed.hours;
        rawEngineToken = parsed.rawToken;
        decimalEngineHoursAlt = parsed.decimalAlt;
      }
    }
  }

  if (engineHours === null && options.latestEngineHours !== null) {
    let bestDiff = Infinity;
    for (const w of words) {
      if (!/[:.]/.test(w.text)) continue;
      const parsed = parseEngineToken(w.text);
      if (!parsed) continue;
      if (parsed.hours >= options.latestEngineHours) {
        const diff = parsed.hours - options.latestEngineHours;
        if (diff <= 250 && diff < bestDiff) {
          bestDiff = diff;
          engineHours = parsed.hours;
          rawEngineToken = parsed.rawToken;
          decimalEngineHoursAlt = parsed.decimalAlt;
        }
      }
    }
  }

  // 2. Fuel % (collect from dedicated ROI above ENGHRS, standalone FUEL anchor, and spatial fallback)
  let fuelPercent: number | null = null;
  const pctCandidates: { val: number; hasDecimal: boolean; sourceRank: number }[] = [];

  if (extraRoiTexts?.fuelPctText) {
    const tokens = extraRoiTexts.fuelPctText.trim().split(/\s+/);
    for (const tok of tokens) {
      const pct = parsePercentCandidate(tok);
      if (pct !== null) {
        pctCandidates.push({
          val: pct,
          hasDecimal: tok.includes('.'),
          sourceRank: 3,
        });
      }
    }
  }

  const fuelPctAnchor = words.find(
    (w) =>
      isFuelLabelToken(cleanWordText(w.text)) &&
      !words.some(
        (other) =>
          other !== w &&
          isTotalLabelToken(cleanWordText(other.text)) &&
          Math.abs(other.bbox.y0 - w.bbox.y0) < 35 &&
          Math.abs(other.bbox.x1 - w.bbox.x0) < 100
      ) &&
      (!engAnchor || w.bbox.x0 >= engAnchor.bbox.x0 - 80)
  );

  if (fuelPctAnchor) {
    const below = findWordsBelow(words, fuelPctAnchor.bbox, 2.8, 1.0);
    for (const candidate of below) {
      const pct = parsePercentCandidate(candidate.text);
      if (pct !== null) {
        pctCandidates.push({
          val: pct,
          hasDecimal: candidate.text.includes('.'),
          sourceRank: 2,
        });
      }
    }
  }

  if (engAnchor) {
    const above = findWordsAbove(words, engAnchor.bbox, 3.8, 1.0);
    for (const candidate of above) {
      if (isFuelLabelToken(cleanWordText(candidate.text))) continue;
      const pct = parsePercentCandidate(candidate.text);
      if (pct !== null) {
        pctCandidates.push({
          val: pct,
          hasDecimal: candidate.text.includes('.'),
          sourceRank: 1,
        });
      }
    }
  }

  if (pctCandidates.length > 0) {
    pctCandidates.sort((a, b) => {
      // Prefer decimal values (e.g. 90.5) over single stray integers (e.g. "2")
      if (a.hasDecimal !== b.hasDecimal) return a.hasDecimal ? -1 : 1;
      if (a.sourceRank !== b.sourceRank) return b.sourceRank - a.sourceRank;
      return b.val - a.val;
    });
    fuelPercent = pctCandidates[0].val;
  }

  // 3. Collect explicit TOTAL FUEL liter candidates (ROI + spatial label words)
  const literCandidates: number[] = [];
  if (extraRoiTexts?.totalFuelText) {
    const nums = extraRoiTexts.totalFuelText.match(/\d+(?:\.\d+)?/g) ?? [];
    for (const nStr of nums) {
      const val = parseFloat(nStr);
      if (!isNaN(val) && val >= 0 && val <= fuelCap * 1.05) {
        literCandidates.push(Math.min(fuelCap, Math.round(val)));
      }
    }
  }

  const totalAnchor = words.find((w) =>
    isTotalLabelToken(cleanWordText(w.text))
  );
  if (totalAnchor) {
    const below = findWordsBelow(words, totalAnchor.bbox, 3.2, 1.5);
    for (const candidate of below) {
      const m = candidate.text.match(/^\d{1,3}(?:\.\d+)?$/);
      if (m) {
        const val = parseFloat(m[0]);
        if (val >= 0 && val <= fuelCap * 1.05) {
          literCandidates.push(Math.min(fuelCap, Math.round(val)));
        }
      }
    }
  }

  // Cross-validate explicit liter candidates against fuelPercent (if both known)
  let fuelLeft: number | null = null;
  let fuelSource: 'liters' | 'percent' | null = null;

  if (literCandidates.length > 0) {
    if (fuelPercent !== null) {
      const expected = (fuelPercent / 100) * fuelCap;
      const maxTolerance = Math.max(30, fuelCap * 0.25);
      let best: number | null = null;
      let bestErr = Infinity;
      for (const c of literCandidates) {
        const err = Math.abs(c - expected);
        if (err <= maxTolerance && err < bestErr) {
          bestErr = err;
          best = c;
        }
      }
      if (best !== null) {
        fuelLeft = best;
        fuelSource = 'liters';
      }
    } else {
      // No percent anchor: prefer multi-digit reading (>= 10) over stray single-digit noise
      const multiDigit = literCandidates.find((c) => c >= 10);
      fuelLeft = multiDigit !== undefined ? multiDigit : literCandidates[0];
      fuelSource = 'liters';
    }
  }

  if (fuelLeft === null && fuelPercent !== null) {
    fuelLeft = Math.min(fuelCap, Math.round((fuelPercent / 100) * fuelCap));
    fuelSource = 'percent';
  }

  return {
    engineHours,
    rawEngineToken,
    decimalEngineHoursAlt,
    fuelLeft,
    fuelPercent,
    fuelSource,
    rawText,
  };
}

function flattenWords(blocks: any[] | null): OcrWord[] {
  const out: OcrWord[] = [];
  for (const b of blocks || []) {
    for (const p of b.paragraphs || []) {
      for (const l of p.lines || []) {
        for (const w of l.words || []) {
          if (w.text && w.bbox) {
            out.push({
              text: w.text,
              confidence: w.confidence ?? 0,
              bbox: w.bbox,
            });
          }
        }
      }
    }
  }
  return out;
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not load selected image.'));
    };
    img.src = url;
  });
}

function renderRawResizedCanvas(img: HTMLImageElement): HTMLCanvasElement {
  const { w, h } = computeTargetDimensions(img.naturalWidth, img.naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.drawImage(img, 0, 0, w, h);
  }
  return canvas;
}

function renderPreprocessedCanvas(
  img: HTMLImageElement,
  mode: 'dark_mfd' | 'light_lcd'
): HTMLCanvasElement {
  const { w, h } = computeTargetDimensions(img.naturalWidth, img.naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.drawImage(img, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h);
  normalizePixelsForOcr(imageData.data, mode);
  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

function cropUpscaledCanvas(
  source: HTMLCanvasElement,
  rect: PixelCropRect,
  upscale = 2,
  useOtsu = false,
  pad = 24,
  useLocalDarkNorm = false
): HTMLCanvasElement {
  const innerW = rect.sw * upscale;
  const innerH = rect.sh * upscale;
  const inner = document.createElement('canvas');
  inner.width = innerW;
  inner.height = innerH;
  const innerCtx = inner.getContext('2d');
  if (!innerCtx) return inner;

  innerCtx.drawImage(
    source,
    rect.sx,
    rect.sy,
    rect.sw,
    rect.sh,
    0,
    0,
    innerW,
    innerH
  );
  if (useLocalDarkNorm || useOtsu) {
    const imgData = innerCtx.getImageData(0, 0, innerW, innerH);
    if (useLocalDarkNorm) {
      normalizeLocalDarkCrop(imgData.data);
    }
    if (useOtsu) {
      applyLocalOtsuThreshold(imgData.data);
    }
    innerCtx.putImageData(imgData, 0, 0);
  }
  if (pad <= 0) return inner;

  const out = document.createElement('canvas');
  out.width = innerW + pad * 2;
  out.height = innerH + pad * 2;
  const ctx = out.getContext('2d');
  if (!ctx) return inner;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(inner, pad, pad);
  return out;
}

/**
 * Scan a helm gauge photo completely on-device using Tesseract.js + canvas preprocessing.
 */
export async function scanGaugePhoto(
  file: File,
  options: GaugeScanOptions,
  onProgress?: (info: GaugeScanProgress) => void
): Promise<GaugeScanResult> {
  onProgress?.({ stage: 'Preparing image…', progress: 8 });
  const [exifDate, img] = await Promise.all([
    extractExifDate(file),
    loadImageElement(file),
  ]);

  onProgress?.({ stage: 'Loading on-device OCR…', progress: 20 });
  const Tesseract = await import('tesseract.js');
  const { createWorker, PSM } = Tesseract;

  const worker = await createWorker('eng', undefined, {
    logger: (m) => {
      if (m.status === 'recognizing text') {
        onProgress?.({
          stage: 'Reading gauge display…',
          progress: 30 + Math.round((m.progress || 0) * 40),
        });
      }
    },
  });

  try {
    // Pass 1: Adaptive Dark-screen MFD mode (plus raw resized canvas for local ROI normalization)
    const rawCanvas = renderRawResizedCanvas(img);
    const darkCanvas = renderPreprocessedCanvas(img, 'dark_mfd');
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SPARSE_TEXT,
      tessedit_char_whitelist: '',
    });
    const darkRes = await worker.recognize(
      darkCanvas,
      {},
      { text: true, blocks: true }
    );
    let combinedWords = flattenWords(darkRes.data.blocks);
    let engBbox = findEngHrsLabelBbox(combinedWords);

    // Strategy D (portrait / wide framing fallback): if ENGHRS wasn't spotted in the full-frame pass,
    // scan the right sidebar column independently so circular dials don't hide right-margin text.
    if (!engBbox) {
      const sideRect = computeRightSidebarCropBox(
        darkCanvas.width,
        darkCanvas.height
      );
      if (sideRect) {
        onProgress?.({ stage: 'Scanning telemetry sidebar…', progress: 72 });
        const sideCrop = cropUpscaledCanvas(darkCanvas, sideRect, 1, false, 0);
        await worker.setParameters({
          tessedit_pageseg_mode: PSM.SPARSE_TEXT,
          tessedit_char_whitelist: '',
        });
        const sideRes = await worker.recognize(
          sideCrop,
          {},
          { text: true, blocks: true }
        );
        const sideWords = flattenWords(sideRes.data.blocks).map((w) => ({
          ...w,
          bbox: {
            x0: sideRect.sx + w.bbox.x0,
            y0: sideRect.sy + w.bbox.y0,
            x1: sideRect.sx + w.bbox.x1,
            y1: sideRect.sy + w.bbox.y1,
          },
        }));
        combinedWords = [...combinedWords, ...sideWords];
        engBbox = findEngHrsLabelBbox(combinedWords);
      }
    }

    let totalFuelText = '';
    let fuelPctText = '';
    let engHrsText = '';

    // Strategy A0: Targeted ROI zoom below ENGHRS label with two-stage glare fallback
    if (engBbox) {
      const engRect = computeEngHrsValueBox(
        engBbox,
        darkCanvas.width,
        darkCanvas.height,
        1.95
      );
      if (engRect) {
        const engCrop = cropUpscaledCanvas(darkCanvas, engRect, 2, false, 24, false);
        await worker.setParameters({
          tessedit_pageseg_mode: PSM.SINGLE_LINE,
          tessedit_char_whitelist: '0123456789.:',
        });
        const engRoiRes = await worker.recognize(engCrop, {}, { text: true });
        engHrsText = engRoiRes.data.text || '';
      }

      if (!isPlausibleEngineRoiText(engHrsText, options.latestEngineHours)) {
        const glareRect = computeEngHrsValueBox(
          engBbox,
          rawCanvas.width,
          rawCanvas.height,
          1.75
        );
        if (glareRect) {
          const glareCrop = cropUpscaledCanvas(rawCanvas, glareRect, 2, false, 24, true);
          await worker.setParameters({
            tessedit_pageseg_mode: PSM.SINGLE_LINE,
            tessedit_char_whitelist: '0123456789.:',
          });
          const glareRes = await worker.recognize(glareCrop, {}, { text: true });
          const glareText = glareRes.data.text || '';
          if (
            isPlausibleEngineRoiText(glareText, options.latestEngineHours) ||
            !engHrsText.trim()
          ) {
            engHrsText = glareText;
          }
        }
      }
    }

    // Strategy A: Targeted ROI zoom directly below TOTAL FUEL label (with Otsu)
    let totalBbox = findTotalFuelLabelBbox(combinedWords, engBbox);

    // Strategy B: If TOTAL FUEL missed under glare but ENGHRS was found, scan center dial left of ENGHRS
    if (!totalBbox && engBbox) {
      const centerRect = computeCenterPanelCropBox(
        engBbox,
        darkCanvas.width,
        darkCanvas.height
      );
      if (centerRect) {
        onProgress?.({ stage: 'Scanning center fuel gauge…', progress: 74 });
        const centerCrop = cropUpscaledCanvas(darkCanvas, centerRect, 2, true, 0);
        await worker.setParameters({
          tessedit_pageseg_mode: PSM.SPARSE_TEXT,
          tessedit_char_whitelist: '',
        });
        const centerRes = await worker.recognize(
          centerCrop,
          {},
          { text: true, blocks: true }
        );
        const centerWords = flattenWords(centerRes.data.blocks).map((w) => ({
          ...w,
          bbox: {
            x0: centerRect.sx + w.bbox.x0 / 2,
            y0: centerRect.sy + w.bbox.y0 / 2,
            x1: centerRect.sx + w.bbox.x1 / 2,
            y1: centerRect.sy + w.bbox.y1 / 2,
          },
        }));
        combinedWords = [...combinedWords, ...centerWords];
        totalBbox = findTotalFuelLabelBbox(centerWords, engBbox);
      }
    }

    if (totalBbox) {
      onProgress?.({ stage: 'Refining total fuel readout…', progress: 82 });
      const rect = computeTotalFuelCropBox(
        totalBbox,
        darkCanvas.width,
        darkCanvas.height
      );
      if (rect) {
        const crop = cropUpscaledCanvas(darkCanvas, rect, 2, true, 0);
        await worker.setParameters({
          tessedit_pageseg_mode: PSM.SINGLE_LINE,
          tessedit_char_whitelist: '0123456789',
        });
        const roiRes = await worker.recognize(crop, {}, { text: true });
        totalFuelText = roiRes.data.text || '';
      }
    }

    // Strategy C: Direct ROI zoom directly above ENGHRS for FUEL % readout
    if (engBbox) {
      const pctRect = computeFuelPctAboveEngBox(
        engBbox,
        darkCanvas.width,
        darkCanvas.height
      );
      if (pctRect) {
        onProgress?.({ stage: 'Checking fuel percentage…', progress: 88 });
        const pctCrop = cropUpscaledCanvas(darkCanvas, pctRect, 2, true);
        await worker.setParameters({
          tessedit_pageseg_mode: PSM.SPARSE_TEXT,
          tessedit_char_whitelist: '0123456789.',
        });
        const pctRes = await worker.recognize(pctCrop, {}, { text: true });
        fuelPctText = pctRes.data.text || '';
      }
    }

    let parsed = parseGaugeOcrResult(
      combinedWords,
      darkRes.data.text || '',
      options,
      { totalFuelText, fuelPctText, engHrsText }
    );

    // Pass 2: Light-background LCD fallback if either primary reading is still missing
    if (parsed.engineHours === null || parsed.fuelLeft === null) {
      onProgress?.({ stage: 'Running light-LCD pass…', progress: 94 });
      const lightCanvas = renderPreprocessedCanvas(img, 'light_lcd');
      await worker.setParameters({
        tessedit_pageseg_mode: PSM.SPARSE_TEXT,
        tessedit_char_whitelist: '',
      });
      const lightRes = await worker.recognize(
        lightCanvas,
        {},
        { text: true, blocks: true }
      );
      const lightWords = flattenWords(lightRes.data.blocks);
      const lightParsed = parseGaugeOcrResult(
        lightWords,
        lightRes.data.text || '',
        options
      );

      if (parsed.engineHours === null && lightParsed.engineHours !== null) {
        parsed = {
          ...parsed,
          engineHours: lightParsed.engineHours,
          rawEngineToken: lightParsed.rawEngineToken,
          decimalEngineHoursAlt: lightParsed.decimalEngineHoursAlt,
        };
      }
      if (parsed.fuelLeft === null && lightParsed.fuelLeft !== null) {
        parsed = {
          ...parsed,
          fuelLeft: lightParsed.fuelLeft,
          fuelPercent: lightParsed.fuelPercent ?? parsed.fuelPercent,
          fuelSource: lightParsed.fuelSource,
        };
      }
    }

    onProgress?.({ stage: 'Done', progress: 100 });
    return {
      ...parsed,
      exifDate,
    };
  } finally {
    await worker.terminate();
  }
}
