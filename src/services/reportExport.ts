/**
 * 测试结果导出：CSV（Excel 可直接打开）、JSON（完整原始数据）、HTML 正式测试报告（可打印为 PDF）。
 * 所有来自中转响应的文本都按不可信数据处理：HTML 中一律转义，SVG 只以 data: 图片形式嵌入，不执行脚本。
 */
import { PurityReport, BatchModelResult, CLAIMED_SOURCE_LABELS, TestCaseResult, TestTarget, RunMode, isPerfTarget, targetLabel } from './claudeTester';
import { PERF_GRADE_LABELS, FIRST_TOKEN_ANCHORS, EFFECTIVE_TTFT_ANCHORS } from './perfScoring';

export const REPORT_SCHEMA = 'claude-purity-guard/report@1';
export const TOOL_NAME = 'AI Purity Guard 多厂商模型验真系统';

export interface ExportModelEntry {
  model: string;
  status: BatchModelResult['status'] | 'not-run';
  report?: PurityReport;
}

export interface ExportSummary {
  testedCount: number;
  genuineCount: number;
  dilutedCount: number;
  abnormalCount: number;
  avgScore: number | null;
  totalTokens: number;
  avgCacheRate: number | null;
}

export interface ClientGeo {
  ip: string;
  city?: string;
  region?: string;
  country?: string;
  org?: string;
}

export interface ExportData {
  schema: string;
  tool: string;
  generatedAt: string; // ISO 8601
  /** claimedSource 为声称来源或性能测试的名称；mode 为 perf 时是性能测试，旧导出没有 mode */
  target: { baseUrl: string; apiKeyMasked: string; claimedSource: string | null; mode?: RunMode };
  clientGeo?: ClientGeo;
  summary: ExportSummary;
  models: ExportModelEntry[];
}

/** 带完整性校验的导出包：sha256 = SHA-256(JSON.stringify(data)) */
export interface SignedExport {
  data: ExportData;
  sha256: string;
  reportId: string;
}

export const LEVEL_LABELS: Record<PurityReport['level'], string> = {
  OFFICIAL_ANTHROPIC_API: '正品 Claude 官方 API',
  AWS_BEDROCK: '正品 AWS Bedrock',
  PERSONAL_SUBSCRIPTION: 'ccmax 个人订阅',
  SOURCE_MISMATCH: '来源不符',
  SOURCE_UNCONFIRMED: '来源无法确认',
  GENUINE_CLAUDE: '正品 Claude（渠道未验证）',
  GEMINI_VERTEX: '正品 Vertex AI Gemini',
  GEMINI_AISTUDIO: '正品 Google AI Studio Gemini',
  GEMINI_PERSONAL: 'Gemini 个人订阅',
  GENUINE_GEMINI: '正品 Gemini（渠道未验证）',
  AZURE_OPENAI: '正品 Azure OpenAI',
  OPENAI_OFFICIAL: '正品 OpenAI 官方 Key',
  CHATGPT_PERSONAL: 'ChatGPT 个人订阅',
  GENUINE_GPT: '正品 GPT（渠道未验证）',
  PERFORMANCE: '性能测试（未验真）',
  SUSPECTED_DILUTED: '疑似降智/掺水',
  FAKE_REVERSE: '虚假套壳/异常',
  FAILED: '测试失败',
};

export const GENUINE_LEVELS = new Set<PurityReport['level']>([
  'OFFICIAL_ANTHROPIC_API', 'AWS_BEDROCK', 'PERSONAL_SUBSCRIPTION', 'GENUINE_CLAUDE',
  'GEMINI_VERTEX', 'GEMINI_AISTUDIO', 'GEMINI_PERSONAL', 'GENUINE_GEMINI',
  'AZURE_OPENAI', 'OPENAI_OFFICIAL', 'CHATGPT_PERSONAL', 'GENUINE_GPT',
]);
const ABNORMAL_LEVELS = new Set<PurityReport['level']>(['FAKE_REVERSE', 'FAILED', 'SOURCE_MISMATCH']);
/** 只保留前 4 位和后 4 位，导出文件里绝不出现完整 Key */
export function maskApiKey(key: string): string {
  const k = key.trim();
  if (!k) return '';
  if (k.length <= 10) return '****';
  return `${k.slice(0, 4)}…${k.slice(-4)}`;
}

export function findTest(r: PurityReport | undefined, id: string): TestCaseResult | undefined {
  return r?.results.find((t) => t.id === id);
}

export function buildExportData(
  baseUrl: string,
  apiKey: string,
  target: TestTarget | null,
  models: string[],
  batchResults: Record<string, BatchModelResult>,
  extraReport?: PurityReport | null,
  clientGeo?: ClientGeo | null
): ExportData {
  const entries: ExportModelEntry[] = models.map((m) => {
    const item = batchResults[m];
    return { model: m, status: item?.status ?? 'not-run', report: item?.report };
  });
  // 单模型模式下的报告不在 batchResults 里，也要一并导出
  if (extraReport && !entries.some((e) => e.model === extraReport.testedModel && e.report)) {
    const i = entries.findIndex((e) => e.model === extraReport.testedModel);
    const entry: ExportModelEntry = { model: extraReport.testedModel, status: extraReport.level === 'FAILED' ? 'failed' : 'completed', report: extraReport };
    if (i >= 0) entries[i] = entry;
    else entries.push(entry);
  }

  const reps = entries.map((e) => e.report).filter((r): r is PurityReport => !!r);
  const n = reps.length;
  return {
    schema: REPORT_SCHEMA,
    tool: TOOL_NAME,
    generatedAt: new Date().toISOString(),
    target: {
      baseUrl,
      apiKeyMasked: maskApiKey(apiKey),
      claimedSource: target ? targetLabel(target) : null,
      mode: isPerfTarget(target) ? 'perf' : 'verify',
    },
    ...(clientGeo ? { clientGeo } : {}),
    summary: {
      testedCount: n,
      genuineCount: reps.filter((r) => GENUINE_LEVELS.has(r.level)).length,
      dilutedCount: reps.filter((r) => r.level === 'SUSPECTED_DILUTED').length,
      abnormalCount: reps.filter((r) => ABNORMAL_LEVELS.has(r.level)).length,
      avgScore: n ? Math.round(reps.filter((r) => !r.scoreSkipped).reduce((a, r) => a + r.overallScore, 0) / (reps.filter((r) => !r.scoreSkipped).length || 1)) : null,
      totalTokens: reps.reduce((a, r) => a + (r.tokenMetrics?.totalTokens || 0), 0),
      avgCacheRate: n ? Math.round((reps.reduce((a, r) => a + (r.tokenMetrics?.cacheRate || 0), 0) / n) * 10) / 10 : null,
    },
    models: entries,
  };
}
const INJECTION_TEXT: Record<string, string> = {
  clean: '无注入',
  'claude-code': '仅 Claude Code 身份',
  injected: '有注入',
  unknown: '无法判断',
};
const VERDICT_TEXT: Record<string, string> = { match: '通过', mismatch: '不符', unconfirmed: '无法确认' };
const CONFIDENCE_TEXT: Record<string, string> = { high: '高', medium: '中', low: '低' };
const STATUS_TEXT: Record<string, string> = {
  success: '通过', warning: '警告', fail: '未通过', pending: '未执行', running: '执行中',
  completed: '完成', failed: '失败', timeout: '超时', 'not-run': '未执行',
};

export const NOTE_STATUS_TEXT: Record<'ok' | 'warn' | 'bad' | 'info', string> = { ok: '没问题', warn: '有疑点', bad: '有问题', info: '仅记录' };

function ms(v: number | null | undefined): string {
  return v != null ? `${v}ms` : '-';
}

function pelicanText(r?: PurityReport): string {
  const t = findTest(r, 'test-benchmark-pelican');
  if (!t) return '-';
  return t.score >= 90 ? '卓越' : t.score >= 50 ? '基础' : '缺失';
}
function passText(r: PurityReport | undefined, id: string, ok: string, bad: string): string {
  const t = findTest(r, id);
  if (!t) return '-';
  return t.score === 100 ? ok : bad;
}

