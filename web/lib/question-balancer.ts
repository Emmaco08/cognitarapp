/**
 * CogniTara Balanced Question Difficulty Engine (TypeScript mirror of cognitara/services/question_balancer.py).
 *
 * Teacher-only fairness engine: NEVER expose `difficulty` to student UI or student API payloads.
 */

export type DifficultyTier = "easy" | "medium" | "hard";
export type DifficultyBalanceMode = "balanced_auto" | "custom_mix" | "off";

export const DIFFICULTY_TIERS: readonly DifficultyTier[] = ["easy", "medium", "hard"] as const;

const TIER_SCORE: Record<DifficultyTier, number> = { easy: 1, medium: 2, hard: 3 };
const TIE_PRIORITY: Record<DifficultyTier, number> = { medium: 0, easy: 1, hard: 2 };
const WARMUP_PRIORITY: Record<DifficultyTier, number> = { easy: 0, medium: 1, hard: 2 };

export interface BalancerQuestionLike {
  difficulty?: unknown;
  mandatory?: unknown;
  [key: string]: unknown;
}

export interface BalancerItemLike {
  difficulty?: unknown;
  weight?: number;
  questions?: BalancerQuestionLike[];
  question?: BalancerQuestionLike;
  [key: string]: unknown;
}

export interface DifficultyCounts {
  easy: number;
  medium: number;
  hard: number;
}

export interface BalanceMeta {
  mode: DifficultyBalanceMode;
  randomized: boolean;
  pool: DifficultyCounts;
  target: number;
  quotas: DifficultyCounts;
  achieved: DifficultyCounts;
  deficit_redistributed: boolean;
}

export function normalizeDifficulty(raw: unknown): DifficultyTier {
  const val = String(raw ?? "medium").trim().toLowerCase();
  if (["easy", "e", "1", "low", "basic", "beginner", "foundational", "simple"].includes(val)) {
    return "easy";
  }
  if (["hard", "h", "3", "high", "difficult", "challenging", "advanced", "tough"].includes(val)) {
    return "hard";
  }
  return "medium";
}

export function normalizeBalanceMode(raw: unknown): DifficultyBalanceMode {
  const val = String(raw ?? "balanced_auto").trim().toLowerCase();
  if (val === "balanced_auto" || val === "custom_mix" || val === "off") return val;
  return "balanced_auto";
}

export function normalizeMix(easy = 30, medium = 50, hard = 20): [number, number, number] {
  const clamp = (v: unknown, fallback: number) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(0, Math.min(100, Math.round(n)));
  };
  const e = clamp(easy, 30);
  const m = clamp(medium, 50);
  const h = clamp(hard, 20);
  if (e + m + h <= 0) return [30, 50, 20];
  return [e, m, h];
}

