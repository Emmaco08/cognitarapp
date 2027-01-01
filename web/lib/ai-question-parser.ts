import { PlatformSettingsRow } from "./platform";

export type AiProviderId = "gemini" | "groq" | "nvidia" | "openrouter";

export interface ExtractedAiQuestion {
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

export interface AiProviderSpec {
  id: AiProviderId;
  label: string;
  apiKey: string;
  textModel: string;
  visionModel: string;
}

export const DEFAULT_NVIDIA_TEXT_MODEL = "nvidia/nemotron-3.5-lightning-30b-a3b";
export const DEFAULT_NVIDIA_VISION_MODEL = "nvidia/nemotron-3.5-super-vl-120b-a12b";

/** Retired or unavailable NVIDIA NIM endpoints automatically remapped to live verified models. */
export const RETIRED_NVIDIA_MODELS = new Set<string>([
  "meta/llama-3.3-70b-instruct",
  "nvidia/llama-3.3-nemotron-super-49b-v1",
  "qwen/qwen2.5-72b-instruct",
  "nvidia/nemotron-nano-12b-v2-vl",
  "nvidia/llama-3.1-nemotron-nano-vl-8b-v1",
  "meta/llama-3.2-90b-vision-instruct",
  "meta/muse-glimmer-30b",
  "google/gemma-3-12b-it",
  "google/gemma-3-4b-it",
  "nvidia/cosmos-reason2-8b",
  "qwen/qwen3-coder-480b-a35b-instruct",
]);

export function normalizeNvidiaModel(rawModel: string | null | undefined, hasVision: boolean): string {
  const clean = String(rawModel || "").trim();
  const fallback = hasVision ? DEFAULT_NVIDIA_VISION_MODEL : DEFAULT_NVIDIA_TEXT_MODEL;
  if (!clean) return fallback;
  if (RETIRED_NVIDIA_MODELS.has(clean.toLowerCase())) return fallback;
  // Nemotron 3.5 Lightning is text-only; auto-route to Super VL when processing images
  if (hasVision && clean.toLowerCase() === "nvidia/nemotron-3.5-lightning-30b-a3b") {
    return DEFAULT_NVIDIA_VISION_MODEL;
  }
  return clean;
}

const AI_SYSTEM_PROMPT = [
  "You are an expert exam question extractor and author for CogniTara CBT.",
  "Your primary job is to extract ALL existing multiple-choice questions verbatim from the provided exam text or scanned page images.",
  "If the provided text or image contains study notes, a textbook page, a passage, or a diagram WITHOUT printed A/B/C/D options AND the teacher's instruction asks to create, make, generate, draft, turn, convert, or transform it into questions or an exam, author original, high-quality multiple-choice questions grounded strictly in the provided content (respecting any requested question count, subject, or difficulty).",
  "Return ONLY a valid JSON array (no markdown fences, no commentary) where each item has:",
  '{"section":"Section A","question":"...","option1":"...","option2":"...","option3":"...","option4":"...","answer":"A","explanation":"","mandatory":false}',
  "Rules:",
  "1. For printed questions, preserve exact wording and meaning while removing leading question numbers (like '1.') and option prefixes (like 'A.').",
  "2. Format math formulas with KaTeX LaTeX inside $...$ (double-escape backslashes in JSON, e.g. $\\\\frac{3}{4}$, $x^2 + 5x + 6 = 0$) and chemistry formulas with $\\\\ce{H2O}$.",
  '3. Set answer strictly to \'A\', \'B\', \'C\', or \'D\'. If an answer key is present, use it; if missing, solve accurately to set the answer letter ONLY. Leave "explanation" as "" unless the source document itself prints an explicit explanation or the teacher asked for explanations.',
  "4. For 2- or 3-option questions (like True/False), leave unused option3/option4 as empty strings; for newly authored questions, always provide 4 distinct, plausible options.",
  "5. Group questions under detected section headings (or 'Section A' if none).",
].join("\n");

export function resolveAiAnswerLetter(
  raw: unknown,
  o1: string,
  o2: string,
  o3: string,
  o4: string
): "A" | "B" | "C" | "D" {
  const s = String(raw || "").trim();
  const clean = s
    .replace(/^(?:OPTION|OPT|ANSWER|ANS)\s*/i, "")
    .replace(/^[\s()[\].:-]+|[\s()[\].:-]+$/g, "");
  const up = clean.toUpperCase();
  if (up === "A" || up === "1") return "A";
  if (up === "B" || up === "2") return "B";
  if (up === "C" || up === "3") return "C";
  if (up === "D" || up === "4") return "D";
  const low = s.toLowerCase();
  if (o1 && low === o1.trim().toLowerCase()) return "A";
  if (o2 && low === o2.trim().toLowerCase()) return "B";
  if (o3 && low === o3.trim().toLowerCase()) return "C";
  if (o4 && low === o4.trim().toLowerCase()) return "D";
  const leading = up.match(/^\(?([A-D])\)?[.):\-\s]+/);
  if (leading) return leading[1] as "A" | "B" | "C" | "D";
  return "A";
}