/** 表格里 Thinking / Signature 防伪两列的显示：按模型家族取对应的探针 */
export interface CapabilityView {
  text: string;
  tone: 'ok' | 'bad' | 'warn' | 'na' | 'none';
  title?: string;
}
const NONE_VIEW: CapabilityView = { text: '-', tone: 'none' };
function viewOf(t: TestCaseResult | undefined, ok: string, bad: string): CapabilityView {
  if (!t) return NONE_VIEW;
  if (t.notApplicable) return { text: '不适用', tone: 'na', title: t.verdict };
  if (t.score === 100) return { text: ok, tone: 'ok', title: t.verdict };
  return { text: bad, tone: t.score >= 50 ? 'warn' : 'bad', title: t.verdict };
}
export function thinkingView(r: PurityReport | undefined): CapabilityView {
  if (!r) return NONE_VIEW;
  if (r.family === 'gpt') return viewOf(findTest(r, 'test-gpt-thinking'), '原生', '不支持');
  if (r.family === 'gemini') return viewOf(findTest(r, 'test-gemini-thinking'), '符合官方', '不符');
  return viewOf(findTest(r, 'test-thinking-probe'), '原生', '不支持');
}
export function signatureView(r: PurityReport | undefined): CapabilityView {
  if (!r) return NONE_VIEW;
  // 只有 Claude 有可篡改校验的 thinking signature
  if (r.family === 'gpt' || r.family === 'gemini') return { text: '不适用', tone: 'na', title: '只有 Claude 的 thinking 块带可校验的 signature' };
  return viewOf(findTest(r, 'test-thinking-signature'), '400 拦截', '未拦截');
}

/** 首 Token / 有效 TTFT 列：性能模式显示测速探针的中位数，验真模式显示全部流式探针的均值 */
export function firstTokenOf(r: PurityReport | undefined): number | null {
  if (!r) return null;
  return r.perf ? r.perf.firstTokenMs : r.ttft?.firstTokenAvgMs ?? null;
}
export function effectiveTtftOf(r: PurityReport | undefined): number | null {
  if (!r) return null;
  return r.perf ? r.perf.effectiveTtftMs : r.ttft?.effectiveAvgMs ?? null;
}

/** 总表里一个指标的结果与原因说明 */
export interface IndicatorNote {
  label: string;
  value: string;
  /** ok = 没问题；warn = 有疑点；bad = 有问题；info = 只是记录数据，不判对错 */
  status: 'ok' | 'warn' | 'bad' | 'info';
  reason: string;
}

