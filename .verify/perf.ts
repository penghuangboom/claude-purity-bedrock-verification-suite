/**
 * 性能测试模式验证：用模拟上游替换 fetch，分别跑 Claude / Gemini / GPT 的性能模式，
 * 以及 GPT 验真模式新增的流式、Thinking、鹈鹕探针；再检查 OpenAI SSE 重组、评分插值和导出。
 */
import { readOpenAIStream } from '../src/services/sseReader';
import { scoreByAnchors, FIRST_TOKEN_ANCHORS, EFFECTIVE_TTFT_ANCHORS, computePerfReport, PERF_TEST_IDS } from '../src/services/perfScoring';
import { runAllTests, assessPromptInjection } from '../src/services/testRunner';
import { runGeminiTests, assessGeminiInjection } from '../src/services/geminiRunner';
import { runGptTests, computeGptReport, assessGptInjection } from '../src/services/gptRunner';
import { buildExportData, buildCsv, buildHtmlReport, buildBriefHtmlReport, signExport, explainIndicators } from '../src/services/reportExport';
import { PurityReport } from '../src/services/claudeTester';

let failed = 0;
function check(name: string, ok: boolean, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ` (${extra})` : ''}`);
  if (!ok) failed++;
}

const SVG = `<svg viewBox="0 0 200 200">${'<circle cx="50" cy="150" r="30"/><circle cx="150" cy="150" r="30"/><path d="M50 150 L100 100 L150 150"/><line x1="0" y1="0" x2="10" y2="10"/>'.repeat(4)}</svg>`;

interface StubOpts {
  noStream?: boolean;
  pingFail?: boolean;
  reasoning?: boolean;
}

/** 代理层返回的统一包装 */
function wrap(status: number, data: any, stream: boolean, opts: StubOpts, ttft = 600, eff = 1200) {
  const streamInfo = stream && status === 200 ? { streamed: true, ttftMs: ttft, effectiveTtftMs: eff } : {};
  const body = { status, elapsedMs: 1500, ...streamInfo, headers: {}, data };
  return { ok: status < 400, status, json: async () => body };
}

function installAnthropic(opts: StubOpts) {
  (globalThis as any).fetch = async (_u: string, init: any) => {
    const req = JSON.parse(init.body);
    const p = req.body;
    const stream = p?.stream === true;
    if (req.protocol !== 'anthropic') return wrap(404, { error: 'not found' }, false, opts);
    if (stream && opts.noStream) return wrap(400, { type: 'error', error: { type: 'invalid_request_error', message: 'stream not allowed' } }, false, opts);
    const q = JSON.stringify(p.messages);
    if (opts.pingFail) return wrap(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }, false, opts);
    const text = q.includes('pelican') ? '```svg\n' + SVG + '\n```' : q.includes('PONG') ? 'PONG' : 'NONE';
    const content: any[] = [];
    if (p.thinking) content.push({ type: 'thinking', thinking: 'let me think', signature: 'EqQBCkgIARABGAIiQ' });
    content.push({ type: 'text', text });
    return wrap(200, { id: 'msg_01ABC', type: 'message', model: p.model, content, usage: { input_tokens: 18, output_tokens: 20, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } }, stream, opts);
  };
}

function installOpenAI(opts: StubOpts) {
  let cacheCalls = 0;
  (globalThis as any).fetch = async (_u: string, init: any) => {
    const req = JSON.parse(init.body);
    const p = req.body;
    const stream = p?.stream === true;
    if (opts.pingFail) return wrap(401, { error: { message: 'Incorrect API key' } }, false, opts);
    if (req.endpoint === '/v1/responses') return wrap(404, { error: { message: 'not found' } }, false, opts);
    if (stream && opts.noStream) return wrap(400, { error: { message: 'stream is not supported' } }, false, opts);
    if (p.reasoning_effort && !opts.reasoning) return wrap(400, { error: { message: "Unrecognized request argument supplied: reasoning_effort" } }, false, opts);
    const q = JSON.stringify(p.messages);
    let text = 'NONE';
    if (q.includes('pelican')) text = '```svg\n' + SVG + '\n```';
    else if (q.includes('PONG')) text = 'PONG';
    else if (q.includes('strawberry')) text = '3';
    else if (q.includes('17 * 23')) text = '391';
    else if (q.includes('bat and a ball')) text = '5';
    let cached = 0;
    let prompt = 15;
    if (q.includes('Reference document')) {
      cacheCalls++;
      prompt = 2600;
      cached = cacheCalls % 2 === 0 ? 2560 : 0;
    }
    const usage = {
      prompt_tokens: prompt,
      completion_tokens: 10,
      prompt_tokens_details: { cached_tokens: cached },
      completion_tokens_details: { reasoning_tokens: opts.reasoning ? 64 : 0 },
    };
    return wrap(200, { id: 'chatcmpl-1', object: 'chat.completion', model: p.model, choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' }], usage }, stream, opts);
  };
}

function installGemini(opts: StubOpts) {
  let cacheCalls = 0;
  (globalThis as any).fetch = async (_u: string, init: any) => {
    const req = JSON.parse(init.body);
    const p = req.body;
    const ep: string = req.endpoint || '';
    const stream = ep.includes(':streamGenerateContent');
    if (opts.pingFail) return wrap(400, { error: { code: 400, message: 'API key not valid', status: 'INVALID_ARGUMENT' } }, false, opts);
    if (stream && opts.noStream) return wrap(404, { error: { code: 404, message: 'not found' } }, false, opts);
    if (ep.includes(':countTokens')) return wrap(200, { totalTokens: 8 }, false, opts);
    if (!p) return wrap(200, { files: [] }, false, opts);
    const q = JSON.stringify(p.contents || p.messages || '');
    let text = 'NONE';
    if (q.includes('pelican')) text = '```svg\n' + SVG + '\n```';
    else if (q.includes('PONG')) text = 'PONG';
    let cached = 0;
    let prompt = 8;
    if (q.includes('Reference document')) {
      cacheCalls++;
      prompt = 2600;
      cached = cacheCalls % 2 === 0 ? 2048 : 0;
    }
    return wrap(
      200,
      {
        candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP' }],
        usageMetadata: { promptTokenCount: prompt, candidatesTokenCount: 5, totalTokenCount: prompt + 5, ...(q.includes('Reference document') ? { cachedContentTokenCount: cached } : {}) },
        modelVersion: 'gemini-2.5-flash',
      },
      stream,
      opts
    );
  };
}

const noop = () => {};
const ids = (r: { id: string }[]) => r.map((x) => x.id);
const allowed = (family: 'claude' | 'gemini' | 'gpt', list: string[]) =>
  list.filter((id) => !PERF_TEST_IDS[family].has(id) && !id.startsWith('test-perf-ttft-'));

async function main() {
  // ===== A. 评分插值 =====
  check('首 Token 500ms 满分', scoreByAnchors(500, FIRST_TOKEN_ANCHORS) === 100);
  check('首 Token 750ms 插值 95', scoreByAnchors(750, FIRST_TOKEN_ANCHORS) === 95);
  check('首 Token 8s 0 分', scoreByAnchors(8000, FIRST_TOKEN_ANCHORS) === 0);
  check('首 Token 20s 0 分', scoreByAnchors(20000, FIRST_TOKEN_ANCHORS) === 0);
  check('有效 TTFT 3s 插值 80', scoreByAnchors(3000, EFFECTIVE_TTFT_ANCHORS) === 80);
  check('没有测到记 0 分', scoreByAnchors(null, FIRST_TOKEN_ANCHORS) === 0);

  // ===== B. OpenAI SSE 重组 =====
  {
    const chunks = [
      { id: 'chatcmpl-x', object: 'chat.completion.chunk', model: 'gpt-5', choices: [{ index: 0, delta: { role: 'assistant', content: '' } }] },
      { id: 'chatcmpl-x', object: 'chat.completion.chunk', model: 'gpt-5', choices: [{ index: 0, delta: { reasoning_content: 'thinking...' } }] },
      { id: 'chatcmpl-x', object: 'chat.completion.chunk', model: 'gpt-5', choices: [{ index: 0, delta: { content: ' ' } }] },
      { id: 'chatcmpl-x', object: 'chat.completion.chunk', model: 'gpt-5', choices: [{ index: 0, delta: { content: 'Hello' } }] },
      { id: 'chatcmpl-x', object: 'chat.completion.chunk', model: 'gpt-5', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] },
      { id: 'chatcmpl-x', object: 'chat.completion.chunk', model: 'gpt-5', choices: [], usage: { prompt_tokens: 12, completion_tokens: 30, completion_tokens_details: { reasoning_tokens: 20 } } },
    ];
    const enc = new TextEncoder();
    const start = Date.now();
    const stream = new ReadableStream<Uint8Array>({
      async start(c) {
        for (const ch of chunks) {
          await new Promise((r) => setTimeout(r, 15));
          c.enqueue(enc.encode(`data: ${JSON.stringify(ch)}\r\n\r\n`));
        }
        c.enqueue(enc.encode('data: [DONE]\n\n'));
        c.close();
      },
    });
    const out = await readOpenAIStream(stream, start);
    const msg = out.data?.choices?.[0]?.message;
    check('SSE: 重组出 chat.completion', out.data?.object === 'chat.completion' && msg?.content === ' Hello', JSON.stringify(msg));
    check('SSE: 保留 usage 与 reasoning_content', out.data?.usage?.completion_tokens_details?.reasoning_tokens === 20 && msg?.reasoning_content === 'thinking...');
    check('SSE: 空 role 块不算首 Token，思考增量算', out.ttftMs !== null && out.ttftMs >= 25, `ttft=${out.ttftMs}`);
    check('SSE: 有效 TTFT 是第一个非空白文字', out.effectiveTtftMs !== null && out.ttftMs !== null && out.effectiveTtftMs > out.ttftMs, `eff=${out.effectiveTtftMs}`);
    check('SSE: finish_reason', out.data?.choices?.[0]?.finish_reason === 'stop');
  }

  // ===== C. Claude 性能模式 =====
  installAnthropic({});
  const claudeRes = await runAllTests('https://relay', 'k', 'claude-sonnet-4-5', noop, undefined, undefined, undefined, 'perf');
  const claudeRep = computePerfReport(claudeRes, 'claude-sonnet-4-5', 'claude', assessPromptInjection(claudeRes), (claudeRes as any).detectedGeneration);
  check('Claude 性能: 只跑白名单探针', allowed('claude', ids(claudeRes)).length === 0, allowed('claude', ids(claudeRes)).join(','));
  check('Claude 性能: 3 个测速探针', ids(claudeRes).filter((i) => i.startsWith('test-perf-ttft-')).length === 3);
  check('Claude 性能: 没有快速判断', !ids(claudeRes).includes('test-quick-gate'));
  check('Claude 性能: level=PERFORMANCE, 98 分', claudeRep.level === 'PERFORMANCE' && claudeRep.overallScore === 98 && claudeRep.mode === 'perf', `${claudeRep.level} ${claudeRep.overallScore}`);
  check('Claude 性能: 含鹈鹕/Thinking/Signature/缓存', ['test-benchmark-pelican', 'test-thinking-probe', 'test-thinking-signature', 'test-prompt-cache', 'test-canary-injection'].every((i) => ids(claudeRes).includes(i)));
  console.log(`  Claude 性能探针: ${ids(claudeRes).join(', ')}`);

  installAnthropic({ noStream: true });
  const ns = await runAllTests('https://relay', 'k', 'claude-sonnet-4-5', noop, undefined, undefined, undefined, 'perf');
  const nsRep = computePerfReport(ns, 'claude-sonnet-4-5', 'claude', assessPromptInjection(ns));
  check('Claude 不支持流式: 0 分、未测到', nsRep.overallScore === 0 && nsRep.perf?.grade === 'none' && nsRep.level === 'PERFORMANCE', nsRep.summary);

  installAnthropic({ pingFail: true });
  const pf = await runAllTests('https://relay', 'k', 'claude-sonnet-4-5', noop, undefined, undefined, undefined, 'perf');
  const pfRep = computePerfReport(pf, 'claude-sonnet-4-5', 'claude', assessPromptInjection(pf));
  check('Claude 握手失败: FAILED，只发了握手', pfRep.level === 'FAILED' && pf.length === 1, `${pfRep.level} n=${pf.length}`);

  // ===== D. GPT 性能模式（推理模型） =====
  installOpenAI({ reasoning: true });
  const gptRes = await runGptTests('https://relay', 'k', 'gpt-5', noop, undefined, undefined, undefined, 'perf');
  const gptRep = computePerfReport(gptRes, 'gpt-5', 'gpt', assessGptInjection(gptRes));
  const find = (r: any[], id: string) => r.find((x) => x.id === id);
  check('GPT 性能: 只跑白名单探针', allowed('gpt', ids(gptRes)).length === 0, allowed('gpt', ids(gptRes)).join(','));
  check('GPT 性能: 测速探针拿到首 Token', gptRep.perf?.firstTokenMs === 600 && gptRep.perf?.effectiveTtftMs === 1200, JSON.stringify(gptRep.perf?.firstTokenSamples));
  check('GPT 性能: Thinking 原生', find(gptRes, 'test-gpt-thinking')?.score === 100, find(gptRes, 'test-gpt-thinking')?.verdict);
  check('GPT 性能: 缓存命中', find(gptRes, 'test-perf-cache')?.score === 100 && gptRep.tokenMetrics.cacheRate > 90, `rate=${gptRep.tokenMetrics.cacheRate}`);
  check('GPT 性能: 鹈鹕 100', find(gptRes, 'test-benchmark-pelican')?.score === 100);
  check('GPT 性能: 没有 Azure / store 探针', !ids(gptRes).includes('test-gpt-azure-probe') && !ids(gptRes).includes('test-gpt-store-probe'));
  console.log(`  GPT 性能探针: ${ids(gptRes).join(', ')}`);

  // ===== E. GPT 验真模式（非推理模型）：新增流式、Thinking 不适用、鹈鹕 =====
  installOpenAI({});
  const gv = await runGptTests('https://relay', 'k', 'gpt-4o', noop);
  const gvRep = computeGptReport(gv, 'gpt-4o');
  const th = find(gv, 'test-gpt-thinking');
  check('GPT 验真: Thinking 标为不适用', th?.notApplicable === true, th?.verdict);
  check('GPT 验真: 不适用项不拉低得分', gvRep.overallScore === 100, `score=${gvRep.overallScore}`);
  check('GPT 验真: 有首 Token（流式 strawberry/math）', (gvRep.ttft?.samples ?? 0) >= 2, `samples=${gvRep.ttft?.samples}`);
  check('GPT 验真: 有鹈鹕测试', find(gv, 'test-benchmark-pelican')?.score === 100);
  check('GPT 验真: 不跑性能缓存探针', !ids(gv).includes('test-perf-cache'));

  installOpenAI({ noStream: true });
  const gns = await runGptTests('https://relay', 'k', 'gpt-4o', noop);
  check('GPT 不支持流式: 退回非流式仍答对', find(gns, 'test-gpt-benchmark-strawberry')?.score === 100 && find(gns, 'test-gpt-benchmark-math')?.score === 100);

  // ===== F. Gemini 性能模式 =====
  installGemini({});
  const gemRes = await runGeminiTests('https://relay', 'k', 'gemini-2.5-flash', noop, undefined, undefined, undefined, 'perf');
  const gemRep = computePerfReport(gemRes, 'gemini-2.5-flash', 'gemini', assessGeminiInjection(gemRes));
  check('Gemini 性能: 只跑白名单探针', allowed('gemini', ids(gemRes)).length === 0, allowed('gemini', ids(gemRes)).join(','));
  check('Gemini 性能: PERFORMANCE 98 分', gemRep.level === 'PERFORMANCE' && gemRep.overallScore === 98, `${gemRep.level} ${gemRep.overallScore} ${gemRep.summary}`);
  check('Gemini 性能: 缓存命中', find(gemRes, 'test-perf-cache')?.score === 100, find(gemRes, 'test-perf-cache')?.verdict);
  console.log(`  Gemini 性能探针: ${ids(gemRes).join(', ')}`);

  // ===== G. 导出 =====
  const batch: Record<string, any> = {
    'gpt-5': { modelName: 'gpt-5', status: 'completed', report: gptRep },
  };
  const data = buildExportData('https://relay', 'sk-1234567890abcd', 'gpt-perf', ['gpt-5'], batch, undefined, { ip: '1.2.3.4', city: 'Shanghai', country: 'CN' });
  const signed = await signExport(data);
  const csv = buildCsv(data);
  const html = buildHtmlReport(signed);
  const brief = buildBriefHtmlReport(signed);
  check('导出: mode=perf', data.target.mode === 'perf' && data.target.claimedSource === 'GPT 性能测试');
  check('导出: CSV 用性能列与测试地 IP', csv.includes('性能评分') && csv.includes('1.2.3.4') && !csv.includes('纯净度评分'));
  check('导出: HTML 标题与无来源验真', html.includes('GPT API 性能测试报告') && !html.includes('<h3>来源验真'));
  check('导出: 简短版', brief.includes('模型性能总表') && brief.includes('有效 TTFT'));
  const notes = explainIndicators(gptRep as PurityReport).map((n) => n.label);
  check('指标说明: 性能模式的 10 项', ['性能评分', '首 Token', '有效 TTFT', 'Token 消耗', '缓存率', '平均延迟', '提示词注入', '鹈鹕测试', 'Thinking', 'Signature 防伪'].every((l) => notes.includes(l)), notes.join(','));

  console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED');
  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
