import { resolveModelProfile, generationOf, KNOWN_MODEL_IDS, ModelProfile, ModelGeneration } from './modelProfiles';

export interface TokenMetrics {
  inputTokens: number;
  outputTokens: number;
  cacheCreationTokens: number;
  cacheReadTokens: number;
  totalTokens: number;
  cacheRate: number; // 0 - 100 缓存占比 (%)
}

export interface TestCaseResult {
  id: string;
  name: string;
  category: 'protocol' | 'thinking' | 'cache' | 'benchmark' | 'speed' | 'source';
  status: 'pending' | 'running' | 'success' | 'warning' | 'fail';
  title: string;
  description: string;
  details?: string;
  rawResponse?: any;
  extractedSvg?: string;
  elapsedMs?: number;
  score: number; // 0 - 100
  verdict: string;
  tokenMetrics?: TokenMetrics;
  modelMismatch?: boolean; // 响应行为与所请求模型的官方规则直接矛盾（模型被替换的证据）
  sourceSignal?: SourceSignal; // 来源探针得到的渠道信号（category 为 source 的探针不计入纯度得分）
  ttftMs?: number; // 流式请求：从发出到收到第一个内容增量（含 thinking）
  effectiveTtftMs?: number; // 流式请求：从发出到收到第一个非空白的可见输出（不含 thinking）
  notApplicable?: boolean; // 该模型不具备这项能力（如非推理模型的 Thinking），不计分，表格显示「不适用」
}

/** 提示词注入检测：中转是否在请求里私自加入了系统提示词 */
export interface InjectionCheck {
  /** clean = 无注入；claude-code = 只注入了 Claude Code 身份（订阅通道转发必需）；injected = 有注入；unknown = 证据不足 */
  status: 'clean' | 'claude-code' | 'injected' | 'unknown';
  /** 极简请求实测的 input_tokens，null 表示没有拿到 */
  inputTokens: number | null;
  /** 比无注入时的上限多出的 input_tokens，没有超出或没拿到时为 null */
  extraTokens?: number | null;
  /** 模型复述的被注入系统提示词原文（模型复述，可能不完整或被改写），没有注入或复述失败时为空 */
  injectedContent?: string;
  /** 有注入但没拿到原文时的原因 */
  contentFailure?: string;
  detail: string;
}

/** 流式探针的首 Token 时间统计 */
export interface TtftSummary {
  firstTokenAvgMs: number | null; // 首 Token 时间均值（任何内容增量，含 thinking）
  firstTokenMinMs: number | null;
  firstTokenMaxMs: number | null;
  effectiveAvgMs: number | null; // 有效 TTFT 均值（首个可见输出，不含 thinking）
  samples: number; // 测到首 Token 的请求数
  effectiveSamples: number; // 测到有效输出的请求数
}

/** 来源探针采集到的行为信号 */
export interface SourceSignal {
  /** 系统提示词里的身份：none = 没有系统提示词；claude-code = 注入了 Claude Code 身份；other = 注入了其他产品身份 */
  identity?: 'none' | 'claude-code' | 'other' | null;
  identityText?: string;
  /** 官方专属服务端工具：processed = 后端真正处理了；rejected = 后端拒绝；unclear = 无法判断 */
  serverTools?: 'processed' | 'rejected' | 'unclear' | null;
  /** 注入内容复述探针：模型逐字复述的系统提示词；空字符串表示模型报告没有系统提示词 */
  injectedPrompt?: string;
  /** 复述探针没拿到内容时的原因（拒绝复述、请求失败等），用于在报告里说明 */
  injectedPromptFailure?: string;
  /** Gemini 来源探针的信号 */
  gemini?: GeminiSignal;
  /** GPT 来源探针的信号 */
  gpt?: GptSignal;
}

