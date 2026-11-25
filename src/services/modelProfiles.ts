/**
 * 每个 Claude 模型的官方 API 行为规则（2026-11 Claude API 文档）。
 * 检测探针按这里的规则判断「正品应有的响应」，而不是按笼统的新/旧代划分。
 *
 * - thinking：adaptive-only = budget_tokens 返回 400；adaptive-or-budget = 两者都可（4.6）；budget-only = 只有 budget_tokens
 * - thinkingOnByDefault：省略 thinking 参数也会思考，响应首个内容块是 thinking 块，短探针要放宽 max_tokens
 * - samplingRejected：非默认 temperature 直接 400（无论是否开启思考）
 * - prefillRejected：messages 末尾的 assistant 预填充返回 400
 * - forcedToolChoiceRejected：tool_choice any / tool 返回 400
 * - cacheMinTokens：Prompt Caching 最小可缓存前缀，低于它不会报错但不缓存
 * null 表示未知模型，该项规则不作为判断依据
 */
export type ThinkingMode = 'adaptive-only' | 'adaptive-or-budget' | 'budget-only';

export interface ModelProfile {
  id: string;
  known: boolean;
  thinking: ThinkingMode;
  thinkingOnByDefault: boolean;
  displayDefault: 'omitted' | 'summarized' | 'full' | null;
  samplingRejected: boolean | null;
  prefillRejected: boolean | null;
  forcedToolChoiceRejected: boolean | null;
  cacheMinTokens: number;
}

type Rule = Omit<ModelProfile, 'id' | 'known'>;

// 新一代：思考常开、采样参数/预填充被移除
const ALWAYS_ON = (cacheMinTokens: number, forcedToolChoiceRejected: boolean): Rule => ({
  thinking: 'adaptive-only',
  thinkingOnByDefault: true,
  displayDefault: 'omitted',
  samplingRejected: true,
  prefillRejected: true,
  forcedToolChoiceRejected,
  cacheMinTokens,
});

// Opus 4.7 / 4.8：仅 adaptive，但省略 thinking 时不思考
const OPUS_47_48 = (cacheMinTokens: number): Rule => ({
  ...ALWAYS_ON(cacheMinTokens, false),
  thinkingOnByDefault: false,
});

// 4.6：adaptive 与 budget_tokens 都可用，采样参数在 2023-06-01 版本仍可用，预填充 400
const GEN_46 = (cacheMinTokens: number): Rule => ({
  thinking: 'adaptive-or-budget',
  thinkingOnByDefault: false,
  displayDefault: 'summarized',
  samplingRejected: false,
  prefillRejected: true,
  forcedToolChoiceRejected: false,
  cacheMinTokens,
});

// 4.5 及更早：仅 budget_tokens，预填充可用
const LEGACY = (cacheMinTokens: number): Rule => ({
  thinking: 'budget-only',
  thinkingOnByDefault: false,
  displayDefault: 'full',
  samplingRejected: false,
  prefillRejected: false,
  forcedToolChoiceRejected: false,
  cacheMinTokens,
});

const PROFILE_TABLE: Record<string, Rule> = {
  'claude-fable-5-2': ALWAYS_ON(512, true),
  'claude-mythos-5-2': ALWAYS_ON(512, true),
  'claude-fable-5-1': ALWAYS_ON(512, true),
  'claude-mythos-5-1': ALWAYS_ON(512, true),
  'claude-fable-5': ALWAYS_ON(512, false),
  'claude-mythos-5': ALWAYS_ON(512, false),
  'claude-opus-5-5': ALWAYS_ON(512, true),
  'claude-opus-5': ALWAYS_ON(512, false),
  'claude-sonnet-5-5': ALWAYS_ON(512, true),
  'claude-sonnet-5': ALWAYS_ON(1024, false),
  'claude-haiku-5-5': ALWAYS_ON(512, false),
  'claude-opus-4-8': OPUS_47_48(1024),
  'claude-opus-4-7': OPUS_47_48(2048),
  'claude-opus-4-6': GEN_46(4096),
  'claude-sonnet-4-6': GEN_46(1024),
  'claude-opus-4-5': LEGACY(4096),
  'claude-sonnet-4-5': LEGACY(1024),
  'claude-haiku-4-5': LEGACY(4096),
  'claude-opus-4-1': LEGACY(1024),
  'claude-opus-4': LEGACY(1024),
  'claude-sonnet-4': LEGACY(1024),
};

export const KNOWN_MODEL_IDS = Object.keys(PROFILE_TABLE);
const KEYS_BY_LENGTH = [...KNOWN_MODEL_IDS].sort((a, b) => b.length - a.length);

/**
 * 把中转站常见的模型名变体还原成官方别名：
 * anthropic.claude-haiku-4-5-20251001-v1:0 / us.anthropic.… / anthropic/claude-… /
 * claude-opus-4-6[1m] / claude-opus-4-5@20251101 / claude-opus-4.5
 */
export function normalizeModelId(raw: string): string {
  let id = raw.trim().toLowerCase();
  id = id.replace(/\[[^\]]*\]$/, '');
  id = id.replace(/^[a-z0-9_-]+\//, '');
  id = id.replace(/^(?:(?:us|eu|apac|au|jp|global)\.)?anthropic\./, '');
  id = id.replace(/-v\d+(?::\d+)?$/, '');
  id = id.replace(/[@-]\d{8}$/, '');
  id = id.replace(/(\d)\.(\d)/g, '$1-$2');
  return id;
}

/** 未知模型的占位规则：行为规则全部为 null，由探针在运行时补全思考模式 */
export function unknownProfile(id: string): ModelProfile {
  return {
    id,
    known: false,
    thinking: 'adaptive-or-budget',
    thinkingOnByDefault: false,
    displayDefault: null,
    samplingRejected: null,
    prefillRejected: null,
    forcedToolChoiceRejected: null,
    cacheMinTokens: 4096, // 取所有模型中的最大值，保证缓存探针在任何模型上都够长
  };
}

export function resolveModelProfile(modelName: string): ModelProfile {
  const id = normalizeModelId(modelName);
  // 允许 -thinking 之类的中转后缀，但不允许 claude-opus-4-9 误匹配到 claude-opus-4
  const key = KEYS_BY_LENGTH.find(
    (k) => id === k || (id.startsWith(k + '-') && !/^\d/.test(id.slice(k.length + 1)))
  );
  if (!key) return unknownProfile(id);
  return { id: key, known: true, ...PROFILE_TABLE[key] };
}

export type ModelGeneration = 'new_gen_adaptive' | 'old_gen_extended' | 'unknown';

/** 报告与 UI 沿用的新/旧代标签：支持 adaptive 的算新代，只支持 budget_tokens 的算旧代 */
export function generationOf(profile: ModelProfile): ModelGeneration {
  return profile.thinking === 'budget-only' ? 'old_gen_extended' : 'new_gen_adaptive';
}
