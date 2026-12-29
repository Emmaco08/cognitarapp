/**
 * CogniTara Client-Side Zero-Cost Document Extractor & Smart Exam Parser.
 *
 * Layer 1 (100% local in the browser, $0 forever, works offline):
 * - Digital PDF (.pdf) via vendored Mozilla pdf.js (/vendor/pdfjs/pdf.min.js)
 *   with coordinate-sorted reading order (supports 2-column exam sheets) and
 *   automatic scanned-PDF detection + canvas JPEG rendering for Vision AI Rescue.
 * - Word (.docx) via zero-dependency browser-native ZIP + XML + OMML math -> KaTeX
 *   LaTeX + bold/underline/highlight answer detection + embedded diagram extraction.
 * - Excel (.xlsx) via zero-dependency browser-native ZIP + sheet XML reader.
 * - CSV (.csv), plain text (.txt, .md), RTF (.rtf), and images (.jpg, .png, .webp).
 */

export interface ParsedDocQuestion {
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

export interface LocalDocParseResult {
  filename: string;
  questions: ParsedDocQuestion[];
  sections: string[];
  confidence: number;
  needsAiRescue: boolean;
  missingAnswersCount: number;
  diagramsCount: number;
  sourceMode:
    | "local_pdf"
    | "local_docx"
    | "local_xlsx"
    | "local_csv"
    | "local_text"
    | "local_rtf"
    | "scan_needs_ai"
    | "ai_rescue";
  rawText: string;
  imagesForAi: string[];
  aiUsed?: boolean;
  aiProvider?: string;
  aiModel?: string;
  aiError?: string;
}

// ---------------------------------------------------------------------------
// 1. Minimal Zero-Dependency ZIP Reader (uses browser DecompressionStream)
// ---------------------------------------------------------------------------

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("This browser does not support native ZIP decompression. Please use a modern Chrome, Edge, Firefox, or Safari browser.");
  }
  const ds = new DecompressionStream("deflate-raw");
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  const writePromise = writer.write(copy).then(() => writer.close());
  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.byteLength;
    }
  }
  await writePromise;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

async function readZipEntries(buffer: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const decoder = new TextDecoder("utf-8");

  // Locate End of Central Directory signature (0x06054b50)
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error("Invalid Office file: ZIP directory not found.");
  }

  const cdEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const entries = new Map<string, Uint8Array>();

  for (let i = 0; i < cdEntries; i++) {
    if (cdOffset + 46 > bytes.length || view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const method = view.getUint16(cdOffset + 10, true);
    const compSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);
    const name = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith("/")) continue;
    if (localHeaderOffset + 30 > bytes.length) continue;
    const lhNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lhExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + compSize);

    if (method === 0) {
      entries.set(name, rawSlice);
    } else if (method === 8) {
      try {
        entries.set(name, await inflateRawBytes(rawSlice));
      } catch {
        // Skip unreadable entry cleanly
      }
    }
  }
  return entries;
}

// ---------------------------------------------------------------------------
// 2. Canvas Image Compressor (for phone photos, scanned PDFs, and Word diagrams)
// ---------------------------------------------------------------------------

