import { writeFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import { buildExportData, buildCsv, buildHtmlReport, signExport } from '../src/services/reportExport.ts';

if (!(globalThis as any).crypto) (globalThis as any).crypto = webcrypto;

const rep: any = {
  overallScore: 92, level: 'AWS_BEDROCK', claimedSource: 'aws-bedrock', source: 'aws-bedrock',
  summary: '正品 Bedrock <script>alert(1)</script>', detailedConclusion: '第一行\n第二行', recommendation: '可用',
  bedrockProbability: 95, testedAt: '2026/11/20 10:00:00', testedModel: 'claude-sonnet-5-5', latencyAvgMs: 1234,
  injectionCheck: { status: 'clean', inputTokens: 8, detail: 'ok' },
  ttft: { firstTokenAvgMs: 600, firstTokenMinMs: 500, firstTokenMaxMs: 700, effectiveAvgMs: 900, samples: 3, effectiveSamples: 2 },
  tokenMetrics: { inputTokens: 100, outputTokens: 50, cacheCreationTokens: 10, cacheReadTokens: 20, totalTokens: 180, cacheRate: 15.4 },
  sourceVerdict: { verdict: 'match', confidence: 'high', reason: 'msg_bdrk 前缀', supporting: ['a'], contradicting: [] },
  quickCheck: { status: 'pass', reason: 'ok', deepSkipped: false, indicators: [{ label: '协议', status: 'pass', detail: 'ok' }] },
  results: [
    { id: 'test-benchmark-pelican', name: '鹈鹕', category: 'benchmark', status: 'success', score: 95, verdict: 'ok', title: '', description: '', extractedSvg: '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><circle cx="25" cy="25" r="20"/></svg>' },
    { id: 'test-thinking-signature', name: '签名', category: 'thinking', status: 'success', score: 100, verdict: '=cmd|calc', title: '', description: '' },
  ],
};

const data = buildExportData('https://relay.example.com', 'sk-ant-1234567890abcdef', 'aws-bedrock',
  ['claude-sonnet-5-5', 'claude-haiku-5-5'], { 'claude-sonnet-5-5': { modelName: 'claude-sonnet-5-5', status: 'completed', report: rep } });
const signed = await signExport(data);
const html = buildHtmlReport(signed);
writeFileSync('.verify/sample-report.html', html);
writeFileSync('.verify/sample.csv', buildCsv(data));
console.log('reportId', signed.reportId, 'masked', data.target.apiKeyMasked);
console.log('full key leaked:', html.includes('1234567890abcdef'));
console.log('raw <script>alert leaked:', html.includes('<script>alert'));
const m = html.match(/<script type="application\/json" id="report-data">([\s\S]*?)<\/script>/)!;
const re = JSON.stringify(JSON.parse(m[1]));
const h = Buffer.from(await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(re))).toString('hex');
console.log('hash verifies:', h === signed.sha256);
console.log(buildCsv(data).split('\r\n').slice(0, 3).join('\n'));