/** GPT 来源探针采集到的信号 */
export interface GptSignal {
  /** 系统提示词身份：codex = Codex CLI 指令；chatgpt = ChatGPT 身份；other = 其他产品身份；none = 没有系统提示词 */
  identity?: 'none' | 'codex' | 'chatgpt' | 'other' | null;
  identityText?: string;
  /**
   * Responses API 的 store: true：accepted = 上游接受并回显 store=true；rewritten = 回显 store=false（中转改写）；
   * rejected = 以「store 必须为 false」拒绝（Codex 号池接口）；unsupported = 中转不提供该接口；unclear = 无法判断
   */
  store?: 'accepted' | 'rewritten' | 'rejected' | 'unsupported' | 'unclear';
  /**
   * 中转转换层探针：官方接口严格执行、协议转换层常常丢掉的规则。null = 没有结果
   * maxTokensIgnored：上限 16 却输出远超 16 个 token；lenientValidation：非法 role 返回 200；
   * unsolicitedUsage：流式没开 include_usage 却返回 usage
   */
  relay?: { maxTokensIgnored: boolean | null; lenientValidation: boolean | null; unsolicitedUsage: boolean | null };
}

/** Gemini 来源探针采集到的信号 */
export interface GeminiSignal {
  /** 请求带 Vertex 专属的 labels 字段：rejected = 被 Google 原生错误拒绝（AI Studio）；accepted = 被接受 */
  labels?: 'rejected' | 'accepted' | 'unclear';
  /** gs:// 公开样例文件：read = 读出了图片内容（Vertex）；rejected = 被拒绝 */
  gcs?: 'read' | 'rejected' | 'unclear';
  /** GET /v1beta/files：ok = 返回 Files API 结构（AI Studio 专属） */
  filesApi?: 'ok' | 'missing';
  /** 系统提示词身份：antigravity / gemini-cli = 号池客户端身份；other = 其他产品身份 */
  identity?: 'none' | 'antigravity' | 'gemini-cli' | 'other' | null;
  identityText?: string;
  /** 同一请求的 promptTokenCount 减去 countTokens 结果：大于 0 说明生成请求里多了中转加的内容 */
  promptExtraTokens?: number;
}

/** Claude 的三个声称来源 */
export type ClaudeClaimedSource = 'ccmax-personal' | 'anthropic-official' | 'aws-bedrock';
/** Gemini 的三个声称来源 */
export type GeminiClaimedSource = 'gemini-personal' | 'google-vertex' | 'google-aistudio';
/** GPT 的三个声称来源 */
export type GptClaimedSource = 'chatgpt-personal' | 'openai-official' | 'azure-openai';
/** 用户选择的「声称来源」，即本次要验证真伪的目标 */
export type ClaimedSource = ClaudeClaimedSource | GeminiClaimedSource | GptClaimedSource;
export type ModelFamily = 'claude' | 'gemini' | 'gpt';

/** 性能测试：不验证来源和模型真伪，只测速度、缓存、注入等指标 */
export type PerfTarget = 'claude-perf' | 'gemini-perf' | 'gpt-perf';
/** 测试目标：验真某个声称来源，或对某个模型家族做性能测试 */
export type TestTarget = ClaimedSource | PerfTarget;
/** verify = 来源与真伪验证；perf = 性能测试 */
export type RunMode = 'verify' | 'perf';

export const PERF_TARGET_LABELS: Record<PerfTarget, string> = {
  'claude-perf': 'Claude 性能测试',
  'gemini-perf': 'Gemini 性能测试',
  'gpt-perf': 'GPT 性能测试',
};

export function isPerfTarget(t: TestTarget | null | undefined): t is PerfTarget {
  return t === 'claude-perf' || t === 'gemini-perf' || t === 'gpt-perf';
}

/** 性能测试目标不是声称来源，返回 null，验真代码只看这个值 */
export function claimOf(t: TestTarget | null | undefined): ClaimedSource | null {
  return t && !isPerfTarget(t) ? t : null;
}

