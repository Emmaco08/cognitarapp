import { chooseColdLaunch, markLaunchPresentation, remainingLaunchTrack } from '../src/motion/coldLaunch';

describe('cold launch artwork choice (not an authorization gate)', () => {
  const fresh = { user: null, school: null, hasSeenIntro: false };

  test('returning users show the animation without waiting for a slow server', () => {
    expect(chooseColdLaunch({ ...fresh, user: { role: 'admin' } }, false)).toBe('home');
  });
  test('returning school and login screens also get the brand launch', () => {
    expect(chooseColdLaunch({ ...fresh, school: { school_code: 'DEMO' } }, false)).toBe('gate');
    expect(chooseColdLaunch({ ...fresh, hasSeenIntro: true }, false)).toBe('gate');
  });
  test('never launch the long first-run intro before an ambiguous session resolves', () => {
    expect(chooseColdLaunch(fresh, false)).toBeNull();
    expect(chooseColdLaunch(fresh, true)).toBe('none');
    expect(chooseColdLaunch({ ...fresh, user: { role: 'teacher' } }, true)).toBe('home');
  });
});

test('a late screen never repeats time already spent in the splash', () => {
  markLaunchPresentation(1000);
  expect(remainingLaunchTrack(1400, 700, 1050)).toEqual({ delay: 1350, duration: 700 });
  expect(remainingLaunchTrack(1400, 700, 2750)).toEqual({ delay: 0, duration: 350 });
  expect(remainingLaunchTrack(1400, 700, 5000)).toEqual({ delay: 0, duration: 0 });
});
