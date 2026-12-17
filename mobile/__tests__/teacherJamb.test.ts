import { apiRequest } from '../src/api/client';
import { createJambExam, fetchJambCatalog, fetchJambTopics } from '../src/api/exams';
import { jambBreakdown } from '../src/components/staff/jambBreakdown';

jest.mock('../src/api/client', () => ({
  ...jest.requireActual('../src/api/client'),
  apiRequest: jest.fn(),
}));

const request = jest.mocked(apiRequest);
beforeEach(() => request.mockReset());

describe('JAMB teacher paper and score contracts', () => {
  test('keeps the server subject identity and fetches topics for the chosen subject only', async () => {
    request.mockResolvedValueOnce({
      subjects: [{ id: 4, code: 'BIO', name: 'Biology', available_questions: 450 }],
      years: [2024, 2025],
      classes: ['SS 3'],
    });
    const catalog = await fetchJambCatalog();
    expect(catalog.subjects[0]).toMatchObject({ id: 4, code: 'bio', name: 'Biology', available_count: 450 });
    request.mockResolvedValueOnce({ topics: [
      { id: 81, name: 'Cells', question_count: 40 },
      { id: 82, name: 'Unpublished', question_count: 0 },
    ] });
    expect(await fetchJambTopics(4)).toEqual([{ id: 81, name: 'Cells', count: 40 }]);
    expect(request).toHaveBeenLastCalledWith('/api/v1/portal/standardized/catalog', {
      method: 'GET', query: { subject_id: 4 },
    });
    expect(await fetchJambTopics(0)).toEqual([]);
    expect(request).toHaveBeenCalledTimes(2);
  });

  test('passes a topic ID and year using the standardized engine contract', async () => {
    request.mockResolvedValue({ ok: true, exam_id: 9 });
    const config = { title: 'Cells', target_class: 'SS 3', mode: 'topic', subjects: ['Biology'], topic_id: 81 };
    const res = await createJambExam({ ...config, year: 2025 }, 'teacher');
    expect(res.exam.id).toBe(9);
    expect(request.mock.calls[0][1]?.body).toMatchObject({
      topic_ids: [81], subjects: ['Biology'], year_mode: 'specific', target_year: 2025,
    });
    await createJambExam({ ...config, mode: 'subject' }, 'teacher');
    expect(request.mock.calls[1][1]?.body).toMatchObject({ topic_ids: undefined, year_mode: 'random' });
  });

  test('reads raw per-subject and aggregate marks without assuming full-mock totals', () => {
    const result = jambBreakdown({
      exam_body: 'jamb', mode: 'custom', jamb_aggregate: 85, jamb_max_score: 200,
      subjects: [
        { name: 'Biology', total_questions: 40, correct_count: 34, jamb_score: 85 },
        { name: 'Chemistry', total_questions: 40, correct_count: 0, jamb_score: 0 },
      ],
    });
    expect(result).toEqual({
      score: 85, max: 200,
      subjects: [
        { name: 'Biology', correct: 34, count: 40, score: 85 },
        { name: 'Chemistry', correct: 0, count: 40, score: 0 },
      ],
    });
  });

  test('keeps legacy score names and does not present absent results as a zero', () => {
    expect(jambBreakdown({
      total_score: 90, max_score: 100,
      subjects: [{ subject: 'English', raw_correct: 54, raw_total: 60, scaled_score: 90 }],
    })).toEqual({ score: 90, max: 100, subjects: [{ name: 'English', correct: 54, count: 60, score: 90 }] });
    expect(jambBreakdown({ subjects: [{}] })?.score).toBe('-');
    expect(jambBreakdown(null)).toBeNull();
  });
});
