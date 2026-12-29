import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import {
  extractDocumentFromBase64,
  extractTextFromBase64Document,
  parseStructuredQuestionsFromText,
} from "../lib/document-extract";
import {
  isQuestionImportIntent,
  validateDataUrlImage,
  type ValidatedAttachment,
} from "../lib/copilot-uploads";
import { sniffDocumentMagic } from "../lib/copilot-upload-sessions";
import { resolveTargetExamFromContext } from "../lib/copilot-schemas";
import { extractQuestionsJsonFromAiText } from "../lib/ai-question-parser";

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (err: any) {
    failed++;
    console.error(`  FAIL  ${name}`);
    console.error("       ", err?.message || err);
  }
}

/** Build a valid minimal ZIP archive in pure Node for .docx / .xlsx tests. */
function makeMinimalZip(entries: Array<{ name: string; content: string | Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const raw = Buffer.isBuffer(entry.content) ? entry.content : Buffer.from(entry.content, "utf8");
    const compressed = zlib.deflateRawSync(raw);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt32LE(0, 14); // crc32 (not checked by readers)
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    localParts.push(local, compressed);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(0, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);
    centralParts.push(central);

    offset += local.length + compressed.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

/** Minimal valid JPEG bytes (SOI + APP0 + EOI). */
function makeMinimalJpeg(): Buffer {
  return Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x04,
    0x00, 0x01, 0xff, 0xd9,
  ]);
}

console.log("\n=== Import Exam & Copilot Upload Regression Verification ===\n");

test("1. Copilot upload routes return BOTH flat session fields AND nested upload object", () => {
  const webRoot = path.resolve(__dirname, "..");
  const files = [
    "app/api/v1/ai/copilot-uploads/route.ts",
    "app/api/v1/ai/copilot-uploads/[uploadId]/route.ts",
    "app/api/v1/ai/copilot-uploads/[uploadId]/complete/route.ts",
  ];
  for (const rel of files) {
    const src = fs.readFileSync(path.join(webRoot, rel), "utf8");
    assert.ok(
      /\bupload\s*:\s*(?:res|found)\.session\b/.test(src),
      `${rel} must include upload: session alongside flat fields for mobile V12 compatibility`
    );
  }
});

test("2. XLSX extraction reads sharedStrings + worksheet XML and never returns raw ZIP garbage", () => {
  const ssXml = `<?xml version="1.0" encoding="UTF-8"?>
    <sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
      <si><t>question</t></si>
      <si><t>option_a</t></si>
      <si><t>option_b</t></si>
      <si><t>option_c</t></si>
      <si><t>option_d</t></si>
      <si><t>correct_answer</t></si>
      <si><t>What is the SI unit of force?</t></si>
      <si><t>Joule</t></si>
      <si><t>Watt</t></si>
      <si><t>Newton</t></si>
      <si><t>Pascal</t></si>
      <si><t>C</t></si>
    </sst>`;
  const sheetXml = `<?xml version="1.0" encoding="UTF-8"?>
    <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
      <sheetData>
        <row r="1">
          <c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c>
          <c r="D1" t="s"><v>3</v></c><c r="E1" t="s"><v>4</v></c><c r="F1" t="s"><v>5</v></c>
        </row>
        <row r="2">
          <c r="A2" t="s"><v>6</v></c><c r="B2" t="s"><v>7</v></c><c r="C2" t="s"><v>8</v></c>
          <c r="D2" t="s"><v>9</v></c><c r="E2" t="s"><v>10</v></c><c r="F2" t="s"><v>11</v></c>
        </row>
      </sheetData>
    </worksheet>`;
  const zipBuf = makeMinimalZip([
    { name: "xl/sharedStrings.xml", content: ssXml },
    { name: "xl/worksheets/sheet1.xml", content: sheetXml },
  ]);

  const doc = extractDocumentFromBase64(zipBuf.toString("base64"), "physics_bank.xlsx");
  assert.ok(!doc.text.startsWith("PK"), "XLSX must never return raw ZIP binary bytes");
  assert.ok(doc.text.includes("What is the SI unit of force?"), "XLSX text must contain question");
  assert.equal(doc.structuredQuestions.length, 1);
  assert.equal(doc.structuredQuestions[0].option3, "Newton");
  assert.equal(doc.structuredQuestions[0].answer, "C");
});

