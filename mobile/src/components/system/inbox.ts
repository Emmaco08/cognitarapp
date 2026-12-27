export interface InboxEntry {
  title: string;
  path: string;
  time: number;
}
// Persist only aggregate changes. Never write names, grades, or message text.
export function newActivity(
  before: string | null,
  after: string | null,
  time: number,
): InboxEntry[] {
  if (!before || !after || before === after) return [];
  const [role, ...values] = after.split(':');
  const [oldRole, ...old] = before.split(':');
  if (oldRole !== 'clear' && oldRole !== role) return [];
  const labels: Record<string, [string, string, string][]> = {
    student: [
      ['result released', 'results released', '/(student)/(tabs)/results'],
      ['new exam', 'new exams', '/(student)/(tabs)/exams'],
    ],
    teacher: [['resume request', 'resume requests', '/(teacher)/live']],
    admin: [
      ['new registration', 'new registrations', '/(admin)/pending-list'],
      ['change to sync', 'changes to sync', '/(admin)/cloud'],
    ],
  };
  return (labels[role] || []).flatMap(([one, many, path], i) => {
    const delta = Number(values[i]) - Number(old[i] ?? 0);
    return Number.isSafeInteger(delta) && delta > 0
      ? [{ title: delta + ' ' + (delta === 1 ? one : many), path, time }]
      : [];
  });
}
