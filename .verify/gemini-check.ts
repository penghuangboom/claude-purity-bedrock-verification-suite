import { judgeGeminiSource, buildGeminiQuickCheck, computeGeminiReport, extractGeminiFingerprint, assessGeminiInjection, geminiModelKey } from '../src/services/geminiRunner';

let failed = 0;
const eq = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}: got=${JSON.stringify(got)} want=${JSON.stringify(want)}`);
};

const usage = { promptTokenCount: 9, candidatesTokenCount: 5, totalTokenCount: 14 };
const cand = (extra: any = {}) => ({ content: { role: 'model', parts: [{ text: 'pong' }] }, finishReason: 'STOP', ...extra });
const r = (id: string, rawResponse: any, extra: any = {}) => ({
  id, name: id, category: 'protocol' as const, status: 'success' as const, title: '', description: '', score: 100, verdict: 'ok',
  tokenMetrics: { inputTokens: 9, outputTokens: 5, cacheCreationTokens: 0, cacheReadTokens: 0, totalTokens: 14, cacheRate: 0 },
  rawResponse, ...extra,
});
const sig = (g: any) => ({ sourceSignal: { gemini: g } });

// 三种后端的握手响应
const vertexPing = { status: 200, data: { candidates: [cand({ safetyRatings: [{ category: 'HARM_CATEGORY_HATE_SPEECH', probability: 'NEGLIGIBLE', probabilityScore: 0.02, severity: 'HARM_SEVERITY_NEGLIGIBLE' }] })], usageMetadata: { ...usage, trafficType: 'ON_DEMAND' }, createTime: '2026-12-08T00:00:00Z', modelVersion: 'gemini-2.5-flash' } };
const aistudioPing = { status: 200, data: { candidates: [cand()], usageMetadata: usage, modelVersion: 'gemini-2.5-flash', responseId: 'abc' } };
const codeAssistPing = { status: 200, data: { response: { candidates: [cand()], usageMetadata: usage, modelVersion: 'gemini-2.5-flash' }, traceId: 't1' } };
const labelsRejected = { status: 400, data: { error: { code: 400, message: 'Invalid JSON payload received. Unknown name "labels": Cannot find field.', status: 'INVALID_ARGUMENT' } } };

const vertexSet = [r('test-gemini-protocol', vertexPing), r('test-gemini-labels', { status: 200, data: {} }, sig({ labels: 'accepted' })), r('test-gemini-identity', aistudioPing, sig({ identity: 'none' }))];
const aistudioSet = [r('test-gemini-protocol', aistudioPing), r('test-gemini-labels', labelsRejected, sig({ labels: 'rejected' })), r('test-gemini-identity', aistudioPing, sig({ identity: 'none' }))];
const poolSet = [r('test-gemini-protocol', codeAssistPing), r('test-gemini-labels', { status: 200, data: {} }, sig({ labels: 'accepted' })), r('test-gemini-identity', aistudioPing, sig({ identity: 'antigravity', identityText: 'You are Antigravity' }))];
const strippedPool = [r('test-gemini-protocol', aistudioPing), r('test-gemini-labels', { status: 200, data: {} }, sig({ labels: 'accepted' })), r('test-gemini-identity', aistudioPing, sig({ identity: 'gemini-cli', identityText: 'You are Gemini CLI' }))];
const bare = [r('test-gemini-protocol', aistudioPing), r('test-gemini-labels', { status: 200, data: {} }, sig({ labels: 'accepted' })), r('test-gemini-identity', aistudioPing, sig({ identity: 'none' }))];

const v = (claim: any, set: any[]) => {
  const x = judgeGeminiSource(claim, extractGeminiFingerprint(set as any));
  return [x.verdict, x.confidence];
};

// 指纹识别
eq('vertex backend', extractGeminiFingerprint(vertexSet as any).backend, 'google-vertex');
eq('aistudio backend', extractGeminiFingerprint(aistudioSet as any).backend, 'google-aistudio');
eq('code-assist backend', extractGeminiFingerprint(poolSet as any).backend, 'gemini-code-assist');
eq('bare backend unknown', extractGeminiFingerprint(bare as any).backend, 'unknown');

// 来源判定矩阵
eq('vertex claim / vertex', v('google-vertex', vertexSet), ['match', 'high']);
eq('vertex claim / aistudio', v('google-vertex', aistudioSet), ['mismatch', 'high']);
eq('vertex claim / pool', v('google-vertex', poolSet), ['mismatch', 'high']);
eq('aistudio claim / aistudio', v('google-aistudio', aistudioSet), ['match', 'high']);
eq('aistudio claim / vertex', v('google-aistudio', vertexSet), ['mismatch', 'high']);
eq('aistudio claim / pool', v('google-aistudio', poolSet), ['mismatch', 'high']);
eq('personal claim / pool', v('gemini-personal', poolSet), ['match', 'high']);
eq('personal claim / vertex', v('gemini-personal', vertexSet), ['mismatch', 'high']);
eq('personal claim / aistudio', v('gemini-personal', aistudioSet), ['mismatch', 'high']);
eq('personal claim / stripped pool → medium', v('gemini-personal', strippedPool), ['match', 'medium']);
eq('vertex claim / stripped pool → mismatch medium', v('google-vertex', strippedPool), ['mismatch', 'medium']);
eq('vertex claim / bare → unconfirmed', v('google-vertex', bare), ['unconfirmed', 'low']);
eq('aistudio claim / bare → unconfirmed', v('google-aistudio', bare), ['unconfirmed', 'low']);
eq('personal claim / bare → unconfirmed', v('gemini-personal', bare), ['unconfirmed', 'low']);
const gcsRead = [...bare, r('test-gemini-gcs', { status: 200, data: {} }, sig({ gcs: 'read' }))];
eq('vertex claim / gcs read → match medium', v('google-vertex', gcsRead), ['match', 'medium']);
eq('aistudio claim / gcs read → mismatch medium', v('google-aistudio', gcsRead), ['mismatch', 'medium']);
const mixed = [...vertexSet, r('test-x', codeAssistPing)];
eq('mixed → mismatch high', v('google-vertex', mixed), ['mismatch', 'high']);
eq('limitation mentions uncalibrated', judgeGeminiSource('google-vertex', extractGeminiFingerprint(bare as any)).limitation?.includes('尚未用对照 Key 实测校准'), true);

// 快速判断
eq('quick vertex pass', buildGeminiQuickCheck('google-vertex', vertexSet as any).status, 'pass');
eq('quick vertex on aistudio fail', buildGeminiQuickCheck('google-vertex', aistudioSet as any).status, 'fail');
eq('quick mismatch continues deep', buildGeminiQuickCheck('google-vertex', aistudioSet as any).deepSkipped, false);
eq('quick bare inconclusive', buildGeminiQuickCheck('google-aistudio', bare as any).status, 'inconclusive');
eq('quick bad ping skips deep', buildGeminiQuickCheck('google-vertex', [r('test-gemini-protocol', { status: 401, data: {} }, { score: 0 })] as any).deepSkipped, true);

// 注入
eq('injection pool identity', assessGeminiInjection(poolSet as any).status, 'injected');
eq('injection clean', assessGeminiInjection(bare as any).status, 'clean');
eq('injection extra tokens from countTokens', assessGeminiInjection([...bare, r('test-gemini-count-tokens', aistudioPing, sig({ promptExtraTokens: 40 }))] as any).extraTokens, 40);

// 报告
const deep = ['test-gemini-thinking', 'test-gemini-schema', 'test-gemini-function-call'].map((id) => r(id, aistudioPing));
eq('report vertex level', computeGeminiReport([...vertexSet, ...deep] as any, 'gemini-2.5-flash', 'google-vertex').level, 'GEMINI_VERTEX');
eq('report aistudio level', computeGeminiReport([...aistudioSet, ...deep] as any, 'gemini-2.5-flash', 'google-aistudio').level, 'GEMINI_AISTUDIO');
eq('report personal level', computeGeminiReport([...poolSet, ...deep] as any, 'gemini-2.5-flash', 'gemini-personal').level, 'GEMINI_PERSONAL');
eq('report mismatch', computeGeminiReport([...aistudioSet, ...deep] as any, 'gemini-2.5-flash', 'google-vertex').level, 'SOURCE_MISMATCH');
const unconf = computeGeminiReport([...bare, ...deep] as any, 'gemini-2.5-flash', 'google-vertex');
eq('report unconfirmed (与 Claude 一致：模型正品、渠道未验证)', [unconf.level, unconf.sourceVerdict?.verdict], ['GENUINE_GEMINI', 'unconfirmed']);
const weak = [...bare, ...deep.map((d) => ({ ...d, score: 20 }))];
eq('report unconfirmed + low score', computeGeminiReport(weak as any, 'gemini-2.5-flash', 'google-vertex').level, 'SOURCE_UNCONFIRMED');
eq('report no claim', computeGeminiReport([...bare, ...deep] as any, 'gemini-2.5-flash').level, 'GENUINE_GEMINI');
eq('report family', computeGeminiReport([...bare, ...deep] as any, 'gemini-2.5-flash').family, 'gemini');
eq('report swapped model', computeGeminiReport([...bare, r('test-gemini-thinking', aistudioPing, { modelMismatch: true, score: 0 })] as any, 'gemini-2.5-pro').level, 'SUSPECTED_DILUTED');
eq('report failed', computeGeminiReport([] as any, 'gemini-2.5-pro').level, 'FAILED');

eq('model key', geminiModelKey('models/gemini-2.5-flash-lite-preview'), '2.5-flash-lite');
eq('model key 3', geminiModelKey('gemini-3-pro-preview'), '3-pro');

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
if (failed) throw new Error(`${failed} checks failed`);