/**
 * Repairs unescaped LaTeX backslashes (e.g. `\frac`, `\sqrt`, `\times`, `\ce`)
 * inside JSON string literals without double-escaping valid JSON sequences.
 */
export function repairLatexJson(str: string): string {
  let out = "";
  let inStr = false;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (!inStr) {
      if (ch === '"') inStr = true;
      out += ch;
      continue;
    }
    if (ch === '"') {
      inStr = false;
      out += ch;
      continue;
    }
    if (ch === "\\") {
      const next = str[i + 1] || "";
      if (next === "\\" || next === '"' || next === "/") {
        out += ch + next;
        i++;
        continue;
      }
      if (next === "u" && /^[0-9a-fA-F]{4}$/.test(str.slice(i + 2, i + 6))) {
        out += str.slice(i, i + 6);
        i += 5;
        continue;
      }
      if ("nrtbf".includes(next)) {
        const after = str[i + 2] || "";
        // Followed by ASCII letter (e.g. \frac, \times, \beta, \rho, \neq) -> LaTeX command
        if (/[a-zA-Z]/.test(after)) {
          out += "\\\\" + next;
          i++;
          continue;
        }
        out += ch + next;
        i++;
        continue;
      }
      // Invalid JSON escape (e.g. \sqrt, \ce, \pi, \alpha, \_, \{, \}) -> escape backslash
      out += "\\\\";
      continue;
    }
    out += ch;
  }
  return out;
}

function salvageTruncatedJsonArray(text: string): unknown[] | null {
  const start = text.indexOf("[");
  if (start === -1) return null;
  const items: unknown[] = [];
  let inStr = false;
  let escape = false;
  let depth = 0;
  let objStart = -1;

  for (let i = start + 1; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (escape) {
        escape = false;
      } else if (ch === "\\") {
        escape = true;
      } else if (ch === '"') {
        inStr = false;
      }
      continue;
    }
    if (ch === '"') {
      inStr = true;
      continue;
    }
    if (ch === "{") {
      if (depth === 0) objStart = i;
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0 && objStart !== -1) {
        const rawObj = text.slice(objStart, i + 1);
        try {
          items.push(JSON.parse(rawObj));
        } catch {
          try {
            items.push(JSON.parse(repairLatexJson(rawObj)));
          } catch {
            // skip malformed element
          }
        }
        objStart = -1;
      }
    }
  }
  return items.length > 0 ? items : null;
}

function tryParseJsonArrayOrObject(text: string): unknown {
  const candidates: string[] = [text];
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start !== -1 && end > start) {
    const sliced = text.slice(start, end + 1);
    if (sliced !== text) candidates.push(sliced);
  }
  for (const cand of candidates) {
    try {
      return JSON.parse(cand);
    } catch {
      try {
        return JSON.parse(repairLatexJson(cand));
      } catch {
        // continue to next candidate
      }
    }
  }
  return salvageTruncatedJsonArray(text);
}