export async function compressImageBlobToDataUrl(blob: Blob, maxDim = 1280, quality = 0.84): Promise<string | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        URL.revokeObjectURL(url);
        if (img.naturalWidth < 24 || img.naturalHeight < 24) {
          resolve(null);
          return;
        }
        let w = img.naturalWidth;
        let h = img.naturalHeight;
        if (Math.max(w, h) > maxDim) {
          const scale = maxDim / Math.max(w, h);
          w = Math.max(1, Math.round(w * scale));
          h = Math.max(1, Math.round(h * scale));
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", quality));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

// ---------------------------------------------------------------------------
// 3. Word (.docx) Extractor with OMML Math -> KaTeX & Embedded Diagrams
// ---------------------------------------------------------------------------

const OMML_SYMBOLS: Record<string, string> = {
  "\u00d7": "\\times ",
  "\u00f7": "\\div ",
  "\u00b1": "\\pm ",
  "\u2213": "\\mp ",
  "\u2264": "\\le ",
  "\u2265": "\\ge ",
  "\u2260": "\\ne ",
  "\u2248": "\\approx ",
  "\u221e": "\\infty ",
  "\u03c0": "\\pi ",
  "\u03b8": "\\theta ",
  "\u03b1": "\\alpha ",
  "\u03b2": "\\beta ",
  "\u03b3": "\\gamma ",
  "\u03b4": "\\delta ",
  "\u0394": "\\Delta ",
  "\u03bb": "\\lambda ",
  "\u03bc": "\\mu ",
  "\u03c3": "\\sigma ",
  "\u03a3": "\\Sigma ",
  "\u03c9": "\\omega ",
  "\u03a9": "\\Omega ",
  "\u00b0": "^\\circ ",
  "\u2192": "\\rightarrow ",
  "\u21cc": "\\rightleftharpoons ",
  "\u222b": "\\int ",
  "\u2211": "\\sum ",
};

function cleanOmmlText(txt: string): string {
  let out = "";
  for (const ch of txt) {
    out += OMML_SYMBOLS[ch] ?? ch;
  }
  return out;
}

function directChild(el: Element, localName: string): Element | null {
  for (let i = 0; i < el.children.length; i++) {
    if (el.children[i].localName === localName) return el.children[i];
  }
  return null;
}

function directChildren(el: Element, localName: string): Element[] {
  const out: Element[] = [];
  for (let i = 0; i < el.children.length; i++) {
    if (el.children[i].localName === localName) out.push(el.children[i]);
  }
  return out;
}

function ommlNodeToLatex(node: Element): string {
  const tag = node.localName;
  if (tag === "t") return cleanOmmlText(node.textContent || "");
  if (tag === "f") {
    const num = directChild(node, "num");
    const den = directChild(node, "den");
    return `\\frac{${num ? ommlChildrenToLatex(num).trim() : ""}}{${den ? ommlChildrenToLatex(den).trim() : ""}}`;
  }
  if (tag === "sSup") {
    const e = directChild(node, "e");
    const sup = directChild(node, "sup");
    return `${e ? ommlChildrenToLatex(e).trim() : ""}^{${sup ? ommlChildrenToLatex(sup).trim() : ""}}`;
  }
  if (tag === "sSub") {
    const e = directChild(node, "e");
    const sub = directChild(node, "sub");
    return `${e ? ommlChildrenToLatex(e).trim() : ""}_{${sub ? ommlChildrenToLatex(sub).trim() : ""}}`;
  }
  if (tag === "sSubSup") {
    const e = directChild(node, "e");
    const sub = directChild(node, "sub");
    const sup = directChild(node, "sup");
    return `${e ? ommlChildrenToLatex(e).trim() : ""}_{${sub ? ommlChildrenToLatex(sub).trim() : ""}}^{${sup ? ommlChildrenToLatex(sup).trim() : ""}}`;
  }
  if (tag === "rad") {
    const deg = directChild(node, "deg");
    const e = directChild(node, "e");
    const degTxt = deg ? ommlChildrenToLatex(deg).trim() : "";
    const bodyTxt = e ? ommlChildrenToLatex(e).trim() : "";
    return degTxt ? `\\sqrt[${degTxt}]{${bodyTxt}}` : `\\sqrt{${bodyTxt}}`;
  }
  if (tag === "d") {
    const pr = directChild(node, "dPr");
    const begEl = pr ? directChild(pr, "begChr") : null;
    const endEl = pr ? directChild(pr, "endChr") : null;
    const beg = begEl?.getAttribute("m:val") || begEl?.getAttribute("val") || "(";
    const end = endEl?.getAttribute("m:val") || endEl?.getAttribute("val") || ")";
    const parts = directChildren(node, "e").map((c) => ommlChildrenToLatex(c).trim());
    return `${beg}${parts.join(", ")}${end}`;
  }
  if (["rPr", "ctrlPr", "fPr", "radPr", "dPr", "naryPr", "accPr", "sSupPr", "sSubPr", "sSubSupPr"].includes(tag)) {
    return "";
  }
  return ommlChildrenToLatex(node);
}

function ommlChildrenToLatex(node: Element): string {
  let out = "";
  for (let i = 0; i < node.children.length; i++) {
    out += ommlNodeToLatex(node.children[i]);
  }
  return out;
}

async function extractDocxInBrowser(buffer: ArrayBuffer): Promise<{
  text: string;
  markedLines: Record<number, boolean>;
  lineImages: Record<number, string>;
}> {
  const entries = await readZipEntries(buffer);
  const docBytes = entries.get("word/document.xml");
  if (!docBytes) throw new Error("Invalid Word (.docx) file: missing word/document.xml.");

  const decoder = new TextDecoder("utf-8");
  const parser = new DOMParser();

  // Read relationships for embedded diagrams
  const rels = new Map<string, string>();
  const relBytes = entries.get("word/_rels/document.xml.rels");
  if (relBytes) {
    const relXml = parser.parseFromString(decoder.decode(relBytes), "application/xml");
    const relNodes = Array.from(relXml.getElementsByTagName("*")).filter((el) => el.localName === "Relationship");
    for (const rn of relNodes) {
      const id = rn.getAttribute("Id") || "";
      const target = rn.getAttribute("Target") || "";
      if (id && target) rels.set(id, target);
    }
  }

  const imageCache = new Map<string, string | null>();
  async function getMediaDataUrl(rid: string): Promise<string | null> {
    if (imageCache.has(rid)) return imageCache.get(rid) || null;
    const target = rels.get(rid);
    if (!target) {
      imageCache.set(rid, null);
      return null;
    }
    let norm = target.replace(/^\/+/, "");
    if (!norm.startsWith("word/")) norm = "word/" + norm;
    const imgBytes = entries.get(norm);
    if (!imgBytes) {
      imageCache.set(rid, null);
      return null;
    }
    const mime = norm.endsWith(".png") ? "image/png" : norm.endsWith(".webp") ? "image/webp" : "image/jpeg";
    const copy = new Uint8Array(imgBytes.byteLength);
    copy.set(imgBytes);
    const compressed = await compressImageBlobToDataUrl(new Blob([copy], { type: mime }), 1200, 0.84);
    imageCache.set(rid, compressed);
    return compressed;
  }

  const docXml = parser.parseFromString(decoder.decode(docBytes), "application/xml");
  const body = Array.from(docXml.getElementsByTagName("*")).find((el) => el.localName === "body");
  if (!body) return { text: "", markedLines: {}, lineImages: {} };

  const lines: string[] = [];
  const markedLines: Record<number, boolean> = {};
  const lineImages: Record<number, string> = {};

  async function extractParagraph(pEl: Element): Promise<{ text: string; marked: boolean; imageUrl: string | null }> {
    const parts: string[] = [];
    let totalChars = 0;
    let emphChars = 0;
    let foundImg: string | null = null;

    for (let i = 0; i < pEl.children.length; i++) {
      const child = pEl.children[i];
      const tag = child.localName;
      if (tag === "oMathPara") {
        for (const om of directChildren(child, "oMath")) {
          const tex = ommlChildrenToLatex(om).trim().replace(/\s{2,}/g, " ");
          if (tex) parts.push(` $${tex}$ `);
        }
      } else if (tag === "oMath") {
        const tex = ommlChildrenToLatex(child).trim().replace(/\s{2,}/g, " ");
        if (tex) parts.push(` $${tex}$ `);
      } else if (tag === "r") {
        const rPr = directChild(child, "rPr");
        let isEmph = false;
        let vert: string | null = null;
        if (rPr) {
          const b = directChild(rPr, "b");
          if (b && b.getAttribute("w:val") !== "0" && b.getAttribute("w:val") !== "false") isEmph = true;
          const u = directChild(rPr, "u");
          if (u && u.getAttribute("w:val") !== "none") isEmph = true;
          const hl = directChild(rPr, "highlight");
          if (hl && hl.getAttribute("w:val") !== "none") isEmph = true;
          const col = directChild(rPr, "color");
          if (col) {
            const cval = (col.getAttribute("w:val") || "").toUpperCase();
            if (cval && !["000000", "AUTO", "FFFFFF", "111111", "222222", "333333"].includes(cval)) isEmph = true;
          }
          const va = directChild(rPr, "vertAlign");
          if (va) vert = va.getAttribute("w:val");
        }

        let runStr = "";
        for (let j = 0; j < child.children.length; j++) {
          const rc = child.children[j];
          if (rc.localName === "t") runStr += rc.textContent || "";
          else if (rc.localName === "tab") runStr += "   ";
          else if (rc.localName === "br") runStr += "\n";
          else if ((rc.localName === "drawing" || rc.localName === "pict") && !foundImg) {
            const blips = Array.from(rc.getElementsByTagName("*")).filter((n) => n.localName === "blip");
            for (const bl of blips) {
              const rid = bl.getAttribute("r:embed") || bl.getAttribute("embed") || "";
              if (rid) {
                const imgUrl = await getMediaDataUrl(rid);
                if (imgUrl) {
                  foundImg = imgUrl;
                  break;
                }
              }
            }
          }
        }
        if (runStr) {
          const st = runStr.trim();
          if (vert === "superscript" && st && st.length <= 12) parts.push(`$^{${st}}$`);
          else if (vert === "subscript" && st && st.length <= 12) parts.push(`$_{${st}}$`);
          else parts.push(runStr);
          totalChars += st.length;
          if (isEmph) emphChars += st.length;
        }
      } else if (tag === "hyperlink") {
        const ts = Array.from(child.getElementsByTagName("*")).filter((n) => n.localName === "t");
        for (const t of ts) parts.push(t.textContent || "");
      }
    }

    const full = parts.join("").replace(/\$\s*\$/g, "");
    const marked = totalChars >= 2 && emphChars / Math.max(totalChars, 1) >= 0.72;
    return { text: full, marked, imageUrl: foundImg };
  }

  for (let i = 0; i < body.children.length; i++) {
    const el = body.children[i];
    if (el.localName === "p") {
      const { text, marked, imageUrl } = await extractParagraph(el);
      let added = false;
      for (const sl of text.split("\n")) {
        const clean = sl.trim();
        if (clean) {
          const idx = lines.length;
          lines.push(clean);
          if (marked) markedLines[idx] = true;
          if (imageUrl && !added) lineImages[idx] = imageUrl;
          added = true;
        }
      }
      if (imageUrl && !added) {
        const idx = lines.length;
        lines.push("[[COGNITARA_DIAGRAM]]");
        lineImages[idx] = imageUrl;
      }
    } else if (el.localName === "tbl") {
      for (const tr of directChildren(el, "tr")) {
        const cells: string[] = [];
        let rowImg: string | null = null;
        let rowMarked = false;
        for (const tc of directChildren(tr, "tc")) {
          const cParts: string[] = [];
          for (const pEl of directChildren(tc, "p")) {
            const pRes = await extractParagraph(pEl);
            if (pRes.text.trim()) cParts.push(pRes.text.trim());
            if (pRes.marked) rowMarked = true;
            if (pRes.imageUrl && !rowImg) rowImg = pRes.imageUrl;
          }
          if (cParts.length) cells.push(cParts.join(" "));
        }
        if (cells.length) {
          const idx = lines.length;
          lines.push(cells.join("   "));
          if (rowMarked) markedLines[idx] = true;
          if (rowImg) lineImages[idx] = rowImg;
        }
      }
    }
  }

  return { text: lines.join("\n"), markedLines, lineImages };
}

// ---------------------------------------------------------------------------
// 4. Excel (.xlsx) Reader (Zero-Dependency ZIP + XML)
// ---------------------------------------------------------------------------

function excelColLettersToIndex(ref: string): number {
  const letters = ref.replace(/[^A-Z]/gi, "").toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

async function extractXlsxInBrowser(buffer: ArrayBuffer): Promise<{
  rows: string[][];
  fallbackText: string;
}> {
  const entries = await readZipEntries(buffer);
  const decoder = new TextDecoder("utf-8");
  const parser = new DOMParser();

  const sharedStrings: string[] = [];
  const ssBytes = entries.get("xl/sharedStrings.xml");
  if (ssBytes) {
    const ssXml = parser.parseFromString(decoder.decode(ssBytes), "application/xml");
    const sis = Array.from(ssXml.getElementsByTagName("*")).filter((n) => n.localName === "si");
    for (const si of sis) {
      const ts = Array.from(si.getElementsByTagName("*")).filter((n) => n.localName === "t");
      sharedStrings.push(ts.map((t) => t.textContent || "").join(""));
    }
  }

  const sheetNames = Array.from(entries.keys())
    .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
    .sort();

  const allRows: string[][] = [];
  const fallbackLines: string[] = [];

  for (const sName of sheetNames) {
    const sBytes = entries.get(sName);
    if (!sBytes) continue;
    const sXml = parser.parseFromString(decoder.decode(sBytes), "application/xml");
    const rowNodes = Array.from(sXml.getElementsByTagName("*")).filter((n) => n.localName === "row");
    for (const rn of rowNodes) {
      const vals: string[] = [];
      for (const cell of directChildren(rn, "c")) {
        const ref = cell.getAttribute("r") || "";
        const colIdx = ref ? excelColLettersToIndex(ref) : vals.length;
        const cType = cell.getAttribute("t") || "";
        let txt = "";
        if (cType === "s") {
          const v = directChild(cell, "v");
          const sIdx = Number(v?.textContent || -1);
          txt = sIdx >= 0 && sIdx < sharedStrings.length ? sharedStrings[sIdx] : "";
        } else if (cType === "inlineStr") {
          const ts = Array.from(cell.getElementsByTagName("*")).filter((n) => n.localName === "t");
          txt = ts.map((t) => t.textContent || "").join("");
        } else {
          const v = directChild(cell, "v");
          txt = v?.textContent || "";
        }
        vals[colIdx] = txt.trim();
      }
      const cleanVals = vals.map((v) => v || "");
      if (cleanVals.some((v) => v !== "")) {
        allRows.push(cleanVals);
        fallbackLines.push(cleanVals.filter(Boolean).join("   "));
      }
    }
  }

  return { rows: allRows, fallbackText: fallbackLines.join("\n") };
}

// ---------------------------------------------------------------------------
// 5. PDF Extractor (Mozilla pdf.js vendored locally at /vendor/pdfjs/)
// ---------------------------------------------------------------------------

let pdfJsLoadPromise: Promise<any> | null = null;

async function ensurePdfJsLoaded(basePath = "/vendor/pdfjs"): Promise<any> {
  if (typeof window === "undefined") throw new Error("PDF parsing runs in the browser.");
  const win = window as any;
  if (win.pdfjsLib) return win.pdfjsLib;
  if (!pdfJsLoadPromise) {
    pdfJsLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = `${basePath}/pdf.min.js`;
      script.async = true;
      script.onload = () => {
        if (win.pdfjsLib) {
          win.pdfjsLib.GlobalWorkerOptions.workerSrc = `${basePath}/pdf.worker.min.js`;
          resolve(win.pdfjsLib);
        } else {
          reject(new Error("pdf.js loaded but pdfjsLib global was not found."));
        }
      };
      script.onerror = () => reject(new Error("Could not load local PDF reader (/vendor/pdfjs/pdf.min.js)."));
      document.head.appendChild(script);
    });
  }
  return pdfJsLoadPromise;
}

