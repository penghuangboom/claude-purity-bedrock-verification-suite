import { BatchModelResult, TestTarget, PurityReport } from './claudeTester';
import { maskApiKey } from './reportExport';

// 测试结果缓存在浏览器 localStorage，刷新页面后自动恢复。完整 API Key 不写入缓存。
const CACHE_KEY = 'purity-session-cache';
const CACHE_VERSION = 1;

export interface SessionCache {
  version: number;
  savedAt: string;
  baseUrl: string;
  apiKeyMasked: string;
  /** 测试目标：声称来源或性能测试；字段名沿用旧版，旧缓存里的值仍然有效 */
  claimedSource: TestTarget | null;
  modelList: string[];
  selectedModels: string[];
  batchResults: Record<string, BatchModelResult>;
  activeReport: PurityReport | null;
  focusedModel: string | null;
  /** 表格结果是用哪个「中转地址|脱敏 Key」测出来的，换渠道后据此清掉旧结果 */
  resultsSource?: string;
}

export function loadSessionCache(): SessionCache | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as SessionCache;
    if (data?.version !== CACHE_VERSION) return null;
    // 刷新时正在跑的模型已经中断，恢复成未执行
    for (const [m, r] of Object.entries(data.batchResults || {})) {
      if (r.status === 'running') data.batchResults[m] = { modelName: m, status: 'pending' };
    }
    return data;
  } catch {
    return null;
  }
}

/** 返回 false 表示写入失败（通常是超出浏览器存储上限） */
export function saveSessionCache(data: Omit<SessionCache, 'version' | 'savedAt' | 'apiKeyMasked'> & { apiKey: string }): boolean {
  const { apiKey, ...rest } = data;
  const payload: SessionCache = {
    ...rest,
    version: CACHE_VERSION,
    savedAt: new Date().toISOString(),
    apiKeyMasked: maskApiKey(apiKey),
  };
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function clearSessionCache(): void {
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {}
}
