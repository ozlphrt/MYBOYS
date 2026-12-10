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

      if (marker === 0xffd9 || marker === 0xffda) break; // EOI or SOS
      if (offset + 2 > view.byteLength) break;
      const length = view.getUint16(offset, false);
      if (length < 2 || offset + length > view.byteLength) break;

      // APP1 Exif header: "Exif\0\0"
      if (
        marker === 0xffe1 &&
        offset + 8 <= view.byteLength &&
        view.getUint32(offset + 2, false) === 0x45786966 &&
        view.getUint16(offset + 6, false) === 0x0000
      ) {
        const tiffStart = offset + 8;
        if (tiffStart + 8 > view.byteLength) return null;
        const endian = view.getUint16(tiffStart, false);
        const littleEndian = endian === 0x4949; // "II" vs "MM"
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
                if (tag === 0x9003) return iso; // DateTimeOriginal wins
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
  // Reject HH:MM:SS clock times like 17:44:26
  return /\d{1,2}:\d{2}:\d{2}/.test(text);
}

/**
 * Spatial matcher: find words directly below (or slightly to the right of)
 * a reference bounding box.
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

/**
 * Pure parser operating on OCR words + text (also used for unit/real-image tests).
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
  const engAnchor = words.find((w) =>
    /^(enghrs?|eng\.?hrs?|hours|hrs)$/i.test(cleanWordText(w.text))
  );
  if (engAnchor) {
    const below = findWordsBelow(words, engAnchor.bbox, 3.0, 1.2);
    for (const candidate of below) {
      const parsed = parseEngineToken(candidate.text);
      if (parsed && parsed.hours >= 1) {
        engineHours = parsed.hours;
        rawEngineToken = parsed.rawToken;
        decimalEngineHoursAlt = parsed.decimalAlt;
        break;
      }
    }
  }

  // Fallback to explicit ROI crop under ENGHRS
  if (engineHours === null && extraRoiTexts?.engHrsText) {
    const tokens = extraRoiTexts.engHrsText.trim().split(/\s+/);
    for (const tok of tokens) {
      const parsed = parseEngineToken(tok);
      if (parsed && parsed.hours >= 1) {
        engineHours = parsed.hours;
        rawEngineToken = parsed.rawToken;
        decimalEngineHoursAlt = parsed.decimalAlt;
        break;
      }
    }
  }

  // Regex fallback on rawText for colon/decimal numbers near ENGHRS/HRS or closest to latestEngineHours
  if (engineHours === null) {
    const engNearMatch = rawText.match(
      /(?:ENG\s*HRS|HOURS|HRS)[\s\S]{0,40}?(\d{1,5}[:.]\d{2})/i
    );
    if (engNearMatch) {
      const parsed = parseEngineToken(engNearMatch[1]);
      if (parsed) {
        engineHours = parsed.hours;
        rawEngineToken = parsed.rawToken;
        decimalEngineHoursAlt = parsed.decimalAlt;
      }
    }
  }

  if (engineHours === null && options.latestEngineHours !== null) {
    let bestDiff = Infinity;
    for (const w of words) {
      const parsed = parseEngineToken(w.text);
      if (!parsed) continue;
      const diff = Math.abs(parsed.hours - options.latestEngineHours);
      if (
        parsed.hours >= options.latestEngineHours &&
        diff <= 250 &&
        diff < bestDiff
      ) {
        bestDiff = diff;
        engineHours = parsed.hours;
        rawEngineToken = parsed.rawToken;
        decimalEngineHoursAlt = parsed.decimalAlt;
      }
    }
  }

  // 2. Fuel Left (Liters Priority 1 -> Fuel % Priority 2)
  let fuelLeft: number | null = null;
  let fuelPercent: number | null = null;
  let fuelSource: 'liters' | 'percent' | null = null;

  // Locate explicit "TOTAL FUEL" liters ROI first if provided
  if (extraRoiTexts?.totalFuelText) {
    const nums = extraRoiTexts.totalFuelText.match(/\d+(?:\.\d+)?/g) ?? [];
    for (const nStr of nums) {
      const val = parseFloat(nStr);
      if (!isNaN(val) && val >= 0 && val <= fuelCap * 1.05) {
        fuelLeft = Math.min(fuelCap, Math.round(val));
        fuelSource = 'liters';
        break;
      }
    }
  }

  // Locate TOTAL + FUEL label in full-page words if not already found
  if (fuelLeft === null) {
    const totalAnchor = words.find((w) =>
      /total|totalruel|totalfuel/i.test(cleanWordText(w.text))
    );
    if (totalAnchor) {
      const below = findWordsBelow(words, totalAnchor.bbox, 3.2, 1.5);
      for (const candidate of below) {
        const m = candidate.text.match(/^\d{1,3}(?:\.\d+)?$/);
        if (m) {
          const val = parseFloat(m[0]);
          if (val >= 0 && val <= fuelCap * 1.05) {
            fuelLeft = Math.min(fuelCap, Math.round(val));
            fuelSource = 'liters';
            break;
          }
        }
      }
    }
  }

  // Detect standalone "FUEL" % tile (avoid matching the "FUEL" word in "TOTAL FUEL")
  const fuelPctAnchor = words.find(
    (w) =>
      /^fuel$/i.test(cleanWordText(w.text)) &&
      !words.some(
        (other) =>
          other !== w &&
          /total/i.test(cleanWordText(other.text)) &&
          Math.abs(other.bbox.y0 - w.bbox.y0) < 30 &&
          Math.abs(other.bbox.x1 - w.bbox.x0) < 80
      )
  );

  if (fuelPctAnchor) {
    const below = findWordsBelow(words, fuelPctAnchor.bbox, 2.8, 1.0);
    for (const candidate of below) {
      const m = candidate.text.match(/(\d{1,3}(?:\.\d+)?)/);
      if (m) {
        const pct = parseFloat(m[1]);
        if (!isNaN(pct) && pct >= 0 && pct <= 100) {
          fuelPercent = pct;
          break;
        }
      }
    }
  }

  if (fuelPercent === null && extraRoiTexts?.fuelPctText) {
    const m = extraRoiTexts.fuelPctText.match(/(\d{1,3}(?:\.\d+)?)/);
    if (m) {
      const pct = parseFloat(m[1]);
      if (!isNaN(pct) && pct >= 0 && pct <= 100) {
        fuelPercent = pct;
      }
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

/**
 * Find the TOTAL FUEL combined bounding box if present in OCR words.
 */