function extractOptionValues(obj: Record<string, unknown>): [string, string, string, string] {
  const optsField = obj.options;
  let a = String(obj.option1 ?? obj.option_a ?? obj.a ?? obj.A ?? "").trim();
  let b = String(obj.option2 ?? obj.option_b ?? obj.b ?? obj.B ?? "").trim();
  let c = String(obj.option3 ?? obj.option_c ?? obj.c ?? obj.C ?? "").trim();
  let d = String(obj.option4 ?? obj.option_d ?? obj.d ?? obj.D ?? "").trim();

  if (!a && !b && Array.isArray(optsField)) {
    const cleanOpt = (v: unknown) =>
      String(v ?? "")
        .trim()
        .replace(/^\(?[A-Da-d]\)?[.):\-\s]+/, "")
        .trim();
    a = cleanOpt(optsField[0]);
    b = cleanOpt(optsField[1]);
    c = cleanOpt(optsField[2]);
    d = cleanOpt(optsField[3]);
  } else if (!a && !b && optsField && typeof optsField === "object") {
    const m = optsField as Record<string, unknown>;
    a = String(m.A ?? m.a ?? m["1"] ?? m.option1 ?? "").trim();
    b = String(m.B ?? m.b ?? m["2"] ?? m.option2 ?? "").trim();
    c = String(m.C ?? m.c ?? m["3"] ?? m.option3 ?? "").trim();
    d = String(m.D ?? m.d ?? m["4"] ?? m.option4 ?? "").trim();
  }
  return [a, b, c, d];
}

export function extractQuestionsJsonFromAiText(rawOutput: string): ExtractedAiQuestion[] {
  let text = String(rawOutput || "").trim();
  // Strip reasoning blocks emitted by NVIDIA Nemotron / Qwen / DeepSeek reasoning models
  text = text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence && fence[1]) {
    text = fence[1].trim();
  }

  let parsed = tryParseJsonArrayOrObject(text);

  if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && Array.isArray((parsed as any).questions)) {
    parsed = (parsed as any).questions;
  }
  if (!Array.isArray(parsed)) return [];

  const out: ExtractedAiQuestion[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const q = String(obj.question || obj.text || "").trim();
    const [o1, o2, o3, o4] = extractOptionValues(obj);
    if (!q || (!o1 && !o2)) continue;
    const ans = resolveAiAnswerLetter(obj.answer ?? obj.correct_answer, o1, o2, o3, o4);
    out.push({
      section: String(obj.section || obj.section_name || "Section A").trim() || "Section A",
      question: q,
      option1: o1,
      option2: o2,
      option3: o3,
      option4: o4,
      answer: ans,
      answer_detected: (() => {
        const raw=String(obj.answer ?? obj.correct_answer ?? "").trim();
        return Boolean(raw) && (/^(?:(?:option|opt|answer|ans)\s*)?[\[(]?[A-D1-4](?:$|[.):\s\]-])/i.test(raw)
          || [o1,o2,o3,o4].some(o=>o && o.trim().toLowerCase()===raw.toLowerCase()));
      })(),
      explanation: String(obj.explanation || "").trim(),
      mandatory: Boolean(obj.mandatory),
      image_data: null,
    });
  }
  return out;
}

async function fetchJsonWithTimeout(url: string, init: RequestInit, timeoutMs = 45000): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal, cache: "no-store" });
    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!res.ok) {
      const detail = json?.error?.message || json?.detail || json?.message || text.slice(0, 240) || res.statusText;
      const err = new Error(`HTTP ${res.status}: ${detail}`);
      (err as any).status = res.status;
      throw err;
    }
    return json;
  } finally {
    clearTimeout(timer);
  }
}

