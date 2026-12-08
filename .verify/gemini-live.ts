import { runGeminiTests, computeGeminiReport } from '../src/services/geminiRunner';

// 用法: node --import tsx/esm .verify/gemini-live.ts <baseUrl> <model> [claim]
// Key 从环境变量 GEMINI_TEST_KEY 读取，不写进文件
const [baseUrl, model, claim = 'google-vertex'] = process.argv.slice(2);
const key = process.env.GEMINI_TEST_KEY || '';
const origin = process.env.PROXY_ORIGIN || 'http://localhost:3010';
const realFetch = globalThis.fetch;
globalThis.fetch = ((url: any, init: any) => realFetch(typeof url === 'string' && url.startsWith('/') ? origin + url : url, init)) as any;

const t0 = Date.now();
const results = await runGeminiTests(baseUrl, key, model, (id, r) => {
  if (r.status === 'running') return;
  const raw: any = r.rawResponse;
  console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${id}: ${r.status} ${r.score} | ${r.verdict.slice(0, 120)}`);
  if (r.score < 50 && raw) console.log('   raw:', JSON.stringify(raw.data ?? raw).slice(0, 300), 'status', raw.status);
  if (r.score < 50 && r.details) console.log('   details:', String(r.details).slice(0, 300));
}, undefined, claim as any);
const rep = computeGeminiReport(results, model, claim as any);
console.log('LEVEL', rep.level, '|', rep.summary, '| tokens', rep.tokenMetrics?.totalTokens);