const clip = (s: string | undefined, n: number) => {
  const t = (s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n)}…` : t;
};

/** 深度检查项没有结果时的原因：快速判断已拦下，或测试本身没跑到 */
function missingReason(r: PurityReport): string {
  return r.quickCheck?.deepSkipped ? `快速判断未通过，深度检查已跳过（${clip(r.quickCheck.reason, 80)}）` : '本次测试没有执行这一项';
}

/** 由单个细项测试得出的指标：结论 + 实测数据 */
function fromTest(r: PurityReport, id: string, label: string, okText: string, badText: string, passScore = 100): IndicatorNote {
  const t = findTest(r, id);
  if (!t) return { label, value: '-', status: 'info', reason: missingReason(r) };
  const pass = t.score >= passScore;
  const status = pass ? 'ok' : t.status === 'warning' || t.score >= 50 ? 'warn' : 'bad';
  return { label, value: `${pass ? okText : badText}（${t.score} 分）`, status, reason: `${t.verdict}${t.details ? `。实测：${clip(t.details, 240)}` : ''}` };
}

/**
 * 总表每个指标的判定原因，HTML、CSV 与页面共用。
 * 报告读者看到"有注入""不支持"时需要知道依据是什么、实测到了什么。
 */
export function explainIndicators(r: PurityReport): IndicatorNote[] {
  if (r.mode === 'perf') return explainPerfIndicators(r);
  const notes: IndicatorNote[] = [];
  const scored = r.results.filter((t) => t.category !== 'source');
  const lost = scored.filter((t) => t.score < 80).sort((a, b) => a.score - b.score);

  notes.push({
    label: '纯净度评分',
    value: r.scoreSkipped ? '未评分' : `${r.overallScore} / 100`,
    status: r.scoreSkipped ? 'info' : r.overallScore >= 80 ? 'ok' : r.overallScore >= 50 ? 'warn' : 'bad',
    reason: r.scoreSkipped
      ? '来源与声称不符，深度检查已跳过。纯净度没有测，不代表模型本身有问题。'
      : r.quickCheck?.deepSkipped
      ? '快速判断未通过，深度检查已跳过，没有纯正度可言，得分记 0。'
      : r.tokenMetrics.totalTokens === 0
      ? '所有请求都没有成功（没有消耗任何 Token），得分记 0。'
      : `${scored.length} 项计分测试中，${scored.length - lost.length} 项 ≥80 分；来源探针只作渠道证据，不计分。${
          lost.length ? `扣分项：${lost.map((t) => `${t.name}（${t.score} 分）`).join('、')}。` : '没有扣分项。'
        }`,
  });

  notes.push({ label: '测试结论', value: LEVEL_LABELS[r.level], status: levelStatus(r.level), reason: r.summary });

  const sv = r.sourceVerdict;
  if (sv) {
    const contra = sv.contradicting.length ? ` 矛盾证据：${sv.contradicting.join('；')}。` : '';
    notes.push({
      label: '来源验真',
      value: `${VERDICT_TEXT[sv.verdict]}（置信度${CONFIDENCE_TEXT[sv.confidence]}）`,
      status: sv.verdict === 'match' ? 'ok' : sv.verdict === 'mismatch' ? 'bad' : 'warn',
      reason: `${sv.reason}${contra}${sv.limitation ? ` 局限：${sv.limitation}` : ''}`,
    });
  } else {
    notes.push({
      label: '来源验真',
      value: '-',
      status: 'info',
      reason: !r.claimedSource
        ? '没有选择声称来源，没有做来源比对。'
        : r.quickCheck?.status === 'fail'
        ? `快速判断已得出结论：${r.quickCheck.reason}`
        : '测试没有跑通（请求失败、模型不符或得分低于 40），来源比对没有意义，未执行。',
    });
  }
  notes.push(injectionNote(r));

  const tm = r.tokenMetrics;
  notes.push({
    label: 'Token 消耗',
    value: `${tm.totalTokens}`,
    status: 'info',
    reason: `本次检测全部请求合计：普通输入 ${tm.inputTokens}、缓存创建 ${tm.cacheCreationTokens}、缓存命中 ${tm.cacheReadTokens}、输出 ${tm.outputTokens}。只记录消耗，不参与判定。`,
  });

  // Claude 用 test-prompt-cache；GPT / Gemini 用隐式缓存探针 test-perf-cache
  const cacheId = findTest(r, 'test-prompt-cache') ? 'test-prompt-cache' : findTest(r, 'test-perf-cache') ? 'test-perf-cache' : null;
  notes.push(
    cacheId
      ? { ...fromTest(r, cacheId, '缓存率', '缓存生效', '缓存异常'), value: `${tm.cacheRate}%` }
      : { label: '缓存率', value: `${tm.cacheRate}%`, status: 'info', reason: `没有执行 Prompt Cache 测试（${missingReason(r)}），数值按全部请求的缓存 Token 占比计算。` }
  );

  const timed = r.results.filter((t) => (t.elapsedMs || 0) > 0);
  const slowest = timed.reduce<TestCaseResult | undefined>((a, t) => (!a || (t.elapsedMs || 0) > (a.elapsedMs || 0) ? t : a), undefined);
  notes.push({
    label: '平均延迟',
    value: ms(r.latencyAvgMs),
    status: 'info',
    reason: timed.length
      ? `${timed.length} 个请求端到端耗时的平均值，包含网络、中转排队和模型生成；最慢的是「${slowest!.name}」${slowest!.elapsedMs}ms。`
      : '没有记录到请求耗时。',
  });

  const tt = r.ttft;
  notes.push({
    label: '首 Token / 有效 TTFT',
    value: `${ms(tt?.firstTokenAvgMs)} / ${ms(tt?.effectiveAvgMs)}`,
    status: 'info',
    reason:
      !tt || tt.samples === 0
        ? '没有成功的流式请求（快速判断未通过，或中转不支持流式），无法测量。'
        : `首 Token 取 ${tt.samples} 次流式请求的均值（最快 ${ms(tt.firstTokenMinMs)}，最慢 ${ms(tt.firstTokenMaxMs)}），从发出请求算到第一个内容增量，含 thinking；有效 TTFT 取 ${tt.effectiveSamples} 次，算到第一个可见输出。${
            tt.firstTokenAvgMs != null && tt.effectiveAvgMs != null && tt.effectiveAvgMs > tt.firstTokenAvgMs
              ? `两者相差约 ${tt.effectiveAvgMs - tt.firstTokenAvgMs}ms，主要是模型思考的时间。`
              : ''
          }`,
  });

  if (r.family === 'gpt') {
    notes.push(fromTest(r, 'test-gpt-benchmark-strawberry', '字母计数', '正确', '错误'));
    notes.push(fromTest(r, 'test-gpt-benchmark-math', '数学计算', '正确', '错误'));
    return notes;
  }
  notes.push(fromTest(r, 'test-benchmark-pelican', '鹈鹕测试', '卓越', pelicanText(r), 90));
  if (r.family === 'gemini') {
    notes.push(fromTest(r, 'test-gemini-thinking', '思考配置规则', '符合官方', '不符'));
    notes.push(fromTest(r, 'test-gemini-schema', '结构化输出', '原生', '不支持'));
    notes.push(fromTest(r, 'test-gemini-function-call', '函数调用', '原生', '不支持'));
    return notes;
  }
  notes.push(fromTest(r, 'test-thinking-probe', 'Thinking', '原生', '不支持'));
  notes.push(fromTest(r, 'test-thinking-signature', 'Signature 防伪', '400 拦截', '未拦截'));
  notes.push(fromTest(r, 'test-tool-use', 'Tool Use', '原生', '不支持'));
  return notes;
}

const anchorText = (a: [number, number][]) => a.map(([x, y]) => `${x >= 1000 ? `${x / 1000}s` : `${x}ms`}→${y}`).join('、');
const capNote = (label: string, v: CapabilityView, t: TestCaseResult | undefined, r: PurityReport): IndicatorNote => ({
  label,
  value: v.text,
  status: v.tone === 'ok' ? 'ok' : v.tone === 'bad' ? 'bad' : v.tone === 'warn' ? 'warn' : 'info',
  reason: t ? `${t.verdict}${t.details ? `。实测：${clip(t.details, 240)}` : ''}` : v.tone === 'na' ? v.title || '该模型家族没有这项能力' : missingReason(r),
});

/** 性能模式的指标说明：评分只看首 Token 与有效 TTFT，其余只记录 */
function explainPerfIndicators(r: PurityReport): IndicatorNote[] {
  const p = r.perf;
  const notes: IndicatorNote[] = [];
  notes.push({
    label: '性能评分',
    value: r.level === 'FAILED' ? '0 / 100' : `${r.overallScore} / 100（${p ? PERF_GRADE_LABELS[p.grade] : '-'}）`,
    status: r.level === 'FAILED' || !p || p.grade === 'none' ? 'bad' : p.score >= 70 ? 'ok' : p.score >= 50 ? 'warn' : 'bad',
    reason:
      r.level === 'FAILED'
        ? r.detailedConclusion
        : `首 Token 得分 ${p?.firstTokenScore ?? 0} × 50% + 有效 TTFT 得分 ${p?.effectiveScore ?? 0} × 50%。两项都是越低分越高，其余指标只记录、不计分。${p?.note ? ` ${p.note}` : ''}`,
  });
  notes.push({
    label: '首 Token',
    value: ms(p?.firstTokenMs),
    status: !p || p.firstTokenMs === null ? 'bad' : p.firstTokenScore >= 70 ? 'ok' : p.firstTokenScore >= 50 ? 'warn' : 'bad',
    reason: p?.firstTokenSamples.length
      ? `${p.firstTokenSamples.length} 次测速请求的中位数（样本 ${p.firstTokenSamples.map((x) => `${x}ms`).join(' / ')}），从发出请求算到第一个内容增量，含思考。得分 ${p.firstTokenScore}；评分锚点 ${anchorText(FIRST_TOKEN_ANCHORS)}，中间按直线插值。`
      : p?.note || '没有测到首 Token。',
  });
  notes.push({
    label: '有效 TTFT',
    value: ms(p?.effectiveTtftMs),
    status: !p || p.effectiveTtftMs === null ? 'bad' : p.effectiveScore >= 70 ? 'ok' : p.effectiveScore >= 50 ? 'warn' : 'bad',
    reason: p?.effectiveSamples.length
      ? `${p.effectiveSamples.length} 次测速请求的中位数（样本 ${p.effectiveSamples.map((x) => `${x}ms`).join(' / ')}），算到第一个可见文字输出，不含思考。得分 ${p.effectiveScore}；评分锚点 ${anchorText(EFFECTIVE_TTFT_ANCHORS)}。`
      : p?.note || '没有测到可见输出。',
  });
  const tm = r.tokenMetrics;
  notes.push({
    label: 'Token 消耗',
    value: `${tm.totalTokens}`,
    status: 'info',
    reason: `本次性能测试全部请求合计：普通输入 ${tm.inputTokens}、缓存创建 ${tm.cacheCreationTokens}、缓存命中 ${tm.cacheReadTokens}、输出 ${tm.outputTokens}。不计分。`,
  });
  const cacheTest = findTest(r, 'test-prompt-cache') ?? findTest(r, 'test-perf-cache');
  notes.push({
    label: '缓存率',
    value: `${tm.cacheRate}%`,
    status: !cacheTest ? 'info' : cacheTest.score >= 80 ? 'ok' : cacheTest.score >= 50 ? 'warn' : 'bad',
    reason: cacheTest ? `${cacheTest.verdict}${cacheTest.details ? `。实测：${clip(cacheTest.details, 240)}` : ''}。不计分。` : `${missingReason(r)}，数值按全部请求的缓存 Token 占比计算。`,
  });
  const timed = r.results.filter((t) => (t.elapsedMs || 0) > 0);
  notes.push({
    label: '平均延迟',
    value: ms(r.latencyAvgMs),
    status: 'info',
    reason: timed.length ? `${timed.length} 个探针端到端耗时的平均值，只作参考，不计分。` : '没有记录到请求耗时。',
  });
  return notes;
}

function levelStatus(level: PurityReport['level']): IndicatorNote['status'] {
  return GENUINE_LEVELS.has(level) ? 'ok' : level === 'SUSPECTED_DILUTED' || level === 'SOURCE_UNCONFIRMED' ? 'warn' : 'bad';
}

function injectionNote(r: PurityReport): IndicatorNote {
  const ic = r.injectionCheck;
  if (!ic) return { label: '提示词注入', value: '-', status: 'info', reason: '没有注入检测结果。' };
  let status: IndicatorNote['status'] = ic.status === 'clean' ? 'ok' : ic.status === 'injected' ? 'bad' : 'warn';
  let judge = '';
  if (ic.status === 'claude-code') {
    // Claude Code 身份声明只在订阅通道里是正常的
    if (r.family === 'gemini') {
      judge = '';
    } else if (r.claimedSource === 'ccmax-personal') {
      status = 'ok';
      judge = '对 ccmax 订阅来说这是正常现象：订阅令牌只接受带 Claude Code 身份的请求，号池转发时必须注入。';
    } else if (r.claimedSource) {
      status = 'bad';
      judge = '官方 API Key 和 Bedrock 不需要任何注入，出现 Claude Code 身份说明请求实际走的是订阅号池。';
    } else {
      judge = '这是 Claude 订阅号池的特征，官方 API Key 和 Bedrock 不会出现。';
    }
  } else if (ic.status === 'injected' && r.family === 'gemini') {
    judge =
      r.claimedSource === 'gemini-personal'
        ? '本工具的请求不带 systemInstruction。号池中转注入客户端身份是常见做法，但会影响模型行为并多计输入 Token。'
        : '本工具的请求不带 systemInstruction，Vertex 与 AI Studio 的 API Key 不会注入任何内容，多出的指令由中转加入。';
  } else if (ic.status === 'injected') {
    judge = '本工具的请求不带 system 字段，多出的提示词由中转加入，会影响模型行为并多计输入 Token。';
  } else if (ic.status === 'clean') {
    judge = '本工具的请求不带 system 字段，实测 input_tokens 与身份探针都没有发现额外内容。';
  }
  return { label: '提示词注入', value: INJECTION_TEXT[ic.status], status, reason: `${judge}${judge ? ' ' : ''}${ic.detail}` };
}

/**
 * Thinking / Signature 防伪 / Tool Use 三列：Gemini 报告对应思考配置规则 / 结构化输出 / 函数调用。
 * 列头保持不变，混合导出时同一列表示同一类能力。
 */
function familyColumns(r: PurityReport | undefined, withTools: boolean): string[] {
  if (r?.family === 'gpt') {
    // GPT 有推理探针，没有可校验的签名，也没有工具探针
    const cols = [thinkingView(r).text, signatureView(r).text];
    return withTools ? [...cols, '-'] : cols;
  }
  if (r?.family === 'gemini') {
    const cols = [
      passText(r, 'test-gemini-thinking', '符合官方', '不符'),
      passText(r, 'test-gemini-schema', '结构化输出原生', '不支持'),
    ];
    return withTools ? [...cols, passText(r, 'test-gemini-function-call', '原生', '不支持')] : cols;
  }
  const cols = [passText(r, 'test-thinking-probe', '原生', '不支持'), passText(r, 'test-thinking-signature', '400 拦截', '未拦截')];
  return withTools ? [...cols, passText(r, 'test-tool-use', '原生', '不支持')] : cols;
}

/** 每个模型一行的汇总字段，CSV 与 HTML 总表共用，保证两者口径一致 */
export function overviewRow(e: ExportModelEntry): string[] {
  const r = e.report;
  const tm = r?.tokenMetrics;
  return [
    e.model,
    STATUS_TEXT[e.status] ?? e.status,
    r ? (r.scoreSkipped ? '未评分' : String(r.overallScore)) : '-',
    r ? LEVEL_LABELS[r.level] : '-',
    r?.sourceVerdict ? VERDICT_TEXT[r.sourceVerdict.verdict] : '-',
    r?.sourceVerdict ? CONFIDENCE_TEXT[r.sourceVerdict.confidence] : '-',
    tm ? String(tm.totalTokens) : '-',
    tm ? String(tm.inputTokens + tm.cacheCreationTokens + tm.cacheReadTokens) : '-',
    tm ? String(tm.outputTokens) : '-',
    tm ? `${tm.cacheRate}%` : '-',
    r ? ms(r.latencyAvgMs) : '-',
    r?.injectionCheck ? INJECTION_TEXT[r.injectionCheck.status] : '-',
    ms(firstTokenOf(r)),
    ms(effectiveTtftOf(r)),
    pelicanText(r),
    ...familyColumns(r, true),
    r?.summary ?? '-',
  ];
}

export const OVERVIEW_HEADERS = [
  '模型标识', '状态', '纯净度评分', '测试结论', '来源验真', '验真置信度',
  'Token 总消耗', '输入 Token', '输出 Token', '缓存率', '平均延迟', '提示词注入',
  '首 Token', '有效 TTFT 均值', '鹈鹕测试', 'Thinking', 'Signature 防伪', 'Tool Use', '结论摘要',
];

/** 简短版报告的列：取总表中的部分字段，口径与完整报告一致 */
export const BRIEF_HEADERS = ['模型标识', '平均延迟', '提示词注入', '首 Token', '有效 TTFT 均值', '鹈鹕测试', 'Thinking', 'Signature 防伪', '测试结论'];

/** 报告里需要重点标红的列 */
const HIGHLIGHT_HEADERS = new Set(['首 Token', '有效 TTFT 均值']);
const thCell = (h: string) => `<th${HIGHLIGHT_HEADERS.has(h) ? ' class="hl"' : ''}>${esc(h)}</th>`;

export function briefRow(e: ExportModelEntry): string[] {
  const r = e.report;
  return [
    e.model,
    r ? ms(r.latencyAvgMs) : '-',
    r?.injectionCheck ? INJECTION_TEXT[r.injectionCheck.status] : '-',
    ms(firstTokenOf(r)),
    ms(effectiveTtftOf(r)),
    pelicanText(r),
    ...familyColumns(r, false),
    r ? LEVEL_LABELS[r.level] : STATUS_TEXT[e.status] ?? e.status,
  ];
}

/** 性能测试模式的总表列 */
export const PERF_HEADERS = [
  '模型标识', '状态', '性能评分', '评级', '首 Token', '有效 TTFT', 'Token 消耗', '缓存率', '平均延迟',
  '测试地 IP', '结论摘要',
];
export const PERF_BRIEF_HEADERS = ['模型标识', '性能评分', '首 Token', '有效 TTFT', '缓存率', '平均延迟', '评级'];
const PERF_HIGHLIGHT = new Set(['性能评分', '首 Token', '有效 TTFT']);

function gradeText(r: PurityReport | undefined): string {
  if (!r) return '-';
  if (r.level === 'FAILED') return '测试失败';
  return r.perf ? PERF_GRADE_LABELS[r.perf.grade] : '-';
}
function geoText(geo?: ClientGeo): string {
  if (!geo) return '-';
  return `${geo.ip}${geo.city ? ` ${geo.city}` : ''}${geo.country ? ` · ${geo.country}` : ''}`;
}

export function perfRow(e: ExportModelEntry, geo?: ClientGeo): string[] {
  const r = e.report;
  const tm = r?.tokenMetrics;
  return [
    e.model,
    STATUS_TEXT[e.status] ?? e.status,
    r ? String(r.overallScore) : '-',
    gradeText(r),
    ms(firstTokenOf(r)),
    ms(effectiveTtftOf(r)),
    tm ? String(tm.totalTokens) : '-',
    tm ? `${tm.cacheRate}%` : '-',
    r ? ms(r.latencyAvgMs) : '-',
    geoText(geo),
    r?.summary ?? '-',
  ];
}

export function perfBriefRow(e: ExportModelEntry): string[] {
  const r = e.report;
  return [
    e.model,
    r ? String(r.overallScore) : '-',
    ms(firstTokenOf(r)),
    ms(effectiveTtftOf(r)),
    r ? `${r.tokenMetrics.cacheRate}%` : '-',
    r ? ms(r.latencyAvgMs) : '-',
    r ? gradeText(r) : STATUS_TEXT[e.status] ?? e.status,
  ];
}

/** 导出是不是性能测试：看导出时的测试目标，旧导出没有 mode 时看报告本身 */
export function isPerfExport(data: ExportData): boolean {
  if (data.target.mode) return data.target.mode === 'perf';
  const reps = data.models.map((e) => e.report).filter(Boolean) as PurityReport[];
  return reps.length > 0 && reps.every((r) => r.mode === 'perf');
}

function perfClass(r: PurityReport | undefined): string {
  if (!r || r.level === 'FAILED' || !r.perf) return 'bad';
  return r.perf.score >= 70 ? 'ok' : r.perf.score >= 50 ? 'warn' : 'bad';
}

function csvCell(v: string): string {
  // 防 CSV 公式注入：以 = + - @ 开头的文本前加单引号
  const risky = /^[=+@\t\r]/.test(v) || (v.startsWith('-') && v !== '-' && Number.isNaN(Number(v)));
  const s = risky ? `'${v}` : v;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** 生成 CSV，带 UTF-8 BOM，Excel 打开中文不乱码 */
