module.exports = {
  testEnvironment: 'jsdom',
  setupFiles: ['./tests/setup.js'],
  moduleNameMapper: {
    '\\.css$': '<rootDir>/tests/cssStub.js',
  },
};
