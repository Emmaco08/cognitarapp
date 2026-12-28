/** Staff scripts carry either the portal engine's raw result or the older display names. */
export function jambBreakdown(raw: Record<string, unknown> | null | undefined) {
  if (!Array.isArray(raw?.subjects) || !raw.subjects.length) return null;
  const subjects = raw.subjects.map((item) => ({
    name: String(item?.name || item?.subject || 'Subject'),
    correct: item?.correct_count ?? item?.raw_correct ?? '-',
    count: item?.total_questions ?? item?.raw_total ?? '-',
    score: item?.jamb_score ?? item?.scaled_score ?? '-',
  }));
  return {
    score: raw.jamb_aggregate ?? raw.total_score ?? '-',
    max: raw.jamb_max_score ?? raw.max_score ?? subjects.length * 100,
    subjects,
  };
}
