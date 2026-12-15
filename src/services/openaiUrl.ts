/**
 * OpenAI 兼容接口的地址拼接，服务端代理与前端探针共用。
 */

/** 不支持 v1 接口的老资源退回按部署名调用时用的 api-version（需支持 max_completion_tokens 与 Responses API） */
const AZURE_LEGACY_API_VERSION = '2025-04-01-preview';

/** Azure OpenAI 官方资源的域名：经典的 *.openai.azure.com，以及 AI Foundry 的 *.cognitiveservices.azure.com / *.services.ai.azure.com */
export function isAzureOpenAIHost(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    return /\.openai\.azure\.com$|\.cognitiveservices\.azure\.com$|\.services\.ai\.azure\.com$/.test(host);
  } catch {
    return false;
  }
}

/** 中转地址可能已经带了 /v1（如 https://relay/openai/v1），这时不再重复拼 /v1 */
export function joinOpenAIUrl(baseUrl: string, endpoint: string): string {
  const base = baseUrl.replace(/\/+$/, '');
  return /\/v1$/i.test(base) && endpoint.startsWith('/v1/') ? `${base}${endpoint.slice(3)}` : `${base}${endpoint}`;
}

/**
 * Azure 官方资源的候选地址，按顺序尝试，前一个返回 404 时换下一个：
 * 1. v1 接口 /openai/v1/...（model 字段填部署名，不需要 api-version）
 * 2. 老资源的按部署名接口 /openai/deployments/{部署名}/chat/completions?api-version=...
 */
export function azureOpenAIUrls(baseUrl: string, endpoint: string, deployment: string): string[] {
  const origin = new URL(baseUrl).origin;
  if (!endpoint.startsWith('/v1/')) return [`${origin}${endpoint}`];
  const sub = endpoint.slice(3);
  const urls = [`${origin}/openai/v1${sub}`];
  if (sub === '/chat/completions' && deployment) {
    urls.push(`${origin}/openai/deployments/${encodeURIComponent(deployment)}/chat/completions?api-version=${AZURE_LEGACY_API_VERSION}`);
  } else if (sub === '/responses') {
    urls.push(`${origin}/openai/responses?api-version=${AZURE_LEGACY_API_VERSION}`);
  } else if (sub === '/models') {
    urls.push(`${origin}/openai/models?api-version=2024-10-21`);
  }
  return urls;
}
