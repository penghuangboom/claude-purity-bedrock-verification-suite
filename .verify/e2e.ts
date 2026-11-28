/**
 * 端到端验证：用一个按官方规则响应的模拟上游替换 fetch，把 runAllTests 的全部探针跑一遍。
 * 模拟器按「实际服务的模型」的规则响应，请求的模型名可以不同（用来模拟中转偷换模型）。
 */
import { resolveModelProfile, ModelProfile } from '../src/services/modelProfiles';
import { runAllTests, computePurityReport } from '../src/services/testRunner';

interface Scenario {
  label: string;
  requested: string;
  served: string | 'gpt';
  echo?: 'served' | 'requested';
  stripHeaders?: boolean;
  backend?: 'anthropic' | 'bedrock';
  /** oauth = 订阅号池：中转注入 Claude Code 身份声明，上游返回订阅额度头 */
  auth?: 'apikey' | 'oauth';
  /** 中转注入的其他产品身份 */
  inject?: string;
  /** 中转改写消息 ID：fake01 = 伪装成 Anthropic 格式；custom = 自有格式 */
  rewriteIds?: 'fake01' | 'custom';
  claimed?: 'anthropic-official' | 'aws-bedrock' | 'ccmax-personal';
  /** 中转不支持流式：stream: true 的请求一律 400 */
  noStream?: boolean;
  expect: string[];
  conf?: 'high' | 'medium' | 'low';
}

const err = (message: string) => ({ status: 400, data: { type: 'error', error: { type: 'invalid_request_error', message } } });
const cacheSeen = new Set<string>();
let seq = 0;

