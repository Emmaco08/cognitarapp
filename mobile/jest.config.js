module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/__tests__'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    '^react-native$': '<rootDir>/__mocks__/react-native.js',
    '^expo-constants$': '<rootDir>/__mocks__/expo-stub.js',
    '^expo-secure-store$': '<rootDir>/__mocks__/expo-stub.js',
    '^expo-haptics$': '<rootDir>/__mocks__/expo-stub.js',
    '^expo-router$': '<rootDir>/__mocks__/expo-stub.js',
    '^@react-navigation/native$': '<rootDir>/__mocks__/expo-stub.js',
    '^react-native-safe-area-context$': '<rootDir>/__mocks__/expo-stub.js',
    '^react-native-svg$': '<rootDir>/__mocks__/expo-stub.js',
    '^@shopify/react-native-skia$': '<rootDir>/__mocks__/expo-stub.js',
    '^react-native-reanimated$': '<rootDir>/__mocks__/expo-stub.js',
    '^@react-native-async-storage/async-storage$': '<rootDir>/__mocks__/expo-stub.js',
  },
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: { jsx: 'react-jsx', strict: true } }],
  },
};