function makeSeededRng(seed?: number): () => number {
  if (seed === undefined || seed === null) return () => Math.random();
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleInPlace<T>(arr: T[], rand: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function itemQuestions(item: BalancerItemLike): BalancerQuestionLike[] {
  if (Array.isArray(item.questions) && item.questions.length > 0) return item.questions;
  if (item.question && typeof item.question === "object") return [item.question];
  return [item];
}

export function itemWeight(item: BalancerItemLike): number {
  if (typeof item.weight === "number" && item.weight > 0) return Math.round(item.weight);
  return Math.max(1, itemQuestions(item).length);
}

export function itemDifficulty(item: BalancerItemLike): DifficultyTier {
  const qs = itemQuestions(item);
  if (!qs.length) return "medium";
  if (qs.length === 1) return normalizeDifficulty(qs[0].difficulty ?? item.difficulty);
  const avg = qs.reduce((acc, q) => acc + TIER_SCORE[normalizeDifficulty(q.difficulty)], 0) / qs.length;
  if (avg < 1.67) return "easy";
  if (avg <= 2.33) return "medium";
  return "hard";
}

function hamiltonApportion(target: number, weights: Record<DifficultyTier, number>): DifficultyCounts {
  if (target <= 0) return { easy: 0, medium: 0, hard: 0 };
  const totalW = DIFFICULTY_TIERS.reduce((acc, t) => acc + Math.max(0, weights[t] || 0), 0);
  const raw: Record<DifficultyTier, number> = {
    easy: totalW > 0 ? (target * Math.max(0, weights.easy)) / totalW : target / 3,
    medium: totalW > 0 ? (target * Math.max(0, weights.medium)) / totalW : target / 3,
    hard: totalW > 0 ? (target * Math.max(0, weights.hard)) / totalW : target / 3,
  };
  const quotas: DifficultyCounts = {
    easy: Math.floor(raw.easy),
    medium: Math.floor(raw.medium),
    hard: Math.floor(raw.hard),
  };
  let rem = target - (quotas.easy + quotas.medium + quotas.hard);
  if (rem > 0) {
    const order = [...DIFFICULTY_TIERS].sort((a, b) => {
      const diff = raw[b] - quotas[b] - (raw[a] - quotas[a]);
      if (Math.abs(diff) > 1e-12) return diff > 0 ? 1 : -1;
      return TIE_PRIORITY[a] - TIE_PRIORITY[b];
    });
    for (let i = 0; i < rem; i++) {
      quotas[order[i % order.length]] += 1;
    }
  }
  return quotas;
}

function redistributeDeficits(
  quotas: DifficultyCounts,
  available: DifficultyCounts
): { quotas: DifficultyCounts; redistributed: boolean } {
  const adjusted: DifficultyCounts = { ...quotas };
  let redistributed = false;
  const deficits: DifficultyCounts = { easy: 0, medium: 0, hard: 0 };

  for (const t of DIFFICULTY_TIERS) {
    const avail = Math.max(0, available[t]);
    if (adjusted[t] > avail) {
      deficits[t] = adjusted[t] - avail;
      adjusted[t] = avail;
      redistributed = true;
    }
  }

  const spillOrder: Record<DifficultyTier, DifficultyTier[]> = {
    easy: ["medium", "hard"],
    hard: ["medium", "easy"],
    medium: ["easy", "hard"],
  };

  for (const src of ["hard", "easy", "medium"] as DifficultyTier[]) {
    let rem = deficits[src];
    if (rem <= 0) continue;
    const targets =
      src === "medium"
        ? (["easy", "hard"] as DifficultyTier[]).sort((a, b) => {
            const spDiff = available[b] - adjusted[b] - (available[a] - adjusted[a]);
            if (spDiff !== 0) return spDiff;
            return TIE_PRIORITY[a] - TIE_PRIORITY[b];
          })
        : spillOrder[src];
    for (const dst of targets) {
      if (rem <= 0) break;
      const spare = Math.max(0, available[dst] - adjusted[dst]);
      if (spare > 0) {
        const take = Math.min(rem, spare);
        adjusted[dst] += take;
        rem -= take;
      }
    }
  }

  return { quotas: adjusted, redistributed };
}

function interleaveTiers<T extends BalancerItemLike>(selectedByTier: Record<DifficultyTier, T[]>): T[] {
  const queues: Record<DifficultyTier, T[]> = {
    easy: [...selectedByTier.easy],
    medium: [...selectedByTier.medium],
    hard: [...selectedByTier.hard],
  };
  const total = queues.easy.length + queues.medium.length + queues.hard.length;
  if (total <= 1) return [...queues.easy, ...queues.medium, ...queues.hard];

  const weights: Record<DifficultyTier, number> = {
    easy: queues.easy.length / total,
    medium: queues.medium.length / total,
    hard: queues.hard.length / total,
  };
  const emitted: DifficultyCounts = { easy: 0, medium: 0, hard: 0 };
  const result: T[] = [];

  for (let step = 0; step < total; step++) {
    const nonEmpty = DIFFICULTY_TIERS.filter((t) => queues[t].length > 0);
    if (!nonEmpty.length) break;
    let pick: DifficultyTier;
    if (step === 0) {
      pick = nonEmpty.reduce((best, t) => (WARMUP_PRIORITY[t] < WARMUP_PRIORITY[best] ? t : best), nonEmpty[0]);
    } else {
      const prevTier = result.length ? itemDifficulty(result[result.length - 1]) : null;
      let candidates = nonEmpty;
      if (prevTier === "hard" && nonEmpty.length > 1) {
        const nonHard = nonEmpty.filter((t) => t !== "hard");
        if (nonHard.length) candidates = nonHard;
      }
      pick = candidates.reduce((best, t) => {
        const defT = (step + 1) * weights[t] - emitted[t];
        const defB = (step + 1) * weights[best] - emitted[best];
        if (Math.abs(defT - defB) > 1e-12) return defT > defB ? t : best;
        return WARMUP_PRIORITY[t] < WARMUP_PRIORITY[best] ? t : best;
      }, candidates[0]);
    }
    const nextItem = queues[pick].shift();
    if (nextItem) {
      result.push(nextItem);
      emitted[pick] += 1;
    }
  }
  return result;
}

function tallyItems(items: BalancerItemLike[]): DifficultyCounts {
  const counts: DifficultyCounts = { easy: 0, medium: 0, hard: 0 };
  for (const it of items) {
    for (const q of itemQuestions(it)) {
      counts[normalizeDifficulty(q.difficulty ?? it.difficulty)] += 1;
    }
  }
  return counts;
}

export function selectBalancedSectionItems<T extends BalancerItemLike>(params: {
  normalItems: T[];
  mandatoryItems?: T[];
  targetCount?: number;
  balanceMode?: unknown;
  mix?: [number, number, number];
  randomize?: boolean;
  seed?: number;
}): { selected: T[]; meta: BalanceMeta } {
  const mandList = [...(params.mandatoryItems || [])];
  const normList = [...(params.normalItems || [])];
  const mode = normalizeBalanceMode(params.balanceMode);
  const [ePct, mPct, hPct] = normalizeMix(...(params.mix || [30, 50, 20]));
  const randomize = params.randomize !== false;
  const rand = makeSeededRng(params.seed);

  const mandWeight = mandList.reduce((acc, it) => acc + itemWeight(it), 0);
  const normWeight = normList.reduce((acc, it) => acc + itemWeight(it), 0);
  const effectiveTarget =
    params.targetCount && params.targetCount > 0 ? params.targetCount : mandWeight + normWeight;
  const normalAllocation = Math.max(0, effectiveTarget - mandWeight);

  const poolTally = tallyItems([...mandList, ...normList]);
  const mandTally = tallyItems(mandList);

  if (!randomize) {
    const selectedNorm: T[] = [];
    let added = 0;
    for (const it of normList) {
      if (added >= normalAllocation) break;
      const w = itemWeight(it);
      if (added + w <= normalAllocation) {
        selectedNorm.push(it);
        added += w;
      }
    }
    const finalItems = [...mandList, ...selectedNorm];
    const achieved = tallyItems(finalItems);
    return {
      selected: finalItems,
      meta: {
        mode,
        randomized: false,
        pool: poolTally,
        target: effectiveTarget,
        quotas: achieved,
        achieved,
        deficit_redistributed: false,
      },
    };
  }

  if (normalAllocation <= 0) {
    return {
      selected: mandList,
      meta: {
        mode,
        randomized: true,
        pool: poolTally,
        target: effectiveTarget,
        quotas: mandTally,
        achieved: mandTally,
        deficit_redistributed: false,
      },
    };
  }

  const normByTier: Record<DifficultyTier, T[]> = { easy: [], medium: [], hard: [] };
  for (const it of normList) {
    normByTier[itemDifficulty(it)].push(it);
  }
  const activeTiers = DIFFICULTY_TIERS.filter((t) => normByTier[t].length > 0);

  if (mode === "off" || activeTiers.length <= 1) {
    const shuffled = shuffleInPlace([...normList], rand);
    const selectedNorm: T[] = [];
    let added = 0;
    for (const it of shuffled) {
      if (added >= normalAllocation) break;
      const w = itemWeight(it);
      if (added + w <= normalAllocation) {
        selectedNorm.push(it);
        added += w;
      }
    }
    const finalItems = [...mandList, ...selectedNorm];
    const achieved = tallyItems(finalItems);
    return {
      selected: finalItems,
      meta: {
        mode,
        randomized: true,
        pool: poolTally,
        target: effectiveTarget,
        quotas: achieved,
        achieved,
        deficit_redistributed: false,
      },
    };
  }

  const availWeights: DifficultyCounts = {
    easy: normByTier.easy.reduce((acc, it) => acc + itemWeight(it), 0),
    medium: normByTier.medium.reduce((acc, it) => acc + itemWeight(it), 0),
    hard: normByTier.hard.reduce((acc, it) => acc + itemWeight(it), 0),
  };

  let rawQuotas: DifficultyCounts;
  if (mode === "custom_mix") {
    const desiredTotal = hamiltonApportion(effectiveTarget, { easy: ePct, medium: mPct, hard: hPct });
    const rawRem: Record<DifficultyTier, number> = {
      easy: Math.max(0, desiredTotal.easy - mandTally.easy),
      medium: Math.max(0, desiredTotal.medium - mandTally.medium),
      hard: Math.max(0, desiredTotal.hard - mandTally.hard),
    };
    const sumRem = rawRem.easy + rawRem.medium + rawRem.hard;
    rawQuotas =
      sumRem > 0
        ? hamiltonApportion(normalAllocation, rawRem)
        : hamiltonApportion(normalAllocation, { easy: ePct, medium: mPct, hard: hPct });
  } else {
    rawQuotas = hamiltonApportion(normalAllocation, availWeights);
  }

  const { quotas, redistributed } = redistributeDeficits(rawQuotas, availWeights);

  const selectedByTier: Record<DifficultyTier, T[]> = { easy: [], medium: [], hard: [] };
  const leftoversByTier: Record<DifficultyTier, T[]> = { easy: [], medium: [], hard: [] };
  let totalAdded = 0;

  for (const t of DIFFICULTY_TIERS) {
    const tierPool = shuffleInPlace([...normByTier[t]], rand);
    let tierAdded = 0;
    for (const it of tierPool) {
      const w = itemWeight(it);
      if (tierAdded + w <= quotas[t] && totalAdded + w <= normalAllocation) {
        selectedByTier[t].push(it);
        tierAdded += w;
        totalAdded += w;
      } else {
        leftoversByTier[t].push(it);
      }
    }
  }

  if (totalAdded < normalAllocation) {
    let gap = normalAllocation - totalAdded;
    for (const t of ["medium", "easy", "hard"] as DifficultyTier[]) {
      for (const it of leftoversByTier[t]) {
        if (gap <= 0) break;
        const w = itemWeight(it);
        if (w <= gap) {
          selectedByTier[t].push(it);
          gap -= w;
          totalAdded += w;
        }
      }
    }
  }

  const finalItems = [...mandList, ...interleaveTiers(selectedByTier)];
  const achieved = tallyItems(finalItems);
  return {
    selected: finalItems,
    meta: {
      mode,
      randomized: true,
      pool: poolTally,
      target: effectiveTarget,
      quotas: {
        easy: mandTally.easy + quotas.easy,
        medium: mandTally.medium + quotas.medium,
        hard: mandTally.hard + quotas.hard,
      },
      achieved,
      deficit_redistributed: redistributed,
    },
  };
}

export function previewSectionDifficultyBalance(
  questions: BalancerQuestionLike[],
  targetCount = 0,
  balanceMode: unknown = "balanced_auto",
  mix: [number, number, number] = [30, 50, 20]
) {
  const pool: DifficultyCounts = { easy: 0, medium: 0, hard: 0 };
  const mandItems: BalancerItemLike[] = [];
  const normItems: BalancerItemLike[] = [];
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    const d = normalizeDifficulty(q.difficulty);
    pool[d] += 1;
    const unit: BalancerItemLike = { difficulty: d, weight: 1 };
    if (q.mandatory) mandItems.push(unit);
    else normItems.push(unit);
  }
  const effTarget = targetCount > 0 ? targetCount : questions.length;
  const { meta } = selectBalancedSectionItems({
    normalItems: normItems,
    mandatoryItems: mandItems,
    targetCount: effTarget,
    balanceMode,
    mix,
    randomize: true,
    seed: 1,
  });
  const activeTiers = DIFFICULTY_TIERS.filter((t) => pool[t] > 0);
  const warnings: string[] = [];
  if (questions.length > 0 && activeTiers.length === 1) {
    warnings.push(
      `All ${questions.length} questions are tagged '${activeTiers[0]}'. Tag a mix of Easy, Medium, and Hard questions to activate balanced distribution.`
    );
  }
  if (meta.deficit_redistributed) {
    warnings.push(
      "One or more difficulty tiers have fewer questions than the target mix; the balancer automatically fills the shortfall from the nearest tier."
    );
  }
  return {
    mode: meta.mode,
    total_pool: questions.length,
    target_count: effTarget,
    pool,
    per_student: meta.achieved,
    deficit_redistributed: meta.deficit_redistributed,
    balanced: meta.mode !== "off" && activeTiers.length >= 2,
    warnings,
  };
}