export function targetFamily(t: TestTarget | null | undefined): ModelFamily {
  if (t === 'gemini-perf') return 'gemini';
  if (t === 'gpt-perf') return 'gpt';
  if (t === 'claude-perf') return 'claude';
  return claimFamily(t);
}

export function targetLabel(t: TestTarget): string {
  return isPerfTarget(t) ? PERF_TARGET_LABELS[t] : CLAIMED_SOURCE_LABELS[t];
}

export const CLAIMED_SOURCE_LABELS: Record<ClaimedSource, string> = {
  'ccmax-personal': 'ccmax 个人订阅',
  'anthropic-official': 'Claude 官方 API',
  'aws-bedrock': 'AWS Bedrock',
  'gemini-personal': 'Gemini 个人订阅',
  'google-vertex': 'Vertex AI Gemini',
  'google-aistudio': 'Google AI Studio Gemini',
  'chatgpt-personal': 'ChatGPT 个人订阅',
  'openai-official': 'OpenAI 官方 API',
  'azure-openai': 'Azure OpenAI',
};

export function isGeminiClaim(c: ClaimedSource | null | undefined): c is GeminiClaimedSource {
  return c === 'gemini-personal' || c === 'google-vertex' || c === 'google-aistudio';
}

export function isGptClaim(c: ClaimedSource | null | undefined): c is GptClaimedSource {
  return c === 'chatgpt-personal' || c === 'openai-official' || c === 'azure-openai';
}

/** 非 Claude 来源返回 undefined，供 Claude 测试流程使用 */
export function asClaudeClaim(c: ClaimedSource | null | undefined): ClaudeClaimedSource | undefined {
  return c && !isGeminiClaim(c) && !isGptClaim(c) ? c : undefined;
}

export function claimFamily(c: ClaimedSource | null | undefined): ModelFamily {
  return isGeminiClaim(c) ? 'gemini' : isGptClaim(c) ? 'gpt' : 'claude';
}

/** 从响应头与消息 ID 中提取的后端来源指纹 */
export interface SourceFingerprint {
  /** Gemini 测试时：google-vertex / google-aistudio / gemini-code-assist（个人订阅号池走的 Code Assist 接口） */
  /** GPT 测试时：azure-openai / openai / codex-pool（Codex 号池 / 网页版逆向） */
  backend: 'anthropic' | 'aws-bedrock' | 'google-vertex' | 'google-aistudio' | 'gemini-code-assist' | 'azure-openai' | 'openai' | 'codex-pool' | 'mixed' | 'unknown';
  subscriptionSignal: boolean; // 出现 Claude 订阅 (OAuth) 特征
  apiKeySignal: boolean; // 出现官方 API Key 限流头特征
  identity: 'none' | 'claude-code' | 'other' | null; // 系统提示词身份探针结果（GPT 的细分身份在 GptFingerprint.gptIdentity）
  identityText: string;
  serverTools: 'processed' | 'rejected' | 'unclear' | null; // 官方专属服务端工具探针结果
  canaryInputTokens: number | null; // 极简请求的 input_tokens，用于判断是否有隐藏注入
  evidence: string[];
}

/** 快速判断里的单项指标 */
export interface QuickIndicator {
  label: string;
  status: 'pass' | 'fail' | 'unknown';
  detail: string;
}

/** 快速判断：只用 3 个请求得出的初步结论，决定是否继续做深度纯正度检查 */
export interface QuickCheck {
  status: 'pass' | 'fail' | 'inconclusive';
  reason: string;
  indicators: QuickIndicator[];
  /** true = 快速判断未通过，已跳过深度检查 */
  deepSkipped: boolean;
  /** 未通过的原因：unusable = Key 不可用；model-mismatch = 模型被替换；source-mismatch = 来源与声称不符 */
  failKind?: 'unusable' | 'model-mismatch' | 'source-mismatch';
}

