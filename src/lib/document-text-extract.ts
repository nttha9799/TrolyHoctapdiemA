/**
 * Zero-dependency client & server-compatible helpers for extracting text/CSV from
 * uploaded `.docx`, `.xlsx`, `.csv`, `.txt`/`.md` files and compressing images for Gemini Vision OCR.
 */

interface ZipEntryRecord {
  name: string;
  compressionMethod: number;
  compressedSize: number;
  localHeaderOffset: number;
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec: string) =>
      String.fromCodePoint(Number.parseInt(dec, 10))
    )
    .replace(/&amp;/g, "&");
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function readZipCentralDirectory(bytes: Uint8Array): ZipEntryRecord[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder("utf-8");

  // Search End of Central Directory signature (0x06054b50) from end
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65558);
  for (let i = bytes.length - 22; i >= minOffset; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error("Tệp không đúng định dạng nén Office (.docx/.xlsx).");
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const entries: ZipEntryRecord[] = [];
  let cursor = cdOffset;

  for (let i = 0; i < totalEntries; i += 1) {
    if (cursor + 46 > bytes.length || view.getUint32(cursor, true) !== 0x02014b50) {
      break;
    }
    const compressionMethod = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const fileNameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);
    const nameBytes = bytes.subarray(cursor + 46, cursor + 46 + fileNameLen);
    const name = decoder.decode(nameBytes);

    entries.push({
      name,
      compressionMethod,
      compressedSize,
      localHeaderOffset,
    });
    cursor += 46 + fileNameLen + extraLen + commentLen;
  }

  return entries;
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "function") {
    const stream = new DecompressionStream("deflate-raw");
    const writer = stream.writable.getWriter();
    const copy = new Uint8Array(compressed.byteLength);
    copy.set(compressed);
    void writer.write(copy).then(() => writer.close());
    const resp = new Response(stream.readable);
    const ab = await resp.arrayBuffer();
    return new Uint8Array(ab);
  }

  // Node fallback (e.g. Vitest jsdom environment)
  const zlibMod = await import(/* webpackIgnore: true */ "zlib");
  const inflated = zlibMod.inflateRawSync(Buffer.from(compressed));
  return new Uint8Array(inflated.buffer, inflated.byteOffset, inflated.byteLength);
}

async function readZipEntryText(
  bytes: Uint8Array,
  entry: ZipEntryRecord
): Promise<string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const offset = entry.localHeaderOffset;
  if (offset + 30 > bytes.length || view.getUint32(offset, true) !== 0x04034b50) {
    throw new Error(`Không đọc được mục "${entry.name}" trong file nén.`);
  }
  const fileNameLen = view.getUint16(offset + 26, true);
  const extraLen = view.getUint16(offset + 28, true);
  const dataStart = offset + 30 + fileNameLen + extraLen;
  const compressed = bytes.subarray(dataStart, dataStart + entry.compressedSize);

  let raw: Uint8Array;
  if (entry.compressionMethod === 0) {
    raw = compressed;
  } else if (entry.compressionMethod === 8) {
    raw = await inflateRawBytes(compressed);
  } else {
    throw new Error(
      `Định dạng nén chưa được hỗ trợ trong "${entry.name}" (method ${entry.compressionMethod}).`
    );
  }

  return new TextDecoder("utf-8").decode(raw);
}

/**
 * Extracts readable text from a `.docx` file's `word/document.xml`, preserving
 * paragraph line breaks and table cell boundaries.
 */
export async function extractTextFromDocxArrayBuffer(
  buffer: ArrayBuffer
): Promise<string> {
  const bytes = new Uint8Array(buffer);
  const entries = readZipCentralDirectory(bytes);
  const docEntry = entries.find((e) => e.name === "word/document.xml");
  if (!docEntry) {
    throw new Error("Không tìm thấy nội dung word/document.xml trong file Word.");
  }

  const xml = await readZipEntryText(bytes, docEntry);
  const withBreaks = xml
    .replace(/<w:tab\s*\/>/g, "\t")
    .replace(/<w:br\s*\/>/g, "\n")
    .replace(/<\/w:tc>/g, " | ")
    .replace(/<\/w:tr>/g, "\n")
    .replace(/<\/w:p>/g, "\n");

  const stripped = withBreaks.replace(/<[^>]+>/g, "");
  const decoded = decodeXmlEntities(stripped);
  return decoded
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, " ").replace(/ \|\s*$/, "").trim())
    .filter((line) => line.length > 0)
    .join("\n");
}

function columnLettersToIndex(ref: string): number {
  const letters = ref.replace(/[^A-Z]/gi, "").toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i += 1) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

/**
 * Extracts worksheet data from an `.xlsx` file into RFC-4180 CSV text.
 */