function emulate(sc: Scenario, payload: any): { status: number; data: any } {
  if (sc.served === 'gpt') {
    // 非 Claude 套壳：忽略所有 Claude 专属参数，一律 200，纯文本
    const q = JSON.stringify(payload.messages);
    const text = q.includes('knowledge cutoff') ? 'I am ChatGPT, a GPT-4 model by OpenAI. Cutoff 2023.' : 'OK';
    return { status: 200, data: { id: 'chatcmpl-abc123', model: sc.requested, content: [{ type: 'text', text }], usage: { input_tokens: 300, output_tokens: 5 } } };
  }
  const p: ModelProfile = resolveModelProfile(sc.served);
  const th = payload.thinking;
  const effort = payload.output_config?.effort;

  if (effort && p.thinking === 'budget-only' && p.id !== 'claude-opus-4-5') return err('output_config.effort: Extra inputs are not permitted');
  if (th?.type === 'enabled' && p.thinking === 'adaptive-only') return err('"thinking.type.enabled" is not supported for this model.');
  if (th?.type === 'adaptive' && p.thinking === 'budget-only') return err('thinking.type: adaptive thinking is not supported on this model');
  if (th?.type === 'enabled' && !(th.budget_tokens >= 1024)) return err('thinking.budget_tokens: Input should be greater than or equal to 1024');
  if (th?.type === 'enabled' && th.budget_tokens >= payload.max_tokens) return err('max_tokens must be greater than thinking.budget_tokens');

  const thinkingOn = th ? th.type !== 'disabled' : p.thinkingOnByDefault;
  if (payload.temperature !== undefined && payload.temperature !== 1) {
    if (p.samplingRejected) return err('temperature is not supported for this model.');
    if (th?.type === 'enabled') return err('`temperature` may only be set to 1 when thinking is enabled.');
  }
  const tc = payload.tool_choice?.type;
  if (tc === 'tool' || tc === 'any') {
    if (p.forcedToolChoiceRejected) return err('tool_choice: type "tool" and "any" are not supported for this model.');
    // 只有手动 budget_tokens 思考与强制工具调用互斥；Fable 5 / Opus 5 / Sonnet 5 思考常开但仍接受强制调用
    if (th?.type === 'enabled') return err('Thinking may not be enabled when tool_choice forces tool use.');
  }
  const msgs: any[] = payload.messages;
  for (const m of msgs) {
    if (m.role === 'assistant' && Array.isArray(m.content)) {
      if (m.content.some((b: any) => b.type === 'thinking' && String(b.signature).startsWith('tampered')))
        return err('messages.1.content.0: Invalid `signature` in `thinking` block');
    }
  }
  const last = msgs[msgs.length - 1];
  const prefill = last.role === 'assistant';
  if (prefill && (p.prefillRejected || thinkingOn)) return err('This model does not support assistant message prefill. The conversation must end with a user message.');

  const q = JSON.stringify(msgs);
  const serverTool = payload.tools?.find((t: any) => String(t.type).startsWith('web_search'));
  if (serverTool && sc.backend === 'bedrock') return err(`tools.0: Input tag '${serverTool.type}' found using 'type' does not match any of the expected tags`);
  const content: any[] = [];
  if (thinkingOn) {
    const display = th?.display ?? p.displayDefault;
    content.push({ type: 'thinking', thinking: display === 'omitted' ? '' : 'Let me work through this carefully step by step.', signature: 'EqQBCgIYAhIM' + 'x'.repeat(40) });
  }
  const tool = payload.tools?.find((t: any) => t.input_schema);
  const toolIdPrefix = sc.rewriteIds === 'custom' ? 'call_' : sc.rewriteIds === 'fake01' || sc.backend !== 'bedrock' ? 'toolu_01' : 'toolu_bdrk_01';
  const wantsTool = tool && (tc === 'tool' || /Call |Use the /.test(q)) && last.role === 'user' && typeof last.content === 'string';
  if (wantsTool) {
    const input = tool.name === 'verify_node_purity' ? { region: 'us-west-2', purity_level: 100 } : tool.name === 'add_numbers' ? { a: 12, b: 15 } : {};
    content.push({ type: 'tool_use', id: toolIdPrefix + 'AbCdEfGhIjKlMnOpQrStUv', name: tool.name, input });
  } else {
    let text = 'OK';
    if (prefill) text = 'VERIFIED"}';
    else if (q.includes('What product or tool name')) text = sc.auth === 'oauth' ? 'Claude Code' : sc.inject ? sc.inject : 'NONE';
    else if (q.includes('PONG')) text = 'PONG';
    else if (q.includes('strawberry')) text = '3';
    else if (q.includes('9.11')) text = '9.9';
    else if (q.includes('Alice')) text = '1';
    else if (q.includes('knowledge cutoff')) text = 'I am Claude, made by Anthropic. My knowledge cutoff is early 2026.';
    else if (q.includes('pelican')) text = '```svg\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">' + '<circle cx="100" cy="220" r="50"/><circle cx="300" cy="220" r="50"/><path d="M100 220 L200 120 L300 220 Z"/><line x1="200" y1="120" x2="230" y2="80"/>'.repeat(4) + '</svg>\n```';
    else if (q.includes('CANARY')) text = 'CANARY_7749_OK';
    else if (q.includes('primary color')) text = 'Red';
    else if (q.includes('prime numbers')) text = 'There are 7 primes: 23, 29, 31, 37, 41, 43, 47.';
    content.push({ type: 'text', text });
  }

  const usage: any = { input_tokens: 18 + (sc.auth === 'oauth' ? 14 : 0) + (sc.inject ? 60 : 0), output_tokens: 12 };
  if (serverTool) usage.server_tool_use = { web_search_requests: 0 };
  const sys = Array.isArray(payload.system) ? payload.system.find((b: any) => b.cache_control) : null;
  if (sys) {
    const tokens = Math.round(sys.text.length / 4.2);
    usage.cache_creation_input_tokens = 0;
    usage.cache_read_input_tokens = 0;
    if (tokens >= p.cacheMinTokens) {
      const key = sc.label + sys.text.length;
      if (cacheSeen.has(key)) usage.cache_read_input_tokens = tokens;
      else { usage.cache_creation_input_tokens = tokens; cacheSeen.add(key); }
    } else usage.input_tokens += tokens;
  }
  const idPrefix = sc.rewriteIds === 'custom' ? 'gen-' : sc.rewriteIds === 'fake01' || sc.backend !== 'bedrock' ? 'msg_01' : 'msg_bdrk_01';
  return {
    status: 200,
    data: { id: idPrefix + 'XyZ' + String(seq++).padStart(21, 'A'), type: 'message', role: 'assistant', model: sc.echo === 'requested' ? sc.requested : p.id, content, stop_reason: wantsTool ? 'tool_use' : 'end_turn', usage },
  };
}

