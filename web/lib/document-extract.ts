import zlib from "node:zlib";

const MAX_DECODED_BYTES = 4_500_000;
const MAX_EXTRACTED_CHARS = 32_000;
const MAX_PDF_EMBEDDED_IMAGES = 5;
const MAX_SINGLE_EMBEDDED_JPEG_BYTES = 2_400_000;

export interface ExtractedExamMeta {
  title?: string;
  target_class?: string;
  subject?: string;
  duration_minutes?: number;
}

export interface ServerStructuredQuestion {
  section: string;
  question: string;
  option1: string;
  option2: string;
  option3: string;
  option4: string;
  answer: "A" | "B" | "C" | "D";
  answer_detected: boolean;
  explanation: string;
  mandatory: boolean;
  image_data?: string | null;
}

export interface StructuredParseResult {
  questions: ServerStructuredQuestion[];
  examMeta?: ExtractedExamMeta;
  confidence: number;
  needsAiRescue: boolean;
}

export interface ExtractedDocumentPayload {
  text: string;
  images: string[];
  structuredQuestions: ServerStructuredQuestion[];
  examMeta?: ExtractedExamMeta;
  confidence: number;
  needsAiRescue: boolean;
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number(n);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => {
      const code = parseInt(h, 16);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : "";
    });
}

/**
 * Pure-Node ZIP central-directory / local-header reader to extract matching entries from a .docx / .xlsx buffer.
 */
function extractAllZipEntries(buf: Buffer, matcher: (nameLower: string) => boolean): Array<{ name: string; data: Buffer }> {
  const found = new Map<string, Buffer>();
  const len = buf.length;
  const MAX_ENTRY_INFLATED_BYTES = 8 * 1024 * 1024;
  const MAX_TOTAL_INFLATED_BYTES = 24 * 1024 * 1024;
  let totalInflatedBytes = 0;

  // Prefer End of Central Directory (PK\x05\x06) when present because it handles data descriptors cleanly.
  const eocdSig = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
  const eocdPos = buf.lastIndexOf(eocdSig);
  if (eocdPos >= 0 && eocdPos + 22 <= len) {
    const cdSize = buf.readUInt32LE(eocdPos + 12);
    const cdOffset = buf.readUInt32LE(eocdPos + 16);
    let pos = cdOffset;
    const cdEnd = Math.min(len, cdOffset + cdSize);
    while (pos + 46 <= cdEnd && totalInflatedBytes < MAX_TOTAL_INFLATED_BYTES) {
      if (
        buf[pos] !== 0x50 ||
        buf[pos + 1] !== 0x4b ||
        buf[pos + 2] !== 0x01 ||
        buf[pos + 3] !== 0x02
      ) {
        break;
      }
      const method = buf.readUInt16LE(pos + 10);
      const compSize = buf.readUInt32LE(pos + 20);
      const nameLen = buf.readUInt16LE(pos + 28);
      const extraLen = buf.readUInt16LE(pos + 30);
      const commentLen = buf.readUInt16LE(pos + 32);
      const localHeaderOffset = buf.readUInt32LE(pos + 42);
      const entryName = buf.subarray(pos + 46, pos + 46 + nameLen).toString("utf8");
      const low = entryName.toLowerCase();
      if (matcher(low) && !found.has(low) && localHeaderOffset + 30 <= len) {
        const lhNameLen = buf.readUInt16LE(localHeaderOffset + 26);
        const lhExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
        const dStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
        const dEnd = Math.min(len, dStart + compSize);
        const raw = buf.subarray(dStart, dEnd);
        const budget = Math.min(MAX_ENTRY_INFLATED_BYTES, MAX_TOTAL_INFLATED_BYTES - totalInflatedBytes);
        if (budget > 0) {
          try {
            let out: Buffer | null = null;
            if (method === 0 && raw.length <= budget) out = raw;
            else if (method === 8) out = zlib.inflateRawSync(raw, { maxOutputLength: budget });
            if (out) {
              totalInflatedBytes += out.length;
              found.set(low, out);
            }
          } catch {
            // ignore corrupt or oversized entry
          }
        }
      }
      pos += 46 + nameLen + extraLen + commentLen;
    }
  }

  // Fallback scan of local file headers (PK\x03\x04) if EOCD yielded nothing
  if (found.size === 0) {
    let offset = 0;
    while (offset + 30 <= len && totalInflatedBytes < MAX_TOTAL_INFLATED_BYTES) {
      if (
        buf[offset] !== 0x50 ||
        buf[offset + 1] !== 0x4b ||
        buf[offset + 2] !== 0x03 ||
        buf[offset + 3] !== 0x04
      ) {
        break;
      }
      const flags = buf.readUInt16LE(offset + 6);
      const method = buf.readUInt16LE(offset + 8);
      let compSize = buf.readUInt32LE(offset + 18);
      const nameLen = buf.readUInt16LE(offset + 26);
      const extraLen = buf.readUInt16LE(offset + 28);
      const nameStart = offset + 30;
      const dataStart = nameStart + nameLen + extraLen;
      if (dataStart > len) break;
      const entryName = buf.subarray(nameStart, nameStart + nameLen).toString("utf8");
      const low = entryName.toLowerCase();

      if ((flags & 0x08) !== 0 && compSize === 0) {
        const nextSig = buf.indexOf(Buffer.from([0x50, 0x4b, 0x07, 0x08]), dataStart);
        if (nextSig > dataStart && nextSig + 16 <= len) {
          compSize = buf.readUInt32LE(nextSig + 8);
        } else {
          const nextLocal = buf.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]), dataStart);
          const nextCd = buf.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]), dataStart);
          const endPos = nextLocal > 0 ? nextLocal : nextCd > 0 ? nextCd : len;
          compSize = Math.max(0, endPos - dataStart);
        }
      }

      const dataEnd = Math.min(len, dataStart + compSize);
      if (matcher(low) && !found.has(low)) {
        const raw = buf.subarray(dataStart, dataEnd);
        const budget = Math.min(MAX_ENTRY_INFLATED_BYTES, MAX_TOTAL_INFLATED_BYTES - totalInflatedBytes);
        if (budget > 0) {
          try {
            let out: Buffer | null = null;
            if (method === 0 && raw.length <= budget) out = raw;
            else if (method === 8) out = zlib.inflateRawSync(raw, { maxOutputLength: budget });
            if (out) {
              totalInflatedBytes += out.length;
              found.set(low, out);
            }
          } catch {
            // ignore corrupt or oversized entry
          }
        }
      }

      let nextOffset = dataEnd;
      if ((flags & 0x08) !== 0 && nextOffset + 16 <= len) {
        if (
          buf[nextOffset] === 0x50 &&
          buf[nextOffset + 1] === 0x4b &&
          buf[nextOffset + 2] === 0x07 &&
          buf[nextOffset + 3] === 0x08
        ) {
          nextOffset += 16;
        }
      }
      if (nextOffset <= offset) break;
      offset = nextOffset;
    }
  }

  return Array.from(found.entries()).map(([name, data]) => ({ name, data }));
}

