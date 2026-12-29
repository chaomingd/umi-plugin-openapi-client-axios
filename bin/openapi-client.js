#!/usr/bin/env node
'use strict';
// runCli 必须显式调用：本文件是 require.main，bin.js 里的 require.main === module 守卫不会命中
require('../dist/cjs/bin.js')
  .runCli(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  });