export function buildCsv(data: ExportData): string {
  const overview = isPerfExport(data)
    ? [PERF_HEADERS, ...data.models.map((e) => perfRow(e, data.clientGeo))]
    : [OVERVIEW_HEADERS, ...data.models.map(overviewRow)];
  // 第二张表：每个模型每个指标一行，写明判定与原因
  const notes: string[][] = [['模型标识', '指标', '结果', '判定', '原因 / 实测情况']];
  for (const e of data.models) {
    if (!e.report) continue;
    const list = explainIndicators(e.report);
    for (const n of list) notes.push([e.model, n.label, n.value, NOTE_STATUS_TEXT[n.status], n.reason]);
    const content = e.report.injectionCheck?.injectedContent;
    if (content) {
      const inj = list.find((n) => n.label === '提示词注入');
      notes.push([e.model, '注入内容原文', '-', inj ? NOTE_STATUS_TEXT[inj.status] : '-', `模型复述，可能不完整：${content}`]);
    } else if (e.report.injectionCheck?.contentFailure && e.report.injectionCheck.status !== 'clean') {
      notes.push([e.model, '注入内容原文', '-', '未拿到', e.report.injectionCheck.contentFailure]);
    }
  }
  const lines = [...overview, [], ['指标说明'], ...notes].map((row) => row.map(csvCell).join(','));
  return '﻿' + lines.join('\r\n');
}

