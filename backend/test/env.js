// Fixed test-only values. They protect nothing.
Object.assign(process.env, {
  NODE_ENV: 'test', DEMO: 'false', PORT: '3002',
  DATABASE_URL: process.env.TEST_DATABASE_URL || 'postgresql://app@localhost:55432/medicaid_test',
  JWT_SECRET: 'test-only-secret-test-only-secret-123', DATA_KEY: Buffer.alloc(32, 7).toString('base64'),
  PUBLIC_API_URL: 'http://localhost:3002', PUBLIC_WEB_URL: 'http://localhost:5175', FILE_DIR: require('path').join(require('os').tmpdir(), 'medicaid-hours-test-files'),
});