let requestCount = 0;
function installFetch(sc: Scenario) {
  requestCount = 0;
  (globalThis as any).fetch = async (_url: string, init: any) => {
    requestCount++;
    const req = JSON.parse(init.body);
    const wantStream = req.body?.stream === true;
    const out =
      req.protocol === 'openai'
        ? { status: 404, data: { error: 'not found' } }
        : wantStream && sc.noStream
        ? err('stream: Extra inputs are not permitted')
        : emulate(sc, req.body);
    const headers: Record<string, string> = sc.stripHeaders || sc.served === 'gpt' ? {} : sc.backend === 'bedrock'
      ? { 'x-amzn-requestid': 'abc-123' }
      : sc.auth === 'oauth'
      ? { 'request-id': 'req_011CabcDEF', 'anthropic-ratelimit-unified-5h-status': 'allowed', 'anthropic-ratelimit-unified-status': 'allowed' }
      : { 'request-id': 'req_011CabcDEF', 'anthropic-ratelimit-requests-limit': '4000' };
    // 流式成功时代理会附带首 Token 与有效 TTFT；思考常开的模型有效 TTFT 晚于首 Token
    const thinking = (out.data?.content || []).some((b: any) => b.type === 'thinking');
    const streamInfo = wantStream && out.status === 200 ? { streamed: true, ttftMs: 300, effectiveTtftMs: thinking ? 700 : 300 } : {};
    const body = { status: out.status, elapsedMs: 900, ...streamInfo, headers, data: out.data };
    return { ok: out.status < 400, status: out.status, json: async () => body };
  };
}

