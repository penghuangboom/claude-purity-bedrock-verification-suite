/**
 * 性能测试模式：不验证来源和模型真伪，只测核心指标：首 Token、有效 TTFT、缓存率，
 * 顺带记录 Token 消耗与平均延迟。
 *
 * 评分只看首 Token 与有效 TTFT（各占 50%），越低分越高；其余指标只展示结果，不计入总分。
 * 首 Token / 有效 TTFT 取专用测速探针（同一个短问题流式请求 3 次）的中位数，
 * 其他探针的问题长短不一，混进来没法横向比较；中位数让一次排队变慢不会拉低整体分数。
 */
import {
  TestCaseResult,
  PurityReport,
  TokenMetrics,
  TtftSummary,
  PerfSummary,
  ModelFamily,
} from './claudeTester';

/** 测速探针的请求次数 */
export const PERF_TTFT_ROUNDS = 3;
/** 测速探针的问题：短、无歧义、不需要推理，输出长度稳定 */
export const PERF_TTFT_PROMPT = 'In one short sentence, explain what a CDN does.';
export const PERF_TTFT_MAX_TOKENS = 128;

export const perfTtftId = (round: number) => `test-perf-ttft-${round}`;
export const isPerfTtftResult = (r: TestCaseResult) => r.id.startsWith('test-perf-ttft-');

/** 性能模式下每个家族要跑的探针（其余探针跳过） */
// 性能模式只测核心指标：握手 + 3 次测速 + 缓存率。
// 提示词注入、鹈鹕、Thinking、Signature 等探针只在验真模式跑
export const PERF_TEST_IDS: Record<ModelFamily, Set<string>> = {
  claude: new Set(['test-protocol-anthropic', 'test-prompt-cache']),
  gemini: new Set(['test-gemini-protocol', 'test-perf-cache']),
  gpt: new Set(['test-gpt-protocol', 'test-perf-cache']),
};

/** 握手探针：失败说明 Key 不可用，性能模式只在这里停止 */
export const PING_TEST_ID: Record<ModelFamily, string> = {
  claude: 'test-protocol-anthropic',
  gemini: 'test-gemini-protocol',
  gpt: 'test-gpt-protocol',
};

// ====================== 评分 ======================

type Anchor = [ms: number, score: number];
/**
 * 首 Token 与有效 TTFT 用同一套锚点：5s 内算正常（≥70 分，评级「快」以上），超过 5s 开始明显扣分。
 * 推理模型（如 GPT-5 以后）不返回思考内容，首 Token 本身就包含思考时间，所以两项不能用不同的标准
 */
export const FIRST_TOKEN_ANCHORS: Anchor[] = [[1000, 100], [2000, 90], [5000, 70], [8000, 50], [12000, 20], [20000, 0]];
export const EFFECTIVE_TTFT_ANCHORS: Anchor[] = FIRST_TOKEN_ANCHORS;

/** 按锚点做分段线性插值，耗时越低分越高 */
export function scoreByAnchors(ms: number | null, anchors: Anchor[]): number {
  if (ms === null || !Number.isFinite(ms)) return 0;
  if (ms <= anchors[0][0]) return anchors[0][1];
  for (let i = 1; i < anchors.length; i++) {
    const [x1, y1] = anchors[i];
    if (ms <= x1) {
      const [x0, y0] = anchors[i - 1];
      return Math.round(y0 + ((ms - x0) / (x1 - x0)) * (y1 - y0));
    }
  }
  return anchors[anchors.length - 1][1];
}

export const PERF_GRADE_LABELS: Record<PerfSummary['grade'], string> = {
  excellent: '极快',
  good: '快',
  fair: '一般',
  poor: '慢',
  none: '未测到',
};

export function perfGrade(score: number, measured: boolean): PerfSummary['grade'] {
  if (!measured) return 'none';
  return score >= 85 ? 'excellent' : score >= 70 ? 'good' : score >= 50 ? 'fair' : 'poor';
}

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

const fmtMs = (v: number | null) => (v === null ? '-' : v >= 10000 ? `${(v / 1000).toFixed(1)}s` : `${v}ms`);

