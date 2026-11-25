#!/usr/bin/env node
import('./dist/server.js').catch(err => {
  console.error('启动失败:', err);
  process.exit(1);
});