function extractZipEntry(buf: Buffer, targetName: string): Buffer | null {
  const lowTarget = targetName.toLowerCase();
  const entries = extractAllZipEntries(buf, (n) => n === lowTarget);
  return entries.length ? entries[0].data : null;
}

function extractParagraphRuns(xmlFragment: string): string {
  const inner = xmlFragment
    .replace(/<w:tab\b[^>]*\/>/g, "\t")
    .replace(/<w:br\b[^>]*\/>/g, "\n")
    .replace(/<w:cr\b[^>]*\/>/g, "\n");
  const runs: string[] = [];
  // Preserve both normal Word text (<w:t>) and Office Math OMML text (<m:t>)
  const textRe = /<(?:w|m):t\b[^>]*>([\s\S]*?)<\/(?:w|m):t>/g;
  let tm: RegExpExecArray | null;
  while ((tm = textRe.exec(inner)) !== null) {
    runs.push(decodeXmlEntities(tm[1]));
  }
  return runs.join("").trim();
}

export function extractDocxText(buf: Buffer): string {
  const xmlBuf = extractZipEntry(buf, "word/document.xml");
  if (!xmlBuf) return "";
  const xml = xmlBuf.toString("utf8");
  const lines: string[] = [];
  const paraRe = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
  let m: RegExpExecArray | null;
  while ((m = paraRe.exec(xml)) !== null) {
    const paraText = extractParagraphRuns(m[1]);
    if (paraText) lines.push(paraText);
  }
  return lines.join("\n").slice(0, MAX_EXTRACTED_CHARS);
}

function excelColLettersToIndex(letters: string): number {
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    const code = letters.charCodeAt(i) - 64;
    if (code >= 1 && code <= 26) {
      idx = idx * 26 + code;
    }
  }
  return Math.max(0, idx - 1);
}

function parseSharedStringsXml(xml: string): string[] {
  const out: string[] = [];
  const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let sm: RegExpExecArray | null;
  while ((sm = siRe.exec(xml)) !== null) {
    const runs: string[] = [];
    const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let tm: RegExpExecArray | null;
    while ((tm = tRe.exec(sm[1])) !== null) {
      runs.push(decodeXmlEntities(tm[1]));
    }
    out.push(runs.join(""));
  }
  return out;
}

