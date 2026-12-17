import { fetchAnalytics } from '../src/api/exams';
import { apiRequest } from '../src/api/client';

jest.mock('../src/api/client', () => ({
  ...jest.requireActual('../src/api/client'),
  apiRequest: jest.fn(),
}));

const read = apiRequest as jest.MockedFunction<typeof apiRequest>;

test('reads the published school report without inventing a school pass rate', async () => {
  read.mockResolvedValueOnce({
    ok: true,
    kpis: { total_attempts: 19, average_score: 76.3, students_assessed: 12 },
    class_stats: [{ name: 'JS 1', attempts: 19, average: 76.3, pass_rate: 90 }],
    needs_attention: [{ local_id: 45, full_name: 'Student A', student_class: 'JS 1', avg: 61 }],
    exam_stats: [{ name: 'History', attempts: 19, average: 76.3 }],
  });
  await expect(fetchAnalytics()).resolves.toMatchObject({
    total_attempts: 19, average_score: 76.3, students_assessed: 12, pass_rate: null,
    class_breakdown: [{ class_name: 'JS 1', attempts: 19, average: 76.3 }],
    at_risk_students: [{ student_id: 45, name: 'Student A', class_name: 'JS 1', average: 61 }],
    subject_breakdown: [{ subject: 'History', attempts: 19, average: 76.3 }],
  });
});

test('preserves genuine zero marks and a genuine zero pass rate on older portals', async () => {
  read.mockResolvedValueOnce({ overview: { total_attempts: 3, avg_percentage: 0, pass_rate: 0 } });
  await expect(fetchAnalytics()).resolves.toMatchObject({ total_attempts: 3, average_score: 0, pass_rate: 0 });
  read.mockResolvedValueOnce({ total_attempts: 0 });
  await expect(fetchAnalytics()).resolves.toMatchObject({ total_attempts: 0 });
});

test.each([null, { raw: '<html>' }, { ok: false, total_attempts: 0 }, { kpis: {} },
  { total_attempts: -1 }, { total_attempts: 3 }, { total_attempts: 3, average_score: 'n/a' },
])('incomplete report is not an empty school: %p', async (value) => {
  read.mockResolvedValueOnce(value);
  await expect(fetchAnalytics()).rejects.toMatchObject({ code: 'invalid_analytics' });
});
