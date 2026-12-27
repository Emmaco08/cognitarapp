import { newActivity } from '../src/components/system/inbox';
test('only changes since the last observation become alerts', () => {
  expect(newActivity(null, 'student:10:2:1', 42)).toEqual([]);
  expect(newActivity('student:1:3:0', 'student:1:2:1', 43)).toEqual([]);
  expect(newActivity('student:1:2:1', 'student:1:2:1', 43)).toEqual([]);
  expect(newActivity('student:1:2:1', 'student:2:2:0', 44)).toEqual([
    { title: '1 result released', path: '/(student)/(tabs)/results', time: 44 },
  ]);
  expect(newActivity('clear', 'admin:2:1', 45)).toHaveLength(2);
  expect(newActivity('admin:2:1', 'teacher:3', 46)).toEqual([]);
  expect(newActivity('clear', 'teacher:3', 47)[0].title).toBe(
    '3 resume requests',
  );
});