/** 声称来源的验真结论 */
export interface SourceVerdict {
  verdict: 'match' | 'mismatch' | 'unconfirmed';
  /** high = 有后端专属的 ID 或响应头作证；medium = 由行为差异推断；low = 证据不足 */
  confidence: 'high' | 'medium' | 'low';
  reason: string;
  supporting: string[];
  contradicting: string[];
  limitation?: string;
}

/** 性能测试的评分明细：只按首 Token 与有效 TTFT 打分，越低越高 */
export interface PerfSummary {
  /** 测速探针首 Token 的中位数，没有测到为 null */
  firstTokenMs: number | null;
  /** 测速探针有效 TTFT 的中位数 */
  effectiveTtftMs: number | null;
  firstTokenSamples: number[];
  effectiveSamples: number[];
  firstTokenScore: number;
  effectiveScore: number;
  /** 0 - 100，两项各占 50% */
  score: number;
  grade: 'excellent' | 'good' | 'fair' | 'poor' | 'none';
  /** 没有打分或打分偏低的原因（如中转不支持流式） */
  note?: string;
}

export interface PurityReport {
  overallScore: number;
  /** 旧缓存没有这个字段，按 verify 处理 */
  mode?: RunMode;
  /** mode 为 perf 时的评分明细 */
  perf?: PerfSummary;
  /**
   * true = 因来源不符跳过了深度检查，纯净度没有测，overallScore 不代表模型质量。
   * 显示为「未评分」，不计入平均分、直方图和最优模型排序。
   */
  scoreSkipped?: boolean;
  level:
    | 'OFFICIAL_ANTHROPIC_API'
    | 'AWS_BEDROCK'
    | 'PERSONAL_SUBSCRIPTION'
    | 'SOURCE_MISMATCH'
    | 'SOURCE_UNCONFIRMED'
    | 'GENUINE_CLAUDE'
    | 'GEMINI_VERTEX'
    | 'GEMINI_AISTUDIO'
    | 'GEMINI_PERSONAL'
    | 'GENUINE_GEMINI'
    | 'AZURE_OPENAI'
    | 'OPENAI_OFFICIAL'
    | 'CHATGPT_PERSONAL'
    | 'GENUINE_GPT'
    | 'PERFORMANCE'
    | 'SUSPECTED_DILUTED'
    | 'FAKE_REVERSE'
    | 'FAILED';
  /** 被测模型家族；旧缓存没有这个字段，按 claude 处理 */
  family?: ModelFamily;
  claimedSource?: ClaimedSource;
  sourceFingerprint?: SourceFingerprint;
  sourceVerdict?: SourceVerdict;
  quickCheck?: QuickCheck;
  source: ClaimedSource | 'third-party' | 'unknown';
  summary: string;
  detailedConclusion: string;
  recommendation: string;
  bedrockProbability: number;
  testedAt: string;
  testedModel: string;
  latencyAvgMs: number;
  injectionCheck?: InjectionCheck;
  ttft?: TtftSummary;
  tokenMetrics: TokenMetrics;
  results: TestCaseResult[];
  detectedGeneration?: 'new_gen_adaptive' | 'old_gen_extended' | 'unknown';
}

export const TARGET_PRESET_MODELS: string[] = [
  'claude-fable-5',
  'claude-fable-5-1',
  'claude-fable-5-2',
  'claude-haiku-4-5',
  'claude-haiku-5-5',
  'claude-mythos-5',
  'claude-opus-4-5',
  'claude-opus-4-6',
  'claude-opus-4-7',
  'claude-opus-4-8',
  'claude-opus-5',
  'claude-opus-5-5',
  'claude-sonnet-4-5',
  'claude-sonnet-4-6',
  'claude-sonnet-5',
  'claude-sonnet-5-5',
];