export async function callSingleAiProvider(params: {
  spec: AiProviderSpec;
  text: string;
  images: string[];
  instructionHint?: string;
}): Promise<{ provider: AiProviderId; model: string; questions: ExtractedAiQuestion[] }> {
  const { spec, text, images, instructionHint } = params;
  const cleanImgs = images
    .filter((i) => typeof i === "string" && /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(i.trim()))
    .map((i) => {
      const trimmed = i.trim();
      const comma = trimmed.indexOf(",");
      const header = trimmed.slice(0, comma).replace(/image\/jpg/i, "image/jpeg");
      const b64 = trimmed.slice(comma + 1).replace(/\s+/g, "");
      return `${header},${b64}`;
    })
    .slice(0, 6);
  const hasVision = cleanImgs.length > 0;
  const rawModel = hasVision ? spec.visionModel : spec.textModel;
  const model = spec.id === "nvidia" ? normalizeNvidiaModel(rawModel, hasVision) : rawModel;

  let userPrompt = "Extract all multiple-choice questions as a strict JSON array.";
  if (instructionHint) {
    userPrompt += ` Additional instruction: ${instructionHint}`;
  }
  if (text.trim()) {
    userPrompt += `\n\nDOCUMENT TEXT:\n${text.slice(0, 18000)}`;
  }

  if (spec.id === "gemini") {
    const parts: Array<Record<string, unknown>> = [{ text: userPrompt }];
    for (const dataUrl of cleanImgs) {
      const comma = dataUrl.indexOf(",");
      if (comma === -1) continue;
      const header = dataUrl.slice(0, comma);
      const b64 = dataUrl.slice(comma + 1);
      const mimeMatch = header.match(/data:(image\/[a-zA-Z0-9.+-]+);base64/);
      parts.push({
        inline_data: {
          mime_type: (mimeMatch ? mimeMatch[1] : "image/jpeg").replace(/image\/jpg/i, "image/jpeg"),
          data: b64,
        },
      });
    }

    const candidateModels = Array.from(
      new Set([model, "gemini-2.5-flash", "gemini-2.5-flash-lite"].filter(Boolean))
    );
    let lastErr: Error | null = null;
    for (const m of candidateModels) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`;
        const json = await fetchJsonWithTimeout(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": spec.apiKey,
          },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: AI_SYSTEM_PROMPT }] },
            contents: [{ role: "user", parts }],
            generationConfig: {
              temperature: 0.1,
              maxOutputTokens: 8192,
              responseMimeType: "application/json",
            },
          }),
        });
        const cParts = json?.candidates?.[0]?.content?.parts || [];
        const rawText = cParts.map((p: any) => String(p?.text || "")).join("");
        return {
          provider: "gemini",
          model: m,
          questions: extractQuestionsJsonFromAiText(rawText),
        };
      } catch (err: any) {
        lastErr = err;
        const st = Number(err?.status || 0);
        if (st === 401 || st === 403) throw err;
      }
    }
    throw lastErr || new Error("Gemini call failed.");
  }

  // OpenAI-compatible providers: Groq, NVIDIA NIM, OpenRouter
  const endpointMap: Record<Exclude<AiProviderId, "gemini">, string> = {
    groq: "https://api.groq.com/openai/v1/chat/completions",
    nvidia: "https://integrate.api.nvidia.com/v1/chat/completions",
    openrouter: "https://openrouter.ai/api/v1/chat/completions",
  };
  const fallbackModels: Record<Exclude<AiProviderId, "gemini">, string[]> = {
    groq: hasVision
      ? [model, "meta-llama/llama-4-scout-17b-16e-instruct", "meta-llama/llama-4-maverick-17b-128e-instruct"]
      : [model, "meta-llama/llama-4-scout-17b-16e-instruct", "openai/gpt-oss-120b"],
    nvidia: hasVision
      ? [
          model,
          "nvidia/nemotron-3.5-super-vl-120b-a12b",
          "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
          "nvidia/nemotron-3.5-bolt-e4b",
        ]
      : [
          model,
          "nvidia/nemotron-3.5-lightning-30b-a3b",
          "nvidia/nemotron-3.5-super-vl-120b-a12b",
          "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
          "nvidia/nemotron-3.5-bolt-e4b",
        ],
    openrouter: [model, "openrouter/free"],
  };

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${spec.apiKey}`,
  };
  if (spec.id === "openrouter") {
    headers["HTTP-Referer"] = "https://cognitara.net";
    headers["X-Title"] = "CogniTara CBT Document Importer";
  }

  const userContent = hasVision
    ? [
        { type: "text", text: userPrompt },
        ...cleanImgs.map((img) => ({ type: "image_url", image_url: { url: img } })),
      ]
    : userPrompt;

  const candidateModels = Array.from(new Set(fallbackModels[spec.id].filter(Boolean)));
  let lastErr: Error | null = null;
  let lastEmptyResult: { provider: AiProviderId; model: string; questions: ExtractedAiQuestion[] } | null = null;
  for (const m of candidateModels) {
    try {
      const bodyPayload: Record<string, unknown> = {
        model: m,
        temperature: 0.1,
        max_tokens: 8192,
        messages: [
          { role: "system", content: AI_SYSTEM_PROMPT },
          { role: "user", content: userContent },
        ],
      };
      // Disable hidden chain-of-thought reasoning on Nemotron 3 / 3.5 models for 3-5x faster structured JSON extraction
      if (spec.id === "nvidia" && m.toLowerCase().startsWith("nvidia/nemotron-")) {
        bodyPayload.chat_template_kwargs = { enable_thinking: false };
      }

      const json = await fetchJsonWithTimeout(endpointMap[spec.id], {
        method: "POST",
        headers,
        body: JSON.stringify(bodyPayload),
      });
      const msg = json?.choices?.[0]?.message || {};
      const rawText = String(msg.content || msg.reasoning_content || "");
      const parsed = extractQuestionsJsonFromAiText(rawText);
      if (parsed.length > 0) {
        return {
          provider: spec.id,
          model: m,
          questions: parsed,
        };
      }
      lastEmptyResult = { provider: spec.id, model: m, questions: [] };
    } catch (err: any) {
      lastErr = err;
      const st = Number(err?.status || 0);
      if (st === 401 || st === 403) throw err;
    }
  }
  if (lastEmptyResult) return lastEmptyResult;
  throw lastErr || new Error(`${spec.label} call failed.`);
}