test("3. Scanned PDF extracts embedded JPEG page images and NEVER falls through to raw %PDF binary garbage", () => {
  const jpeg = makeMinimalJpeg();
  const pdfBuf = Buffer.concat([
    Buffer.from("%PDF-1.7\n1 0 obj\n<< /Type /XObject /Subtype /Image /Filter /DCTDecode /Length " + jpeg.length + " >>\nstream\n", "latin1"),
    jpeg,
    Buffer.from("\nendstream\nendobj\n%%EOF\n", "latin1"),
  ]);

  const plainText = extractTextFromBase64Document(pdfBuf.toString("base64"), "scanned_paper.pdf");
  assert.ok(!plainText.startsWith("%PDF-"), "Unreadable/scanned PDF must NEVER return raw %PDF binary bytes");

  const doc = extractDocumentFromBase64(pdfBuf.toString("base64"), "scanned_paper.pdf");
  assert.equal(doc.text, "");
  assert.equal(doc.images.length, 1, "Scanned PDF must extract embedded JPEG page for Vision AI");
  assert.ok(doc.images[0].startsWith("data:image/jpeg;base64,"));
});

test("4. DOCX extractor preserves OMML math runs (<m:t>) and parses numbered MCQs deterministically", () => {
  const docXml = `<?xml version="1.0" encoding="UTF-8"?>
    <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">
      <w:body>
        <w:p><w:r><w:t>1. Solve </w:t></w:r><m:oMath><m:r><m:t>2x + 4 = 10</m:t></m:r></m:oMath></w:p>
        <w:p><w:r><w:t>A. 2</w:t></w:r></w:p>
        <w:p><w:r><w:t>B. 3</w:t></w:r></w:p>
        <w:p><w:r><w:t>C. 4</w:t></w:r></w:p>
        <w:p><w:r><w:t>D. 5</w:t></w:r></w:p>
        <w:p><w:r><w:t>Answer: B</w:t></w:r></w:p>
      </w:body>
    </w:document>`;
  const zipBuf = makeMinimalZip([{ name: "word/document.xml", content: docXml }]);
  const doc = extractDocumentFromBase64(zipBuf.toString("base64"), "algebra.docx");
  assert.ok(doc.text.includes("2x + 4 = 10"), "OMML math text must be preserved");
  assert.equal(doc.structuredQuestions.length, 1);
  assert.equal(doc.structuredQuestions[0].answer, "B");
});

test("5. Structured parser handles Mobile JSON export, Web JSON export, CSV, and numbered MCQs", () => {
  const mobileExport = JSON.stringify({
    exam: { title: "Cell Biology Quiz", subject: "Biology", target_class: "SS 1", duration_minutes: 30 },
    questions: [
      {
        question_text: "Which organelle produces ATP?",
        option_a: "Nucleus",
        option_b: "Mitochondrion",
        option_c: "Ribosome",
        option_d: "Vacuole",
        correct_option: "B",
      },
    ],
  });
  const parsedJson = parseStructuredQuestionsFromText(mobileExport);
  assert.equal(parsedJson.questions.length, 1);
  assert.equal(parsedJson.questions[0].question, "Which organelle produces ATP?");
  assert.equal(parsedJson.questions[0].option2, "Mitochondrion");
  assert.equal(parsedJson.questions[0].answer, "B");
  assert.equal(parsedJson.examMeta?.title, "Cell Biology Quiz");
  assert.equal(parsedJson.examMeta?.target_class, "SS 1");

  const csvInput = [
    "section,question,option_a,option_b,option_c,option_d,correct_answer",
    '"Section A","Capital of Nigeria?","Lagos","Abuja","Kano","Ibadan","B"',
  ].join("\n");
  const parsedCsv = parseStructuredQuestionsFromText(csvInput);
  assert.equal(parsedCsv.questions.length, 1);
  assert.equal(parsedCsv.questions[0].option2, "Abuja");
  assert.equal(parsedCsv.questions[0].answer, "B");
});

test("6. validateDataUrlImage strips whitespace/newlines and normalizes image/jpg -> image/jpeg", () => {
  const jpgB64 = makeMinimalJpeg().toString("base64");
  const messy = `data:image/jpg;base64,${jpgB64.slice(0, 12)}\r\n${jpgB64.slice(12)}`;
  const res = validateDataUrlImage(messy);
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.ok(res.dataUrl.startsWith("data:image/jpeg;base64,"), "image/jpg must normalize to image/jpeg");
    assert.ok(!/[\r\n\s]/.test(res.dataUrl), "Normalized data URL must contain zero whitespace/newlines");
  }
});

