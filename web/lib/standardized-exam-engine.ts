import { getSql } from "./db";
import { ensureStandardizedBankSchema } from "./standardized-bank-schema";

export interface BlueprintSectionDef {
  key: string;
  count: number;
  label: string;
  passage?: boolean;
  match?: string;
  instruction?: string;
}

export const DEFAULT_ENGLISH_BLUEPRINT: BlueprintSectionDef[] = [
  {
    key: "comprehension",
    count: 5,
    label: "Comprehension passage",
    passage: true,
    instruction: "Read the passage carefully and answer the questions that follow.",
  },
  {
    key: "cloze",
    count: 10,
    label: "Cloze passage",
    passage: true,
    instruction:
      "In the passage below, the numbered gaps indicate missing words. Choose the option that best fills each gap.",
  },
  {
    key: "novel",
    count: 10,
    label: "JAMB novel: The Lekki Headmaster",
    match: "lekki",
    instruction:
      "These questions are based on the JAMB recommended text, The Lekki Headmaster by Kabir Alabi Garba.",
  },
  {
    key: "interpretation",
    count: 5,
    label: "Sentence interpretation",
    instruction: "Choose the option that best explains the information conveyed in each sentence.",
  },
  {
    key: "antonyms",
    count: 5,
    label: "Antonyms",
    instruction:
      "Choose the option opposite in meaning to the word or phrase in italics (or the underlined word).",
  },
  {
    key: "synonyms",
    count: 5,
    label: "Synonyms",
    instruction:
      "Choose the option nearest in meaning to the word or phrase in italics (or the underlined word).",
  },
  {
    key: "grammar",
    count: 10,
    label: "Basic grammar",
    instruction: "Choose the option that best completes each gap.",
  },
  {
    key: "oral",
    count: 10,
    label: "Oral English",
    instruction:
      "Oral forms: choose the option that answers each question on vowels, consonants, stress, intonation or rhymes.",
  },
];

export const NOVEL_TITLES: Record<string, string> = {
  lekki: "The Lekki Headmaster",
  "life changer": "The Life Changer",
  "sweet sixteen": "Sweet Sixteen",
  "in dependence": "In Dependence",
  forcados: "The Last Days at Forcados High School",
};

export interface StdSubjectSpec {
  subject_id: number;
  code: string;
  name: string;
  count: number;
}

export interface StandardizedExamConfig {
  exam_body: "jamb" | "waec" | "neco" | "jupeb" | "bece";
  exam_body_id: number;
  mode: "full_mock" | "subject" | "topic" | "custom";
  subjects: StdSubjectSpec[];
  year_mode: "random" | "recent" | "specific";
  target_year: number | null;
  topic_ids: number[];
  english_novel: string;
  paper_mode: "per_student" | "shared";
  duration_minutes: number;
  score_scale: number;
  per_subject_scale: number;
  difficulty_balance_mode: "off" | "balanced_auto" | "custom_mix";
  difficulty_mix: { easy: number; medium: number; hard: number };
  allow_calculator: boolean;
  show_explanations: boolean;
}

export interface AssembledQuestion {
  index: number;
  subject_number: number;
  question_id: string;
  subject_id: number;
  subject_code: string;
  subject_name: string;
  section_key: string;
  section_label: string;
  section_instruction: string;
  topic_name: string;
  passage: { id: string; title: string; body: string } | null;
  body: string;
  options: Array<{ key: string; text: string }>;
  image_path: string;
  answer: string;
  explanation: string;
  source_year: number;
  difficulty: string;
}

export interface AssembledPaper {
  exam_body: string;
  mode: string;
  duration_minutes: number;
  score_scale: number;
  per_subject_scale: number;
  allow_calculator: boolean;
  show_explanations: boolean;
  subjects: Array<{
    subject_id: number;
    code: string;
    name: string;
    question_count: number;
    target_count: number;
  }>;
  questions: AssembledQuestion[];
  total_questions: number;
  meta: {
    secret_backfilled_count: number;
    year_mode: string;
    target_year: number | null;
  };
}

