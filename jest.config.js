/**
 * Two test groups:
 *  - logic:   pure TypeScript domain logic in Node (fast, no React Native runtime)
 *  - screens: every screen rendered with the React Native test renderer (jest-expo) against a
 *             fake data layer, to catch crashes that would otherwise only show up on a phone.
 */
module.exports = {
  projects: [
    {
      displayName: 'logic',
      testEnvironment: 'node',
      roots: ['<rootDir>/src/lib'],
      testMatch: ['**/__tests__/**/*.test.ts'],
      transform: {
        '^.+\\.tsx?$': [
          'ts-jest',
          { tsconfig: { rootDir: '.', isolatedModules: true, module: 'commonjs', target: 'es2022', esModuleInterop: true, jsx: 'react', allowJs: true } },
        ],
      },
      moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
    },
    {
      displayName: 'screens',
      preset: 'jest-expo/android',
      roots: ['<rootDir>/src/ui'],
      testMatch: ['**/__tests__/**/*.test.tsx'],
      moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
      setupFiles: ['<rootDir>/src/ui/__tests__/setup.js'],
      // First render loads a lot of React Native code; CI machines can be slow.
      setupFilesAfterEnv: ['<rootDir>/src/ui/__tests__/timeout.js'],
    },
  ],
};