export function extractXlsxTextAndRows(buf: Buffer): { rows: string[][]; text: string } {
  const entries = extractAllZipEntries(
    buf,
    (n) => n === "xl/sharedstrings.xml" || /^xl\/worksheets\/sheet\d+\.xml$/i.test(n)
  );
  if (!entries.length) return { rows: [], text: "" };

  const ssEntry = entries.find((e) => e.name === "xl/sharedstrings.xml");
  const sharedStrings = ssEntry ? parseSharedStringsXml(ssEntry.data.toString("utf8")) : [];

  const sheetEntries = entries
    .filter((e) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(e.name))
    .sort((a, b) => {
      const na = parseInt(a.name.replace(/\D+/g, ""), 10) || 0;
      const nb = parseInt(b.name.replace(/\D+/g, ""), 10) || 0;
      return na - nb;
    });

  const allRows: string[][] = [];
  for (const sheet of sheetEntries) {
    const xml = sheet.data.toString("utf8");
    const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
    let rm: RegExpExecArray | null;
    while ((rm = rowRe.exec(xml)) !== null) {
      const rowCells: string[] = [];
      let fallbackCol = 0;
      const cellRe = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
      let cm: RegExpExecArray | null;
      while ((cm = cellRe.exec(rm[1])) !== null) {
        const attrs = cm[1];
        const inner = cm[2];
        const refMatch = /\br="([A-Z]+)\d+"/i.exec(attrs);
        const colIdx = refMatch ? excelColLettersToIndex(refMatch[1].toUpperCase()) : fallbackCol;
        fallbackCol = colIdx + 1;

        const typeMatch = /\bt="([^"]+)"/i.exec(attrs);
        const cellType = (typeMatch?.[1] || "").toLowerCase();
        let val = "";
        if (cellType === "s") {
          const vMatch = /<v[^>]*>([\s\S]*?)<\/v>/.exec(inner);
          const idx = vMatch ? parseInt(vMatch[1].trim(), 10) : -1;
          val = idx >= 0 && idx < sharedStrings.length ? sharedStrings[idx] : "";
        } else if (cellType === "inlinestr") {
          const runs: string[] = [];
          const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
          let tm: RegExpExecArray | null;
          while ((tm = tRe.exec(inner)) !== null) runs.push(decodeXmlEntities(tm[1]));
          val = runs.join("");
        } else {
          const vMatch = /<v[^>]*>([\s\S]*?)<\/v>/.exec(inner);
          val = vMatch ? decodeXmlEntities(vMatch[1]) : "";
        }
        while (rowCells.length <= colIdx) rowCells.push("");
        rowCells[colIdx] = val.trim();
      }
      if (rowCells.some((c) => c.length > 0)) {
        allRows.push(rowCells);
      }
    }
  }

  const text = allRows
    .map((r) => r.join("\t"))
    .join("\n")
    .slice(0, MAX_EXTRACTED_CHARS);
  return { rows: allRows, text };
}

function unescapePdfLiteral(raw: string): string {
  return raw
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")")
    .replace(/\\\\/g, "\\")
    .replace(/\\([0-7]{1,3})/g, (_m, oct) => String.fromCharCode(parseInt(oct, 8)));
}

function parseToUnicodeCMap(decoded: string, cmap: Map<string, string>) {
  // beginbfchar ... endbfchar: <0041> <0041>
  const bfcharRe = /beginbfchar([\s\S]*?)endbfchar/g;
  let m: RegExpExecArray | null;
  while ((m = bfcharRe.exec(decoded)) !== null) {
    const pairRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let pm: RegExpExecArray | null;
    while ((pm = pairRe.exec(m[1])) !== null) {
      const src = pm[1].toUpperCase();
      const dstHex = pm[2];
      let out = "";
      for (let i = 0; i + 4 <= dstHex.length; i += 4) {
        const cp = parseInt(dstHex.slice(i, i + 4), 16);
        if (cp >= 32) out += String.fromCharCode(cp);
      }
      if (!out && dstHex.length === 2) {
        const cp = parseInt(dstHex, 16);
        if (cp >= 32) out = String.fromCharCode(cp);
      }
      if (out) cmap.set(src, out);
    }
  }
  // beginbfrange ... endbfrange: <0020> <007E> <0020>
  const bfrangeRe = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((m = bfrangeRe.exec(decoded)) !== null) {
    const rangeRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let rm: RegExpExecArray | null;
    while ((rm = rangeRe.exec(m[1])) !== null) {
      const start = parseInt(rm[1], 16);
      const end = parseInt(rm[2], 16);
      let dst = parseInt(rm[3], 16);
      const width = rm[1].length;
      if (end >= start && end - start <= 256) {
        for (let code = start; code <= end; code++, dst++) {
          const key = code.toString(16).toUpperCase().padStart(width, "0");
          if (dst >= 32 && dst < 0xffff) cmap.set(key, String.fromCharCode(dst));
        }
      }
    }
  }
}