export async function extractPdfInBrowser(
  buffer: ArrayBuffer,
  pdfJsBasePath = "/vendor/pdfjs"
): Promise<{ text: string; isScanned: boolean; pageImages: string[]; pageCount: number }> {
  const pdfjsLib = await ensurePdfJsLoaded(pdfJsBasePath);
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const numPages = Math.min(pdf.numPages, 35);

  const pageTexts: string[] = [];
  let totalChars = 0;

  for (let p = 1; p <= numPages; p++) {
    const page = await pdf.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items = (content.items || [])
      .map((it: any) => ({
        str: String(it.str || ""),
        x: Number(it.transform?.[4] || 0),
        y: Number(it.transform?.[5] || 0),
        w: Number(it.width || 0),
      }))
      .filter((it: any) => it.str.trim().length > 0);

    // Detect clean 2-column exam papers (e.g. WAEC/JAMB PDFs)
    const midX = vp.width * 0.48;
    const leftCount = items.filter((i: any) => i.x + i.w < midX + 12).length;
    const rightCount = items.filter((i: any) => i.x > midX - 8).length;
    const crossingCount = items.filter((i: any) => i.x < midX - 15 && i.x + i.w > midX + 20).length;
    const isTwoCol = leftCount >= 14 && rightCount >= 14 && crossingCount <= Math.min(leftCount, rightCount) * 0.18;

    const groups = isTwoCol
      ? [items.filter((i: any) => i.x < midX), items.filter((i: any) => i.x >= midX)]
      : [items];

    const colTexts: string[] = [];
    for (const grp of groups) {
      // Group items by Y coordinate (within ~4pt tolerance) top-to-bottom
      grp.sort((a: any, b: any) => (Math.abs(b.y - a.y) > 4 ? b.y - a.y : a.x - b.x));
      const lines: string[] = [];
      let curY: number | null = null;
      let curLine: Array<{ x: number; str: string }> = [];

      const flush = () => {
        if (!curLine.length) return;
        curLine.sort((a, b) => a.x - b.x);
        let s = "";
        for (let i = 0; i < curLine.length; i++) {
          if (i > 0) {
            const gap = curLine[i].x - curLine[i - 1].x;
            s += gap > 40 ? "   " : " ";
          }
          s += curLine[i].str;
        }
        const cleaned = s.replace(/\s{4,}/g, "   ").trim();
        if (cleaned) lines.push(cleaned);
        curLine = [];
      };

      for (const it of grp) {
        if (curY === null || Math.abs(it.y - curY) > 4.5) {
          flush();
          curY = it.y;
        }
        curLine.push({ x: it.x, str: it.str });
      }
      flush();
      colTexts.push(lines.join("\n"));
    }

    const joinedPage = colTexts.join("\n").trim();
    totalChars += joinedPage.replace(/\s+/g, "").length;
    if (joinedPage) pageTexts.push(joinedPage);
  }

  const avgCharsPerPage = totalChars / Math.max(numPages, 1);
  const isScanned = avgCharsPerPage < 45;
  const pageImages: string[] = [];

  if (isScanned) {
    const scanPages = Math.min(pdf.numPages, 8);
    for (let p = 1; p <= scanPages; p++) {
      const page = await pdf.getPage(p);
      const baseVp = page.getViewport({ scale: 1 });
      const targetScale = Math.min(2.0, 1400 / Math.max(baseVp.width, baseVp.height, 1));
      const vp = page.getViewport({ scale: Math.max(1.2, targetScale) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        pageImages.push(canvas.toDataURL("image/jpeg", 0.82));
      }
    }
  }

  return {
    text: pageTexts.join("\n\n"),
    isScanned,
    pageImages,
    pageCount: pdf.numPages,
  };
}

// ---------------------------------------------------------------------------
// 6. Smart Deterministic Exam Parser (1:1 parity with Python layer)
// ---------------------------------------------------------------------------

export function resolveAnswerLetterClient(raw: string, o1: string, o2: string, o3: string, o4: string): "A" | "B" | "C" | "D" | "" {
  if (!raw) return "";
  const s = raw.trim();
  const clean = s
    .replace(/^(?:OPTION|OPT|ANSWER|ANS)\s*/i, "")
    .replace(/^[\s()[\].:-]+|[\s()[\].:-]+$/g, "");
  const up = clean.toUpperCase();
  if (up === "A" || up === "1") return "A";
  if (up === "B" || up === "2") return "B";
  if (up === "C" || up === "3") return "C";
  if (up === "D" || up === "4") return "D";
  const m = up.match(/^\(?([A-D])\)?[.):\-\s]+/);
  if (m) return m[1] as "A" | "B" | "C" | "D";
  const low = s.toLowerCase();
  if (o1 && low === o1.trim().toLowerCase()) return "A";
  if (o2 && low === o2.trim().toLowerCase()) return "B";
  if (o3 && low === o3.trim().toLowerCase()) return "C";
  if (o4 && low === o4.trim().toLowerCase()) return "D";
  return "";
}