/** GPT 来源的默认模型清单；中转支持的实际名称以「拉取模型」结果为准 */
export const GPT_PRESET_MODELS: string[] = [
  'gpt-5',
  'gpt-5-mini',
  'gpt-5.1',
  'gpt-4.1',
  'gpt-4.1-mini',
  'gpt-4.1-nano',
  'gpt-4o',
  'gpt-4o-mini',
  'gpt-4-turbo',
  'gpt-3.5-turbo',
];

/** Gemini 来源的默认模型清单；中转支持的实际名称以「拉取模型」结果为准 */
export const GEMINI_PRESET_MODELS: string[] = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.5-pro',
  'gemini-3-flash-preview',
  'gemini-3-pro-preview',
];

export function presetModelsFor(family: ModelFamily): string[] {
  return family === 'gemini' ? GEMINI_PRESET_MODELS : family === 'gpt' ? GPT_PRESET_MODELS : TARGET_PRESET_MODELS;
}

/**
 * 中转站信息接口
 */
export interface RelayStationInfo {
  id: string;
  name: string;
  baseUrl: string;
  apiKey?: string;
  description: string;
  category: 'relay' | 'official-api' | 'aws-bedrock' | 'personal-subscription';
  source: 'anthropic-official' | 'aws-bedrock' | 'ccmax-personal' | 'third-party';
  protocol: 'anthropic' | 'openai' | 'both';
  requestHeaders?: Record<string, string>;
  supportedModels?: string[];
  healthCheckEndpoint?: string;
  notes?: string;
}

// 中转站预设配置
export interface RelayPreset {
  name: string;
  baseUrl: string;
  apiKey?: string;
  description: string;
  category: 'relay' | 'official-api' | 'aws-bedrock' | 'personal-subscription' | 'performance';
  source: TestTarget | 'third-party';
  family?: ModelFamily;
}

export const RELAY_PRESETS: RelayPreset[] = [
  {
    name: 'ccmax 个人订阅',
    baseUrl: 'https://api.ccmax20x.com',
    description: 'Claude 个人订阅号池中转（不分 5x / 10x / 20x 档位）',
    category: 'personal-subscription',
    source: 'ccmax-personal',
  },
  {
    name: 'Claude 官方 API',
    baseUrl: 'https://api.anthropic.com',
    description: 'Anthropic 官方 Claude API - 官方质量保证',
    category: 'official-api',
    source: 'anthropic-official',
  },
  {
    name: 'AWS Bedrock',
    baseUrl: 'https://bedrock-runtime.amazonaws.com',
    description: 'AWS Bedrock Claude 服务 - 企业级部署',
    category: 'aws-bedrock',
    source: 'aws-bedrock',
  },
  {
    name: 'Claude 性能测试',
    baseUrl: '',
    description: '不验证来源和真伪，只测首 Token、有效 TTFT、缓存率、注入等指标',
    category: 'performance',
    source: 'claude-perf',
  },
  {
    name: 'Gemini 个人订阅',
    baseUrl: 'https://cloudcode-pa.googleapis.com',
    description: 'Gemini CLI / Antigravity 个人账号号池中转（不分 Pro / Ultra / 免费档位）',
    category: 'personal-subscription',
    source: 'gemini-personal',
    family: 'gemini',
  },
  {
    name: 'Vertex AI Gemini',
    baseUrl: 'https://aiplatform.googleapis.com',
    description: 'Google Cloud Vertex AI 上的 Gemini',
    category: 'official-api',
    source: 'google-vertex',
    family: 'gemini',
  },
  {
    name: 'Google AI Studio Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com',
    description: 'Google AI Studio（Gemini API Key）',
    category: 'official-api',
    source: 'google-aistudio',
    family: 'gemini',
  },
  {
    name: 'Gemini 性能测试',
    baseUrl: '',
    description: '不验证来源和真伪，只测首 Token、有效 TTFT、缓存率、注入等指标',
    category: 'performance',
    source: 'gemini-perf',
    family: 'gemini',
  },
  {
    name: 'ChatGPT 个人订阅',
    baseUrl: 'https://chatgpt.com',
    description: 'ChatGPT CLI / 网页版逆向个人账号号池中转（不分 Pro / Plus / 免费档位）',
    category: 'personal-subscription',
    source: 'chatgpt-personal',
    family: 'gpt',
  },
  {
    name: 'OpenAI 官方 API',
    baseUrl: 'https://api.openai.com',
    description: 'OpenAI 官方 GPT API - 官方质量保证',
    category: 'official-api',
    source: 'openai-official',
    family: 'gpt',
  },
  {
    name: 'Azure OpenAI',
    baseUrl: 'https://your-resource-name.openai.azure.com',
    description: 'Azure OpenAI Service - 企业级部署',
    category: 'official-api',
    source: 'azure-openai',
    family: 'gpt',
  },
  {
    name: 'GPT 性能测试',
    baseUrl: '',
    description: '不验证来源和真伪，只测首 Token、有效 TTFT、缓存率、注入等指标',
    category: 'performance',
    source: 'gpt-perf',
    family: 'gpt',
  },
];