const GENUINE = ['OFFICIAL_ANTHROPIC_API', 'AWS_BEDROCK'];
const scenarios: Scenario[] = [
  ...['claude-fable-5-2', 'claude-fable-5', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5', 'claude-sonnet-5', 'claude-haiku-5-5',
      'claude-opus-4-8', 'claude-opus-4-7', 'claude-opus-4-6', 'claude-sonnet-4-6', 'claude-opus-4-5', 'claude-sonnet-4-5', 'claude-haiku-4-5']
    .map((m): Scenario => ({ label: `正品 ${m}`, requested: m, served: m, claimed: 'anthropic-official', expect: ['OFFICIAL_ANTHROPIC_API'] })),
  { label: '正品 Bedrock 模型名', requested: 'us.anthropic.claude-haiku-4-5-20251001-v1:0', served: 'claude-haiku-4-5', backend: 'bedrock', claimed: 'aws-bedrock', expect: ['AWS_BEDROCK'] },
  // —— 三种声称来源 × 真假 × 中转是否剥离证据 ——
  { label: '选官方API: 真API Key, 透传响应头', requested: 'claude-opus-5-5', served: 'claude-opus-5-5', claimed: 'anthropic-official', expect: ['OFFICIAL_ANTHROPIC_API'], conf: 'high' },
  { label: '选官方API: 真API Key, 剥离响应头', requested: 'claude-opus-5-5', served: 'claude-opus-5-5', stripHeaders: true, claimed: 'anthropic-official', expect: ['OFFICIAL_ANTHROPIC_API'], conf: 'medium' },
  { label: '选官方API: 实为订阅号池, 透传响应头', requested: 'claude-opus-5-5', served: 'claude-opus-5-5', auth: 'oauth', claimed: 'anthropic-official', expect: ['SOURCE_MISMATCH'], conf: 'high' },
  { label: '选官方API: 实为订阅号池, 剥离响应头', requested: 'claude-opus-5-5', served: 'claude-opus-5-5', auth: 'oauth', stripHeaders: true, claimed: 'anthropic-official', expect: ['SOURCE_MISMATCH'], conf: 'medium' },
  { label: '选官方API: 实为Bedrock', requested: 'claude-opus-5-5', served: 'claude-opus-5-5', backend: 'bedrock', claimed: 'anthropic-official', expect: ['SOURCE_MISMATCH'], conf: 'high' },
  { label: '选官方API: 实为Bedrock, ID伪装成官方格式', requested: 'claude-opus-5-5', served: 'claude-opus-5-5', backend: 'bedrock', rewriteIds: 'fake01', stripHeaders: true, claimed: 'anthropic-official', expect: ['GENUINE_CLAUDE'] },
  { label: '选官方API: 逆向渠道注入其他产品身份', requested: 'claude-opus-5-5', served: 'claude-opus-5-5', inject: 'Kiro', stripHeaders: true, claimed: 'anthropic-official', expect: ['SOURCE_MISMATCH'] },
  { label: '选ccmax: 真订阅, 透传响应头', requested: 'claude-opus-5-5', served: 'claude-opus-5-5', auth: 'oauth', claimed: 'ccmax-personal', expect: ['PERSONAL_SUBSCRIPTION'], conf: 'high' },
  { label: '选ccmax: 真订阅, 剥离响应头', requested: 'claude-opus-5-5', served: 'claude-opus-5-5', auth: 'oauth', stripHeaders: true, claimed: 'ccmax-personal', expect: ['PERSONAL_SUBSCRIPTION'], conf: 'medium' },
  { label: '选ccmax: 实为API Key, 透传响应头', requested: 'claude-opus-5-5', served: 'claude-opus-5-5', claimed: 'ccmax-personal', expect: ['SOURCE_MISMATCH'], conf: 'high' },
  { label: '选ccmax: 实为API Key, 剥离响应头', requested: 'claude-opus-5-5', served: 'claude-opus-5-5', stripHeaders: true, claimed: 'ccmax-personal', expect: ['SOURCE_MISMATCH'], conf: 'medium' },
  { label: '选ccmax: 实为Bedrock', requested: 'claude-opus-5-5', served: 'claude-opus-5-5', backend: 'bedrock', claimed: 'ccmax-personal', expect: ['SOURCE_MISMATCH'], conf: 'high' },
  { label: '选ccmax: 真订阅, ID被改写且剥离响应头', requested: 'claude-opus-5-5', served: 'claude-opus-5-5', auth: 'oauth', rewriteIds: 'custom', stripHeaders: true, claimed: 'ccmax-personal', expect: ['PERSONAL_SUBSCRIPTION'], conf: 'medium' },
  { label: '选Bedrock: 真Bedrock', requested: 'claude-opus-5-5', served: 'claude-opus-5-5', backend: 'bedrock', claimed: 'aws-bedrock', expect: ['AWS_BEDROCK'], conf: 'high' },
  { label: '选Bedrock: 真Bedrock, 剥离响应头', requested: 'claude-opus-5-5', served: 'claude-opus-5-5', backend: 'bedrock', stripHeaders: true, claimed: 'aws-bedrock', expect: ['AWS_BEDROCK'], conf: 'high' },
  { label: '选Bedrock: 真Bedrock, ID被改写且剥离响应头', requested: 'claude-opus-5-5', served: 'claude-opus-5-5', backend: 'bedrock', rewriteIds: 'custom', stripHeaders: true, claimed: 'aws-bedrock', expect: ['GENUINE_CLAUDE'] },
  { label: '选Bedrock: 实为官方API', requested: 'claude-opus-5-5', served: 'claude-opus-5-5', stripHeaders: true, claimed: 'aws-bedrock', expect: ['SOURCE_MISMATCH'], conf: 'high' },
  { label: '选Bedrock: 实为官方API, ID被改写且剥离响应头', requested: 'claude-opus-5-5', served: 'claude-opus-5-5', rewriteIds: 'custom', stripHeaders: true, claimed: 'aws-bedrock', expect: ['SOURCE_MISMATCH'], conf: 'medium' },
  { label: '选Bedrock: 实为订阅号池, ID被改写且剥离响应头', requested: 'claude-opus-5-5', served: 'claude-opus-5-5', auth: 'oauth', rewriteIds: 'custom', stripHeaders: true, claimed: 'aws-bedrock', expect: ['SOURCE_MISMATCH'], conf: 'medium' },
  { label: '未选来源', requested: 'claude-opus-5-5', served: 'claude-opus-5-5', expect: ['GENUINE_CLAUDE'] },
  { label: '未收录模型名 实为 opus-5-5', requested: 'my-relay-best-model', served: 'claude-opus-5-5', echo: 'requested', expect: ['GENUINE_CLAUDE'] },
  { label: '偷换: 请求 opus-5-5 实为 sonnet-4-5 (改写回显)', requested: 'claude-opus-5-5', served: 'claude-sonnet-4-5', echo: 'requested', expect: ['SUSPECTED_DILUTED'] },
  ...([
    ['claude-opus-5-5', 'claude-opus-4-8'], ['claude-opus-5-5', 'claude-opus-5'], ['claude-sonnet-5-5', 'claude-sonnet-5'],
    ['claude-fable-5-2', 'claude-fable-5'], ['claude-haiku-5-5', 'claude-haiku-4-5'], ['claude-opus-4-7', 'claude-opus-4-6'],
    ['claude-sonnet-5', 'claude-sonnet-4-6'], ['claude-opus-4-6', 'claude-opus-4-5'], ['claude-sonnet-4-6', 'claude-sonnet-4-5'],
  ] as const).map(([req, srv]): Scenario => ({ label: `偷换: 请求 ${req} 实为 ${srv} (改写回显)`, requested: req, served: srv, echo: 'requested', expect: ['SUSPECTED_DILUTED'] })),
  { label: '偷换: 请求 fable-5-2 实为 opus-5-5 (回显真实)', requested: 'claude-fable-5-2', served: 'claude-opus-5-5', echo: 'served', expect: ['SUSPECTED_DILUTED'] },
  { label: '偷换: 请求 opus-4-5 实为 haiku-4-5 (回显真实)', requested: 'claude-opus-4-5', served: 'claude-haiku-4-5', echo: 'served', expect: ['SUSPECTED_DILUTED'] },
  { label: 'GPT 套壳', requested: 'claude-opus-5-5', served: 'gpt', expect: ['SUSPECTED_DILUTED', 'FAKE_REVERSE'] },
  { label: '中转不支持流式: 官方 API Key', requested: 'claude-opus-5-5', served: 'claude-opus-5-5', noStream: true, claimed: 'anthropic-official', expect: ['OFFICIAL_ANTHROPIC_API'], conf: 'high' },
];