function parseTableRowsToQuestions(rows: string[][], defaultSection = "Section A"): ParsedDocQuestion[] {
  if (rows.length < 2) return [];
  let headerIdx = -1;
  let colMap: Record<string, number> = {};
  for (let i = 0; i < Math.min(5, rows.length); i++) {
    const norm = rows[i].map((c) => c.toLowerCase().replace(/[\s-]+/g, "_"));
    const qCol = norm.findIndex((h) => ["question", "question_text", "stem", "prompt"].includes(h));
    const aCol = norm.findIndex((h) => ["option_a", "option1", "option_1", "a", "opt_a", "opt1"].includes(h));
    const bCol = norm.findIndex((h) => ["option_b", "option2", "option_2", "b", "opt_b", "opt2"].includes(h));
    if (qCol !== -1 && aCol !== -1 && bCol !== -1) {
      headerIdx = i;
      colMap = {
        section: norm.findIndex((h) => ["section", "section_name", "topic", "part"].includes(h)),
        question: qCol,
        option1: aCol,
        option2: bCol,
        option3: norm.findIndex((h) => ["option_c", "option3", "option_3", "c", "opt_c", "opt3"].includes(h)),
        option4: norm.findIndex((h) => ["option_d", "option4", "option_4", "d", "opt_d", "opt4"].includes(h)),
        answer: norm.findIndex((h) => ["correct_answer", "answer", "correct", "ans", "key"].includes(h)),
        explanation: norm.findIndex((h) => ["explanation", "solution", "reason"].includes(h)),
        mandatory: norm.findIndex((h) => ["mandatory", "required"].includes(h)),
      };
      break;
    }
  }
  if (headerIdx === -1) return [];

  const out: ParsedDocQuestion[] = [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    const get = (k: string) => (colMap[k] >= 0 && colMap[k] < r.length ? (r[colMap[k]] || "").trim() : "");
    const q = get("question");
    const o1 = get("option1");
    const o2 = get("option2");
    const o3 = get("option3");
    const o4 = get("option4");
    if (!q || (!o1 && !o2)) continue;
    const ans = resolveAnswerLetterClient(get("answer"), o1, o2, o3, o4);
    out.push({
      section: get("section") || defaultSection,
      question: q,
      option1: o1,
      option2: o2,
      option3: o3,
      option4: o4,
      answer: (ans || "A") as "A" | "B" | "C" | "D",
      answer_detected: Boolean(ans),
      explanation: get("explanation"),
      mandatory: ["yes", "true", "1", "y"].includes(get("mandatory").toLowerCase()),
      image_data: null,
    });
  }
  return out;
}