export function findTotalFuelLabelBbox(words: OcrWord[]): OcrBbox | null {
  const totalWord = words.find((w) =>
    /total/i.test(cleanWordText(w.text))
  );
  if (!totalWord) return null;

  const rightFuel = words.find(
    (w) =>
      w !== totalWord &&
      /fuel|ruel/i.test(cleanWordText(w.text)) &&
      Math.abs(w.bbox.y0 - totalWord.bbox.y0) <
        Math.max(25, (totalWord.bbox.y1 - totalWord.bbox.y0) * 1.2) &&
      w.bbox.x0 >= totalWord.bbox.x0 &&
      w.bbox.x0 <= totalWord.bbox.x1 + 120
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

function renderPreprocessedCanvas(
  img: HTMLImageElement,
  mode: 'dark_mfd' | 'light_lcd'
): HTMLCanvasElement {
  const targetW = Math.min(2000, Math.max(1600, img.naturalWidth || 1600));
  const scale = targetW / (img.naturalWidth || targetW);
  const w = Math.round((img.naturalWidth || targetW) * scale);
  const h = Math.round((img.naturalHeight || 900) * scale);

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.drawImage(img, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h);
  const d = imageData.data;

  if (mode === 'dark_mfd') {
    // Stretch bright glowing MFD digits [115..235] -> [0..255] and invert
    const lo = 115;
    const hi = 235;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      let norm = (lum - lo) / (hi - lo);
      if (norm < 0) norm = 0;
      if (norm > 1) norm = 1;
      const val = Math.round((1 - norm) * 255);
      d[i] = val;
      d[i + 1] = val;
      d[i + 2] = val;
    }
  } else {
    // High-contrast non-inverted grayscale for monochrome dark-on-light LCDs
    const lo = 50;
    const hi = 200;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      let norm = (lum - lo) / (hi - lo);
      if (norm < 0) norm = 0;
      if (norm > 1) norm = 1;
      const val = Math.round(norm * 255);
      d[i] = val;
      d[i + 1] = val;
      d[i + 2] = val;
    }
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

function cropUpscaledCanvas(
  source: HTMLCanvasElement,
  bbox: OcrBbox,
  padXFactor: number,
  topOffsetPx: number,
  widthFactor: number,
  heightFactor: number,
  upscale = 2
): HTMLCanvasElement | null {
  const bw = Math.max(30, bbox.x1 - bbox.x0);
  const bh = Math.max(16, bbox.y1 - bbox.y0);
  const sx = Math.max(0, Math.round(bbox.x0 - bw * padXFactor));
  const sy = Math.max(0, Math.round(bbox.y1 + topOffsetPx));
  const sw = Math.min(source.width - sx, Math.round(bw * widthFactor));
  const sh = Math.min(source.height - sy, Math.round(bh * heightFactor));
  if (sw <= 10 || sh <= 10) return null;

  const out = document.createElement('canvas');
  out.width = sw * upscale;
  out.height = sh * upscale;
  const ctx = out.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, out.width, out.height);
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
          progress: 35 + Math.round((m.progress || 0) * 45),
        });
      }
    },
  });

  try {
    // Pass 1: Dark-screen MFD mode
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
    const darkWords = flattenWords(darkRes.data.blocks);
    let totalFuelText = '';

    // Targeted ROI zoom below TOTAL FUEL label for crisp 3-digit volume recognition
    const totalBbox = findTotalFuelLabelBbox(darkWords);
    if (totalBbox) {
      onProgress?.({ stage: 'Refining fuel readout…', progress: 84 });
      const crop = cropUpscaledCanvas(darkCanvas, totalBbox, 0.15, -2, 1.45, 2.15, 2);
      if (crop) {
        await worker.setParameters({
          tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
          tessedit_char_whitelist: '0123456789',
        });
        const roiRes = await worker.recognize(crop, {}, { text: true });
        totalFuelText = roiRes.data.text || '';
      }
    }

    let parsed = parseGaugeOcrResult(
      darkWords,
      darkRes.data.text || '',
      options,
      { totalFuelText }
    );

    // Pass 2: Light-background LCD fallback if either primary reading is still missing
    if (parsed.engineHours === null || parsed.fuelLeft === null) {
      onProgress?.({ stage: 'Running light-LCD pass…', progress: 92 });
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
