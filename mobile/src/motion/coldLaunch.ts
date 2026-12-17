export type ColdLaunchMode = 'none' | 'gate' | 'home';

// Use local hints only to select artwork, never to authorize a route.
export function chooseColdLaunch(state: {
  user: unknown; school: { school_code?: string | null } | null; hasSeenIntro: boolean;
}, sessionChecked: boolean): ColdLaunchMode | null {
  if (state.user) return 'home';
  if (state.school?.school_code || state.hasSeenIntro) return 'gate';
  return sessionChecked ? 'none' : null;
}

// Screens can mount at any point during session restoration. Align their
// reveal to this launch's presentation clock, not to their mount time.
let presentationStart: number | null = null;
export function markLaunchPresentation(now = Date.now()) { presentationStart = now; }
export function remainingLaunchTrack(delay: number, duration: number, now = Date.now()) {
  const elapsed = presentationStart === null ? 0 : Math.max(0, now - presentationStart);
  return {
    delay: Math.max(0, delay - elapsed),
    duration: Math.max(0, duration - Math.max(0, elapsed - delay)),
  };
}
