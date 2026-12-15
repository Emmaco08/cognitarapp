module.exports = {
  Platform: {
    OS: 'android',
    select: (obj) => obj.android ?? obj.default ?? obj.ios,
  },
  StyleSheet: {
    create: (s) => s,
    absoluteFill: {},
    absoluteFillObject: {},
  },
  AccessibilityInfo: {
    isReduceMotionEnabled: async () => false,
    addEventListener: () => ({ remove: () => {} }),
  },
  AppState: {
    currentState: 'active',
    addEventListener: () => ({ remove: () => {} }),
  },
  useColorScheme: () => 'light',
  useWindowDimensions: () => ({ width: 390, height: 844 }),
  View: 'View',
  Text: 'Text',
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Image: 'Image',
  Modal: 'Modal',
  ActivityIndicator: 'ActivityIndicator',
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  RefreshControl: 'RefreshControl',
  Animated: {
    Value: class {
      constructor(v) { this.v = v; }
      setValue(v) { this.v = v; }
      interpolate() { return '0deg'; }
    },
    View: 'Animated.View',
    timing: () => ({ start: (cb) => cb?.() }),
    spring: () => ({ start: (cb) => cb?.() }),
    sequence: () => ({ start: (cb) => cb?.() }),
    parallel: () => ({ start: (cb) => cb?.() }),
    loop: () => ({ start: () => {}, stop: () => {} }),
    delay: () => ({ start: () => {} }),
  },
  Easing: { linear: (v) => v },
  PanResponder: { create: () => ({ panHandlers: {} }) },
};