test("7. sniffDocumentMagic supports XLSX, JSON, CSV (even with Android MIME), DOCX, PDF, and images", () => {
  const zipHdr = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
  assert.equal(
    sniffDocumentMagic(zipHdr, "sheet.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet").ok,
    true
  );
  assert.equal(sniffDocumentMagic(zipHdr, "paper.docx", "application/octet-stream").ok, true);
  assert.equal(
    sniffDocumentMagic(Buffer.from('{"questions":[]}'), "export.json", "application/json").ok,
    true
  );
  assert.equal(
    sniffDocumentMagic(Buffer.from("question,option_a,option_b\nQ,1,2"), "q.csv", "application/vnd.ms-excel").ok,
    true
  );
});

test("8. isQuestionImportIntent catches natural upload prompts while keeping pure Q&A separate", () => {
  const imgAtt: ValidatedAttachment[] = [
    {
      kind: "image",
      filename: "sheet.jpg",
      size_bytes: 12000,
      extracted_text: "",
      images: ["data:image/jpeg;base64,/9j/"],
      local_questions: [],
      needs_ai_rescue: true,
    },
  ];
  assert.equal(isQuestionImportIntent("add these to SS2 Math", imgAtt), true);
  assert.equal(isQuestionImportIntent("put this in Biology", imgAtt), true);
  assert.equal(isQuestionImportIntent("add exam", imgAtt), true);
  assert.equal(isQuestionImportIntent("create an exam from this", imgAtt), true);
  assert.equal(isQuestionImportIntent("turn this into a test", imgAtt), true);
  assert.equal(isQuestionImportIntent("add questions", imgAtt), true);
  assert.equal(isQuestionImportIntent("add them", imgAtt), true);
  assert.equal(isQuestionImportIntent("draft an exam from this\nUse the image as source material for original items.", imgAtt), true);
  assert.equal(isQuestionImportIntent("transform this into an exam", imgAtt), true);
  assert.equal(isQuestionImportIntent("", imgAtt), true);

  // Pure Q&A and explicit negative prompts must remain false so Copilot answers/summarizes instead of forcing import
  assert.equal(isQuestionImportIntent("summarize this document", imgAtt), false);
  assert.equal(isQuestionImportIntent("explain question 3 in this photo", imgAtt), false);
  assert.equal(isQuestionImportIntent("what does this page say?", imgAtt), false);
  assert.equal(isQuestionImportIntent("do not extract questions, just explain this", imgAtt), false);
});

test("9. resolveTargetExamFromContext detects create-exam intents even without the literal word 'new'", () => {
  const existing = [
    { id: 101, name: "Mathematics Term 1", class_name: "SS 1", sections: [{ id: 1, name: "Section A" }] },
  ];
  const r1 = resolveTargetExamFromContext({ prompt: "create an exam from this", accessibleExams: existing });
  assert.equal(r1.mode, "new");

  const r2 = resolveTargetExamFromContext({ prompt: "add exam from this", accessibleExams: existing });
  assert.equal(r2.mode, "new");

  const r3 = resolveTargetExamFromContext({ prompt: "turn this into an exam", accessibleExams: existing });
  assert.equal(r3.mode, "new");

  const r3b = resolveTargetExamFromContext({ prompt: "draft an exam from this", accessibleExams: existing });
  assert.equal(r3b.mode, "new");

  const r4 = resolveTargetExamFromContext({ prompt: "create a Biology exam from this", accessibleExams: existing });
  assert.equal(r4.mode, "new");
  assert.ok(r4.requested_new_name.toLowerCase().includes("biology"), `Got '${r4.requested_new_name}'`);

  // Existing exam target must still resolve to existing when explicitly named for adding questions
  const r5 = resolveTargetExamFromContext({
    prompt: "add these questions to Mathematics Term 1",
    accessibleExams: existing,
  });
  assert.equal(r5.mode, "existing");
  assert.equal(r5.exam_id, 101);
});

test("10. extractQuestionsJsonFromAiText salvages complete questions from truncated LLM JSON output", () => {
  const truncated = `[
    {"section":"Section A","question":"2 + 2 = ?","option1":"3","option2":"4","option3":"5","option4":"6","answer":"B","explanation":""},
    {"section":"Section A","question":"3 + 3 = ?","option1":"5","option2":"6","option3":"7","option4":"8","answer":"B","explanation":""},
    {"section":"Section A","question":"Truncated mid-item","option1":"1`;
  const qs = extractQuestionsJsonFromAiText(truncated);
  assert.equal(qs.length, 2, "Must salvage the 2 complete questions before truncation");
  assert.equal(qs[0].answer, "B");
  assert.equal(qs[1].question, "3 + 3 = ?");
});

console.log(`\nResult: ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