/**
 * 获取中转站的详细信息和配置
 */
export async function getRelayStationConfig(relayType: string): Promise<RelayStationInfo | null> {
  const configs: Record<string, RelayStationInfo> = {
    'ccmax20x': {
      id: 'ccmax20x',
      name: 'ccmax 个人订阅',
      baseUrl: 'https://api.ccmax20x.com',
      description: 'Claude 个人订阅号池中转（不分档位）',
      category: 'personal-subscription',
      source: 'ccmax-personal',
      protocol: 'anthropic',
      requestHeaders: {
        'User-Agent': 'Claude-Purity-Guard/2.0',
        'X-Client-Version': '2.0',
      },
      healthCheckEndpoint: '/v1/models',
      notes: '号池里的订阅可能是 5x、10x 或 20x 等任意档位，响应里没有档位信息'
    },
    'official': {
      id: 'official',
      name: 'Claude 官方 API',
      baseUrl: 'https://api.anthropic.com',
      description: 'Anthropic 官方 Claude API',
      category: 'official-api',
      source: 'anthropic-official',
      protocol: 'anthropic',
      requestHeaders: {
        'X-Client-Version': '1.0',
      },
      healthCheckEndpoint: '/v1/models',
      notes: '官方质量保证，完整功能支持，标准 API'
    },
    'aws-bedrock': {
      id: 'aws-bedrock',
      name: 'AWS Bedrock',
      baseUrl: 'https://bedrock-runtime.amazonaws.com',
      description: 'AWS Bedrock Claude 服务',
      category: 'aws-bedrock',
      source: 'aws-bedrock',
      protocol: 'anthropic',
      requestHeaders: {
        'X-AWS-Auth': 'required',
      },
      healthCheckEndpoint: '/foundation-models',
      notes: '企业级部署，需要 AWS 凭证和权限'
    }
  };

  return configs[relayType] || null;
}

// 新/旧代划分由 modelProfiles 的规则表生成：支持 adaptive 的为新代（含 Opus/Sonnet 4.6），只支持 budget_tokens 的为旧代
export const NEW_GEN_MODELS = new Set(
  KNOWN_MODEL_IDS.filter((id) => generationOf(resolveModelProfile(id)) === 'new_gen_adaptive')
);
export const OLD_GEN_MODELS = new Set(
  KNOWN_MODEL_IDS.filter((id) => generationOf(resolveModelProfile(id)) === 'old_gen_extended')
);

export interface BatchModelResult {
  modelName: string;
  // timeout：单模型测试超过时间上限被中止，批量结束后会自动复测
  status: 'pending' | 'running' | 'completed' | 'failed' | 'timeout';
  report?: PurityReport;
  error?: string;
  testedAt?: string;
}