function extractTextOpsFromPdfContent(content: string, cmap?: Map<string, string>): string {
  const chunks: string[] = [];
  const btRe = /BT([\s\S]*?)ET/g;
  let bm: RegExpExecArray | null;
  while ((bm = btRe.exec(content)) !== null) {
    const block = bm[1];
    const parts: string[] = [];
    // Literal strings (...)Tj or TJ arrays [(...) -20 (...)]TJ
    const strRe = /\(((?:\\.|[^\\()])*)\)/g;
    let sm: RegExpExecArray | null;
    while ((sm = strRe.exec(block)) !== null) {
      const s = unescapePdfLiteral(sm[1]);
      if (s) parts.push(s);
    }
    // Hex strings <...>Tj
    if (!parts.length) {
      const hexRe = /<([0-9A-Fa-f]{2,})>/g;
      let hm: RegExpExecArray | null;
      while ((hm = hexRe.exec(block)) !== null) {
        const hex = hm[1].toUpperCase();
        let out = "";
        if (cmap && cmap.size > 0 && hex.length % 4 === 0) {
          let mappedAny = false;
          for (let i = 0; i + 4 <= hex.length; i += 4) {
            const k4 = hex.slice(i, i + 4);
            const mapped = cmap.get(k4);
            if (mapped) {
              out += mapped;
              mappedAny = true;
            }
          }
          if (!mappedAny && hex.length % 2 === 0) {
            for (let i = 0; i + 2 <= hex.length; i += 2) {
              const mapped = cmap.get(hex.slice(i, i + 2));
              if (mapped) out += mapped;
            }
          }
        }
        if (!out) {
          const step = hex.startsWith("FEFF") ? 4 : 2;
          const start = step === 4 ? 4 : 0;
          for (let i = start; i + step <= hex.length; i += step) {
            const code = parseInt(hex.slice(i, i + step), 16);
            if (code >= 32 && code < 127) out += String.fromCharCode(code);
          }
        }
        if (out.trim()) parts.push(out);
      }
    }
    const line = parts.join(" ").replace(/\s+/g, " ").trim();
    if (line) chunks.push(line);
  }
  return chunks.join("\n");
}

export function extractPdfText(buf: Buffer): string {
  const rawLatin = buf.toString("latin1");
  const decodedStreams: string[] = [];
  const cmap = new Map<string, string>();

  // 1. Decompress FlateDecode streams (bounded to prevent decompression bombs)
  const MAX_PDF_STREAM_INFLATED_BYTES = 8 * 1024 * 1024;
  const MAX_PDF_TOTAL_INFLATED_BYTES = 24 * 1024 * 1024;
  let totalPdfInflated = 0;
  const streamRe = /stream\r?\n([\s\S]*?)\r?\n?endstream/g;
  let sm: RegExpExecArray | null;
  while ((sm = streamRe.exec(rawLatin)) !== null && totalPdfInflated < MAX_PDF_TOTAL_INFLATED_BYTES) {
    const streamSlice = Buffer.from(sm[1], "latin1");
    // Skip raw JPEG streams from text decoding
    if (streamSlice.length >= 3 && streamSlice[0] === 0xff && streamSlice[1] === 0xd8 && streamSlice[2] === 0xff) {
      continue;
    }
    const budget = Math.min(MAX_PDF_STREAM_INFLATED_BYTES, MAX_PDF_TOTAL_INFLATED_BYTES - totalPdfInflated);
    if (budget <= 0) break;
    let decoded = "";
    try {
      const out = zlib.inflateSync(streamSlice, { maxOutputLength: budget });
      totalPdfInflated += out.length;
      decoded = out.toString("latin1");
    } catch {
      try {
        const out = zlib.inflateRawSync(streamSlice, { maxOutputLength: budget });
        totalPdfInflated += out.length;
        decoded = out.toString("latin1");
      } catch {
        decoded = sm[1].slice(0, budget);
      }
    }
    if (decoded.includes("beginbfchar") || decoded.includes("beginbfrange")) {
      parseToUnicodeCMap(decoded, cmap);
    }
    if (decoded.includes("BT") && decoded.includes("ET")) {
      decodedStreams.push(decoded);
    }
  }

  const pieces: string[] = [];
  for (const decoded of decodedStreams) {
    const txt = extractTextOpsFromPdfContent(decoded, cmap);
    if (txt) pieces.push(txt);
    if (pieces.join("\n").length >= MAX_EXTRACTED_CHARS) break;
  }

  // 2. Also scan uncompressed root text blocks if needed
  if (!pieces.length && rawLatin.includes("BT") && rawLatin.includes("ET")) {
    const txt = extractTextOpsFromPdfContent(rawLatin, cmap);
    if (txt) pieces.push(txt);
  }

  return pieces
    .join("\n")
    .replace(/[^\x09\x0A\x0D\x20-\x7E\u00A0-\u024F\u0370-\u03FF\u2000-\u22FF]/g, " ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_EXTRACTED_CHARS);
}

/**
 * Extracts embedded JPEG page images (/DCTDecode streams) from scanned PDFs so Vision AI can read them.
 */
export function extractPdfEmbeddedJpegs(buf: Buffer, maxImages = MAX_PDF_EMBEDDED_IMAGES): string[] {
  const images: string[] = [];
  const seenLengths = new Set<string>();
  const soi = Buffer.from([0xff, 0xd8, 0xff]);
  const eoi = Buffer.from([0xff, 0xd9]);

  let searchFrom = 0;
  while (searchFrom < buf.length && images.length < maxImages) {
    const start = buf.indexOf(soi, searchFrom);
    if (start === -1) break;
    // Find nearest endstream after start to bound the JPEG cleanly
    const endStreamPos = buf.indexOf(Buffer.from("endstream", "ascii"), start);
    const searchLimit = endStreamPos > start ? endStreamPos : Math.min(buf.length, start + MAX_SINGLE_EMBEDDED_JPEG_BYTES);
    const endIdx = buf.lastIndexOf(eoi, searchLimit);
    if (endIdx > start + 12 && endIdx - start + 2 <= MAX_SINGLE_EMBEDDED_JPEG_BYTES) {
      const jpegSlice = buf.subarray(start, endIdx + 2);
      const sigKey = `${jpegSlice.length}:${jpegSlice.subarray(0, 16).toString("hex")}`;
      if (!seenLengths.has(sigKey)) {
        seenLengths.add(sigKey);
        images.push(`data:image/jpeg;base64,${jpegSlice.toString("base64")}`);
      }
      searchFrom = endIdx + 2;
    } else {
      searchFrom = start + 3;
    }
  }
  return images;
}

function normalizeAnswerLetter(
  raw: unknown,
  o1: string,
  o2: string,
  o3: string,
  o4: string
): { letter: "A" | "B" | "C" | "D"; detected: boolean } {
  const s = String(raw ?? "").trim();
  if (!s) return { letter: "A", detected: false };
  // Match exact option text first so answers like "A vector quantity" (in option B) aren't misclassified as "A"
  const low = s.toLowerCase();
  if (o1 && low === o1.trim().toLowerCase()) return { letter: "A", detected: true };
  if (o2 && low === o2.trim().toLowerCase()) return { letter: "B", detected: true };
  if (o3 && low === o3.trim().toLowerCase()) return { letter: "C", detected: true };
  if (o4 && low === o4.trim().toLowerCase()) return { letter: "D", detected: true };
  const clean = s
    .replace(/^(?:OPTION|OPT|ANSWER|ANS|CORRECT\s*ANSWER|KEY)\s*[:=\-]?\s*/i, "")
    .replace(/^[\s()[\].:-]+|[\s()[\].:-]+$/g, "");
  const cleanLow = clean.toLowerCase();
  if (o1 && cleanLow === o1.trim().toLowerCase()) return { letter: "A", detected: true };
  if (o2 && cleanLow === o2.trim().toLowerCase()) return { letter: "B", detected: true };
  if (o3 && cleanLow === o3.trim().toLowerCase()) return { letter: "C", detected: true };
  if (o4 && cleanLow === o4.trim().toLowerCase()) return { letter: "D", detected: true };
  const up = clean.toUpperCase();
  if (up === "A" || up === "1") return { letter: "A", detected: true };
  if (up === "B" || up === "2") return { letter: "B", detected: true };
  if (up === "C" || up === "3") return { letter: "C", detected: true };
  if (up === "D" || up === "4") return { letter: "D", detected: true };
  const lead = up.match(/^\(?([A-D])\)?[.):\-]+(?:\s|$)/);
  if (lead) return { letter: lead[1] as "A" | "B" | "C" | "D", detected: true };
  return { letter: "A", detected: false };
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const s = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  // Detect tab-separated tables when no commas exist on first line
  const firstLine = s.split("\n")[0] || "";
  const delim = !firstLine.includes(",") && firstLine.includes("\t") ? "\t" : ",";

  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQuotes) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"' && field.length === 0) {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n") {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  return rows;
}