function parseCsvTextToRows(raw: string): string[][] {
  let text = raw.trim();
  if (text.startsWith("```")) {
    const lines = text.split(/\r?\n/);
    if (lines[0]?.trim().startsWith("```")) lines.shift();
    if (lines[lines.length - 1]?.trim().startsWith("```")) lines.pop();
    text = lines.join("\n").trim();
  }
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell.trim());
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell.trim() || row.length) {
    row.push(cell.trim());
    if (row.some((c) => c !== "")) rows.push(row);
  }
  return rows;
}

function stripRtfText(raw: string): string {
  return raw
    .replace(/\{\\\*?[^{}]*(?:fonttbl|colortbl|stylesheet|info|pict)[^{}]*\}/gi, "")
    .replace(/\\par[d]?\b ?/g, "\n")
    .replace(/\\line\b ?/g, "\n")
    .replace(/\\tab\b ?/g, "   ")
    .replace(/\\'[0-9a-fA-F]{2}/g, (m) => String.fromCharCode(parseInt(m.slice(2), 16)))
    .replace(/\\[a-zA-Z]+-?\d* ?/g, "")
    .replace(/[{}]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function stripAnswerMarker(val: string): { text: string; marked: boolean } {
  let s = val.trim();
  let marked = false;
  if (/^[*✓✔]/.test(s)) {
    marked = true;
    s = s.replace(/^[*✓✔\s]+/, "").trim();
  }
  if (/[*✓✔]$/.test(s)) {
    marked = true;
    s = s.replace(/[*✓✔\s]+$/, "").trim();
  }
  if (/\((?:correct|ans(?:wer)?)\)\s*$/i.test(s)) {
    marked = true;
    s = s.replace(/\s*\((?:correct|ans(?:wer)?)\)\s*$/i, "").trim();
  }
  return { text: s, marked };
}

function splitInlineOptions(line: string): Array<{ letter: "A" | "B" | "C" | "D"; text: string; starred: boolean }> | null {
  const re = /(?:^|\s{2,}|\t)(?:([*✓✔])\s*)?(?:\(([A-Da-d])\)|([A-Da-d])[.)])\s+/g;
  const matches: Array<{ index: number; end: number; letter: "A" | "B" | "C" | "D"; starred: boolean }> = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    const letter = (m[2] || m[3] || "").toUpperCase() as "A" | "B" | "C" | "D";
    matches.push({ index: m.index, end: m.index + m[0].length, letter, starred: Boolean(m[1]) });
  }
  if (matches.length < 2) return null;
  const seq = matches.map((x) => x.letter).join("");
  if (!["AB", "ABC", "ABCD", "CD", "BCD"].includes(seq)) return null;
  return matches.map((item, idx) => {
    const nextStart = idx + 1 < matches.length ? matches[idx + 1].index : line.length;
    const rawVal = line.slice(item.end, nextStart).trim();
    const stripped = stripAnswerMarker(rawVal);
    return { letter: item.letter, text: stripped.text, starred: item.starred || stripped.marked };
  });
}

export function parseExamTextClient(
  rawText: string,
  options?: {
    markedLines?: Record<number, boolean>;
    lineImages?: Record<number, string>;
    defaultSection?: string;
  }
): {
  questions: ParsedDocQuestion[];
  sections: string[];
  confidence: number;
  needsAiRescue: boolean;
  missingAnswersCount: number;
  diagramsCount: number;
} {
  const markedLines = options?.markedLines || {};
  const lineImages = options?.lineImages || {};
  const defaultSection = options?.defaultSection || "Section A";

  const rawLines = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const reSection = /^(?:SECTION|PART|PAPER|UNIT)\s+([A-Z0-9]+)(?:\s*[:.-]\s*(.+))?$/i;
  const reAnswerKeyHeader = /^(?:ANSWER\s*KEY|ANSWERS|MARKING\s*SCHEME|CORRECT\s*ANSWERS|SOLUTIONS?)\s*:?$/i;
  const reQuestionStart = /^(?:Q(?:uestion)?\s*\.?\s*(\d{1,3})|(\d{1,3})\s*[.):-]|\((\d{1,3})\))\s+(.+)$/i;
  const reOptionSingle = /^([*✓✔])?\s*(?:\(([A-Da-d])\)|([A-Da-d])[.):-])\s+(.+)$/;
  const reAnswerLine = /^(?:Correct\s+Answer|Correct\s+Option|Answer|Ans|Key)\s*[:=-]?\s*\(?([A-Da-d1-4]|.+?)\)?\s*$/i;
  const reExplanationLine = /^(?:Explanation|Solution|Reason|Rationale|Hint)\s*[:=-]\s*(.+)$/i;

  // Locate optional end-of-document Answer Key
  const answerKeyMap = new Map<number, "A" | "B" | "C" | "D">();
  let keyStartIdx = -1;
  for (let i = 0; i < rawLines.length; i++) {
    if (reAnswerKeyHeader.test(rawLines[i].trim())) {
      keyStartIdx = i;
      break;
    }
  }
  if (keyStartIdx !== -1) {
    const blob = rawLines.slice(keyStartIdx + 1).join("\n");
    const pairRe = /(?:Q\s*)?(\d{1,3})\s*[.):=-]\s*\(?([A-Da-d])\)?(?=\s|,|;|$)/g;
    let pm: RegExpExecArray | null;
    while ((pm = pairRe.exec(blob)) !== null) {
      answerKeyMap.set(Number(pm[1]), pm[2].toUpperCase() as "A" | "B" | "C" | "D");
    }
  }
  const parseLines = keyStartIdx !== -1 ? rawLines.slice(0, keyStartIdx) : rawLines;

  const questions: ParsedDocQuestion[] = [];
  let currentSection = defaultSection;
  let current: {
    num: number | null;
    section: string;
    question: string;
    options: Partial<Record<"A" | "B" | "C" | "D", string>>;
    answer: "A" | "B" | "C" | "D" | "";
    explanation: string;
    image_data: string | null;
  } | null = null;
  let lastOptionLetter: "A" | "B" | "C" | "D" | null = null;
  let inExplanation = false;
  let pendingImage: string | null = null;
  let nonEmptyCount = 0;

  const finalize = () => {
    if (!current) return;
    const qTxt = current.question.replace(/\s{2,}/g, " ").trim();
    const o1 = (current.options.A || "").trim();
    const o2 = (current.options.B || "").trim();
    const o3 = (current.options.C || "").trim();
    const o4 = (current.options.D || "").trim();
    if (qTxt && (o1 || o2)) {
      let ans = current.answer;
      if (!ans && current.num !== null && answerKeyMap.has(current.num)) {
        ans = answerKeyMap.get(current.num) || "";
      }
      questions.push({
        section: current.section,
        question: qTxt,
        option1: o1,
        option2: o2,
        option3: o3,
        option4: o4,
        answer: (ans || "A") as "A" | "B" | "C" | "D",
        answer_detected: Boolean(ans),
        explanation: current.explanation.trim(),
        mandatory: false,
        image_data: current.image_data,
      });
    }
    current = null;
    lastOptionLetter = null;
    inExplanation = false;
  };

  for (let idx = 0; idx < parseLines.length; idx++) {
    const ln = parseLines[idx].trim();
    const imgHere = lineImages[idx] || null;
    if (ln === "[[COGNITARA_DIAGRAM]]") {
      if (current && !current.image_data && imgHere) current.image_data = imgHere;
      else if (imgHere) pendingImage = imgHere;
      continue;
    }
    if (!ln) continue;
    nonEmptyCount++;

    const secM = ln.match(reSection);
    if (secM && ln.length <= 90) {
      finalize();
      const sid = secM[1].trim().toUpperCase();
      const stitle = (secM[2] || "").trim();
      currentSection = stitle ? `Section ${sid}: ${stitle}` : `Section ${sid}`;
      continue;
    }

    const ansM = ln.match(reAnswerLine);
    if (ansM && current && Object.keys(current.options).length > 0) {
      const resolved = resolveAnswerLetterClient(
        ansM[1],
        current.options.A || "",
        current.options.B || "",
        current.options.C || "",
        current.options.D || ""
      );
      if (resolved) {
        current.answer = resolved;
        inExplanation = false;
        continue;
      }
    }

    const expM = ln.match(reExplanationLine);
    if (expM && current) {
      current.explanation = `${current.explanation} ${expM[1].trim()}`.trim();
      inExplanation = true;
      lastOptionLetter = null;
      continue;
    }

    const inlineOpts = splitInlineOptions(ln);
    if (inlineOpts && current) {
      for (const io of inlineOpts) {
        current.options[io.letter] = io.text;
        if (io.starred && !current.answer) current.answer = io.letter;
        lastOptionLetter = io.letter;
      }
      inExplanation = false;
      continue;
    }

    const optM = ln.match(reOptionSingle);
    if (optM && current) {
      const letter = (optM[2] || optM[3] || "").toUpperCase() as "A" | "B" | "C" | "D";
      if (["A", "B", "C", "D"].includes(letter)) {
        const stripped = stripAnswerMarker(optM[4]);
        current.options[letter] = stripped.text;
        if ((optM[1] || stripped.marked || markedLines[idx]) && !current.answer) {
          current.answer = letter;
        }
        if (imgHere && !current.image_data) current.image_data = imgHere;
        lastOptionLetter = letter;
        inExplanation = false;
        continue;
      }
    }

    const qM = ln.match(reQuestionStart);
    if (qM) {
      const qNum = Number(qM[1] || qM[2] || qM[3]);
      const qBody = qM[4].trim();
      const stemInline = qBody.search(/\s+(?:\([Aa]\)|[Aa][.)])\s+/);
      finalize();
      current = {
        num: Number.isFinite(qNum) ? qNum : null,
        section: currentSection,
        question: qBody,
        options: {},
        answer: "",
        explanation: "",
        image_data: imgHere || pendingImage,
      };
      pendingImage = null;
      lastOptionLetter = null;
      inExplanation = false;
      if (stemInline > 0) {
        const prefix = qBody.slice(0, stemInline).trim();
        const rest = qBody.slice(stemInline).trim();
        const parsedRest = splitInlineOptions(rest);
        if (parsedRest && prefix) {
          current.question = prefix;
          for (const io of parsedRest) {
            current.options[io.letter] = io.text;
            if (io.starred && !current.answer) current.answer = io.letter;
            lastOptionLetter = io.letter;
          }
        }
      }
      continue;
    }

    if (current) {
      if (imgHere && !current.image_data) current.image_data = imgHere;
      if (inExplanation) {
        current.explanation = `${current.explanation} ${ln}`.trim();
      } else if (lastOptionLetter && current.options[lastOptionLetter]) {
        current.options[lastOptionLetter] = `${current.options[lastOptionLetter]} ${ln}`.trim();
      } else {
        current.question = `${current.question}\n${ln}`.trim();
      }
    } else if (imgHere) {
      pendingImage = imgHere;
    }
  }

  finalize();

  // Check trailing [B] or [Ans: C] tags inside fields
  for (const q of questions) {
    if (!q.answer_detected) {
      for (const field of ["option4", "option3", "option2", "option1", "question"] as const) {
        const m = q[field].match(/\[\s*(?:Ans(?:wer)?\s*[:=]?\s*)?([A-Da-d])\s*\]\s*$/i);
        if (m) {
          q.answer = m[1].toUpperCase() as "A" | "B" | "C" | "D";
          q.answer_detected = true;
          q[field] = q[field].slice(0, m.index).trim();
          break;
        }
      }
    }
  }

  const totalQ = questions.length;
  const with4 = questions.filter((q) => q.option1 && q.option2 && q.option3 && q.option4).length;
  const withAns = questions.filter((q) => q.answer_detected).length;
  const missingAnswersCount = totalQ - withAns;
  const diagramsCount = questions.filter((q) => Boolean(q.image_data)).length;

  let confidence = 0;
  if (totalQ > 0) {
    const optRatio = with4 / totalQ;
    const ansRatio = withAns / totalQ;
    const coverage = Math.min(1, (totalQ * 4.5) / Math.max(nonEmptyCount, 1));
    confidence = Math.max(20, Math.min(99, Math.round(45 + 30 * optRatio + 15 * ansRatio + 10 * coverage)));
  }

  const needsAiRescue = totalQ === 0 || confidence < 68 || (nonEmptyCount > 12 && totalQ < 2);
  const sections = Array.from(new Set(questions.map((q) => q.section)));
  return {
    questions,
    sections: sections.length ? sections : [defaultSection],
    confidence,
    needsAiRescue,
    missingAnswersCount,
    diagramsCount,
  };
}