export function buildProviderPoolFromSettings(
  settings: PlatformSettingsRow,
  schoolByok?: { provider: string; apiKey: string; modelOverride?: string } | null
): AiProviderSpec[] {
  const pool: AiProviderSpec[] = [];

  if (schoolByok && schoolByok.apiKey && ["gemini", "groq", "nvidia", "openrouter"].includes(schoolByok.provider)) {
    const pid = schoolByok.provider as AiProviderId;
    const ov = (schoolByok.modelOverride || "").trim();
    const defaults: Record<AiProviderId, { label: string; text: string; vision: string }> = {
      gemini: { label: "Google Gemini (School Key)", text: "gemini-2.5-flash", vision: "gemini-2.5-flash" },
      groq: {
        label: "Groq (School Key)",
        text: "meta-llama/llama-4-scout-17b-16e-instruct",
        vision: "meta-llama/llama-4-scout-17b-16e-instruct",
      },
      nvidia: {
        label: "NVIDIA NIM (School Key)",
        text: DEFAULT_NVIDIA_TEXT_MODEL,
        vision: DEFAULT_NVIDIA_VISION_MODEL,
      },
      openrouter: { label: "OpenRouter (School Key)", text: "openrouter/free", vision: "openrouter/free" },
    };
    pool.push({
      id: pid,
      label: defaults[pid].label,
      apiKey: schoolByok.apiKey,
      textModel: pid === "nvidia" ? normalizeNvidiaModel(ov, false) : ov || defaults[pid].text,
      visionModel: pid === "nvidia" ? normalizeNvidiaModel(ov, true) : ov || defaults[pid].vision,
    });
  }

  const orderRaw = (settings.ai_provider_order || "gemini,groq,nvidia,openrouter")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s): s is AiProviderId => ["gemini", "groq", "nvidia", "openrouter"].includes(s));
  const order: AiProviderId[] = Array.from(new Set([...orderRaw, "gemini", "groq", "nvidia", "openrouter"]));

  const hqSpecs: Record<AiProviderId, AiProviderSpec> = {
    gemini: {
      id: "gemini",
      label: "Google Gemini",
      apiKey: settings.ai_gemini_key,
      textModel: settings.ai_gemini_model || "gemini-2.5-flash",
      visionModel: settings.ai_gemini_model || "gemini-2.5-flash",
    },
    groq: {
      id: "groq",
      label: "Groq",
      apiKey: settings.ai_groq_key,
      textModel: settings.ai_groq_model || "meta-llama/llama-4-scout-17b-16e-instruct",
      visionModel: settings.ai_groq_model || "meta-llama/llama-4-scout-17b-16e-instruct",
    },
    nvidia: {
      id: "nvidia",
      label: "NVIDIA NIM",
      apiKey: settings.ai_nvidia_key,
      textModel: normalizeNvidiaModel(settings.ai_nvidia_text_model, false),
      visionModel: normalizeNvidiaModel(settings.ai_nvidia_vision_model, true),
    },
    openrouter: {
      id: "openrouter",
      label: "OpenRouter",
      apiKey: settings.ai_openrouter_key,
      textModel: settings.ai_openrouter_model || "openrouter/free",
      visionModel: settings.ai_openrouter_model || "openrouter/free",
    },
  };

  for (const pid of order) {
    if (hqSpecs[pid].apiKey) {
      pool.push(hqSpecs[pid]);
    }
  }
  return pool;
}

function chunkExamText(rawText: string, maxChars = 11000): string[] {
  const clean = rawText.trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];
  const lines = clean.split("\n");
  const chunks: string[] = [];
  let buf: string[] = [];
  let bufLen = 0;
  for (const ln of lines) {
    if (bufLen + ln.length + 1 > maxChars && buf.length > 0) {
      chunks.push(buf.join("\n"));
      buf = [];
      bufLen = 0;
    }
    buf.push(ln);
    bufLen += ln.length + 1;
  }
  if (buf.length) chunks.push(buf.join("\n"));
  return chunks.slice(0, 4);
}

