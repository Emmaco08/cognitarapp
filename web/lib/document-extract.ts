import zlib from "node:zlib";

const MAX_DECODED_BYTES = 4_000_000;
const MAX_EXTRACTED_CHARS = 32_000;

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
 * Pure-Node ZIP central-directory / local-header reader to extract word/document.xml from a .docx buffer.
 */
function extractZipEntry(buf: Buffer, targetName: string): Buffer | null {
  let offset = 0;
  const len = buf.length;
  // Scan local file headers (PK\x03\x04)
  while (offset + 30 <= len) {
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

    // Handle data descriptor bit (bit 3) when compSize is 0 in local header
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
    if (entryName.toLowerCase() === targetName.toLowerCase()) {
      const raw = buf.subarray(dataStart, dataEnd);
      try {
        if (method === 0) return raw;
        if (method === 8) return zlib.inflateRawSync(raw);
      } catch {
        return null;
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

  // Fallback: locate via End of Central Directory (PK\x05\x06)
  const eocdSig = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
  const eocdPos = buf.lastIndexOf(eocdSig);
  if (eocdPos >= 0 && eocdPos + 22 <= len) {
    const cdSize = buf.readUInt32LE(eocdPos + 12);
    const cdOffset = buf.readUInt32LE(eocdPos + 16);
    let pos = cdOffset;
    const cdEnd = Math.min(len, cdOffset + cdSize);
    while (pos + 46 <= cdEnd) {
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
      if (entryName.toLowerCase() === targetName.toLowerCase() && localHeaderOffset + 30 <= len) {
        const lhNameLen = buf.readUInt16LE(localHeaderOffset + 26);
        const lhExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
        const dStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
        const dEnd = Math.min(len, dStart + compSize);
        const raw = buf.subarray(dStart, dEnd);
        try {
          if (method === 0) return raw;
          if (method === 8) return zlib.inflateRawSync(raw);
        } catch {
          return null;
        }
      }
      pos += 46 + nameLen + extraLen + commentLen;
    }
  }
  return null;
}

export function extractDocxText(buf: Buffer): string {
  const xmlBuf = extractZipEntry(buf, "word/document.xml");
  if (!xmlBuf) return "";
  const xml = xmlBuf.toString("utf8");
  const lines: string[] = [];
  const paraRe = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
  let m: RegExpExecArray | null;
  while ((m = paraRe.exec(xml)) !== null) {
    const inner = m[1]
      .replace(/<w:tab\b[^>]*\/>/g, "\t")
      .replace(/<w:br\b[^>]*\/>/g, "\n");
    const runs: string[] = [];
    const textRe = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g;
    let tm: RegExpExecArray | null;
    while ((tm = textRe.exec(inner)) !== null) {
      runs.push(decodeXmlEntities(tm[1]));
    }
    const paraText = runs.join("").trim();
    if (paraText) lines.push(paraText);
  }
  return lines.join("\n").slice(0, MAX_EXTRACTED_CHARS);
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

function extractTextOpsFromPdfContent(content: string): string {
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
      const hexRe = /<([0-9A-Fa-f]{4,})>/g;
      let hm: RegExpExecArray | null;
      while ((hm = hexRe.exec(block)) !== null) {
        const hex = hm[1];
        let out = "";
        const step = hex.startsWith("FEFF") || hex.startsWith("feff") ? 4 : 2;
        const start = step === 4 ? 4 : 0;
        for (let i = start; i + step <= hex.length; i += step) {
          const code = parseInt(hex.slice(i, i + step), 16);
          if (code >= 32 && code < 127) out += String.fromCharCode(code);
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
  const pieces: string[] = [];

  // 1. Decompress FlateDecode streams
  const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let sm: RegExpExecArray | null;
  while ((sm = streamRe.exec(rawLatin)) !== null) {
    const streamSlice = Buffer.from(sm[1], "latin1");
    let decoded = "";
    try {
      decoded = zlib.inflateSync(streamSlice).toString("latin1");
    } catch {
      try {
        decoded = zlib.inflateRawSync(streamSlice).toString("latin1");
      } catch {
        decoded = sm[1];
      }
    }
    if (decoded.includes("BT") && decoded.includes("ET")) {
      const txt = extractTextOpsFromPdfContent(decoded);
      if (txt) pieces.push(txt);
    }
    if (pieces.join("\n").length >= MAX_EXTRACTED_CHARS) break;
  }

  // 2. Also scan uncompressed root text blocks if needed
  if (!pieces.length && rawLatin.includes("BT")) {
    const txt = extractTextOpsFromPdfContent(rawLatin);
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
 * Extracts readable UTF-8 text from a base64-encoded .docx, .pdf, .txt, .csv, .md, or .json document.
 */
export function extractTextFromBase64Document(base64Input: string, filename = ""): string {
  const cleaned = String(base64Input || "")
    .replace(/^data:[^;]+;base64,/i, "")
    .replace(/\s+/g, "");
  if (!cleaned) return "";
  const approxBytes = Math.floor((cleaned.length * 3) / 4);
  if (approxBytes > MAX_DECODED_BYTES) {
    return "";
  }
  const buf = Buffer.from(cleaned, "base64");
  if (!buf.length) return "";

  const lower = filename.toLowerCase();
  const isZip = buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
  const isPdf = buf.length >= 4 && buf.subarray(0, 4).toString("ascii") === "%PDF";

  if (lower.endsWith(".docx") || isZip) {
    const docx = extractDocxText(buf);
    if (docx) return docx;
  }
  if (lower.endsWith(".pdf") || isPdf) {
    const pdf = extractPdfText(buf);
    if (pdf) return pdf;
  }
  return buf.toString("utf8").slice(0, MAX_EXTRACTED_CHARS).trim();
}