// ---------------------------------------------------------------------------
// 7. Unified File Entrypoint (Layer 1 Local -> Optional Layer 2 Free AI Rescue)
// ---------------------------------------------------------------------------

export async function parseTeacherDocumentInBrowser(
  file: File,
  opts?: { defaultSection?: string; forceAi?: boolean; instructionHint?: string; skipAiRescue?: boolean }
): Promise<LocalDocParseResult> {
  const defaultSection = opts?.defaultSection || "Section A";
  const name = file.name || "document";
  const lower = name.toLowerCase();

  let result: LocalDocParseResult;

  if (lower.endsWith(".pdf")) {
    const buf = await file.arrayBuffer();
    try {
      const pdfRes = await extractPdfInBrowser(buf);
      if (pdfRes.isScanned) {
        result = {
          filename: name,
          questions: [],
          sections: [defaultSection],
          confidence: 0,
          needsAiRescue: true,
          missingAnswersCount: 0,
          diagramsCount: 0,
          sourceMode: "scan_needs_ai",
          rawText: pdfRes.text.slice(0, 24000),
          imagesForAi: pdfRes.pageImages,
        };
      } else {
        const parsed = parseExamTextClient(pdfRes.text, { defaultSection });
        result = {
          filename: name,
          ...parsed,
          sourceMode: "local_pdf",
          rawText: pdfRes.text.slice(0, 24000),
          imagesForAi: pdfRes.pageImages,
        };
      }
    } catch {
      // Browser pdf.js worker failed (e.g. restrictive mobile WebView): fall back to server-side PDF parser
      const bytes = new Uint8Array(buf);
      let bin = "";
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
      }
      const b64 = typeof btoa === "function" ? btoa(bin) : "";
      const srvRes = await fetch("/api/v1/ai/parse-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          file_base64: b64,
          file_name: name,
          instruction_hint: opts?.instructionHint || "",
        }),
      });
      const srvJson = await srvRes.json().catch(() => null);
      if (!srvRes.ok || !srvJson?.ok || !Array.isArray(srvJson.questions)) {
        throw new Error(srvJson?.message || "Could not extract questions from this PDF.");
      }
      const srvQs: ParsedDocQuestion[] = srvJson.questions.map((q: any) => ({
        section: String(q.section || defaultSection).trim() || defaultSection,
        question: String(q.question || "").trim(),
        option1: String(q.option1 || "").trim(),
        option2: String(q.option2 || "").trim(),
        option3: String(q.option3 || "").trim(),
        option4: String(q.option4 || "").trim(),
        answer: (["A", "B", "C", "D"].includes(String(q.answer || "").toUpperCase())
          ? String(q.answer).toUpperCase()
          : "A") as "A" | "B" | "C" | "D",
        answer_detected: q.answer_detected !== false,
        explanation: String(q.explanation || "").trim(),
        mandatory: Boolean(q.mandatory),
        image_data: typeof q.image_data === "string" ? q.image_data : null,
      }));
      return {
        filename: name,
        questions: srvQs,
        sections: Array.from(new Set(srvQs.map((q) => q.section))),
        confidence: srvQs.length ? 92 : 0,
        needsAiRescue: false,
        missingAnswersCount: srvQs.filter((q) => !q.answer_detected).length,
        diagramsCount: 0,
        sourceMode: srvJson.provider_id === "local" ? "local_pdf" : "ai_rescue",
        rawText: "",
        imagesForAi: [],
        aiUsed: srvJson.provider_id !== "local",
        aiProvider: String(srvJson.provider || ""),
      };
    }
  } else if (lower.endsWith(".docx")) {
    const buf = await file.arrayBuffer();
    const doc = await extractDocxInBrowser(buf);
    const parsed = parseExamTextClient(doc.text, {
      markedLines: doc.markedLines,
      lineImages: doc.lineImages,
      defaultSection,
    });
    result = {
      filename: name,
      ...parsed,
      sourceMode: "local_docx",
      rawText: doc.text.slice(0, 24000),
      imagesForAi: [],
    };
  } else if (lower.endsWith(".xlsx")) {
    const buf = await file.arrayBuffer();
    const xls = await extractXlsxInBrowser(buf);
    const tabQs = parseTableRowsToQuestions(xls.rows, defaultSection);
    if (tabQs.length > 0) {
      result = {
        filename: name,
        questions: tabQs,
        sections: Array.from(new Set(tabQs.map((q) => q.section))),
        confidence: 98,
        needsAiRescue: false,
        missingAnswersCount: tabQs.filter((q) => !q.answer_detected).length,
        diagramsCount: 0,
        sourceMode: "local_xlsx",
        rawText: xls.fallbackText.slice(0, 24000),
        imagesForAi: [],
      };
    } else {
      const parsed = parseExamTextClient(xls.fallbackText, { defaultSection });
      result = {
        filename: name,
        ...parsed,
        sourceMode: "local_xlsx",
        rawText: xls.fallbackText.slice(0, 24000),
        imagesForAi: [],
      };
    }
  } else if (lower.endsWith(".csv")) {
    const txt = await file.text();
    const tabQs = parseTableRowsToQuestions(parseCsvTextToRows(txt), defaultSection);
    if (tabQs.length > 0) {
      result = {
        filename: name,
        questions: tabQs,
        sections: Array.from(new Set(tabQs.map((q) => q.section))),
        confidence: 98,
        needsAiRescue: false,
        missingAnswersCount: tabQs.filter((q) => !q.answer_detected).length,
        diagramsCount: 0,
        sourceMode: "local_csv",
        rawText: txt.slice(0, 24000),
        imagesForAi: [],
      };
    } else {
      const parsed = parseExamTextClient(txt, { defaultSection });
      result = {
        filename: name,
        ...parsed,
        sourceMode: "local_text",
        rawText: txt.slice(0, 24000),
        imagesForAi: [],
      };
    }
  } else if (lower.endsWith(".rtf")) {
    const txt = stripRtfText(await file.text());
    const parsed = parseExamTextClient(txt, { defaultSection });
    result = {
      filename: name,
      ...parsed,
      sourceMode: "local_rtf",
      rawText: txt.slice(0, 24000),
      imagesForAi: [],
    };
  } else if (lower.endsWith(".txt") || lower.endsWith(".md")) {
    const txt = await file.text();
    const parsed = parseExamTextClient(txt, { defaultSection });
    result = {
      filename: name,
      ...parsed,
      sourceMode: "local_text",
      rawText: txt.slice(0, 24000),
      imagesForAi: [],
    };
  } else if (/\.(png|jpe?g|webp|bmp)$/i.test(lower) || file.type.startsWith("image/")) {
    const imgUrl = await compressImageBlobToDataUrl(file, 1400, 0.84);
    result = {
      filename: name,
      questions: [],
      sections: [defaultSection],
      confidence: 0,
      needsAiRescue: true,
      missingAnswersCount: 0,
      diagramsCount: 0,
      sourceMode: "scan_needs_ai",
      rawText: "",
      imagesForAi: imgUrl ? [imgUrl] : [],
    };
  } else {
    throw new Error("Unsupported file format. Upload PDF, Word (.docx), Excel (.xlsx), CSV, TXT, RTF, or an image.");
  }

  if (!opts?.skipAiRescue && (opts?.forceAi || result.needsAiRescue)) {
    return runCloudAiRescueOnResult(result, opts?.instructionHint);
  }
  return result;
}