export async function executeProxyRequest(
  baseUrl: string,
  apiKey: string,
  protocol: 'anthropic' | 'openai' | 'gemini',
  payload: any,
  endpoint?: string,
  headers?: Record<string, string>,
  signal?: AbortSignal
) {
  const res = await fetch('/api/claude-proxy', {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      baseUrl,
      apiKey,
      protocol,
      endpoint,
      headers,
      body: payload,
    }),
  });

  const data = await res.json().catch(() => null);
  // 代理会把上游 4xx/5xx 原样包装成 { status, headers, data } 返回。
  // 这类响应是有效的探针结果（签名校验、参数拒绝等都靠 400 判断），交给调用方处理，不能当异常抛出。
  if (data && typeof data.status === 'number') return data;
  if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
  return data;
}

export async function fetchRemoteModels(baseUrl: string, apiKey: string, family: ModelFamily = 'claude'): Promise<string[]> {
  const res = await fetch('/api/fetch-models', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      baseUrl,
      apiKey,
      family,
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `拉取模型失败: HTTP ${res.status}`);
  }

  return data.models || [];
}

/**
 * 获取中转站信息（类型、健康状态、支持的协议）
 */
export async function fetchRelayInfo(baseUrl: string, apiKey: string): Promise<{
  baseUrl: string;
  relayType: 'official-api' | 'aws-bedrock' | 'ccmax-personal' | 'third-party' | 'unknown';
  category: 'official-api' | 'aws-bedrock' | 'personal-subscription' | 'relay' | 'unknown';
  source: 'anthropic-official' | 'aws-bedrock' | 'ccmax-personal' | 'third-party' | 'unknown';
  isHealthy: boolean;
  supportedProtocol: string[];
  description?: string;
}> {
  const res = await fetch('/api/relay-info', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      baseUrl,
      apiKey,
    }),
  });

  return await res.json();
}

/**
 * 检测模型代数（新代 Adaptive vs 旧代 Extended）
 * Phase 1 探针：Model Generation Detection
 */
export async function detectModelGeneration(
  baseUrl: string,
  apiKey: string,
  modelName: string
): Promise<'new_gen_adaptive' | 'old_gen_extended' | 'unknown'> {
  return (await detectModelProfile(baseUrl, apiKey, modelName)).generation;
}

/**
 * 解析模型的官方行为规则。已收录的模型（含 anthropic.xxx-v1:0、日期后缀等变体）直接查表；
 * 未收录的模型分别发送 adaptive 与 budget_tokens 两种思考配置，按 200/400 推断思考模式。
 */
export async function detectModelProfile(
  baseUrl: string,
  apiKey: string,
  modelName: string,
  signal?: AbortSignal
): Promise<{ profile: ModelProfile; generation: ModelGeneration }> {
  const profile = resolveModelProfile(modelName);
  if (profile.known) return { profile, generation: generationOf(profile) };

  const probe = (thinking: any) =>
    executeProxyRequest(baseUrl, apiKey, 'anthropic', {
      model: modelName,
      max_tokens: 2048,
      thinking,
      messages: [{ role: 'user', content: 'Say OK.' }],
    }, undefined, undefined, signal).catch(() => null);

  const adaptive = await probe({ type: 'adaptive' });
  const budget = await probe({ type: 'enabled', budget_tokens: 1024 });
  const ok = (r: any) => r?.status === 200;
  const rejected = (r: any) => r?.status === 400;

  let probed: ModelProfile | null = null;
  if (ok(adaptive) && rejected(budget)) probed = { ...profile, thinking: 'adaptive-only' };
  else if (ok(adaptive) && ok(budget)) probed = { ...profile, thinking: 'adaptive-or-budget' };
  else if (rejected(adaptive) && ok(budget)) probed = { ...profile, thinking: 'budget-only' };

  return probed ? { profile: probed, generation: generationOf(probed) } : { profile, generation: 'unknown' };
}