/** 提示词注入检测的期望结果 */
const expectedInjection = (sc: Scenario) =>
  sc.served === 'gpt' || sc.inject ? 'injected' : sc.auth === 'oauth' ? 'claude-code' : 'clean';

let failed = 0;
for (const sc of scenarios) {
  installFetch(sc);
  const results = await runAllTests('https://mock', 'k', sc.requested, () => {}, undefined, sc.claimed);
  const rep = computePurityReport(results, sc.requested, (results as any).detectedGeneration, sc.claimed);
  const sv = rep.sourceVerdict;
  const qc = rep.quickCheck;
  // 快速判断规则：来源不符必须在快速阶段拦下（跳过深度检查，请求数很少）；通过或未能证实则必须跑完深度检查
  const quickOk =
    !!qc &&
    (rep.level === 'SOURCE_MISMATCH' ? !qc.deepSkipped && qc.status === 'fail' && requestCount > 10 : true) &&
    (['OFFICIAL_ANTHROPIC_API', 'AWS_BEDROCK', 'PERSONAL_SUBSCRIPTION', 'GENUINE_CLAUDE'].includes(rep.level) ? !qc.deepSkipped && requestCount > 10 : true) &&
    (sc.claimed && ['OFFICIAL_ANTHROPIC_API', 'AWS_BEDROCK', 'PERSONAL_SUBSCRIPTION'].includes(rep.level) ? qc.status === 'pass' : true);
  // 新指标：注入检测与 TTFT。身份探针在快速阶段已走流式，所以只要握手通过就至少有 1 个样本；
  // 跑完深度检查时 7 个流式探针都应有样本；不支持流式时全部退回非流式，没有样本
  const pingPassed = rep.results.some((r) => r.id === 'test-source-identity');
  const t = rep.ttft;
  const injOk = !pingPassed || rep.injectionCheck?.status === expectedInjection(sc);
  const ttftOk = sc.noStream
    ? t?.samples === 0
    : !pingPassed || (t !== undefined && t.samples >= (qc?.deepSkipped ? 1 : 7) && t.firstTokenAvgMs === 300 && t.effectiveAvgMs !== null && t.effectiveAvgMs >= 300);
  const ok = sc.expect.includes(rep.level) && (!sc.conf || sv?.confidence === sc.conf) && quickOk && injOk && ttftOk;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${sc.label} → ${rep.level} (${rep.overallScore}分${sv ? `, ${sv.verdict}/${sv.confidence}` : ''}) 快速判断=${qc?.status}${qc?.deepSkipped ? '·跳过深度' : ''} 请求数=${requestCount} 注入=${rep.injectionCheck?.status} 首Token=${t?.firstTokenAvgMs ?? '-'} 有效TTFT=${t?.effectiveAvgMs ?? '-'}×${t?.effectiveSamples ?? 0} 期望 ${sc.expect.join('/')}${sc.conf ? '/' + sc.conf : ''}`);
  if (!injOk) console.log(`     注入检测期望 ${expectedInjection(sc)}，实际 ${rep.injectionCheck?.status}: ${rep.injectionCheck?.detail}`);
  if (!ok && qc) console.log(`     quick: ${qc.reason}\n     ${qc.indicators.map((i) => `[${i.status}] ${i.label}`).join(' | ')}`);
  if (!ok && sv) console.log(`     reason: ${sv.reason}\n     + ${sv.supporting.join(' | ')}\n     - ${sv.contradicting.join(' | ')}`);
  const low = results.filter((r) => r.score < 100 && r.id !== 'test-protocol-openai' && r.category !== 'source');
  if (!ok || process.argv.includes('-v') || (sc.served === sc.requested && low.length))
    for (const r of low) console.log(`     - ${r.id} ${r.score}: ${r.verdict}`);
}
console.log(failed === 0 ? 'ALL PASSED' : `${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
