module.exports = {
  preset: 'ts-jest',
  // Prisma emits .js specifiers for compiled runtime imports; Jest executes the
  // corresponding TypeScript sources. Never patch generated Prisma files.
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
  transform: { '^.+\\.tsx?$': ['ts-jest', { tsconfig: { module: 'commonjs', moduleResolution: 'node' } }] },
  testEnvironment: 'node',
  testMatch: ['<rootDir>/test/**/*.spec.ts'],
  testTimeout: 30000,
  clearMocks: true,
};