export async function signExport(data: ExportData): Promise<SignedExport> {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const sha256 = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
  const d = new Date(data.generatedAt);
  const pad = (x: number) => String(x).padStart(2, '0');
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  return { data, sha256, reportId: `CPG-${stamp}-${sha256.slice(0, 8).toUpperCase()}` };
}

export function downloadFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** SVG 以 <img src="data:..."> 嵌入：浏览器不会执行其中的脚本 */
function svgImg(svg: string): string {
  return `<img class="svg" alt="鹈鹕 SVG 渲染结果" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}">`;
}

function levelClass(level: PurityReport['level']): string {
  if (GENUINE_LEVELS.has(level)) return 'ok';
  if (level === 'SUSPECTED_DILUTED' || level === 'SOURCE_UNCONFIRMED') return 'warn';
  return 'bad';
}

const REPORT_CSS = `
*{box-sizing:border-box}body{margin:0;background:#eef1f5;color:#1f2733;font:13px/1.6 -apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
.page{max-width:1120px;margin:24px auto;background:#fff;padding:40px 48px;box-shadow:0 2px 12px rgba(0,0,0,.08)}
.head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #1f3a5f;padding-bottom:16px}
.head h1{margin:0;font-size:24px;color:#1f3a5f;letter-spacing:1px}.head .sub{color:#5b6675;font-size:12px;margin-top:4px}
.rid{text-align:right;font-size:12px;color:#5b6675}.rid b{display:block;font:600 14px Consolas,monospace;color:#1f2733}
h2{font-size:16px;color:#1f3a5f;border-left:4px solid #1f3a5f;padding-left:8px;margin:28px 0 10px}
h3{font-size:14px;margin:18px 0 8px}
table{width:100%;border-collapse:collapse;font-size:12px;margin:6px 0}
th,td{border:1px solid #d5dbe3;padding:6px 8px;text-align:left;vertical-align:top;word-break:break-word}
th{background:#f2f5f9;color:#33404f;font-weight:600;white-space:nowrap}
table.kv th{width:160px}
table.ov{font-size:11px}table.ov th,table.ov td{padding:4px 5px}
table.ov th{white-space:normal;word-break:keep-all;overflow-wrap:normal}
table.ov td{white-space:nowrap}table.ov td.wrap,table.ov tr.sum td{white-space:normal}
table.ov tbody{break-inside:avoid}table.ov tr.sum td{background:#fafbfc;color:#33404f}
.mono{font-family:Consolas,monospace}
th.hl{background:#fdecec;color:#b4232a}td.hl{color:#b4232a;font-weight:700}
.ok{color:#0a7a3f;font-weight:600}.warn{color:#a86500;font-weight:600}.bad{color:#b4232a;font-weight:600}
.tag{display:inline-block;padding:1px 8px;border-radius:10px;border:1px solid currentColor;font-size:11px}
.cards{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:10px 0}
.card{border:1px solid #d5dbe3;border-radius:6px;padding:10px;text-align:center}.card b{display:block;font-size:20px;color:#1f3a5f}.card span{font-size:11px;color:#5b6675}
.model{border:1px solid #d5dbe3;border-radius:6px;padding:14px 18px;margin:14px 0;page-break-inside:avoid}
.model .title{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #e3e8ee;padding-bottom:6px}
.note{background:#f7f9fb;border:1px solid #e3e8ee;border-radius:6px;padding:10px 14px;color:#33404f;font-size:12px}
.pre{white-space:pre-line}
ul{margin:4px 0;padding-left:20px}
img.svg{max-width:260px;max-height:200px;border:1px solid #d5dbe3;background:#fff}
.sign{display:flex;justify-content:space-between;margin-top:30px;gap:20px}.sign div{flex:1;border-top:1px solid #8a94a3;padding-top:6px;color:#5b6675;font-size:12px}
.foot{margin-top:24px;font-size:11px;color:#7a8594;border-top:1px solid #e3e8ee;padding-top:10px}
.hash{font:11px Consolas,monospace;word-break:break-all}
.noprint{position:fixed;right:20px;top:20px}.noprint button{padding:8px 16px;background:#1f3a5f;color:#fff;border:0;border-radius:6px;cursor:pointer;font-size:13px}
@media print{body{background:#fff}.page{box-shadow:none;margin:0;max-width:none;padding:0}.noprint{display:none}@page{size:A4 landscape;margin:12mm}}
`;
function list(items: string[]): string {
  return items.length ? `<ul>${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '<span style="color:#7a8594">无</span>';
}

function modelSection(e: ExportModelEntry, idx: number): string {
  const r = e.report;
  if (!r) {
    return `<div class="model"><div class="title"><b class="mono">${idx}. ${esc(e.model)}</b><span class="tag bad">${esc(STATUS_TEXT[e.status] ?? e.status)}</span></div><p>该模型未产生有效测试结果。</p></div>`;
  }
  const tm = r.tokenMetrics;
  const sv = r.sourceVerdict;
  const qc = r.quickCheck;
  const pelican = findTest(r, 'test-benchmark-pelican');

  const metrics = `<table class="kv"><tbody>
${
    r.mode === 'perf'
      ? `<tr><th>性能评分</th><td><b>${r.overallScore}</b> / 100（首 Token ${r.perf?.firstTokenScore ?? 0} 分 × 50% + 有效 TTFT ${r.perf?.effectiveScore ?? 0} 分 × 50%）</td><th>评级</th><td class="${perfClass(r)}">${esc(gradeText(r))}</td></tr>`
      : `<tr><th>综合纯度得分</th><td>${r.scoreSkipped ? '未评分（来源不符，未测纯净度）' : `<b>${r.overallScore}</b> / 100`}</td><th>测试结论</th><td class="${levelClass(r.level)}">${esc(LEVEL_LABELS[r.level])}</td></tr>`
  }
<tr><th>Token 消耗</th><td>${tm ? `${tm.totalTokens}（普通输入 ${tm.inputTokens} / 缓存创建 ${tm.cacheCreationTokens} / 缓存命中 ${tm.cacheReadTokens} / 输出 ${tm.outputTokens}）` : '-'}</td><th>缓存率</th><td>${tm ? `${tm.cacheRate}%` : '-'}</td></tr>
<tr><th>平均端到端延迟</th><td>${ms(r.latencyAvgMs)}</td><th>提示词注入</th><td>${r.injectionCheck ? `${esc(INJECTION_TEXT[r.injectionCheck.status])}${r.injectionCheck.inputTokens != null ? `（极简请求 input ${r.injectionCheck.inputTokens} tok）` : ''}` : '-'}</td></tr>
${
    r.perf
      ? `<tr><th>首 Token（中位数）</th><td>${ms(r.perf.firstTokenMs)}（样本 ${esc(r.perf.firstTokenSamples.map((x) => `${x}ms`).join(' / ') || '无')}）</td><th>有效 TTFT（中位数）</th><td>${ms(r.perf.effectiveTtftMs)}（样本 ${esc(r.perf.effectiveSamples.map((x) => `${x}ms`).join(' / ') || '无')}）</td></tr>`
      : ''
  }<tr${r.perf ? ' style="display:none"' : ''}><th>首 Token 时间</th><td>${r.ttft ? `均值 ${ms(r.ttft.firstTokenAvgMs)}，最快 ${ms(r.ttft.firstTokenMinMs)}，最慢 ${ms(r.ttft.firstTokenMaxMs)}（${r.ttft.samples} 次）` : '-'}</td><th>有效 TTFT 均值</th><td>${r.ttft ? `${ms(r.ttft.effectiveAvgMs)}（${r.ttft.effectiveSamples} 次）` : '-'}</td></tr>
<tr><th>模型代际</th><td>${esc(r.detectedGeneration ?? '-')}</td><th>Bedrock 置信度</th><td>${r.bedrockProbability}%</td></tr>
<tr><th>测试时间</th><td colspan="3">${esc(r.testedAt)}</td></tr>
</tbody></table>`;

  const verdict = r.mode === 'perf'
    ? ''
    : sv
    ? `<h3>来源验真：是否为「${esc(r.claimedSource ? CLAIMED_SOURCE_LABELS[r.claimedSource] : '-')}」 <span class="${sv.verdict === 'match' ? 'ok' : sv.verdict === 'mismatch' ? 'bad' : 'warn'}">${esc(VERDICT_TEXT[sv.verdict])}</span>（置信度：${esc(CONFIDENCE_TEXT[sv.confidence])}）</h3>
<p>${esc(sv.reason)}</p>
<table><thead><tr><th>支持的证据（${sv.supporting.length}）</th><th>矛盾的证据（${sv.contradicting.length}）</th></tr></thead>
<tbody><tr><td>${list(sv.supporting)}</td><td>${list(sv.contradicting)}</td></tr></tbody></table>
${sv.limitation ? `<p class="warn" style="font-weight:400">局限：${esc(sv.limitation)}</p>` : ''}`
    : '<h3>来源验真</h3><p>本次测试未指定声称来源，未做来源验真。</p>';

  const quick = qc
    ? `<h3>快速判断：<span class="${qc.status === 'pass' ? 'ok' : qc.status === 'fail' ? 'bad' : 'warn'}">${qc.status === 'pass' ? '通过' : qc.status === 'fail' ? '未通过' : '未能证实'}</span>${qc.deepSkipped ? '（已跳过深度检查）' : ''}</h3>
<p>${esc(qc.reason)}</p>
<table><thead><tr><th>指标</th><th>结果</th><th>说明</th></tr></thead><tbody>${qc.indicators
        .map((i) => `<tr><td>${esc(i.label)}</td><td class="${i.status === 'pass' ? 'ok' : i.status === 'fail' ? 'bad' : 'warn'}">${i.status === 'pass' ? '通过' : i.status === 'fail' ? '未通过' : '未知'}</td><td>${esc(i.detail)}</td></tr>`)
        .join('')}</tbody></table>`
    : '';

  const notes = `<h3>指标说明</h3>
<table><thead><tr><th>指标</th><th>结果</th><th>判定</th><th>原因 / 实测情况</th></tr></thead><tbody>${explainIndicators(r)
    .map((n) => `<tr><td>${esc(n.label)}</td><td>${esc(n.value)}</td><td class="${n.status === 'info' ? '' : n.status}">${NOTE_STATUS_TEXT[n.status]}</td><td>${esc(n.reason)}</td></tr>`)
    .join('')}</tbody></table>`;

  const ic = r.injectionCheck;
  const injected = ic?.injectedContent
    ? `<h3>中转注入的系统提示词（模型复述，可能不完整或被改写）</h3><div class="note mono pre">${esc(ic.injectedContent)}</div>`
    : ic?.contentFailure && ic.status !== 'clean'
    ? `<h3>中转注入的系统提示词</h3><div class="note">没有拿到注入内容：${esc(ic.contentFailure)}</div>`
    : '';

  const tests = `<h3>细项测试（${r.results.length} 项）</h3>
<table><thead><tr><th>#</th><th>测试项</th><th>类别</th><th>结果</th><th>得分</th><th>耗时</th><th>判定说明</th><th>实测数据</th></tr></thead><tbody>${r.results
    .map(
      (t, i) =>
        `<tr><td>${i + 1}</td><td>${esc(t.name)}</td><td>${esc(t.category)}</td><td class="${t.status === 'success' ? 'ok' : t.status === 'warning' ? 'warn' : 'bad'}">${esc(STATUS_TEXT[t.status] ?? t.status)}${t.modelMismatch ? '（模型不符）' : ''}</td><td>${t.score}</td><td>${ms(t.elapsedMs)}</td><td>${esc(t.verdict)}</td><td>${esc(clip(t.details, 400))}</td></tr>`
    )
    .join('')}</tbody></table>`;

  return `<div class="model">