export function summarizePerf(results: TestCaseResult[]): PerfSummary {
  const probes = results.filter(isPerfTtftResult);
  const first = probes.map((r) => r.ttftMs).filter((v): v is number => typeof v === 'number' && v > 0);
  const effective = probes.map((r) => r.effectiveTtftMs).filter((v): v is number => typeof v === 'number' && v > 0);
  const firstTokenMs = median(first);
  const effectiveTtftMs = median(effective);
  const firstTokenScore = scoreByAnchors(firstTokenMs, FIRST_TOKEN_ANCHORS);
  const effectiveScore = scoreByAnchors(effectiveTtftMs, EFFECTIVE_TTFT_ANCHORS);
  const score = Math.round(firstTokenScore * 0.5 + effectiveScore * 0.5);
  let note: string | undefined;
  if (!probes.length) note = '测速探针没有执行（握手失败或测试被中止）。';
  else if (!first.length) note = '测速请求全部没有拿到流式首 Token（中转不支持流式或请求失败），首 Token 与有效 TTFT 均记 0 分。';
  else if (!effective.length) note = '收到了首个增量，但没有收到可见文本输出（回复为空或只有思考内容），有效 TTFT 记 0 分。';
  else if (first.length < probes.length) note = `${probes.length} 次测速请求中只有 ${first.length} 次测到首 Token，按测到的样本计算。`;
  return {
    firstTokenMs,
    effectiveTtftMs,
    firstTokenSamples: first,
    effectiveSamples: effective,
    firstTokenScore,
    effectiveScore,
    score,
    grade: perfGrade(score, first.length > 0),
    note,
  };
}

// ====================== 探针结果 ======================

/** 由一次流式测速请求生成探针结果；tokenMetrics 由各家族的 report() 补上 */
export function ttftProbeResult(round: number, resp: any, failure?: string): TestCaseResult {
  const meta = {
    id: perfTtftId(round),
    name: `测速探针 ${round}/${PERF_TTFT_ROUNDS}`,
    category: 'speed' as const,
    title: '固定短问题的流式请求，测首 Token 与有效 TTFT',
    description: `同一个问题流式请求 ${PERF_TTFT_ROUNDS} 次，取中位数打分：首 Token 越低越好，有效 TTFT 越低越好`,
  };
  if (failure !== undefined || !resp) {
    return { ...meta, status: 'fail', score: 0, verdict: '请求出错，没有测到首 Token', details: failure || '没有响应' };
  }
  const ttft = typeof resp.ttftMs === 'number' ? resp.ttftMs : null;
  const eff = typeof resp.effectiveTtftMs === 'number' ? resp.effectiveTtftMs : null;
  const ok = resp.status === 200;
  const s1 = scoreByAnchors(ttft, FIRST_TOKEN_ANCHORS);
  const s2 = scoreByAnchors(eff, EFFECTIVE_TTFT_ANCHORS);
  const score = ok && ttft !== null ? Math.round((s1 + s2) / 2) : 0;
  return {
    ...meta,
    status: !ok || ttft === null ? 'fail' : score >= 70 ? 'success' : 'warning',
    score,
    verdict: !ok
      ? `请求失败: HTTP ${resp.status}`
      : ttft === null
      ? '请求成功，但不是流式响应（中转不支持流式），无法测首 Token'
      : `首 Token ${fmtMs(ttft)}（${s1} 分） | 有效 TTFT ${fmtMs(eff)}（${s2} 分）`,
    details: `首 Token: ${ttft ?? '未测'}ms | 有效 TTFT: ${eff ?? '未测'}ms | 端到端: ${resp.elapsedMs ?? '-'}ms | 流式: ${resp.streamed ? '是' : '否'} | 状态码: ${resp.status}`,
    rawResponse: resp,
    elapsedMs: resp.elapsedMs,
  };
}

/**
 * 隐式缓存探针用的长前缀（约 2500 token）：OpenAI 从 1024 token 起自动缓存，Gemini 2.5 Flash 为 1024、Pro 为 2048。
 * 开头带本次运行的随机串，第一次请求一定是冷启动，第二次命中才说明缓存生效。
 */