export function parseTableRowsToStructuredQuestions(
  rows: string[][],
  defaultSection = "Section A"
): ServerStructuredQuestion[] {
  if (!rows || rows.length < 2) return [];
  const header = rows[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, ""));

  const findCol = (aliases: string[]): number => {
    for (const a of aliases) {
      const idx = header.indexOf(a);
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const qIdx = findCol(["question", "question_text", "stem", "prompt", "q"]);
  const aIdx = findCol(["option_a", "option1", "option_1", "a", "opt_a", "choice_a"]);
  const bIdx = findCol(["option_b", "option2", "option_2", "b", "opt_b", "choice_b"]);
  const cIdx = findCol(["option_c", "option3", "option_3", "c", "opt_c", "choice_c"]);
  const dIdx = findCol(["option_d", "option4", "option_4", "d", "opt_d", "choice_d"]);
  const ansIdx = findCol(["correct_answer", "correct_option", "answer", "correct", "ans", "key"]);
  const secIdx = findCol(["section", "section_name", "part", "topic"]);
  const expIdx = findCol(["explanation", "rationale", "solution", "note"]);
  const mandIdx = findCol(["mandatory", "required"]);

  if (qIdx === -1 || aIdx === -1 || bIdx === -1) return [];

  const out: ServerStructuredQuestion[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const q = String(r[qIdx] || "").trim();
    const o1 = String(r[aIdx] || "").trim();
    const o2 = String(r[bIdx] || "").trim();
    const o3 = cIdx >= 0 ? String(r[cIdx] || "").trim() : "";
    const o4 = dIdx >= 0 ? String(r[dIdx] || "").trim() : "";
    if (!q || (!o1 && !o2)) continue;
    const ans = normalizeAnswerLetter(ansIdx >= 0 ? r[ansIdx] : "", o1, o2, o3, o4);
    const sec = (secIdx >= 0 ? String(r[secIdx] || "").trim() : "") || defaultSection;
    const exp = expIdx >= 0 ? String(r[expIdx] || "").trim() : "";
    const mandRaw = mandIdx >= 0 ? String(r[mandIdx] || "").trim().toLowerCase() : "";
    out.push({
      section: sec,
      question: q,
      option1: o1,
      option2: o2,
      option3: o3,
      option4: o4,
      answer: ans.letter,
      answer_detected: ans.detected,
      explanation: exp,
      mandatory: mandRaw === "yes" || mandRaw === "true" || mandRaw === "1",
      image_data: null,
    });
  }
  return out;
}

function tryParseJsonStructuredQuestions(rawText: string, defaultSection = "Section A"): StructuredParseResult | null {
  const trimmed = rawText.trim().replace(/^\uFEFF/, "");
  if (!(trimmed.startsWith("{") || trimmed.startsWith("["))) return null;
  let obj: any;
  try {
    obj = JSON.parse(trimmed);
  } catch {
    return null;
  }

  let examMeta: ExtractedExamMeta | undefined;
  let rawQs: unknown[] = [];

  if (Array.isArray(obj)) {
    rawQs = obj;
  } else if (obj && typeof obj === "object") {
    if (Array.isArray(obj.questions)) rawQs = obj.questions;
    else if (obj.exam && Array.isArray(obj.exam.questions)) rawQs = obj.exam.questions;

    const metaSrc = obj.exam && typeof obj.exam === "object" ? obj.exam : obj;
    const title = String(metaSrc.title || metaSrc.name || metaSrc.exam_name || "").trim();
    const targetClass = String(metaSrc.target_class || metaSrc.exam_class || metaSrc.class_name || metaSrc.class || "").trim();
    const subject = String(metaSrc.subject || metaSrc.subject_tag || "").trim();
    const durRaw = Number(metaSrc.duration_minutes ?? metaSrc.duration ?? 0);
    if (title || targetClass || subject || durRaw > 0) {
      examMeta = {
        ...(title ? { title } : {}),
        ...(targetClass ? { target_class: targetClass } : {}),
        ...(subject ? { subject } : {}),
        ...(durRaw > 0 ? { duration_minutes: durRaw } : {}),
      };
    }
  }

  const questions: ServerStructuredQuestion[] = [];
  for (const item of rawQs) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const qObj = item as Record<string, unknown>;
    const q = String(qObj.question ?? qObj.question_text ?? qObj.text ?? "").trim();
    let o1 = String(qObj.option1 ?? qObj.option_a ?? qObj.a ?? qObj.A ?? "").trim();
    let o2 = String(qObj.option2 ?? qObj.option_b ?? qObj.b ?? qObj.B ?? "").trim();
    let o3 = String(qObj.option3 ?? qObj.option_c ?? qObj.c ?? qObj.C ?? "").trim();
    let o4 = String(qObj.option4 ?? qObj.option_d ?? qObj.d ?? qObj.D ?? "").trim();
    if (!o1 && !o2 && Array.isArray(qObj.options)) {
      o1 = String(qObj.options[0] ?? "").trim();
      o2 = String(qObj.options[1] ?? "").trim();
      o3 = String(qObj.options[2] ?? "").trim();
      o4 = String(qObj.options[3] ?? "").trim();
    }
    if (!q || (!o1 && !o2)) continue;
    const ans = normalizeAnswerLetter(
      qObj.answer ?? qObj.correct_option ?? qObj.correct_answer ?? qObj.correct,
      o1,
      o2,
      o3,
      o4
    );
    questions.push({
      section: String(qObj.section_name ?? qObj.section ?? defaultSection).trim() || defaultSection,
      question: q,
      option1: o1,
      option2: o2,
      option3: o3,
      option4: o4,
      answer: ans.letter,
      answer_detected: ans.detected,
      explanation: String(qObj.explanation ?? "").trim(),
      mandatory: Boolean(qObj.mandatory),
      image_data: typeof qObj.image_data === "string" ? qObj.image_data : null,
    });
  }

  if (!questions.length) return null;
  const missingAns = questions.filter((q) => !q.answer_detected).length;
  return {
    questions,
    examMeta,
    confidence: missingAns === 0 ? 100 : 88,
    needsAiRescue: false,
  };
}