function makeRng(seed?: number | string | null): () => number {
  if (seed === undefined || seed === null) return () => Math.random();
  let h = 2166136261 >>> 0;
  const s = String(seed);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleInPlace<T>(arr: T[], rng: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function hamiltonScale(weights: number[], targetTotal: number): number[] {
  if (!weights.length || targetTotal <= 0) return weights.map(() => 0);
  const wSum = weights.reduce((a, w) => a + Math.max(0, Math.floor(w)), 0);
  if (wSum <= 0) {
    const base = Math.floor(targetTotal / weights.length);
    const rem = targetTotal % weights.length;
    return weights.map((_, i) => base + (i < rem ? 1 : 0));
  }
  const exact = weights.map((w) => (Math.max(0, Math.floor(w)) * targetTotal) / wSum);
  const floors = exact.map((x) => Math.floor(x));
  const deficit = targetTotal - floors.reduce((a, b) => a + b, 0);
  const order = weights
    .map((_, i) => i)
    .sort((a, b) => exact[b] - floors[b] - (exact[a] - floors[a]) || weights[b] - weights[a]);
  for (let i = 0; i < deficit; i++) {
    floors[order[i % order.length]] += 1;
  }
  return floors;
}

export async function getStandardizedBankCatalog(examBodyCode = "JAMB") {
  await ensureStandardizedBankSchema();
  const sql = getSql();
  const bodiesRaw = await sql`
    SELECT eb.id, eb.code, eb.name, eb.subtitle, eb.logo_url,
           eb.subjects_per_candidate, eb.total_minutes, eb.score_scale,
           eb.per_subject_scale, eb.max_options, eb.rules_json AS rules, eb.is_active,
           COUNT(q.id) FILTER (WHERE q.status = 'published' AND q.deleted_at IS NULL)::int AS question_count
    FROM std_exam_bodies eb
    LEFT JOIN std_questions q ON q.exam_body_id = eb.id
    WHERE eb.is_active = TRUE
    GROUP BY eb.id
    ORDER BY eb.sort_order, eb.id
  `;
  const bodies = (bodiesRaw as Array<Record<string, unknown>>).map((b) => ({
    ...b,
    id: Number(b.id),
    code: String(b.code || "").toUpperCase(),
    logo_url:
      String(b.logo_url || "") ||
      (String(b.code || "").toUpperCase() === "JAMB" ? "/img/exam-bodies/jamb-logo.png" : ""),
    question_count: Number(b.question_count || 0),
  }));

  const codeUp = String(examBodyCode || "JAMB").trim().toUpperCase();
  const selectedBody = bodies.find((b) => b.code === codeUp) || bodies[0] || null;
  const bodyId = selectedBody ? Number(selectedBody.id) : 1;

  const [subjectsRaw, yearsRaw, bpRaw, syncRaw] = await Promise.all([
    sql`
      SELECT s.id, s.code, s.name, s.sort_order,
             COALESCE(es.compulsory, s.code = 'eng') AS compulsory,
             COALESCE(es.question_count, CASE WHEN s.code = 'eng' THEN 60 ELSE 40 END)::int AS default_questions,
             es.default_minutes,
             COUNT(q.id)::int AS available_questions,
             MIN(q.year)::int AS min_year,
             MAX(q.year)::int AS max_year,
             COUNT(DISTINCT q.year)::int AS years_count
      FROM std_subjects s
      LEFT JOIN std_exam_subjects es ON es.subject_id = s.id AND es.exam_body_id = ${bodyId}
      JOIN std_questions q
        ON q.subject_id = s.id AND q.exam_body_id = ${bodyId}
       AND q.status = 'published' AND q.deleted_at IS NULL
      GROUP BY s.id, s.code, s.name, s.sort_order, es.compulsory, es.question_count, es.default_minutes
      HAVING COUNT(q.id) > 0
      ORDER BY s.sort_order, s.id
    `,
    sql`
      SELECT DISTINCT year::int AS year
      FROM std_questions
      WHERE exam_body_id = ${bodyId} AND status = 'published' AND deleted_at IS NULL
      ORDER BY year DESC
    `,
    sql`
      SELECT sections_json FROM std_blueprints
      WHERE exam_body_id = ${bodyId} AND subject_id = 1
      LIMIT 1
    `,
    sql`
      SELECT last_synced_at, last_checked_at, total_questions, last_delta_count
      FROM std_bank_sync_state WHERE source_key = 'supabase_primary' LIMIT 1
    `,
  ]);

  const subjects = (subjectsRaw as Array<Record<string, unknown>>).map((s) => {
    const code = String(s.code || "").toLowerCase();
    const isEng = code === "eng";
    return {
      id: Number(s.id),
      code,
      name: String(s.name || ""),
      compulsory: Boolean(s.compulsory),
      default_questions: Number(s.default_questions || (isEng ? 60 : 40)),
      default_single_minutes: Number(s.default_minutes || (isEng ? 60 : 40)),
      available_questions: Number(s.available_questions || 0),
      min_year: Number(s.min_year || 1978),
      max_year: Number(s.max_year || 2025),
      years_count: Number(s.years_count || 0),
    };
  });

  const years = (yearsRaw as Array<{ year: number }>).map((r) => Number(r.year));
  const bpSections =
    Array.isArray((bpRaw[0] as { sections_json?: unknown } | undefined)?.sections_json)
      ? ((bpRaw[0] as { sections_json: BlueprintSectionDef[] }).sections_json)
      : DEFAULT_ENGLISH_BLUEPRINT;

  const totalQuestions =
    selectedBody && Number(selectedBody.question_count || 0) > 0
      ? Number(selectedBody.question_count)
      : subjects.reduce((acc, s) => acc + Number(s.available_questions || 0), 0);

  return {
    exam_bodies: bodies,
    selected_body: selectedBody,
    total_questions: totalQuestions,
    subjects,
    years,
    english_blueprint: bpSections,
    novels: Object.entries(NOVEL_TITLES).map(([match, title]) => ({ match, title })),
    sync_state: syncRaw[0] || null,
  };
}

export async function getStandardizedTopics(subjectId: number, examBodyId = 1) {
  await ensureStandardizedBankSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT t.id, t.name, t.subject_id, COUNT(q.id)::int AS question_count
    FROM std_topics t
    JOIN std_questions q
      ON q.topic_id = t.id
     AND q.exam_body_id = ${examBodyId}
     AND q.subject_id = ${subjectId}
     AND q.status = 'published'
     AND q.deleted_at IS NULL
    GROUP BY t.id, t.name, t.subject_id
    HAVING COUNT(q.id) > 0
    ORDER BY COUNT(q.id) DESC, t.name ASC
  `;
  return (rows as Array<Record<string, unknown>>).map((r) => ({
    id: Number(r.id),
    name: String(r.name || ""),
    subject_id: Number(r.subject_id),
    question_count: Number(r.question_count || 0),
  }));
}

export async function normalizeStandardizedConfig(
  raw: Record<string, unknown>
): Promise<StandardizedExamConfig> {
  const catalog = await getStandardizedBankCatalog(String(raw.exam_body || "JAMB"));
  const subjById = new Map(catalog.subjects.map((s) => [s.id, s]));
  const subjByCode = new Map(catalog.subjects.map((s) => [s.code.toLowerCase(), s]));
  const subjByName = new Map(catalog.subjects.map((s) => [s.name.toLowerCase(), s]));

  const bodyRaw = String(raw.exam_body || "jamb").trim().toLowerCase();
  const examBody = (["jamb", "waec", "neco", "jupeb", "bece"].includes(bodyRaw)
    ? bodyRaw
    : "jamb") as StandardizedExamConfig["exam_body"];
  const examBodyId = Number(raw.exam_body_id || catalog.selected_body?.id || 1);

  const modeRaw = String(raw.mode || "full_mock").trim().toLowerCase();
  const mode = (["full_mock", "subject", "topic", "custom"].includes(modeRaw)
    ? modeRaw
    : "full_mock") as StandardizedExamConfig["mode"];

  const resolveSubj = (entry: unknown) => {
    if (entry && typeof entry === "object") {
      const e = entry as Record<string, unknown>;
      const sid = Number(e.subject_id || e.id || 0);
      if (sid && subjById.has(sid)) return subjById.get(sid)!;
      const code = String(e.code || "").trim().toLowerCase();
      if (code && subjByCode.has(code)) return subjByCode.get(code)!;
      const name = String(e.name || "").trim().toLowerCase();
      if (name && subjByName.has(name)) return subjByName.get(name)!;
    } else if (typeof entry === "number" && subjById.has(entry)) {
      return subjById.get(entry)!;
    } else if (typeof entry === "string") {
      const k = entry.trim().toLowerCase();
      if (/^\d+$/.test(k) && subjById.has(Number(k))) return subjById.get(Number(k))!;
      if (subjByCode.has(k)) return subjByCode.get(k)!;
      if (subjByName.has(k)) return subjByName.get(k)!;
    }
    return null;
  };

  const rawList = Array.isArray(raw.subjects)
    ? raw.subjects
    : Array.isArray(raw.subject_ids)
      ? raw.subject_ids
      : raw.subjects
        ? [raw.subjects]
        : [];

  let subjectsSpec: StdSubjectSpec[] = [];
  const seen = new Set<number>();
  for (const entry of rawList) {
    const meta = resolveSubj(entry);
    if (!meta || seen.has(meta.id)) continue;
    seen.add(meta.id);
    const isEng = meta.code === "eng";
    const defaultCnt = isEng ? 60 : 40;
    const entryCount =
      entry && typeof entry === "object" ? Number((entry as Record<string, unknown>).count || 0) : 0;
    let cnt = defaultCnt;
    if (mode === "full_mock") {
      cnt = isEng ? 60 : 40;
    } else if (entryCount > 0) {
      cnt = Math.max(5, Math.min(100, entryCount));
    } else if (Number(raw.question_count || 0) > 0 && rawList.length === 1) {
      cnt = Math.max(5, Math.min(100, Number(raw.question_count)));
    }
    subjectsSpec.push({ subject_id: meta.id, code: meta.code, name: meta.name, count: cnt });
  }

  if (mode === "full_mock") {
    const eng = subjByCode.get("eng");
    if (eng && !seen.has(eng.id)) {
      subjectsSpec.unshift({ subject_id: eng.id, code: "eng", name: eng.name, count: 60 });
      seen.add(eng.id);
    } else {
      subjectsSpec.sort((a, b) => (a.code === "eng" ? -1 : b.code === "eng" ? 1 : 0));
      if (subjectsSpec[0]?.code === "eng") subjectsSpec[0].count = 60;
    }
    subjectsSpec = subjectsSpec.slice(0, 4);
  } else if (mode === "subject" || mode === "topic") {
    subjectsSpec = subjectsSpec.slice(0, 1);
  } else {
    subjectsSpec = subjectsSpec.slice(0, 4);
  }

  if (!subjectsSpec.length) {
    throw new Error("Please select at least one JAMB subject.");
  }
  if (mode === "full_mock" && subjectsSpec.length !== 4) {
    throw new Error("Full JAMB UTME Mock requires Use of English plus 3 additional subjects (4 total).");
  }

  let defaultMins = 120;
  if (mode === "subject") {
    defaultMins = subjectsSpec[0].code === "eng" ? 60 : 40;
  } else if (mode === "topic") {
    defaultMins = Math.max(10, Math.min(90, Math.round(subjectsSpec[0].count * 1.1)));
  } else if (mode === "custom") {
    const tot = subjectsSpec.reduce((a, s) => a + s.count, 0);
    defaultMins = Math.max(15, Math.min(180, Math.round(tot * 0.75)));
  }
  const rawDur = Number(raw.duration_minutes || raw.duration || 0);
  const durationMinutes = rawDur > 0 ? Math.max(5, Math.min(240, rawDur)) : defaultMins;

  let yearMode = String(raw.year_mode || "random").trim().toLowerCase() as StandardizedExamConfig["year_mode"];
  if (!["random", "recent", "specific"].includes(yearMode)) yearMode = "random";
  const yrNum = Number(raw.target_year || raw.year || 0);
  let targetYear: number | null = null;
  if (yearMode === "specific" && yrNum >= 1970 && yrNum <= 2100) {
    targetYear = yrNum;
  } else if (yearMode === "specific") {
    yearMode = "random";
  }

  const rawTopics = Array.isArray(raw.topic_ids)
    ? raw.topic_ids
    : typeof raw.topic_ids === "string"
      ? raw.topic_ids.split(",")
      : [];
  const topicIds = rawTopics
    .map((x) => Number(String(x).trim()))
    .filter((n) => Number.isFinite(n) && n > 0);

  let englishNovel = String(raw.english_novel || "lekki").trim().toLowerCase();
  if (!["lekki", "life changer", "sweet sixteen", "in dependence", "forcados", "any"].includes(englishNovel)) {
    englishNovel = "lekki";
  }

  const paperMode =
    String(raw.paper_mode || "per_student").trim().toLowerCase() === "shared"
      ? "shared"
      : "per_student";

  const diffRaw = String(raw.difficulty_balance_mode || "balanced_auto").trim().toLowerCase();
  const diffMode = (["off", "balanced_auto", "custom_mix"].includes(diffRaw)
    ? diffRaw
    : "balanced_auto") as StandardizedExamConfig["difficulty_balance_mode"];
  const rawMix = (raw.difficulty_mix && typeof raw.difficulty_mix === "object"
    ? (raw.difficulty_mix as Record<string, unknown>)
    : {}) as Record<string, unknown>;
  let easy = Number(rawMix.easy ?? raw.difficulty_mix_easy ?? 30) || 30;
  let medium = Number(rawMix.medium ?? raw.difficulty_mix_medium ?? 50) || 50;
  let hard = Number(rawMix.hard ?? raw.difficulty_mix_hard ?? 20) || 20;
  if (easy + medium + hard <= 0) {
    easy = 30;
    medium = 50;
    hard = 20;
  }

  const perSubjectScale = 100;
  return {
    exam_body: examBody,
    exam_body_id: examBodyId,
    mode,
    subjects: subjectsSpec,
    year_mode: yearMode,
    target_year: targetYear,
    topic_ids: topicIds,
    english_novel: englishNovel,
    paper_mode: paperMode,
    duration_minutes: durationMinutes,
    score_scale: perSubjectScale * subjectsSpec.length,
    per_subject_scale: perSubjectScale,
    difficulty_balance_mode: diffMode,
    difficulty_mix: { easy, medium, hard },
    allow_calculator: raw.allow_calculator !== false,
    show_explanations: raw.show_explanations !== false,
  };
}

interface RawBankQ {
  id: string;
  exam_body_id: number;
  subject_id: number;
  year: number;
  number: number | null;
  topic_id: number | null;
  topic_name: string;
  passage_id: string | null;
  section: string | null;
  body: string;
  options: Record<string, string>;
  answer: string;
  explanation: string;
  difficulty: string;
  image_path: string;
}

function pickBalancedPool(
  pool: RawBankQ[],
  count: number,
  rng: () => number,
  diffMode: string,
  diffMix: { easy: number; medium: number; hard: number }
): RawBankQ[] {
  if (count <= 0 || !pool.length) return [];
  const items = shuffleInPlace([...pool], rng);
  if (items.length <= count || diffMode === "off") return items.slice(0, count);

  const buckets: Record<"easy" | "medium" | "hard", RawBankQ[]> = { easy: [], medium: [], hard: [] };
  for (const it of items) {
    const d = it.difficulty === "easy" || it.difficulty === "hard" ? it.difficulty : "medium";
    buckets[d].push(it);
  }
  const quotas = hamiltonScale([diffMix.easy, diffMix.medium, diffMix.hard], count);
  const picked: RawBankQ[] = [];
  const pickedIds = new Set<string>();
  const tiers: Array<"easy" | "medium" | "hard"> = ["easy", "medium", "hard"];
  tiers.forEach((tier, idx) => {
    for (const row of buckets[tier].slice(0, quotas[idx])) {
      picked.push(row);
      pickedIds.add(row.id);
    }
  });
  if (picked.length < count) {
    for (const row of items) {
      if (picked.length >= count) break;
      if (!pickedIds.has(row.id)) {
        picked.push(row);
        pickedIds.add(row.id);
      }
    }
  }
  return shuffleInPlace(picked, rng).slice(0, count);
}

function selectStandardPool(
  candidates: RawBankQ[],
  quota: number,
  yearMode: string,
  targetYear: number | null,
  usedIds: Set<string>,
  rng: () => number,
  diffMode: string,
  diffMix: { easy: number; medium: number; hard: number }
): { picked: RawBankQ[]; backfilled: number } {
  if (quota <= 0) return { picked: [], backfilled: 0 };
  const avail = candidates.filter((q) => !usedIds.has(q.id));
  if (!avail.length) return { picked: [], backfilled: 0 };

  const picked: RawBankQ[] = [];
  let backfilled = 0;

  if (yearMode === "specific" && targetYear !== null) {
    const pref = avail.filter((q) => q.year === targetYear);
    const other = avail.filter((q) => q.year !== targetYear);
    for (const q of pickBalancedPool(pref, quota, rng, diffMode, diffMix)) {
      usedIds.add(q.id);
      picked.push(q);
    }
    const deficit = quota - picked.length;
    if (deficit > 0 && other.length) {
      for (const q of pickBalancedPool(other, deficit, rng, diffMode, diffMix)) {
        usedIds.add(q.id);
        picked.push(q);
        backfilled += 1;
      }
    }
  } else if (yearMode === "recent") {
    const pref = avail.filter((q) => q.year >= 2015);
    const other = avail.filter((q) => q.year < 2015);
    for (const q of pickBalancedPool(pref, quota, rng, diffMode, diffMix)) {
      usedIds.add(q.id);
      picked.push(q);
    }
    const deficit = quota - picked.length;
    if (deficit > 0 && other.length) {
      for (const q of pickBalancedPool(other, deficit, rng, diffMode, diffMix)) {
        usedIds.add(q.id);
        picked.push(q);
      }
    }
  } else {
    for (const q of pickBalancedPool(avail, quota, rng, diffMode, diffMix)) {
      usedIds.add(q.id);
      picked.push(q);
    }
  }
  return { picked, backfilled };
}

function selectPassageSection(
  candidates: RawBankQ[],
  passagesMap: Map<string, { id: string; title: string; body: string; year: number | null }>,
  quota: number,
  yearMode: string,
  targetYear: number | null,
  usedIds: Set<string>,
  rng: () => number
): { picked: RawBankQ[]; backfilled: number } {
  if (quota <= 0) return { picked: [], backfilled: 0 };
  const byPassage = new Map<string, RawBankQ[]>();
  for (const q of candidates) {
    if (!q.passage_id || !passagesMap.has(q.passage_id) || usedIds.has(q.id)) continue;
    const list = byPassage.get(q.passage_id) || [];
    list.push(q);
    byPassage.set(q.passage_id, list);
  }
  for (const list of byPassage.values()) {
    list.sort((a, b) => (a.number ?? 9999) - (b.number ?? 9999) || a.id.localeCompare(b.id));
  }
  const scoreGroups = (groups: Array<[string, RawBankQ[]]>) => {
    shuffleInPlace(groups, rng);
    const fit = groups
      .filter((g) => g[1].length >= quota)
      .sort((a, b) => Math.abs(a[1].length - quota) - Math.abs(b[1].length - quota));
    const small = groups
      .filter((g) => g[1].length < quota)
      .sort((a, b) => b[1].length - a[1].length);
    return [...fit, ...small];
  };

  const allGroups = Array.from(byPassage.entries());
  let preferred = allGroups;
  let fallback: Array<[string, RawBankQ[]]> = [];
  if (yearMode === "specific" && targetYear !== null) {
    preferred = allGroups.filter((g) => g[1].some((q) => q.year === targetYear));
    const prefSet = new Set(preferred.map((g) => g[0]));
    fallback = allGroups.filter((g) => !prefSet.has(g[0]));
  } else if (yearMode === "recent") {
    preferred = allGroups.filter((g) => g[1].some((q) => q.year >= 2015));
    const prefSet = new Set(preferred.map((g) => g[0]));
    fallback = allGroups.filter((g) => !prefSet.has(g[0]));
  }

  const ordered = [...scoreGroups(preferred), ...scoreGroups(fallback)];
  const picked: RawBankQ[] = [];
  let backfilled = 0;

  for (const [, list] of ordered) {
    if (picked.length >= quota) break;
    const take = list.slice(0, quota - picked.length);
    for (const q of take) {
      if (usedIds.has(q.id)) continue;
      usedIds.add(q.id);
      picked.push(q);
      if (yearMode === "specific" && targetYear !== null && q.year !== targetYear) {
        backfilled += 1;
      }
    }
  }

  if (picked.length < quota) {
    const rem = candidates.filter((q) => !usedIds.has(q.id));
    let orderedRem: RawBankQ[];
    if (yearMode === "specific" && targetYear !== null) {
      orderedRem = [
        ...shuffleInPlace(rem.filter((q) => q.year === targetYear), rng),
        ...shuffleInPlace(rem.filter((q) => q.year !== targetYear), rng),
      ];
    } else {
      orderedRem = shuffleInPlace([...rem], rng);
    }
    for (const q of orderedRem.slice(0, quota - picked.length)) {
      usedIds.add(q.id);
      picked.push(q);
      if (yearMode === "specific" && targetYear !== null && q.year !== targetYear) {
        backfilled += 1;
      }
    }
  }

  return { picked, backfilled };
}

export async function assembleStandardizedPaper(
  rawConfig: Record<string, unknown>,
  seed?: number | string | null
): Promise<AssembledPaper> {
  const cfg = await normalizeStandardizedConfig(rawConfig);
  const rng = makeRng(seed);
  const sql = getSql();

  const bpRows = await sql`
    SELECT sections_json FROM std_blueprints
    WHERE exam_body_id = ${cfg.exam_body_id} AND subject_id = 1
    LIMIT 1
  `;
  const engBlueprint: BlueprintSectionDef[] = Array.isArray(
    (bpRows[0] as { sections_json?: unknown } | undefined)?.sections_json
  )
    ? ((bpRows[0] as { sections_json: BlueprintSectionDef[] }).sections_json)
    : DEFAULT_ENGLISH_BLUEPRINT;

  const subjectPapers: AssembledPaper["subjects"] = [];
  const allQuestions: AssembledQuestion[] = [];
  let totalBackfilled = 0;
  let globalIndex = 0;

  for (const subj of cfg.subjects) {
    const qRows = await sql`
      SELECT q.id, q.exam_body_id, q.subject_id, q.year, q.number, q.topic_id,
             q.passage_id, q.section, q.body, q.options_json, q.answer,
             q.explanation, q.difficulty, q.image_path,
             COALESCE(t.name, '') AS topic_name
      FROM std_questions q
      LEFT JOIN std_topics t ON t.id = q.topic_id
      WHERE q.exam_body_id = ${cfg.exam_body_id}
        AND q.subject_id = ${subj.subject_id}
        AND q.status = 'published'
        AND q.deleted_at IS NULL
    `;

    const pool: RawBankQ[] = [];
    const passageIds = new Set<string>();
    for (const r of qRows as Array<Record<string, unknown>>) {
      const optsRaw = (r.options_json && typeof r.options_json === "object"
        ? (r.options_json as Record<string, unknown>)
        : {}) as Record<string, unknown>;
      const opts: Record<string, string> = {};
      for (const k of ["A", "B", "C", "D"]) {
        if (optsRaw[k] !== undefined && optsRaw[k] !== null) {
          opts[k] = String(optsRaw[k]);
        }
      }
      if (Object.keys(opts).length < 2) continue;
      const pid = r.passage_id ? String(r.passage_id) : null;
      if (pid) passageIds.add(pid);
      pool.push({
        id: String(r.id),
        exam_body_id: Number(r.exam_body_id),
        subject_id: Number(r.subject_id),
        year: Number(r.year || 2024),
        number: r.number != null ? Number(r.number) : null,
        topic_id: r.topic_id != null ? Number(r.topic_id) : null,
        topic_name: String(r.topic_name || ""),
        passage_id: pid,
        section: r.section ? String(r.section).toLowerCase() : null,
        body: String(r.body || ""),
        options: opts,
        answer: String(r.answer || "A").trim().toUpperCase().slice(0, 1),
        explanation: String(r.explanation || ""),
        difficulty: String(r.difficulty || "medium").toLowerCase(),
        image_path: String(r.image_path || ""),
      });
    }

    const passagesMap = new Map<string, { id: string; title: string; body: string; year: number | null }>();
    if (passageIds.size > 0) {
      const pRows = await sql`
        SELECT id, title, body, year FROM std_passages
        WHERE id = ANY(${Array.from(passageIds)}::text[])
      `;
      for (const p of pRows as Array<Record<string, unknown>>) {
        passagesMap.set(String(p.id), {
          id: String(p.id),
          title: String(p.title || ""),
          body: String(p.body || ""),
          year: p.year != null ? Number(p.year) : null,
        });
      }
    }

    const usedIds = new Set<string>();
    const selectedEntries: Array<{ q: RawBankQ; label: string; instruction: string }> = [];
    let subjBackfilled = 0;

    const topicSet = cfg.topic_ids.length > 0 && cfg.subjects.length === 1 ? new Set(cfg.topic_ids) : null;
    if (topicSet) {
      const tPool = pool.filter((q) => q.topic_id !== null && topicSet.has(q.topic_id));
      const p1 = selectStandardPool(
        tPool,
        subj.count,
        cfg.year_mode,
        cfg.target_year,
        usedIds,
        rng,
        cfg.difficulty_balance_mode,
        cfg.difficulty_mix
      );
      subjBackfilled += p1.backfilled;
      for (const q of p1.picked) selectedEntries.push({ q, label: q.topic_name || subj.name, instruction: "" });
      if (selectedEntries.length < subj.count) {
        const p2 = selectStandardPool(
          pool,
          subj.count - selectedEntries.length,
          cfg.year_mode,
          cfg.target_year,
          usedIds,
          rng,
          cfg.difficulty_balance_mode,
          cfg.difficulty_mix
        );
        subjBackfilled += p2.backfilled;
        for (const q of p2.picked) selectedEntries.push({ q, label: q.topic_name || subj.name, instruction: "" });
      }
    } else if (subj.code === "eng" && engBlueprint.length > 0) {
      const baseWeights = engBlueprint.map((s) => Number(s.count || 5));
      const baseSum = baseWeights.reduce((a, b) => a + b, 0);
      const quotas = subj.count === baseSum ? baseWeights : hamiltonScale(baseWeights, subj.count);

      engBlueprint.forEach((secDef, idx) => {
        const secQuota = quotas[idx] || 0;
        if (secQuota <= 0) return;
        const secKey = String(secDef.key || "").toLowerCase();
        let secLabel = String(secDef.label || secKey);
        let secInstr = String(secDef.instruction || "");
        const secPool = pool.filter((q) => q.section === secKey);
        let picked: RawBankQ[] = [];

        if (secKey === "novel") {
          if (cfg.english_novel !== "any") {
            const title = NOVEL_TITLES[cfg.english_novel] || "The Lekki Headmaster";
            secLabel = `JAMB Novel: ${title}`;
            secInstr = `These questions are based on the JAMB recommended text, ${title}.`;
            const matched = secPool.filter((q) => q.body.toLowerCase().includes(cfg.english_novel));
            const r1 = selectStandardPool(
              matched,
              secQuota,
              cfg.year_mode,
              cfg.target_year,
              usedIds,
              rng,
              cfg.difficulty_balance_mode,
              cfg.difficulty_mix
            );
            picked = r1.picked;
            subjBackfilled += r1.backfilled;
            if (picked.length < secQuota) {
              const r2 = selectStandardPool(
                secPool,
                secQuota - picked.length,
                cfg.year_mode,
                cfg.target_year,
                usedIds,
                rng,
                cfg.difficulty_balance_mode,
                cfg.difficulty_mix
              );
              picked.push(...r2.picked);
              subjBackfilled += r2.backfilled;
            }
          } else {
            const r1 = selectStandardPool(
              secPool,
              secQuota,
              cfg.year_mode,
              cfg.target_year,
              usedIds,
              rng,
              cfg.difficulty_balance_mode,
              cfg.difficulty_mix
            );
            picked = r1.picked;
            subjBackfilled += r1.backfilled;
          }
        } else if (secDef.passage) {
          const r1 = selectPassageSection(
            secPool,
            passagesMap,
            secQuota,
            cfg.year_mode,
            cfg.target_year,
            usedIds,
            rng
          );
          picked = r1.picked;
          subjBackfilled += r1.backfilled;
        } else {
          const r1 = selectStandardPool(
            secPool,
            secQuota,
            cfg.year_mode,
            cfg.target_year,
            usedIds,
            rng,
            cfg.difficulty_balance_mode,
            cfg.difficulty_mix
          );
          picked = r1.picked;
          subjBackfilled += r1.backfilled;
        }

        for (const q of picked) {
          selectedEntries.push({ q, label: secLabel, instruction: secInstr });
        }
      });

      if (selectedEntries.length < subj.count) {
        const extra = selectStandardPool(
          pool,
          subj.count - selectedEntries.length,
          cfg.year_mode,
          cfg.target_year,
          usedIds,
          rng,
          cfg.difficulty_balance_mode,
          cfg.difficulty_mix
        );
        subjBackfilled += extra.backfilled;
        for (const q of extra.picked) {
          selectedEntries.push({
            q,
            label: "Lexis & Structure",
            instruction: "Choose the option that best answers the question.",
          });
        }
      }
    } else {
      const r1 = selectStandardPool(
        pool,
        subj.count,
        cfg.year_mode,
        cfg.target_year,
        usedIds,
        rng,
        cfg.difficulty_balance_mode,
        cfg.difficulty_mix
      );
      subjBackfilled += r1.backfilled;
      for (const q of r1.picked) {
        selectedEntries.push({
          q,
          label: subj.name,
          instruction: "Choose the option that best answers the question.",
        });
      }
    }

    totalBackfilled += subjBackfilled;
    let localNum = 0;
    for (const item of selectedEntries) {
      globalIndex += 1;
      localNum += 1;
      const p = item.q.passage_id ? passagesMap.get(item.q.passage_id) || null : null;
      allQuestions.push({
        index: globalIndex,
        subject_number: localNum,
        question_id: item.q.id,
        subject_id: subj.subject_id,
        subject_code: subj.code,
        subject_name: subj.name,
        section_key: item.q.section || "",
        section_label: item.label,
        section_instruction: item.instruction,
        topic_name: item.q.topic_name,
        passage: p ? { id: p.id, title: p.title || item.label, body: p.body } : null,
        body: item.q.body,
        options: (["A", "B", "C", "D"] as const)
          .filter((k) => item.q.options[k] !== undefined)
          .map((k) => ({ key: k, text: item.q.options[k] })),
        image_path: item.q.image_path,
        answer: item.q.answer,
        explanation: item.q.explanation,
        source_year: item.q.year,
        difficulty: item.q.difficulty,
      });
    }

    subjectPapers.push({
      subject_id: subj.subject_id,
      code: subj.code,
      name: subj.name,
      question_count: localNum,
      target_count: subj.count,
    });
  }

  return {
    exam_body: cfg.exam_body,
    mode: cfg.mode,
    duration_minutes: cfg.duration_minutes,
    score_scale: cfg.score_scale,
    per_subject_scale: cfg.per_subject_scale,
    allow_calculator: cfg.allow_calculator,
    show_explanations: cfg.show_explanations,
    subjects: subjectPapers,
    questions: allQuestions,
    total_questions: allQuestions.length,
    meta: {
      secret_backfilled_count: totalBackfilled,
      year_mode: cfg.year_mode,
      target_year: cfg.target_year,
    },
  };
}

export function stripStandardizedPaperForStudent(paper: AssembledPaper) {
  return {
    exam_body: paper.exam_body,
    mode: paper.mode,
    duration_minutes: paper.duration_minutes,
    score_scale: paper.score_scale,
    per_subject_scale: paper.per_subject_scale,
    allow_calculator: paper.allow_calculator,
    subjects: paper.subjects,
    total_questions: paper.questions.length,
    questions: paper.questions.map((q) => {
      const cleanImg = (q.image_path || "").trim().replace(/^\/+/, "");
      return {
        index: q.index,
        subject_number: q.subject_number,
        question_id: q.question_id,
        subject_id: q.subject_id,
        subject_code: q.subject_code,
        subject_name: q.subject_name,
        section_label: q.section_label,
        section_instruction: q.section_instruction,
        passage: q.passage,
        body: q.body,
        options: q.options,
        image_url: cleanImg ? `/api/v1/bank/media?path=${encodeURIComponent(cleanImg)}` : "",
      };
    }),
  };
}

export function gradeStandardizedPaper(
  paper: AssembledPaper,
  answersByQid: Record<string, string>,
  includeReview = true
) {
  const perSubjectScale = Number(paper.per_subject_scale || 100);
  const statsMap = new Map<
    number,
    {
      subject_id: number;
      code: string;
      name: string;
      total_questions: number;
      answered_count: number;
      correct_count: number;
      jamb_score: number;
      percentage: number;
    }
  >();

  for (const s of paper.subjects || []) {
    statsMap.set(s.subject_id, {
      subject_id: s.subject_id,
      code: s.code,
      name: s.name,
      total_questions: 0,
      answered_count: 0,
      correct_count: 0,
      jamb_score: 0,
      percentage: 0,
    });
  }

  let rawCorrect = 0;
  let rawAnswered = 0;
  const review: Array<Record<string, unknown>> = [];

  for (const q of paper.questions || []) {
    let st = statsMap.get(q.subject_id);
    if (!st) {
      st = {
        subject_id: q.subject_id,
        code: q.subject_code,
        name: q.subject_name,
        total_questions: 0,
        answered_count: 0,
        correct_count: 0,
        jamb_score: 0,
        percentage: 0,
      };
      statsMap.set(q.subject_id, st);
    }
    st.total_questions += 1;
    const correctAns = String(q.answer || "").trim().toUpperCase().slice(0, 1);
    const userAns = String(answersByQid[q.question_id] || answersByQid[String(q.index)] || "")
      .trim()
      .toUpperCase()
      .slice(0, 1);
    const isAnswered = ["A", "B", "C", "D", "E"].includes(userAns);
    const isCorrect = isAnswered && userAns === correctAns;
    if (isAnswered) {
      st.answered_count += 1;
      rawAnswered += 1;
    }
    if (isCorrect) {
      st.correct_count += 1;
      rawCorrect += 1;
    }
    if (includeReview) {
      const cleanImg = (q.image_path || "").trim().replace(/^\/+/, "");
      review.push({
        index: q.index,
        subject_number: q.subject_number,
        question_id: q.question_id,
        subject_id: q.subject_id,
        subject_name: q.subject_name,
        section_label: q.section_label,
        passage: q.passage,
        body: q.body,
        options: q.options,
        image_url: cleanImg ? `/api/v1/bank/media?path=${encodeURIComponent(cleanImg)}` : "",
        user_answer: userAns,
        correct_answer: correctAns,
        is_correct: isCorrect,
        explanation: q.explanation || "",
      });
    }
  }

  let jambAggregate = 0;
  const subjectBreakdown = (paper.subjects || []).map((s) => {
    const st = statsMap.get(s.subject_id)!;
    const tot = Math.max(1, st.total_questions);
    st.percentage = Math.round((st.correct_count / tot) * 1000) / 10;
    st.jamb_score = Math.round((st.correct_count / tot) * perSubjectScale);
    jambAggregate += st.jamb_score;
    return st;
  });

  const jambMaxScore = perSubjectScale * Math.max(1, subjectBreakdown.length);
  const overallPct = Math.round((jambAggregate / Math.max(1, jambMaxScore)) * 1000) / 10;

  let remark = "Needs Revision";
  if (jambMaxScore === 400) {
    if (jambAggregate >= 300) remark = "Distinction (Competitive Merit)";
    else if (jambAggregate >= 250) remark = "Very Good (Strong Admission Standing)";
    else if (jambAggregate >= 200) remark = "Good (Above University Cut-Off)";
    else if (jambAggregate >= 160) remark = "Pass (Needs Targeted Practice)";
    else remark = "Below Cut-Off (Intensive Revision Recommended)";
  } else {
    if (overallPct >= 75) remark = "Excellent Mastery";
    else if (overallPct >= 60) remark = "Good Performance";
    else if (overallPct >= 50) remark = "Pass";
  }

  return {
    exam_body: paper.exam_body,
    mode: paper.mode,
    jamb_aggregate: jambAggregate,
    jamb_max_score: jambMaxScore,
    raw_correct: rawCorrect,
    raw_total: (paper.questions || []).length,
    raw_answered: rawAnswered,
    percentage: overallPct,
    remark,
    subjects: subjectBreakdown,
    ...(includeReview ? { review } : {}),
  };
}