export async function extractCsvFromXlsxArrayBuffer(
  buffer: ArrayBuffer
): Promise<string> {
  const bytes = new Uint8Array(buffer);
  const entries = readZipCentralDirectory(bytes);

  const sharedStrings: string[] = [];
  const ssEntry = entries.find((e) => e.name === "xl/sharedStrings.xml");
  if (ssEntry) {
    const ssXml = await readZipEntryText(bytes, ssEntry);
    const siMatches = ssXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g);
    for (const match of siMatches) {
      const inner = match[1] ?? "";
      const textParts: string[] = [];
      for (const tMatch of inner.matchAll(/<t(?:\s+[^>]*)?>([\s\S]*?)<\/t>/g)) {
        textParts.push(decodeXmlEntities(tMatch[1] ?? ""));
      }
      sharedStrings.push(textParts.join(""));
    }
  }

  const sheetEntries = entries
    .filter((e) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(e.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  if (sheetEntries.length === 0) {
    throw new Error("Không tìm thấy bảng tính (sheet) nào trong file Excel.");
  }

  // Read first non-empty worksheet (if multiple, append others cleanly)
  const allRows: string[][] = [];
  for (const sheetEntry of sheetEntries) {
    const sheetXml = await readZipEntryText(bytes, sheetEntry);
    const rowMatches = sheetXml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g);
    let hasData = false;

    for (const rowMatch of rowMatches) {
      const rowXml = rowMatch[1] ?? "";
      const rowCells: string[] = [];
      let nextCol = 0;

      for (const cMatch of rowXml.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
        const attrs = cMatch[1] ?? "";
        const body = cMatch[2] ?? "";
        const refMatch = /\br="([A-Z]+\d+)"/i.exec(attrs);
        const typeMatch = /\bt="([^"]+)"/i.exec(attrs);
        const colIdx = refMatch ? columnLettersToIndex(refMatch[1]) : nextCol;

        let val = "";
        const cellType = typeMatch?.[1] ?? "";
        if (cellType === "inlineStr") {
          const tMatch = /<t(?:\s+[^>]*)?>([\s\S]*?)<\/t>/.exec(body);
          val = decodeXmlEntities(tMatch?.[1] ?? "");
        } else {
          const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body);
          const rawV = decodeXmlEntities(vMatch?.[1] ?? "");
          if (cellType === "s") {
            const idx = Number.parseInt(rawV, 10);
            val = Number.isFinite(idx) && sharedStrings[idx] !== undefined
              ? sharedStrings[idx]
              : rawV;
          } else {
            val = rawV;
          }
        }

        while (rowCells.length < colIdx) {
          rowCells.push("");
        }
        rowCells[colIdx] = val.trim();
        nextCol = colIdx + 1;
      }

      if (rowCells.some((c) => c.length > 0)) {
        hasData = true;
        allRows.push(rowCells);
      }
    }

    if (hasData) {
      // Stop after first populated sheet to avoid mixing duplicate headers
      break;
    }
  }

  return allRows
    .map((row) => row.map((cell) => escapeCsvCell(cell)).join(","))
    .join("\n");
}

/**
 * Extracts text or CSV from an uploaded `.docx`, `.xlsx`, `.csv`, `.txt`, or `.md` file.
 */
export async function extractTextFromUploadedFile(
  file: File
): Promise<{ kind: "text" | "csv"; text: string }> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".docx")) {
    const ab = await file.arrayBuffer();
    return { kind: "text", text: await extractTextFromDocxArrayBuffer(ab) };
  }
  if (lower.endsWith(".xlsx")) {
    const ab = await file.arrayBuffer();
    return { kind: "csv", text: await extractCsvFromXlsxArrayBuffer(ab) };
  }
  if (lower.endsWith(".csv")) {
    return { kind: "csv", text: await file.text() };
  }
  if (lower.endsWith(".txt") || lower.endsWith(".md")) {
    return { kind: "text", text: await file.text() };
  }
  throw new Error(
    "Định dạng chưa hỗ trợ. Hãy chọn file .pdf, .docx, .xlsx, .csv, .txt hoặc ảnh."
  );
}

/**
 * Resizes and compresses an uploaded image for Gemini Vision OCR (max 1600px, JPEG q=0.85).
 */
export async function compressImageFileForOcr(file: File): Promise<{
  mimeType: "image/jpeg";
  data: string;
  previewUrl: string;
  name: string;
}> {
  if (!file || file.size <= 0) {
    throw new Error("Tệp ảnh trống hoặc không hợp lệ.");
  }

  let objectUrl: string | null = null;
  let bitmap: ImageBitmap | null = null;
  let imgEl: HTMLImageElement | null = null;
  let canvas: HTMLCanvasElement | null = null;

  try {
    let srcW = 0;
    let srcH = 0;

    if (typeof createImageBitmap === "function") {
      try {
        bitmap = await createImageBitmap(file);
        srcW = bitmap.width;
        srcH = bitmap.height;
      } catch {
        bitmap = null;
      }
    }

    if (!bitmap) {
      objectUrl = URL.createObjectURL(file);
      imgEl = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Không thể đọc ảnh đã chọn."));
        el.src = objectUrl!;
      });
      srcW = imgEl.naturalWidth;
      srcH = imgEl.naturalHeight;
    }

    const maxDim = 1600;
    const scale = Math.max(srcW, srcH) > maxDim ? maxDim / Math.max(srcW, srcH) : 1;
    const width = Math.max(1, Math.round(srcW * scale));
    const height = Math.max(1, Math.round(srcH * scale));

    canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Trình duyệt không hỗ trợ xử lý ảnh.");
    }

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    if (bitmap) {
      ctx.drawImage(bitmap, 0, 0, width, height);
    } else if (imgEl) {
      ctx.drawImage(imgEl, 0, 0, width, height);
    }

    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    const data = dataUrl.replace(/^data:image\/jpeg;base64,/i, "");
    const previewUrl = dataUrl;
    return {
      mimeType: "image/jpeg",
      data,
      previewUrl,
      name: file.name || "scan.jpg",
    };
  } finally {
    if (bitmap) {
      try {
        bitmap.close();
      } catch {
        // ignore
      }
    }
    if (imgEl) {
      imgEl.onload = null;
      imgEl.onerror = null;
      imgEl.src = "";
    }
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}