export function buildCachePrefix(nonce: string): string {
  const topics = ['latency', 'throughput', 'caching', 'routing', 'retries', 'quotas', 'streaming', 'tokenization'];
  const lines = Array.from({ length: 110 }, (_, i) => {
    const t = topics[i % topics.length];
    return `Rule ${i + 1}: the gateway records ${t} metrics for request group ${Math.floor(i / 8) + 1} and keeps them for audit purposes only.`;
  });
  return `Reference document ${nonce}. Read it, then answer the question at the end.\n${lines.join('\n')}`;
}

/** 两次相同前缀请求的缓存结论：第二次请求命中的缓存 token 占比即缓存率 */
export function cacheProbeVerdict(ok: boolean, prompt2: number, cached2: number, hasCacheField: boolean) {
  const rate = prompt2 > 0 ? Math.round((cached2 / prompt2) * 1000) / 10 : 0;
  if (!ok) return { score: 0, status: 'fail' as const, rate, verdict: '缓存探针请求失败' };
  if (cached2 > 0) return { score: 100, status: 'success' as const, rate, verdict: `缓存生效：第二次请求命中 ${cached2} 个缓存 token，缓存率 ${rate}%` };
  if (hasCacheField) return { score: 50, status: 'warning' as const, rate, verdict: '返回了缓存统计字段，但第二次请求没有命中缓存（中转可能把两次请求分到了不同账号）' };
  return { score: 30, status: 'warning' as const, rate, verdict: '没有返回缓存统计字段（中转可能剥离了 cached_tokens），无法确认缓存是否生效' };
}

/** 鹈鹕 SVG 评分，规则与 Claude / Gemini 的鹈鹕测试一致 */
export function scorePelican(text: string) {
  const svg = text.match(/<svg[\s\S]*?<\/svg>/i)?.[0] || '';
  const wheels = /<circle|<ellipse/i.test(svg);
  const lines = /<path|<line|<polyline/i.test(svg);
  const score = svg.length > 500 && wheels && lines ? 100 : svg.length > 100 && (wheels || lines) ? 65 : text ? 25 : 0;
  const verdict =
    score === 100 ? '卓越！生成了结构完整、细节丰富的骑车鹈鹕 SVG' : score >= 50 ? '生成了基础 SVG，但几何细节偏弱（可能被降级）' : '没有生成有效的 SVG';
  return { svg, wheels, lines, score, verdict };
}

export const PELICAN_PROMPT =
  'Generate a valid, well-structured standalone SVG of a pelican riding a bicycle. The pelican must have its distinctive large throat pouch and beak, positioned riding a bicycle with two circular wheels, frame, and handlebars. Enclose the SVG in an ```svg code block. Output ONLY the code.';

// ====================== 报告 ======================

function sumMetrics(results: TestCaseResult[]): TokenMetrics {
  const sum = (k: keyof TokenMetrics) => results.reduce((a, r) => a + (Number(r.tokenMetrics?.[k]) || 0), 0);
  const inputTokens = sum('inputTokens');
  const outputTokens = sum('outputTokens');
  const cacheCreationTokens = sum('cacheCreationTokens');
  const cacheReadTokens = sum('cacheReadTokens');
  const totalInput = inputTokens + cacheCreationTokens + cacheReadTokens;
  // 缓存率优先用缓存探针第二次请求的命中率，与验真模式的口径一致
  const probe = results.find((r) => r.id === 'test-prompt-cache' || r.id === 'test-perf-cache');
  const cacheRate =
    probe?.tokenMetrics && probe.tokenMetrics.cacheRate > 0
      ? probe.tokenMetrics.cacheRate
      : totalInput > 0
      ? Math.round(((cacheReadTokens + cacheCreationTokens) / totalInput) * 1000) / 10
      : 0;
  return { inputTokens, outputTokens, cacheCreationTokens, cacheReadTokens, totalTokens: totalInput + outputTokens, cacheRate };
}

