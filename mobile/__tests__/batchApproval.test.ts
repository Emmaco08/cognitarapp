import { reviewSelection } from '../src/api/copilotReview';
import type { CopilotQuestionPatchOp } from '../src/api/types';
const draft = Array.from({length:20}, (_,i)=>({
  question: 'Problem '+i, option1:'x', option2:'y', answer:'B', flagged:true
})) as CopilotQuestionPatchOp[];
it('approves a full generated set across five pages without changing the keys',()=>{
  const r=reviewSelection(draft,draft.map(()=>true));
  expect(r.invalid).toEqual([]);
  expect(r.questions).toEqual(draft);
  expect(r.flagged).toHaveLength(20);
});
it('identifies missing keys by original position and keeps exclusions',()=>{
  const r=reviewSelection(draft.map((q,i)=>i===17?{...q,answer:''}:q),draft.map((_,i)=>i!==2));
  expect(r.invalid).toEqual([17]);
  expect(r.questions).not.toContain(draft[2]);
});
