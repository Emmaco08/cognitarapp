/**
 * Temporarily suppresses StaffGuard's immediate background lock while the app
 * explicitly hands off control to a native OS modal activity (image picker,
 * document picker, camera, print sheet, or share sheet).
 *
 * A strict maximum duration cap ensures that if the user abandons the device
 * while an external picker is open, StaffGuard still locks on return.
 */
export const EXTERNAL_INTENT_MAX_MS = 120_000;
const RETURN_GRACE_MS = 1_500;

let activeIntents = 0;
let intentStartedAt = 0;
let graceUntil = 0;

export function isExternalIntentSuppressed(now = Date.now()): boolean {
  if (activeIntents > 0) {
    return now - intentStartedAt <= EXTERNAL_INTENT_MAX_MS;
  }
  return now <= graceUntil;
}

export async function runWithExternalIntent<T>(fn: () => Promise<T>): Promise<T> {
  if (activeIntents === 0) {
    intentStartedAt = Date.now();
  }
  activeIntents += 1;
  try {
    return await fn();
  } finally {
    activeIntents = Math.max(0, activeIntents - 1);
    if (activeIntents === 0) {
      graceUntil = Date.now() + RETURN_GRACE_MS;
    }
  }
}

export function _resetExternalIntentForTests(): void {
  activeIntents = 0;
  intentStartedAt = 0;
  graceUntil = 0;
}