export function parsePastedExamTextInBrowser(
  rawText: string,
  defaultSection = "Section A"
): LocalDocParseResult {
  const csvQs = parseTableRowsToQuestions(parseCsvTextToRows(rawText), defaultSection);
  if (csvQs.length > 0) {
    return {
      filename: "pasted.csv",
      questions: csvQs,
      sections: Array.from(new Set(csvQs.map((q) => q.section))),
      confidence: 98,
      needsAiRescue: false,
      missingAnswersCount: csvQs.filter((q) => !q.answer_detected).length,
      diagramsCount: 0,
      sourceMode: "local_csv",
      rawText: rawText.slice(0, 24000),
      imagesForAi: [],
    };
  }
  const parsed = parseExamTextClient(rawText, { defaultSection });
  return {
    filename: "pasted.txt",
    ...parsed,
    sourceMode: "local_text",
    rawText: rawText.slice(0, 24000),
    imagesForAi: [],
  };
}

export async function runCloudAiRescueOnResult(
  prev: LocalDocParseResult,
  instructionHint = ""
): Promise<LocalDocParseResult> {
  if (!prev.rawText.trim() && !prev.imagesForAi.length) {
    return { ...prev, aiError: "No readable text or image pages found to send to AI Rescue." };
  }
  try {
    const res = await fetch("/api/v1/ai/parse-questions", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: prev.rawText,
        images: prev.imagesForAi,
        instruction_hint: instructionHint,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      return {
        ...prev,
        aiError: json.message || `AI Rescue unavailable (HTTP ${res.status}).`,
      };
    }
    const aiQs: ParsedDocQuestion[] = Array.isArray(json.questions) ? json.questions : [];
    if (!aiQs.length) {
      return { ...prev, aiError: "AI Rescue did not detect any multiple-choice questions in this file." };
    }
    // Preserve any locally extracted diagrams from .docx
    if (prev.questions.length && prev.questions.some((q) => q.image_data)) {
      for (let i = 0; i < aiQs.length; i++) {
        if (i < prev.questions.length && prev.questions[i].image_data && !aiQs[i].image_data) {
          aiQs[i].image_data = prev.questions[i].image_data;
        }
      }
    }
    return {
      ...prev,
      questions: aiQs,
      sections: Array.from(new Set(aiQs.map((q) => q.section || "Section A"))),
      confidence: 95,
      needsAiRescue: false,
      missingAnswersCount: 0,
      diagramsCount: aiQs.filter((q) => Boolean(q.image_data)).length,
      sourceMode: "ai_rescue",
      aiUsed: true,
      aiProvider: String(json.provider || "Free AI"),
      aiModel: String(json.model || ""),
      aiError: undefined,
    };
  } catch {
    return { ...prev, aiError: "Could not reach CogniTara AI Rescue right now. Check your internet connection." };
  }
}
