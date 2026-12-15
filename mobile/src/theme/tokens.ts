import { Platform } from 'react-native';

export type ThemeMode = 'light' | 'dark';

export interface SemanticColors {
  paper: string;
  ink: string;
  muted: string;
  wash: string;
  rule: string;
  shade: string;
  heroBg: string;
  heroBorder: string;
  heroInk: string;
  heroMuted: string;
  coachBg: string;
  coachWash: string;
  coachRule: string;
  scrim: string;
  placeholder: string;
}

export const semanticColors: Record<ThemeMode, SemanticColors> = {
  light: {
    paper: '#ffffff',
    ink: '#121212',
    muted: '#646464',
    wash: '#f5f5f5',
    rule: '#e6e6e6',
    shade: '#eaeaea',
    heroBg: '#141414',
    heroBorder: 'transparent',
    heroInk: '#ffffff',
    heroMuted: '#d1d1d1',
    coachBg: '#ffffff',
    coachWash: '#f5f5f5',
    coachRule: '#e6e6e6',
    scrim: 'rgba(0, 0, 0, 0.38)',
    placeholder: '#868686',
  },
  dark: {
    paper: '#141414',
    ink: '#f8f8f8',
    muted: '#acacac',
    wash: '#202020',
    rule: '#343434',
    shade: '#333333',
    heroBg: '#212121',
    heroBorder: '#393939',
    heroInk: '#ffffff',
    heroMuted: '#d1d1d1',
    coachBg: '#222222',
    coachWash: '#343434',
    coachRule: '#414141',
    scrim: 'rgba(0, 0, 0, 0.52)',
    placeholder: '#868686',
  },
};

export const fonts = {
  regular: 'PlusJakartaSans-Regular',
  medium: 'PlusJakartaSans-Medium',
  semibold: 'PlusJakartaSans-SemiBold',
  bold: 'PlusJakartaSans-Bold',
  extrabold: 'PlusJakartaSans-ExtraBold',
  monoRegular: 'GeistMono-Regular',
  monoMedium: 'GeistMono-Medium',
  monoSemiBold: 'GeistMono-SemiBold',
  monoBold: 'GeistMono-Bold',
  serif: Platform.select({
    ios: 'Georgia',
    web: "Georgia, 'Times New Roman', serif",
    default: 'serif',
  }) as string,
} as const;

export const layout = {
  referenceWidth: 390,
  referenceHeight: 844,
  defaultInset: 22,
  compactInset: 16,
  gaps: [6, 8, 12, 16, 20, 24] as const,
} as const;

export const components = {
  field: {
    minHeight: 54,
    radius: 15,
    loginRadius: 17,
    border: 1,
    invalidBorder: 1.5,
  },
  primary: {
    minHeight: 54,
    gateMinHeight: 56,
    radius: 17,
    gateRadius: 80,
    compactMinHeight: 42,
    compactRadius: 13,
  },
  answer: {
    minHeight: 56,
    examMinHeight: 60,
    radius: 16,
    examRadius: 19,
  },
  suggestion: {
    columns: 2,
    gap: 8,
    radius: 17,
    minHeight: 54,
  },
  coach: {
    radius: 24,
    widthPercent: 90.8,
    titleMin: 20,
    titleMax: 25,
    bodySize: 14,
    spotRadius: 23,
  },
  sheet: {
    maxHeightPercent: 90,
    baseRadius: 29,
    presentRadius: 30,
    handleWidth: 40,
    handleHeight: 4,
  },
  topBar: {
    minHeight: 63,
    dashMinHeight: 73,
    pageHeadMinHeight: 104,
  },
  bottomNav: {
    itemMinHeight: 48,
    indicatorWidth: 27,
    indicatorHeight: 2.5,
    copilotMedallionWidth: 45,
    copilotMedallionHeight: 38,
    copilotMedallionRadius: 16,
    copilotMedallionActiveRadius: 23,
  },
} as const;

export const motionMs = {
  easing: [0.2, 0.85, 0.23, 1] as const,
  easingJs: [0.18, 0.84, 0.22, 1] as const,
  easingBridge: [0.36, 0.02, 0.15, 1] as const,
  easingSheetExit: [0.45, 0, 0.8, 0.4] as const,
  page: 375,
  loginFeedback: 310,
  fieldShake: 340,
  tourSpot: 520,
  tourText: 370,
  copilotPromptInterval: 6900,
  copilotPromptIn: 620,
  largeParticleMorph: 1180,
  smallParticleMorph: 435,
  pressScale: 0.954,
  pressDuration: 210,
  sheetDismiss: 210,
  sheetPresent: 550,
  toastDuration: 2450,
  examToastDuration: 3400,
} as const;

export function getEdgeInset(width: number): number {
  return width <= 365 ? layout.compactInset : layout.defaultInset;
}

export function clamp(value: number, minVal: number, maxVal: number): number {
  return Math.min(maxVal, Math.max(minVal, value));
}