function parseNumberedMcqText(rawText: string, defaultSection = "Section A"): StructuredParseResult {
  const lines = rawText
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  let currentSection = defaultSection;
  const questions: ServerStructuredQuestion[] = [];
  let cur: {
    section: string;
    question: string;
    opts: Record<"A" | "B" | "C" | "D", string>;
    answerRaw: string;
    explanation: string;
  } | null = null;

  const flush = () => {
    if (!cur) return;
    const o1 = cur.opts.A.trim();
    const o2 = cur.opts.B.trim();
    const o3 = cur.opts.C.trim();
    const o4 = cur.opts.D.trim();
    if (cur.question.trim() && o1 && o2) {
      const ans = normalizeAnswerLetter(cur.answerRaw, o1, o2, o3, o4);
      questions.push({
        section: cur.section || defaultSection,
        question: cur.question.trim(),
        option1: o1,
        option2: o2,
        option3: o3,
        option4: o4,
        answer: ans.letter,
        answer_detected: ans.detected,
        explanation: cur.explanation.trim(),
        mandatory: false,
        image_data: null,
      });
    }
    cur = null;
  };

  const sectionRe = /^(?:SECTION|PART)\s+[A-Z0-9]+(?:\s*[:.\-]\s*.*)?$/i;
  const qStartRe = /^(?:Q(?:uestion)?\s*)?(\d{1,3})\s*[.):\-]\s+(.+)$/i;
  const optRe = /^\(?([A-D])\)?\s*[.):\-]\s+(.+)$/i;
  const ansRe = /^(?:Correct\s+)?(?:Answer|Ans|Key)\s*[:=\-]?\s*(.+)$/i;
  const expRe = /^(?:Explanation|Solution|Note)\s*[:=\-]\s*(.+)$/i;

  // Handle inline options on a single line like: A. Foo  B. Bar  C. Baz  D. Qux
  const splitInlineOptions = (line: string): Array<["A" | "B" | "C" | "D", string]> => {
    const matches: Array<{ idx: number; letter: "A" | "B" | "C" | "D"; textStart: number }> = [];
    const re = /(?:^|\s{2,}|\t)\(?([A-D])\)?[.):\-]\s+/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line)) !== null) {
      matches.push({
        idx: m.index,
        letter: m[1].toUpperCase() as "A" | "B" | "C" | "D",
        textStart: m.index + m[0].length,
      });
    }
    if (matches.length < 2) return [];
    const pairs: Array<["A" | "B" | "C" | "D", string]> = [];
    for (let i = 0; i < matches.length; i++) {
      const end = i + 1 < matches.length ? matches[i + 1].idx : line.length;
      pairs.push([matches[i].letter, line.slice(matches[i].textStart, end).trim()]);
    }
    return pairs;
  };

  for (const line of lines) {
    if (sectionRe.test(line)) {
      flush();
      currentSection = line.slice(0, 80);
      continue;
    }

    const am = ansRe.exec(line);
    if (am && cur) {
      cur.answerRaw = am[1].trim();
      continue;
    }

    const em = expRe.exec(line);
    if (em && cur) {
      cur.explanation = em[1].trim();
      continue;
    }

    const qm = qStartRe.exec(line);
    if (qm) {
      flush();
      cur = {
        section: currentSection,
        question: qm[2].trim(),
        opts: { A: "", B: "", C: "", D: "" },
        answerRaw: "",
        explanation: "",
      };
      continue;
    }

    if (cur) {
      const inlinePairs = splitInlineOptions(line);
      if (inlinePairs.length >= 2) {
        for (const [ltr, txt] of inlinePairs) {
          cur.opts[ltr] = txt;
        }
        continue;
      }

      const om = optRe.exec(line);
      if (om) {
        const ltr = om[1].toUpperCase() as "A" | "B" | "C" | "D";
        let val = om[2].trim();
        // Detect asterisk/tick answer marker like "*3" or "3 (correct)"
        if (val.startsWith("*") || /\(\s*correct\s*\)$/i.test(val)) {
          val = val.replace(/^\*\s*/, "").replace(/\(\s*correct\s*\)$/i, "").trim();
          if (!cur.answerRaw) cur.answerRaw = ltr;
        }
        cur.opts[ltr] = val;
        continue;
      }

      // Continuation of question text before options start
      if (!cur.opts.A && !cur.opts.B) {
        cur.question += " " + line;
      }
    }
  }
  flush();

  if (!questions.length) {
    return { questions: [], confidence: 0, needsAiRescue: true };
  }
  const detectedCount = questions.filter((q) => q.answer_detected).length;
  const ratio = detectedCount / questions.length;
  const confidence = ratio >= 0.8 ? 92 : 78;
  return {
    questions,
    confidence,
    needsAiRescue: false,
  };
}

