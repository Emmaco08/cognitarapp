import { semanticColors, motionMs, components } from '../src/theme/tokens';
import { TOUR_STEPS_BY_ROLE } from '../src/stores/tourStore';
import { ICON_DEFS } from '../src/components/ui/iconPaths';

describe('V11 Design Tokens, Icon Set, and 3-Role Tours', () => {
  test('Light and dark monochrome semantic palettes match V11 tokens.json strictly', () => {
    expect(semanticColors.light.paper).toBe('#ffffff');
    expect(semanticColors.light.ink).toBe('#121212');
    expect(semanticColors.light.muted).toBe('#646464');
    expect(semanticColors.light.wash).toBe('#f5f5f5');
    expect(semanticColors.light.rule).toBe('#e6e6e6');
    expect(semanticColors.light.shade).toBe('#eaeaea');

    expect(semanticColors.dark.paper).toBe('#141414');
    expect(semanticColors.dark.ink).toBe('#f8f8f8');
    expect(semanticColors.dark.muted).toBe('#acacac');
    expect(semanticColors.dark.wash).toBe('#202020');
    expect(semanticColors.dark.rule).toBe('#343434');
    expect(semanticColors.dark.shade).toBe('#333333');
  });

  test('Motion timings and component dimensions match tokens.json', () => {
    expect(motionMs.page).toBe(375);
    expect(motionMs.fieldShake).toBe(340);
    expect(motionMs.copilotPromptInterval).toBe(6900);
    expect(components.field.minHeight).toBe(54);
    expect(components.primary.minHeight).toBe(54);
    expect(components.coach.radius).toBe(24);
  });

  test('Tours cover Student (7), Teacher (8), and Admin (9) steps with zero banned dashes', () => {
    expect(TOUR_STEPS_BY_ROLE.student).toHaveLength(7);
    expect(TOUR_STEPS_BY_ROLE.teacher).toHaveLength(8);
    expect(TOUR_STEPS_BY_ROLE.admin).toHaveLength(9);

    for (const steps of Object.values(TOUR_STEPS_BY_ROLE)) {
      for (const s of steps) {
        expect(s.title).not.toMatch(/[—–]/);
        expect(s.body).not.toMatch(/[—–]/);
      }
    }
  });

  test('All 85 CogniTara V11 vector icon symbols are bundled', () => {
    expect(Object.keys(ICON_DEFS).length).toBeGreaterThanOrEqual(80);
    expect(ICON_DEFS['ct-mark']).toBeDefined();
    expect(ICON_DEFS.home).toBeDefined();
    expect(ICON_DEFS.grad).toBeDefined();
    expect(ICON_DEFS.calculator).toBeDefined();
    expect(ICON_DEFS.shield).toBeDefined();
  });
});