export async function parseQuestionsWithFreeAiWaterfall(params: {
  pool: AiProviderSpec[];
  text: string;
  images: string[];
  instructionHint?: string;
  includeExplanations?: boolean;
}): Promise<{
  ok: boolean;
  provider?: AiProviderId;
  providerLabel?: string;
  model?: string;
  questions: ExtractedAiQuestion[];
  errors: string[];
}> {
  const { pool, text, images } = params;
  const expHint = params.includeExplanations
    ? "Include a concise 1-sentence explanation for each question."
    : 'Leave "explanation" as "" unless the source document itself prints an explicit explanation.';
  const instructionHint = [expHint, params.instructionHint || ""].filter(Boolean).join(" ").trim();
  const errors: string[] = [];
  if (!pool.length) {
    return {
      ok: false,
      questions: [],
      errors: [
        "No free AI provider keys are configured yet. Add a free Gemini, Groq, NVIDIA NIM, or OpenRouter key in CogniTara HQ (or School Settings).",
      ],
    };
  }

  const cleanImgs = images.filter((i) => typeof i === "string" && i.startsWith("data:image/")).slice(0, 8);
  const textChunks = cleanImgs.length ? [""] : chunkExamText(text);
  const imageBatches: string[][] = [];
  if (cleanImgs.length) {
    for (let i = 0; i < cleanImgs.length; i += 3) {
      imageBatches.push(cleanImgs.slice(i, i + 3));
    }
  }

  for (const spec of pool) {
    try {
      const combined: ExtractedAiQuestion[] = [];
      let usedModel = spec.textModel;

      if (imageBatches.length) {
        for (const batch of imageBatches) {
          const res = await callSingleAiProvider({
            spec,
            text: text.slice(0, 4000),
            images: batch,
            instructionHint,
          });
          usedModel = res.model;
          combined.push(...res.questions);
        }
      } else {
        for (const chunk of textChunks) {
          const res = await callSingleAiProvider({
            spec,
            text: chunk,
            images: [],
            instructionHint,
          });
          usedModel = res.model;
          combined.push(...res.questions);
        }
      }

      if (combined.length > 0) {
        return {
          ok: true,
          provider: spec.id,
          providerLabel: spec.label,
          model: usedModel,
          questions: combined,
          errors,
        };
      }
      errors.push(`${spec.label}: returned 0 questions.`);
    } catch (err: any) {
      errors.push(`${spec.label}: ${err?.message || "request failed"}`);
    }
  }

  return { ok: false, questions: [], errors };
}

const TOPIC_GEN_SYSTEM_PROMPT = [
  "You are an expert CBT exam question author for CogniTara.",
  "Generate original, accurate, syllabus-appropriate multiple-choice questions for the requested topic.",
  "Return ONLY a valid JSON array (no markdown fences, no commentary) where each item has:",
  '{"section":"Section A","question":"...","option1":"...","option2":"...","option3":"...","option4":"...","answer":"A","explanation":"","mandatory":false,"bloom_level":"","difficulty":"medium"}',
  "Rules:",
  "1. Generate the exact requested number of distinct, unambiguous questions with 4 plausible options each (option1..option4) and NO leading 'A.'/'1.' prefixes.",
  "2. Format math formulas with KaTeX LaTeX inside $...$ (double-escape backslashes in JSON, e.g. $\\\\frac{3}{4}$, $x^2 - 5x + 6 = 0$) and chemistry formulas with $\\\\ce{H2O}$.",
  "3. Double-check every calculation and set answer strictly to 'A', 'B', 'C', or 'D' matching the verified correct option.",
  '4. Set "explanation" to "" (empty string) for every question unless the prompt explicitly instructs include_explanations=true (in which case write a clear 1-sentence explanation).',
  '5. If a Bloom cognitive split is requested, set "bloom_level" to one of "Remember", "Understand", "Apply", or "Analyze"; otherwise leave "".',
  '6. Set "difficulty" strictly to "easy", "medium", or "hard" for every question (teacher-only balancing tag; when difficulty="mixed", distribute roughly 30% easy, 50% medium, 20% hard).',
  "7. Do not use long dashes or emojis; use plain ASCII hyphens or commas.",
].join("\n");

