import { markDetail, slipDetail } from '../src/utils/studentMarks';

const scaled = { is_jamb: true, released: true, score: 173, total_questions: 200 };

it('distinguishes points from correct answers on standardised papers of any size', () => {
  expect(markDetail(scaled)).toBe('173 of 200 points');
  expect(slipDetail(scaled, 69, 80)).toBe('69 of 80 correct');
  expect(slipDetail(scaled, undefined, 80)).toBe('173 of 200 points');
  expect(slipDetail(scaled, 173, 80)).toBe('173 of 200 points');
  expect(markDetail({ ...scaled, score: 0, jamb_score: 0 })).toBe('0 of 200 points');
  expect(slipDetail({ ...scaled, score: 0 }, 0, 80)).toBe('0 of 80 correct');
});

it('does not manufacture zero marks or reveal withheld results', () => {
  expect(markDetail({ ...scaled, is_jamb: false })).toBe('173 of 200 correct');
  expect(markDetail({ ...scaled, score: null })).toBe('Released');
  expect(slipDetail({ ...scaled, released: false }, 69, 80)).toBe('Awaiting release');
});