<div class="title"><b class="mono">${idx}. ${esc(e.model)}</b>${
    r.mode === 'perf'
      ? `<span class="tag ${perfClass(r)}">性能 · ${esc(gradeText(r))} · ${r.overallScore} 分</span>`
      : `<span class="tag ${levelClass(r.level)}">${esc(LEVEL_LABELS[r.level])} · ${r.scoreSkipped ? '未评分' : `${r.overallScore} 分`}</span>`
  }</div>
<p><b>${esc(r.summary)}</b></p>
${metrics}
${notes}
${injected}
${verdict}
${quick}
<h3>${r.mode === 'perf' ? '测试结论' : '鉴定结论'}</h3><div class="note pre">${esc(r.detailedConclusion)}</div>
<p><b>使用建议：</b>${esc(r.recommendation)}</p>
${tests}
${pelican?.extractedSvg ? `<h3>鹈鹕 SVG 渲染（得分 ${pelican.score}）</h3>${svgImg(pelican.extractedSvg)}` : ''}
</div>`;
}
const METHOD_ITEMS: [string, string][] = [
  ['协议一致性', 'Anthropic Messages / OpenAI 兼容接口的请求与响应结构、错误码是否与官方一致'],
  ['来源指纹', '响应头、消息 ID 前缀、限流头、系统提示词身份、官方专属服务端工具，用于区分 Claude 官方 API / AWS Bedrock / ccmax 订阅'],
  ['Thinking 与 Signature', '原生思考链是否返回；篡改 thinking signature 后是否被后端以 400 拦截（伪造通道无法校验签名）'],
  ['Prompt Cache', '两次相同长前缀请求的 cache_creation / cache_read Token 是否符合官方缓存行为'],
  ['能力陷阱题', 'strawberry 字母计数、浮点比较、Alice 推理、知识截止日期，检测降智或替换为其他模型'],
  ['Tool Use / Prefill / Vision', '原生工具调用、assistant 预填充、图片识别、参数边界的行为'],
  ['Canary 注入审计', '极简请求的 input_tokens 与内容回显，检测中转私自注入的系统提示词'],
  ['鹈鹕 SVG 基准', '生成"骑自行车的鹈鹕"SVG，按结构完整度评分'],
  ['时延', '端到端平均延迟、首 Token 时间（含 thinking）、有效 TTFT（首个可见输出）'],
];

const GEMINI_METHOD_ITEMS: [string, string][] = [
  ['协议一致性', 'Gemini 原生 generateContent 的请求与响应结构、回显的 modelVersion 是否与请求一致；不支持原生协议时退回 OpenAI 兼容接口'],
  ['来源指纹', 'Vertex 专属字段（createTime、trafficType、带分数的 safetyRatings）、错误体里的 Google 服务名、Code Assist 外层包装，用于区分 Vertex AI / AI Studio / 个人订阅号池'],
  ['来源行为探针', 'labels 字段（Vertex 接受、AI Studio 拒绝）、gs:// 文件读取（Vertex 专属）、Files API（AI Studio 专属）、系统提示词身份（Antigravity / Gemini CLI）'],
  ['思考配置规则', '2.5 Pro 不能关闭思考、2.5 Flash 可以关闭、3.x 支持 thinkingLevel，检测模型是否被替换'],
  ['结构化输出 / 函数调用', 'responseSchema 严格 JSON 与强制 functionCall，检测格式转换层是否丢失原生能力'],
  ['注入审计', '同一请求的 promptTokenCount 与 countTokens 对照，多出的 token 与复述内容即中转注入的系统指令'],
  ['能力基准', 'strawberry 字母计数与鹈鹕 SVG，检测降级的小模型'],
  ['时延', '端到端平均延迟、首 Token 时间（含思考）、有效 TTFT（首个可见输出）'],
];

const GPT_METHOD_ITEMS: [string, string][] = [
  ['协议一致性', 'OpenAI 兼容接口的请求与响应结构，回显的 model 与请求是否一致（忽略日期快照后缀）'],
  ['来源指纹', 'Azure 内容过滤结果（chat 的 choices[].content_filter_results / prompt_filter_results，Responses API 的 content_filters）与 apim-request-id、x-ms-region 响应头；OpenAI 官方的 openai-organization / openai-project 响应头；Codex 号池的 x-codex-* 响应头。service_tier 两边都有，不作为证据'],
  ['来源行为探针', '/v1/responses 的 store: true 探针（官方与 Azure 接受并回显，Codex 号池拒绝或被中转改写为 false）、系统提示词身份（Codex / ChatGPT / 其他产品）'],
  ['注入审计', '只有一句话的握手请求的 prompt_tokens（无注入时约 10~25），以及身份探针与内容复述，检测中转私自注入的系统提示词'],
  ['能力基准', 'strawberry 字母计数与简单数学计算，检测降级的小模型'],
  ['时延', '端到端平均延迟'],
];

const PERF_METHOD_ITEMS: [string, string][] = [
  ['首 Token / 有效 TTFT（计分）', `同一个短问题流式请求 3 次取中位数。首 Token 算到第一个内容增量（含思考），有效 TTFT 算到第一个可见文字。越低分越高，各占 50%。首 Token 锚点 ${anchorText(FIRST_TOKEN_ANCHORS)}；有效 TTFT 锚点 ${anchorText(EFFECTIVE_TTFT_ANCHORS)}，锚点之间按直线插值`],
  ['缓存率', '同一段长前缀连续请求两次，第二次请求命中缓存的 token 占比（Claude 用 cache_control，GPT / Gemini 看自动缓存）'],
  ['Token 消耗 / 平均延迟 / 测试地 IP', '只记录，不计分。提示词注入、鹈鹕、Thinking、Signature 等探针只在验真模式运行'],
];

/** 导出里只要有一个 Gemini 报告就用 Gemini 的标题与方法说明；只要有一个 GPT 报告就用 GPT 的方法说明；全是 Claude 时保持原样 */
function exportFamily(data: ExportData): 'claude' | 'gemini' | 'gpt' | 'mixed' {
  const fams = new Set(data.models.map((e) => e.report?.family ?? (e.report ? 'claude' : null)).filter(Boolean));
  if (fams.size > 1) return 'mixed';
  return fams.has('gemini') ? 'gemini' : fams.has('gpt') ? 'gpt' : 'claude';
}
function reportTitle(data: ExportData): string {
  const f = exportFamily(data);
  if (isPerfExport(data)) {
    return `${f === 'gemini' ? 'Gemini' : f === 'gpt' ? 'GPT' : f === 'mixed' ? 'Claude / Gemini / GPT' : 'Claude'} API 性能测试报告`;
  }
  return f === 'gemini' ? 'Gemini API 纯净度与来源验真检测报告' : f === 'gpt' ? 'GPT API 纯净度与来源验真检测报告' : f === 'mixed' ? 'Claude / Gemini / GPT API 纯净度与来源验真检测报告' : 'Claude API 纯净度与来源验真检测报告';
}
function methodItems(data: ExportData): [string, string][] {
  if (isPerfExport(data)) return PERF_METHOD_ITEMS;
  const f = exportFamily(data);
  if (f === 'gemini') return GEMINI_METHOD_ITEMS;
  if (f === 'gpt') return GPT_METHOD_ITEMS;
  if (f === 'mixed') {
    const items: [string, string][] = [...METHOD_ITEMS];
    if (hasGemini(data)) {
      items.push(...GEMINI_METHOD_ITEMS.map(([a, b]) => [`Gemini · ${a}`, b] as [string, string]));
    }
    if (hasGpt(data)) {
      items.push(...GPT_METHOD_ITEMS.map(([a, b]) => [`GPT · ${a}`, b] as [string, string]));
    }
    return items;
  }
  return METHOD_ITEMS;
}

function hasGemini(data: ExportData): boolean {
  return data.models.some((e) => e.report?.family === 'gemini');
}

function hasGpt(data: ExportData): boolean {
  return data.models.some((e) => e.report?.family === 'gpt');
}

/** 报告的「一、检测对象」与「二、检测结论摘要」，完整版与简短版共用 */
function targetAndSummaryHtml(data: ExportData): string {
  const s = data.summary;
  const perf = isPerfExport(data);
  const overall =
    s.testedCount === 0
      ? '本次没有产生有效测试结果。'
      : s.genuineCount === s.testedCount
      ? `已测模型全部判定为正品 ${exportFamily(data) === 'gemini' ? 'Gemini' : exportFamily(data) === 'gpt' ? 'GPT' : exportFamily(data) === 'mixed' ? 'Claude / Gemini / GPT' : 'Claude'} 通道。`
      : s.genuineCount > 0
      ? '该节点存在正品与异常通道混用的情况，建议只使用下表判定为正品的模型。'
      : '已测模型均未通过正品判定，不建议使用该节点。';

  const geo = data.clientGeo;
  const geoCell = geo
    ? `${esc(geo.ip)}${geo.city ? `&nbsp;<span style="color:#94a3b8">${esc(geo.city)}${geo.region && geo.region !== geo.city ? ' · ' + esc(geo.region) : ''}${geo.country ? ' · ' + esc(geo.country) : ''}</span>` : ''}${geo.org ? `<br><span style="font-size:11px;color:#64748b">${esc(geo.org)}</span>` : ''}`
    : '<span style="color:#64748b">获取中…</span>';

  return `<h2>一、检测对象</h2>
