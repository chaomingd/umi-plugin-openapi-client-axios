const { configUmiAlias, createConfig } = require('umi/test');

module.exports = () => configUmiAlias({
  ...createConfig({
    target: 'node',
    jsTransformer: 'esbuild',
    jsTransformerOpts: { jsx: 'automatic' },
  }),
  
  collectCoverageFrom: [
    'src/**/*.{ts,js,tsx,jsx}',
    '!src/.umi/**',
    '!src/.umi-test/**',
    '!src/.umi-production/**'
  ],
  // Uncomment to transform an ES module dependency:
  // transformIgnorePatterns: ['node_modules/(?!.*(lodash-es|your-es-pkg-name)/)'],
});
