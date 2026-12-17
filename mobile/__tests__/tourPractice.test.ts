import AsyncStorage from '@react-native-async-storage/async-storage';
import { TOUR_STEPS_BY_ROLE, useTourStore } from '../src/stores/tourStore';
import { ICON_DEFS } from '../src/components/ui/iconPaths';
import { scopedPrefKey } from '../src/utils/rbac';

const state = useTourStore.getState;

describe('Interactive app tour', () => {
  it('uses local practice instead of navigating to a real exam or calling Copilot', () => {
    for (const steps of Object.values(TOUR_STEPS_BY_ROLE)) {
      for (const step of steps) {
        expect(step).not.toHaveProperty('route');
        expect(ICON_DEFS[step.icon]).toBeDefined();
        expect(step.actions.length).toBeGreaterThan(0);
        for (const action of step.actions) {
          expect(ICON_DEFS[action.icon]).toBeDefined();
          expect(action.result).toBeTruthy();
          expect(action.note).toBeTruthy();
          expect(action).not.toHaveProperty('onPress');
        }
      }
    }
  });

  it('supports jump, previous, next and finish without going out of bounds', async () => {
    await state().hydrateForAccount('SCHOOL1', 'student', 'sample');
    state().startTour('student', '/home');
    state().prevStep();
    expect(state().stepIndex).toBe(0);
    state().goToStep(6);
    state().nextStep();
    state().goToStep(1.5);
    state().goToStep(-1);
    expect(state().stepIndex).toBe(6);
    state().prevStep();
    expect(state().stepIndex).toBe(5);
    state().nextStep();
    expect(await state().endTour(true)).toBe('/home');
    expect(state()).toMatchObject({ active: false, stepIndex: 0, tourStatus: 'complete' });
    // Session cleanup must not turn a previous completion into a skip.
    await state().endTour(false);
    expect(await AsyncStorage.getItem(scopedPrefKey('tour', 'SCHOOL1', 'student', 'sample'))).toBe('complete');
    state().nextStep();
    expect(state().stepIndex).toBe(0);
  });

  it('restores a saved position without opening itself and supports starting over from Profile', async () => {
    const key = scopedPrefKey('tour', 'SCHOOL2', 'teacher', 'sample');
    await AsyncStorage.setItem(key, 'started:5');
    await state().hydrateForAccount('SCHOOL2', 'teacher', 'sample');
    expect(state()).toMatchObject({ active: false, tourStatus: 'started', stepIndex: 5 });
    state().startTour('teacher', '/home');
    expect(state().stepIndex).toBe(5);
    await state().endTour(false);
    expect(await AsyncStorage.getItem(key)).toBe('skipped');
    state().startTour('teacher', '/profile', true);
    expect(state().stepIndex).toBe(0);
    expect(await state().endTour(true)).toBe('/profile');
  });

  it('keeps school and role scopes independent when an account changes during practice', async () => {
    await state().hydrateForAccount('SCHOOL3', 'teacher', 'test|one');
    state().startTour('teacher', '/home');
    state().goToStep(4);
    await state().hydrateForAccount('SCHOOL3', 'admin', 'test|one');
    expect(state()).toMatchObject({ active: false, stepIndex: 0, tourStatus: 'unseen' });
    state().startTour('teacher', '/home');
    expect(state().active).toBe(false);
    await state().dismissInvite();
    await state().hydrateForAccount('SCHOOL4', 'admin', 'test|one');
    expect(state().tourStatus).toBe('unseen');
    await state().hydrateForAccount('SCHOOL3', 'teacher', 'test|one');
    expect(state()).toMatchObject({ tourStatus: 'started', stepIndex: 4 });
    await state().hydrateForAccount('SCHOOL3', 'admin', 'test|one');
    expect(state().tourStatus).toBe('dismissed');
  });

  it('accepts legacy starts and never opens a corrupt step or lets late hydration switch roles', async () => {
    for (const saved of ['started', 'started:888', 'not-a-position']) {
      await AsyncStorage.setItem(scopedPrefKey('tour', saved, 'admin', 'sample'), saved);
      await state().hydrateForAccount(saved, 'admin', 'sample');
      state().startTour('admin', '/home');
      expect(state().stepIndex).toBe(0);
      await state().endTour(false);
    }
    await Promise.all([
      state().hydrateForAccount('SCHOOL5', 'teacher', 'a'),
      state().hydrateForAccount('SCHOOL5', 'student', 'a'),
    ]);
    expect(state()).toMatchObject({ role: 'student', active: false });
  });
});
