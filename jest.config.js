/** Unit tests cover the pure TypeScript domain logic (no React Native runtime needed). */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/__tests__/**/*.test.ts'],
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        tsconfig: { rootDir: '.', isolatedModules: true, module: 'commonjs', target: 'es2022', esModuleInterop: true, jsx: 'react', allowJs: true },
      },
    ],
  },
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
};