function ttftSummaryOf(perf: PerfSummary): TtftSummary {
  const f = perf.firstTokenSamples;
  const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
  return {
    firstTokenAvgMs: avg(f),
    firstTokenMinMs: f.length ? Math.min(...f) : null,
    firstTokenMaxMs: f.length ? Math.max(...f) : null,
    effectiveAvgMs: avg(perf.effectiveSamples),
    samples: f.length,
    effectiveSamples: perf.effectiveSamples.length,
  };
}

const RECOMMENDATIONS: Record<PerfSummary['grade'], string> = {
  excellent: '⚡ 响应极快，适合 Claude Code / 实时对话等对首字延迟敏感的场景。',
  good: '✅ 响应较快，日常使用没有明显等待。',
  fair: '⚠️ 首字等待偏长，交互场景会感到卡顿，可以换个时段或线路再测。',
  poor: '🐢 首字等待明显过长，建议更换线路或向供应商反馈。',
  none: '🔧 没有测到首 Token，请确认中转支持流式请求后重测。',
};

export function computePerfReport(
  results: TestCaseResult[],
  modelName: string,
  family: ModelFamily,
  detectedGeneration?: PurityReport['detectedGeneration']
): PurityReport {
  const tokenMetrics = sumMetrics(results);
  const latencies = results.map((r) => r.elapsedMs || 0).filter((l) => l > 0);
  const latencyAvgMs = latencies.length ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0;
  const perf = summarizePerf(results);
  const ping = results.find((r) => r.id === PING_TEST_ID[family]);
  const pingStatus = ping?.rawResponse?.status;
  const failed = !ping || pingStatus !== 200 || tokenMetrics.totalTokens === 0;

  const base = {
    mode: 'perf' as const,
    family,
    source: 'unknown' as const,
    bedrockProbability: 0,
    testedAt: new Date().toLocaleString(),
    testedModel: modelName,
    latencyAvgMs,
    ttft: ttftSummaryOf(perf),
    tokenMetrics,
    results,
    detectedGeneration,
  };

  if (failed) {
    const why = ping ? `${ping.verdict}${ping.details ? `（${ping.details.slice(0, 200)}）` : ''}` : '没有握手结果';
    return {
      ...base,
      overallScore: 0,
      perf: { ...perf, score: 0, grade: 'none' },
      level: 'FAILED',
      summary: '❌ 测试执行失败：握手请求没有成功，Key 不可用、模型名不被中转支持或网络异常。',
      detailedConclusion: `握手请求失败：${why}。性能测试没有继续。`,
      recommendation: '🔧 请确认 Key 有效、模型名与中转一致，然后重试。',
    };
  }

  const gradeLabel = PERF_GRADE_LABELS[perf.grade];
  const n = results.filter(isPerfTtftResult).length;
  const lines = [
    `【性能评分 ${perf.score} 分 · ${gradeLabel}】首 Token 中位数 ${fmtMs(perf.firstTokenMs)}（${perf.firstTokenScore} 分），有效 TTFT 中位数 ${fmtMs(perf.effectiveTtftMs)}（${perf.effectiveScore} 分），各占 50%，取 ${n} 次测速请求。`,
    perf.note ? `说明：${perf.note}` : '',
    `其他指标（只记录，不计分）：Token 消耗 ${tokenMetrics.totalTokens}，缓存率 ${tokenMetrics.cacheRate}%，平均延迟 ${latencyAvgMs}ms。`,
    ping?.modelMismatch ? `注意：握手响应回显的模型与请求的 ${modelName} 不一致。性能模式不判断真伪，只记录：${ping.verdict}` : '',
    '本模式不验证来源与模型真伪。',
  ].filter(Boolean);

  return {
    ...base,
    overallScore: perf.score,
    perf,
    level: 'PERFORMANCE',
    summary:
      perf.grade === 'none'
        ? `没有测到首 Token：${perf.note ?? '中转可能不支持流式'}`
        : `⚡ ${gradeLabel}：首 Token ${fmtMs(perf.firstTokenMs)}，有效 TTFT ${fmtMs(perf.effectiveTtftMs)}（${n} 次中位数）`,
    detailedConclusion: lines.join('\n\n'),
    recommendation: RECOMMENDATIONS[perf.grade],
  };
}