export async function generateQuestionsFromTopicWithWaterfall(params: {
  pool: AiProviderSpec[];
  topic: string;
  count?: number;
  className?: string;
  subject?: string;
  difficulty?: string;
  instructions?: string;
  includeExplanations?: boolean;
  bloomSplit?: Record<string, number> | null;
}): Promise<{
  ok: boolean;
  provider?: AiProviderId;
  providerLabel?: string;
  model?: string;
  questions: Array<ExtractedAiQuestion & { bloom_level?: string; difficulty?: "easy" | "medium" | "hard" }>;
  errors: string[];
}> {
  const { pool } = params;
  const topic = String(params.topic || "").trim().slice(0, 300);
  const count = Math.max(1, Math.min(25, Math.round(Number(params.count || 5) || 5)));
  const className = String(params.className || "").trim().slice(0, 80);
  const subject = String(params.subject || "").trim().slice(0, 80);
  const difficulty = ["easy", "medium", "hard", "mixed"].includes(String(params.difficulty || "").trim().toLowerCase())
    ? String(params.difficulty).trim().toLowerCase()
    : "mixed";
  const instructions = String(params.instructions || "").trim().slice(0, 500);
  const incExp = Boolean(params.includeExplanations);
  const cleanBloom: Record<string, number> = {};
  if (params.bloomSplit && typeof params.bloomSplit === "object") {
    for (const [k, v] of Object.entries(params.bloomSplit)) {
      const kl = String(k || "").trim();
      const normK = kl ? kl[0].toUpperCase() + kl.slice(1).toLowerCase() : "";
      if (["Remember", "Understand", "Apply", "Analyze"].includes(normK)) {
        const nv = Math.max(0, Math.min(25, Math.round(Number(v || 0))));
        if (nv > 0) cleanBloom[normK] = nv;
      }
    }
  }
  const postClean = (rawText: string) => {
    const base = extractQuestionsJsonFromAiText(rawText).slice(0, count);
    let rawArr: Array<Record<string, unknown>> = [];
    try {
      const s = rawText.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
      const start = s.indexOf("[");
      const end = s.lastIndexOf("]");
      if (start !== -1 && end > start) {
        const parsed = JSON.parse(repairLatexJson(s.slice(start, end + 1)));
        if (Array.isArray(parsed)) rawArr = parsed;
      }
    } catch {
      rawArr = [];
    }
    return base.map((q, idx) => {
      const rawBl = String(rawArr[idx]?.bloom_level || "").trim();
      const normBl = rawBl ? rawBl[0].toUpperCase() + rawBl.slice(1).toLowerCase() : "";
      const rawDiff = String(rawArr[idx]?.difficulty || (difficulty !== "mixed" ? difficulty : "medium"))
        .trim()
        .toLowerCase();
      const normDiff: "easy" | "medium" | "hard" =
        rawDiff === "easy" || rawDiff === "hard" ? rawDiff : "medium";
      return {
        ...q,
        explanation: incExp ? q.explanation : "",
        bloom_level: ["Remember", "Understand", "Apply", "Analyze"].includes(normBl) ? normBl : "",
        difficulty: normDiff,
      };
    });
  };
  const errors: string[] = [];

  if (!topic) {
    return { ok: false, questions: [], errors: ["Provide a topic to generate questions."] };
  }
  if (!pool.length) {
    return {
      ok: false,
      questions: [],
      errors: ["AI service is not configured yet. Ask your administrator to configure AI settings."],
    };
  }

  const bloomLine = Object.keys(cleanBloom).length
    ? `Bloom cognitive split (set bloom_level on each item accordingly): ${Object.entries(cleanBloom)
        .map(([k, v]) => `${k}=${v}`)
        .join(", ")}`
    : "";
  const promptLines = [
    `Generate exactly ${count} multiple-choice question(s) on the topic: ${topic}.`,
    String.raw`For mathematics and scientific expressions in every question, option and explanation, wrap formulas in $...$ and JSON-escape LaTeX backslashes. Examples of JSON strings: "$3x^{4}-2x^{3}$", "$\\frac{a}{b}$". Check each key by solving independently.`,
    className ? `Target class / grade level: ${className}.` : "",
    subject ? `Subject: ${subject}.` : "",
    `Difficulty level: ${difficulty}.`,
    incExp
      ? "include_explanations=true (include a concise 1-sentence explanation for each item)."
      : 'include_explanations=false (set explanation to empty string "" for EVERY item).',
    bloomLine,
    instructions ? `Additional instructions: ${instructions}` : "",
    "Return ONLY the raw JSON array.",
  ].filter(Boolean);
  const userPrompt = promptLines.join("\n");

  const endpointMap: Record<Exclude<AiProviderId, "gemini">, string> = {
    groq: "https://api.groq.com/openai/v1/chat/completions",
    nvidia: "https://integrate.api.nvidia.com/v1/chat/completions",
    openrouter: "https://openrouter.ai/api/v1/chat/completions",
  };

  for (const spec of pool) {
    try {
      if (spec.id === "gemini") {
        const candidateModels = Array.from(
          new Set([spec.textModel, "gemini-2.5-flash", "gemini-2.5-flash-lite"].filter(Boolean))
        );
        for (const m of candidateModels) {
          try {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`;
            const json = await fetchJsonWithTimeout(url, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": spec.apiKey,
              },
              body: JSON.stringify({
                system_instruction: { parts: [{ text: TOPIC_GEN_SYSTEM_PROMPT }] },
                contents: [{ role: "user", parts: [{ text: userPrompt }] }],
                generationConfig: {
                  temperature: 0.35,
                  maxOutputTokens: count>12 ? 8192 : 4096,
                  responseMimeType: "application/json",
                },
              }),
            });
            const cParts = json?.candidates?.[0]?.content?.parts || [];
            const rawText = cParts.map((p: any) => String(p?.text || "")).join("");
            const generated = postClean(rawText);
            if (generated.length > 0) {
              return {
                ok: true,
                provider: "gemini",
                providerLabel: "",
                model: m,
                questions: generated,
                errors,
              };
            }
          } catch (err: any) {
            const st = Number(err?.status || 0);
            if (st === 401 || st === 403) throw err;
          }
        }
        errors.push("AI provider returned 0 questions.");
        continue;
      }

      const baseModel = spec.id === "nvidia" ? normalizeNvidiaModel(spec.textModel, false) : spec.textModel;
      const fallbackModels: Record<Exclude<AiProviderId, "gemini">, string[]> = {
        groq: [baseModel, "meta-llama/llama-4-scout-17b-16e-instruct", "openai/gpt-oss-120b"],
        nvidia: [
          baseModel,
          "nvidia/nemotron-3.5-lightning-30b-a3b",
          "nvidia/nemotron-3.5-super-vl-120b-a12b",
          "nvidia/nemotron-3.5-bolt-e4b",
        ],
        openrouter: [baseModel, "openrouter/free"],
      };
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${spec.apiKey}`,
      };
      if (spec.id === "openrouter") {
        headers["HTTP-Referer"] = "https://cognitara.net";
        headers["X-Title"] = "CogniTara CBT Copilot";
      }

      for (const m of Array.from(new Set(fallbackModels[spec.id].filter(Boolean)))) {
        try {
          const bodyPayload: Record<string, unknown> = {
            model: m,
            temperature: 0.35,
            max_tokens: count>12 ? 8192 : 4096,
            messages: [
              { role: "system", content: TOPIC_GEN_SYSTEM_PROMPT },
              { role: "user", content: userPrompt },
            ],
          };
          if (spec.id === "nvidia" && m.toLowerCase().startsWith("nvidia/nemotron-")) {
            bodyPayload.chat_template_kwargs = { enable_thinking: false };
          }
          const json = await fetchJsonWithTimeout(endpointMap[spec.id], {
            method: "POST",
            headers,
            body: JSON.stringify(bodyPayload),
          });
          const msg = json?.choices?.[0]?.message || {};
          const rawText = String(msg.content || msg.reasoning_content || "");
          const generated = postClean(rawText);
          if (generated.length > 0) {
            return {
              ok: true,
              provider: spec.id,
              providerLabel: "",
              model: m,
              questions: generated,
              errors,
            };
          }
        } catch (err: any) {
          const st = Number(err?.status || 0);
          if (st === 401 || st === 403) throw err;
        }
      }
      errors.push("AI provider returned 0 questions.");
    } catch (err: any) {
      errors.push(String(err?.message || "Question generation failed.").slice(0, 160));
    }
  }

  return { ok: false, questions: [], errors };
}