export function parseStructuredQuestionsFromText(rawText: string, defaultSection = "Section A"): StructuredParseResult {
  const clean = String(rawText || "").trim();
  if (!clean) return { questions: [], confidence: 0, needsAiRescue: true };

  // 1. JSON (Mobile export or Web/Desktop export)
  const jsonRes = tryParseJsonStructuredQuestions(clean, defaultSection);
  if (jsonRes && jsonRes.questions.length > 0) return jsonRes;

  // 2. CSV / TSV table
  const csvRows = parseCsvRows(clean);
  const csvQs = parseTableRowsToStructuredQuestions(csvRows, defaultSection);
  if (csvQs.length > 0) {
    const missingAns = csvQs.filter((q) => !q.answer_detected).length;
    return {
      questions: csvQs,
      confidence: missingAns === 0 ? 98 : 85,
      needsAiRescue: false,
    };
  }

  // 3. Numbered MCQs
  return parseNumberedMcqText(clean, defaultSection);
}

/**
 * Unified server-side document extractor for .docx, .xlsx, .pdf (including scanned JPEG pages), .csv, .json, .txt, .md, .rtf.
 * Never returns raw binary ZIP/PDF bytes as text.
 */
export function extractDocumentFromBase64(base64Input: string, filename = ""): ExtractedDocumentPayload {
  const cleaned = String(base64Input || "")
    .replace(/^data:[^;]+;base64,/i, "")
    .replace(/\s+/g, "");
  if (!cleaned) {
    return { text: "", images: [], structuredQuestions: [], confidence: 0, needsAiRescue: true };
  }
  const approxBytes = Math.floor((cleaned.length * 3) / 4);
  if (approxBytes > MAX_DECODED_BYTES) {
    return { text: "", images: [], structuredQuestions: [], confidence: 0, needsAiRescue: true };
  }
  const buf = Buffer.from(cleaned, "base64");
  if (!buf.length) {
    return { text: "", images: [], structuredQuestions: [], confidence: 0, needsAiRescue: true };
  }

  const lower = filename.toLowerCase();
  const isZip = buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
  const isPdf = buf.length >= 4 && buf.subarray(0, 4).toString("ascii") === "%PDF";

  // 1. XLSX spreadsheet
  if (lower.endsWith(".xlsx") || (isZip && extractZipEntry(buf, "xl/workbook.xml") !== null)) {
    const { rows, text } = extractXlsxTextAndRows(buf);
    const tabQs = parseTableRowsToStructuredQuestions(rows);
    if (tabQs.length > 0) {
      return {
        text,
        images: [],
        structuredQuestions: tabQs,
        confidence: 98,
        needsAiRescue: false,
      };
    }
    const parsed = parseStructuredQuestionsFromText(text);
    return {
      text,
      images: [],
      structuredQuestions: parsed.questions,
      examMeta: parsed.examMeta,
      confidence: parsed.confidence,
      needsAiRescue: parsed.questions.length === 0,
    };
  }

  // 2. DOCX document
  if (lower.endsWith(".docx") || (isZip && extractZipEntry(buf, "word/document.xml") !== null)) {
    const text = extractDocxText(buf);
    const parsed = parseStructuredQuestionsFromText(text);
    return {
      text,
      images: [],
      structuredQuestions: parsed.questions,
      examMeta: parsed.examMeta,
      confidence: parsed.confidence,
      needsAiRescue: parsed.questions.length === 0,
    };
  }

  // Unknown ZIP binary — never return raw PK binary bytes
  if (isZip) {
    const xlsxTry = extractXlsxTextAndRows(buf);
    if (xlsxTry.text) {
      const tabQs = parseTableRowsToStructuredQuestions(xlsxTry.rows);
      return {
        text: xlsxTry.text,
        images: [],
        structuredQuestions: tabQs,
        confidence: tabQs.length ? 98 : 0,
        needsAiRescue: tabQs.length === 0,
      };
    }
    return { text: "", images: [], structuredQuestions: [], confidence: 0, needsAiRescue: true };
  }

  // 3. PDF document (text + embedded scanned JPEG page fallback)
  if (lower.endsWith(".pdf") || isPdf) {
    const text = extractPdfText(buf);
    const images = text.length < 120 ? extractPdfEmbeddedJpegs(buf) : [];
    const parsed = text ? parseStructuredQuestionsFromText(text) : { questions: [], confidence: 0, needsAiRescue: true };
    return {
      text,
      images,
      structuredQuestions: parsed.questions,
      examMeta: parsed.examMeta,
      confidence: parsed.confidence,
      needsAiRescue: parsed.questions.length === 0,
    };
  }

  // 4. Plain text / CSV / JSON / RTF / Markdown
  let text = buf.toString("utf8").slice(0, MAX_EXTRACTED_CHARS).trim();
  if (lower.endsWith(".rtf") || text.startsWith("{\\rtf")) {
    text = text
      .replace(/\\par[d]?\b/g, "\n")
      .replace(/\\line\b/g, "\n")
      .replace(/\\tab\b/g, "\t")
      .replace(/\\'[0-9a-f]{2}/gi, (m) => String.fromCharCode(parseInt(m.slice(2), 16)))
      .replace(/\\[a-z]+-?\d* ?/gi, "")
      .replace(/[{}]/g, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  const parsed = parseStructuredQuestionsFromText(text);
  return {
    text,
    images: [],
    structuredQuestions: parsed.questions,
    examMeta: parsed.examMeta,
    confidence: parsed.confidence,
    needsAiRescue: parsed.questions.length === 0,
  };
}

/**
 * Extracts readable UTF-8 text from a base64-encoded .docx, .xlsx, .pdf, .txt, .csv, .md, .rtf, or .json document.
 * Never falls through to raw binary bytes for ZIP/PDF archives.
 */
export function extractTextFromBase64Document(base64Input: string, filename = ""): string {
  return extractDocumentFromBase64(base64Input, filename).text;
}
