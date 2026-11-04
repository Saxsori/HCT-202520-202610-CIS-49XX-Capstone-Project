//  npm install --save-dev jest ts-jest @types/jest
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  moduleFileExtensions: ['ts', 'js', 'json'],
  transform: {
    '^.+\\.ts$': 'ts-jest',
  },
  testMatch: ['**/?(*.)+(spec|test).ts'],
  // Allow JSON imports
  moduleNameMapper: {
    '^(.+)\\.json$': '$1',
  },
};