<table class="kv"><tbody>
<tr><th>中转节点 Base URL</th><td class="mono">${esc(data.target.baseUrl || '-')}</td></tr>
<tr><th>API Key（脱敏）</th><td class="mono">${esc(data.target.apiKeyMasked || '-')}</td></tr>
<tr><th>${perf ? '测试类型' : '声称来源（待验证）'}</th><td>${esc(data.target.claimedSource ?? '未指定')}${perf ? '（不验证来源与模型真伪）' : ''}</td></tr>
<tr><th>测试地 IP / 城市</th><td class="mono">${geoCell}</td></tr>
<tr><th>受检模型数</th><td>${data.models.length} 个（产生有效结果 ${s.testedCount} 个）</td></tr>
</tbody></table>

<h2>二、检测结论摘要</h2>
${perf ? perfCardsHtml(data) : `<div class="cards">
<div class="card"><b class="ok">${s.genuineCount}</b><span>正品通道</span></div>
<div class="card"><b class="warn">${s.dilutedCount}</b><span>疑似降智 / 掺水</span></div>
<div class="card"><b class="bad">${s.abnormalCount}</b><span>伪造 / 来源不符 / 失败</span></div>
<div class="card"><b>${s.avgScore ?? '-'}</b><span>平均纯度得分</span></div>
</div>
<p class="note">${esc(overall)} 本批次共消耗 ${s.totalTokens.toLocaleString()} Token，平均缓存率 ${s.avgCacheRate ?? '-'}%。</p>`}`;
}

function perfCardsHtml(data: ExportData): string {
  const reps = data.models.map((e) => e.report).filter((r): r is PurityReport => !!r);
  const ok = reps.filter((r) => r.level !== 'FAILED' && r.perf);
  const fast = ok.filter((r) => r.perf!.score >= 70).length;
  const slow = ok.filter((r) => r.perf!.score < 70).length;
  const failed = reps.length - ok.length;
  const avg = ok.length ? Math.round(ok.reduce((a, r) => a + r.overallScore, 0) / ok.length) : null;
  const best = [...ok].sort((a, b) => b.overallScore - a.overallScore)[0];
  return `<div class="cards">
