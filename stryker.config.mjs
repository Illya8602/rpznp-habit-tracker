/** @type {import("@stryker-mutator/api").PartialStrykerOptions} */
export default {
  testRunner: 'vitest',
  vitest: {
    configFile: 'vitest.unit.config.ts',
  },
  mutate: ['packages/habit-analytics/src/streak-calculator.ts'],
  reporters: ['clear-text', 'progress'],
  coverageAnalysis: 'perTest',
  cleanTempDir: true,
};
