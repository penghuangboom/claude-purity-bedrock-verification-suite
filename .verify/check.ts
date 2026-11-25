import { resolveModelProfile, normalizeModelId } from '../src/services/modelProfiles';
import { computePurityReport, extractSourceFingerprint } from '../src/services/testRunner';

let failed = 0;
const eq = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}: got=${JSON.stringify(got)} want=${JSON.stringify(want)}`);
};

// 模型名归一化
eq('bedrock id', resolveModelProfile('us.anthropic.claude-haiku-4-5-20251001-v1:0').id, 'claude-haiku-4-5');
eq('dated id', resolveModelProfile('claude-opus-4-5-20251101').id, 'claude-opus-4-5');
eq('vertex @', resolveModelProfile('claude-opus-4-5@20251101').id, 'claude-opus-4-5');
eq('1m suffix', resolveModelProfile('claude-opus-4-6[1m]').id, 'claude-opus-4-6');
eq('dot version', resolveModelProfile('claude-sonnet-4.5').id, 'claude-sonnet-4-5');
eq('vendor prefix', resolveModelProfile('anthropic/claude-sonnet-5-5').id, 'claude-sonnet-5-5');
eq('thinking suffix', resolveModelProfile('claude-opus-4-6-thinking').id, 'claude-opus-4-6');
eq('opus-4 not opus-4-9', resolveModelProfile('claude-opus-4-9').known, false);
eq('fable 5.2 known', resolveModelProfile('claude-fable-5-2').known, true);
eq('normalize', normalizeModelId('anthropic.claude-opus-4-1-20250805-v1:0'), 'claude-opus-4-1');

// 规则表抽查
const p = (id: string) => resolveModelProfile(id);
eq('opus 4.6 adaptive-or-budget', p('claude-opus-4-6').thinking, 'adaptive-or-budget');
eq('opus 4.6 cache 4096', p('claude-opus-4-6').cacheMinTokens, 4096);
eq('opus 4.7 cache 2048', p('claude-opus-4-7').cacheMinTokens, 2048);
eq('sonnet 5 cache 1024', p('claude-sonnet-5').cacheMinTokens, 1024);
eq('haiku 4.5 prefill ok', p('claude-haiku-4-5').prefillRejected, false);
eq('opus 5.5 forced tool 400', p('claude-opus-5-5').forcedToolChoiceRejected, true);

// 模型替换证据压过高分
const ok = (id: string, score: number, extra: any = {}) => ({
  id, name: id, category: 'protocol' as const, status: 'success' as const, title: '', description: '', score, verdict: 'ok',
  tokenMetrics: { inputTokens: 10, outputTokens: 5, cacheCreationTokens: 0, cacheReadTokens: 0, totalTokens: 15, cacheRate: 0 },
  ...extra,
});
const genuine = ['test-protocol-anthropic', 'test-thinking-probe', 'test-tool-use', 'test-cutoff-probe'].map((id) => ok(id, 100));
eq('no claim → genuine, channel not judged', computePurityReport(genuine, 'claude-opus-5-5', 'new_gen_adaptive').level, 'GENUINE_CLAUDE');
const swapped = [...genuine, ok('test-assistant-prefill', 0, { modelMismatch: true, name: 'prefill' })];
eq('swapped model flagged', computePurityReport(swapped, 'claude-opus-5-5', 'new_gen_adaptive').level, 'SUSPECTED_DILUTED');

// 指纹：缓存探针的组合响应与 tool_use ID 也会被读取
const fp = extractSourceFingerprint([
  ok('test-prompt-cache', 100, { rawResponse: { firstPass: { status: 200, headers: {}, data: { id: 'msg_bdrk_01ABCDEFGHIJKLMNOPQRSTUV' } }, secondPass: { status: 200, headers: {}, data: {} } } }),
  ok('test-tool-use', 100, { rawResponse: { status: 200, headers: {}, data: { id: '', content: [{ type: 'tool_use', id: 'toolu_bdrk_01XYZXYZXYZXYZXYZXYZXYZ' }] } } }),
]);
eq('bedrock fingerprint', fp.backend, 'aws-bedrock');

console.log(failed === 0 ? 'ALL PASSED' : `${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