<div class="card"><b class="ok">${fast}</b><span>极快 / 快（≥70 分）</span></div>
<div class="card"><b class="warn">${slow}</b><span>一般 / 慢（&lt;70 分）</span></div>
<div class="card"><b class="bad">${failed}</b><span>测试失败</span></div>
<div class="card"><b>${avg ?? '-'}</b><span>平均性能评分</span></div>
</div>
<p class="note">${best ? `响应最快的模型为 ${esc(best.testedModel)}（${best.overallScore} 分，首 Token ${ms(best.perf!.firstTokenMs)}，有效 TTFT ${ms(best.perf!.effectiveTtftMs)}）。` : '没有测到有效的首 Token。'} 本批次共消耗 ${data.summary.totalTokens.toLocaleString()} Token，平均缓存率 ${data.summary.avgCacheRate ?? '-'}%。本测试不验证来源与模型真伪。</p>`;
}

function reportHead(title: string, reportId: string, generatedAt: string): string {
  return `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} ${esc(reportId)}</title><style>${REPORT_CSS}</style></head>
<body><div class="noprint"><button onclick="window.print()">打印 / 另存为 PDF</button></div>
<div class="page">
<div class="head"><div><h1>${esc(title)}</h1><div class="sub">${esc(TOOL_NAME)} · 自动化黑盒检测</div></div>
<div class="rid">报告编号<b>${esc(reportId)}</b>出具时间：${esc(new Date(generatedAt).toLocaleString())}</div></div>`;
}

/** 生成可独立打开、可打印为 PDF 的正式测试报告 */
export function buildHtmlReport(signed: SignedExport): string {
  const { data, sha256, reportId } = signed;
  // 内嵌原始数据，供第三方用 SHA-256 复核报告未被修改；转义 < 防止提前闭合 script 标签
  const embedded = JSON.stringify(data).replace(/</g, '\\u003c');

  return `${reportHead(reportTitle(data), reportId, data.generatedAt)}

${targetAndSummaryHtml(data)}

<h2>三、模型检测总表</h2>
${isPerfExport(data) ? perfOverviewHtml(data) : `<table class="ov"><thead><tr>${OVERVIEW_HEADERS.slice(0, -1).map(thCell).join('')}</tr></thead>
${data.models
    .map((e) => {
      // 结论摘要是长文本，单独占一行横跨整张表，避免被挤成一两个字宽
      const cells = overviewRow(e);
      const summary = cells.pop() ?? '-';
      // 只有模型标识和测试结论允许换行，数值列保持一行
      const main = cells
        .map((c, i) => `<td${i === 0 ? ' class="mono wrap"' : i === 3 ? ` class="wrap ${e.report ? levelClass(e.report.level) : ''}"` : HIGHLIGHT_HEADERS.has(OVERVIEW_HEADERS[i]) ? ' class="hl"' : ''}>${esc(c)}</td>`)
        .join('');
      return `<tbody><tr>${main}</tr><tr class="sum"><td colspan="${cells.length}"><b>结论摘要：</b>${esc(summary)}</td></tr></tbody>`;
    })
    .join('')}</table>`}

<h2>四、检测方法</h2>
<table><thead><tr><th>检测维度</th><th>方法说明</th></tr></thead><tbody>${methodItems(data).map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</tbody></table>
<p class="note">${isPerfExport(data) ? '评分规则：性能评分 = 首 Token 得分 × 50% + 有效 TTFT 得分 × 50%，两项都是越低分越高；其余指标只记录，不计分。本测试不验证来源与模型真伪。' : `评分规则：各细项 0–100 分，综合纯度得分为加权结果；来源探针（category = source）只用于来源验真，不计入纯度得分。来源验真置信度"高"表示有后端专属的消息 ID 或响应头作证，"中"表示由行为差异推断，"低"表示证据不足。`}</p>

<h2>五、各模型检测明细</h2>
${data.models.map((e, i) => modelSection(e, i + 1)).join('\n')}

<h2>六、声明与局限</h2>
<div class="note"><ul>
<li>本报告由检测工具在出具时间对上述节点自动执行黑盒探测后生成，只反映检测时刻的通道表现；中转站可随时切换上游，结论不代表其他时间段。</li>
<li>来源判断基于响应头、消息 ID、协议行为等可观测指纹。中转若完整伪造这些特征，黑盒检测无法发现，置信度为"中""低"的结论应结合其他证据使用。</li>
<li>本报告为工具自动生成的技术检测记录，不是 Anthropic、Google、AWS 或任何第三方机构出具的认证文件。</li>
<li>报告中的 API Key 已脱敏，完整 Key 不会写入任何导出文件。</li>
</ul></div>

<div class="sign"><div>检测执行：${esc(TOOL_NAME)}</div><div>复核人：</div><div>日期：</div></div>

<div class="foot">
<div><b>完整性校验</b>：下方 SHA-256 为本报告内嵌原始数据（页面源码中 id="report-data" 的 JSON）的摘要。复核方法：在浏览器控制台执行 JSON.stringify(JSON.parse(document.getElementById('report-data').textContent))，对结果计算 SHA-256，与此值一致即说明检测数据未被修改。同批导出的 JSON 文件中 data 字段按同样方法计算，也应得到此值。</div>
<div class="hash">SHA-256: ${esc(sha256)}</div>
<div>数据格式：${esc(data.schema)}</div>
</div>
</div>
<script type="application/json" id="report-data">${embedded}</script>
</body></html>`;
}

function perfOverviewHtml(data: ExportData): string {
  const head = PERF_HEADERS.slice(0, -1);
  return `<table class="ov"><thead><tr>${head.map((h) => `<th${PERF_HIGHLIGHT.has(h) ? ' class="hl"' : ''}>${esc(h)}</th>`).join('')}</tr></thead>
${data.models
    .map((e) => {
      const cells = perfRow(e, data.clientGeo);
      const summary = cells.pop() ?? '-';
      const main = cells
        .map((c, i) => `<td${i === 0 ? ' class="mono wrap"' : i === 3 ? ` class="${perfClass(e.report)}"` : PERF_HIGHLIGHT.has(head[i]) ? ' class="hl"' : ''}>${esc(c)}</td>`)
        .join('');
      return `<tbody><tr>${main}</tr><tr class="sum"><td colspan="${cells.length}"><b>结论摘要：</b>${esc(summary)}</td></tr></tbody>`;
    })
    .join('')}</table>`;
}

/** 简短版测试报告：只有检测对象、检测结论摘要和精简的模型检测总表 */
export function buildBriefHtmlReport(signed: SignedExport): string {
  const { data, sha256, reportId } = signed;
  if (isPerfExport(data)) {
    const last = PERF_BRIEF_HEADERS.length - 1;
    const rows = data.models
      .map((e) => `<tr>${perfBriefRow(e)
        .map((c, i) => {
          const cls = i === 0 ? 'mono' : i === last ? perfClass(e.report) : PERF_HIGHLIGHT.has(PERF_BRIEF_HEADERS[i]) ? 'hl' : '';
          return `<td${cls ? ` class="${cls}"` : ''}>${esc(c)}</td>`;
        })
        .join('')}</tr>`)
      .join('');
    return `${reportHead(`${reportTitle(data)}（简短版）`, reportId, data.generatedAt)}

${targetAndSummaryHtml(data)}

<h2>三、模型性能总表</h2>
<table><thead><tr>${PERF_BRIEF_HEADERS.map((h) => `<th${PERF_HIGHLIGHT.has(h) ? ' class="hl"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>
<div class="foot"><div class="hash">SHA-256: ${esc(sha256)}</div></div>
</div>
</body></html>`;
  }
  const last = BRIEF_HEADERS.length - 1;
  const rows = data.models
    .map((e) => {
      const cells = briefRow(e).map((c, i) => {
        const cls = i === 0 ? 'mono' : i === last ? (e.report ? levelClass(e.report.level) : 'bad') : HIGHLIGHT_HEADERS.has(BRIEF_HEADERS[i]) ? 'hl' : '';
        return `<td${cls ? ` class="${cls}"` : ''}>${esc(c)}</td>`;
      });
      return `<tr>${cells.join('')}</tr>`;
    })
    .join('');

  return `${reportHead(`${reportTitle(data)}（简短版）`, reportId, data.generatedAt)}

${targetAndSummaryHtml(data)}

<h2>三、模型检测总表</h2>
<table><thead><tr>${BRIEF_HEADERS.map(thCell).join('')}</tr></thead><tbody>${rows}</tbody></table>
<div class="foot"><div class="hash">SHA-256: ${esc(sha256)}</div></div>
</div>
</body></html>`;
}
