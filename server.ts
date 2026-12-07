import express from 'express';
import { createServer as createViteServer } from 'vite';
import { readAnthropicStream } from './src/services/sseReader';

// 中转站配置映射
const RELAY_CONFIGS: Record<string, any> = {
  'anthropic': {
    name: 'Claude 官方 API',
    specialHeaders: {},
    supportedProtocols: ['anthropic'],
    description: 'Anthropic 官方 Claude API'
  },
  'aws-bedrock': {
    name: 'AWS Bedrock',
    specialHeaders: {},
    supportedProtocols: ['anthropic'],
    description: 'AWS Bedrock Claude 服务'
  },
  'ccmax20x': {
    name: 'ccmax 个人订阅',
    specialHeaders: {
      'User-Agent': 'Claude-Purity-Guard/2.0',
      'X-Client-Version': '2.0'
    },
    supportedProtocols: ['anthropic'],
    description: 'Claude 个人订阅号池中转（不分 5x / 10x / 20x 档位）'
  },
  'official-converter': {
    name: 'Claude 官方转 API',
    specialHeaders: {
      'X-Relay-Type': 'claude-official',
      'X-Client-Version': '1.0'
    },
    supportedProtocols: ['anthropic'],
    description: 'Claude 官方 API 转换器'
  },
  'omove': {
    name: 'omove.ai',
    specialHeaders: {},
    supportedProtocols: ['anthropic'],
    description: '通用 Claude 中转站'
  }
};

/**
 * 检测中转站类型并返回其配置
 */
function detectRelayType(baseUrl: string): string {
  const cleanBase = baseUrl.toLowerCase();
  if (cleanBase.includes('anthropic.com')) return 'anthropic';
  if (cleanBase.includes('bedrock') || cleanBase.includes('bedrock-runtime')) return 'aws-bedrock';
  if (cleanBase.includes('ccmax20x')) return 'ccmax20x';
  if (cleanBase.includes('official-converter')) return 'official-converter';
  if (cleanBase.includes('ccmax')) return 'ccmax'; // 旧版 ccmax
  if (cleanBase.includes('omove')) return 'omove';
  return 'unknown';
}

/**
 * 获取中转站的特殊请求头
 */
function getRelaySpecialHeaders(baseUrl: string): Record<string, string> {
  const relayType = detectRelayType(baseUrl);
  const config = RELAY_CONFIGS[relayType];
  return config?.specialHeaders || {};
}

/** Anthropic 协议的认证头写法；按 baseUrl 记住上次成功的那种 */
type AnthropicAuthMode = 'x-api-key' | 'bearer';
const anthropicAuthMode = new Map<string, AnthropicAuthMode>();

const app = express();
app.use(express.json({ limit: '10mb' }));

// 跨域处理与代理接口
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-api-key, anthropic-version');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

// 测试单项任务的后端代理接口，避免前端直连受到 CORS 限制
app.post('/api/claude-proxy', async (req, res) => {
  const { baseUrl, apiKey, protocol, endpoint, headers, body } = req.body;

  if (!baseUrl || !apiKey) {
    return res.status(400).json({ error: 'Missing baseUrl or apiKey' });
  }

  // 格式化 baseUrl
  const cleanBase = baseUrl.replace(/\/+$/, '');
  let targetUrl = '';

  if (protocol === 'anthropic') {
    targetUrl = `${cleanBase}${endpoint || '/v1/messages'}`;
  } else {
    targetUrl = `${cleanBase}${endpoint || '/v1/chat/completions'}`;
  }

  const startTime = Date.now();
  // 浏览器端超时中止后连接会关闭，这时一并取消上游请求，避免中转继续生成、白白消耗额度
  const clientGone = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) clientGone.abort();
  });
  try {
    const requestHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      ...headers,
    };

    // 根据中转站类型设置特殊的请求头
    if (protocol === 'anthropic') {
      if (!requestHeaders['anthropic-version']) {
        requestHeaders['anthropic-version'] = '2023-06-01';
      }

      // 自动添加中转站特定的请求头
      const specialHeaders = getRelaySpecialHeaders(cleanBase);
      Object.assign(requestHeaders, specialHeaders);
    } else {
      requestHeaders['Authorization'] = `Bearer ${apiKey}`;
    }

    const wantStream = protocol === 'anthropic' && body?.stream === true;
    const send = (auth: AnthropicAuthMode | null) => {
      const h = { ...requestHeaders };
      if (auth === 'x-api-key') h['x-api-key'] = apiKey;
      else if (auth === 'bearer') h['Authorization'] = `Bearer ${apiKey}`;
      return fetch(targetUrl, {
        method: 'POST',
        headers: h,
        body: JSON.stringify(body),
        // 流式请求可能被中转挂起不结束，设置上限避免探针永久卡住
        signal: wantStream ? AbortSignal.any([clientGone.signal, AbortSignal.timeout(120_000)]) : clientGone.signal,
      });
    };

    // 官方接口用 x-api-key，但不少 OneAPI / NewAPI 类中转的 /v1/messages 只认 Authorization: Bearer。
    // 先用记住的方式（默认 x-api-key），401 时换另一种重试，并按 baseUrl 记住可用的方式。
    let response: Response;
    if (protocol === 'anthropic') {
      const first = anthropicAuthMode.get(cleanBase) ?? 'x-api-key';
      response = await send(first);
      if (response.status === 401) {
        const other: AnthropicAuthMode = first === 'x-api-key' ? 'bearer' : 'x-api-key';
        const retry = await send(other);
        if (retry.status !== 401) {
          await response.body?.cancel();
          anthropicAuthMode.set(cleanBase, other);
          response = retry;
        } else {
          await retry.body?.cancel();
        }
      }
    } else {
      response = await send(null);
    }

    const responseHeaders: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      responseHeaders[key.toLowerCase()] = value;
    });

    if (wantStream && response.ok && response.body && responseHeaders['content-type']?.includes('text/event-stream')) {
      const streamed = await readAnthropicStream(response.body, startTime);
      return res.status(response.status).json({
        status: response.status,
        elapsedMs: Date.now() - startTime,
        ttftMs: streamed.ttftMs,
        effectiveTtftMs: streamed.effectiveTtftMs,
        streamed: true,
        headers: responseHeaders,
        data: streamed.data,
      });
    }

    const elapsed = Date.now() - startTime;
    const isJson = responseHeaders['content-type']?.includes('application/json');
    const data = isJson ? await response.json() : await response.text();

    res.status(response.status).json({
      status: response.status,
      elapsedMs: elapsed,
      ...(wantStream ? { streamed: false } : {}),
      headers: responseHeaders,
      data,
    });
  } catch (err: any) {
    if (clientGone.signal.aborted) return;
    const elapsed = Date.now() - startTime;
    res.status(500).json({
      error: err.message || 'Network request failed',
      elapsedMs: elapsed,
    });
  }
});

// 动态拉取中转站支持的模型列表
app.post('/api/fetch-models', async (req, res) => {
  const { baseUrl, apiKey } = req.body;

  if (!baseUrl) {
    return res.status(400).json({ error: 'Missing baseUrl' });
  }

  const cleanBase = baseUrl.replace(/\/+$/, '');
  const url = `${cleanBase}/v1/models`;

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey}`;
      headers['x-api-key'] = apiKey;
      headers['anthropic-version'] = '2023-06-01';

      // ccmax 订阅号池中转（域名 ccmax20x）特殊支持
      if (cleanBase.includes('ccmax20x')) {
        headers['User-Agent'] = 'Claude-Purity-Guard/2.0';
        headers['X-Client-Version'] = '2.0';
      }

      // Claude 官方转 API 特殊支持
      if (cleanBase.includes('official-converter')) {
        headers['X-Relay-Type'] = 'claude-official';
        headers['X-Client-Version'] = '1.0';
      }
    }

    const response = await fetch(url, {
      method: 'GET',
      headers,
    });

    const isJson = response.headers.get('content-type')?.includes('application/json');
    const data = isJson ? await response.json() : await response.text();

    if (!response.ok) {
      return res.status(response.status).json({
        error: (typeof data === 'object' && (data?.error?.message || data?.error)) || `HTTP ${response.status}`,
        data,
      });
    }

    let models: string[] = [];
    if (Array.isArray(data)) {
      models = data.map((item: any) => typeof item === 'string' ? item : item.id).filter(Boolean);
    } else if (Array.isArray(data?.data)) {
      models = data.data.map((item: any) => typeof item === 'string' ? item : item.id).filter(Boolean);
    } else if (Array.isArray(data?.models)) {
      models = data.models.map((item: any) => typeof item === 'string' ? item : item.id).filter(Boolean);
    }

    // 默认排序，方便查看
    models.sort();

    res.json({
      success: true,
      count: models.length,
      models,
      raw: data,
    });
  } catch (err: any) {
    res.status(500).json({
      error: err.message || 'Failed to fetch models from provider',
    });
  }
});

// 中转站信息检查端点（用于检测中转站类型和健康状态）
app.post('/api/relay-info', async (req, res) => {
  const { baseUrl, apiKey } = req.body;

  if (!baseUrl) {
    return res.status(400).json({ error: 'Missing baseUrl' });
  }

  const cleanBase = baseUrl.replace(/\/+$/, '');
  const infoData: Record<string, any> = {
    baseUrl: cleanBase,
    relayType: 'unknown',
    isHealthy: false,
    supportedProtocol: [],
  };

  // 检测中转站类型
  if (cleanBase.includes('anthropic.com')) {
    infoData.relayType = 'official';
    infoData.description = 'Anthropic 官方 Claude API';
  } else if (cleanBase.includes('bedrock') || cleanBase.includes('bedrock-runtime')) {
    infoData.relayType = 'aws-bedrock';
    infoData.description = 'AWS Bedrock Claude 服务';
  } else if (cleanBase.includes('ccmax20x')) {
    infoData.relayType = 'ccmax20x';
    infoData.description = 'Claude 个人订阅号池中转（不分 5x / 10x / 20x 档位）';
  } else if (cleanBase.includes('official-converter')) {
    infoData.relayType = 'official-converter';
    infoData.description = 'Claude 官方 API 转换器';
  } else if (cleanBase.includes('ccmax')) {
    infoData.relayType = 'ccmax';
    infoData.description = '高性能 Claude 中转（ccmax）';
  } else if (cleanBase.includes('omove')) {
    infoData.relayType = 'omove';
    infoData.description = '通用 Claude 中转站（omove.ai）';
  }

  // 测试 API 连通性
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey}`;
      headers['x-api-key'] = apiKey;
      headers['anthropic-version'] = '2023-06-01';

      // ccmax 订阅号池中转（域名 ccmax20x）特殊支持
      if (cleanBase.includes('ccmax20x')) {
        headers['User-Agent'] = 'Claude-Purity-Guard/2.0';
        headers['X-Client-Version'] = '2.0';
      }

      // Claude 官方转 API 特殊支持
      if (cleanBase.includes('official-converter')) {
        headers['X-Relay-Type'] = 'claude-official';
        headers['X-Client-Version'] = '1.0';
      }
    }

    // 先尝试 Anthropic 协议
    const anthropicTestUrl = `${cleanBase}/v1/models`;
    const anthropicResponse = await fetch(anthropicTestUrl, {
      method: 'GET',
      headers,
    }).catch(() => null);

    if (anthropicResponse?.ok) {
      infoData.supportedProtocol.push('anthropic');
      infoData.isHealthy = true;
    }

    // 尝试 OpenAI 协议
    if (apiKey) {
      const openaiHeaders = {
        ...headers,
        Authorization: `Bearer ${apiKey}`,
      };
      const openaiTestUrl = `${cleanBase}/v1/models`;
      const openaiResponse = await fetch(openaiTestUrl, {
        method: 'GET',
        headers: openaiHeaders,
      }).catch(() => null);

      if (openaiResponse?.ok) {
        infoData.supportedProtocol.push('openai');
        infoData.isHealthy = true;
      }
    }
  } catch (err) {
    // 健康检查失败
  }

  res.json(infoData);
});

// 测试地 IP 与城市：取打开页面的使用者的 IP。
// 部署在 nginx 等反向代理后面时，靠 X-Forwarded-For 拿到真实 IP。默认只信任本机（loopback）转发来的这个头，
// 外部直连时伪造的 X-Forwarded-For 不生效；代理不在本机时用 TRUST_PROXY 指定（取值同 Express 的 trust proxy）。
app.set('trust proxy', process.env.TRUST_PROXY || 'loopback');

const PRIVATE_IP = /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|::1$|fc|fd|fe80:)/i;
// ip-api.com 免费档支持精确到城市（HTTP、45 次/分钟），同一 IP 缓存 10 分钟
const testOriginCache = new Map<string, { at: number; data: any }>();
app.get('/api/test-origin', async (req, res) => {
  const ip = (req.ip || '').replace(/^::ffff:/, '');
  // 本机或局域网访问（如本地开发）查不到地理位置，改查本服务的出口 IP，即使用者所在网络的公网 IP
  const lookupIp = !ip || PRIVATE_IP.test(ip) ? '' : ip;
  const cacheKey = lookupIp || 'self';
  const hit = testOriginCache.get(cacheKey);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) {
    return res.json(hit.data);
  }
  try {
    const r = await fetch(
      `http://ip-api.com/json/${encodeURIComponent(lookupIp)}?lang=zh-CN&fields=status,message,query,city,regionName,country,isp`
    );
    const j: any = await r.json();
    if (j?.status !== 'success' || !j.query) {
      return res.status(502).json({ error: j?.message || 'ip-api 查询失败' });
    }
    const data = {
      ip: j.query,
      city: j.city || undefined,
      region: j.regionName || undefined,
      country: j.country || undefined,
      org: j.isp || undefined,
    };
    if (testOriginCache.size > 1000) testOriginCache.clear();
    testOriginCache.set(cacheKey, { at: Date.now(), data });
    res.json(data);
  } catch (err: any) {
    res.status(502).json({ error: err?.message || '无法连接 ip-api' });
  }
});

// 获取所有支持的中转站信息
app.get('/api/relay-stations', (req, res) => {
  const stations = Object.entries(RELAY_CONFIGS).map(([key, config]) => ({
    id: key,
    name: config.name,
    description: config.description,
    protocols: config.supportedProtocols,
    hasSpecialHeaders: Object.keys(config.specialHeaders).length > 0,
  }));

  res.json({
    total: stations.length,
    stations,
    timestamp: new Date().toISOString(),
  });
});

// 获取指定中转站的配置信息
app.get('/api/relay-stations/:relayId', (req, res) => {
  const { relayId } = req.params;
  const config = RELAY_CONFIGS[relayId];

  if (!config) {
    return res.status(404).json({
      error: `中转站 ${relayId} 不存在`,
      availableStations: Object.keys(RELAY_CONFIGS),
    });
  }

  res.json({
    id: relayId,
    ...config,
    timestamp: new Date().toISOString(),
  });
});

async function startServer() {
  const PORT = Number(process.env.PORT) || 3010;

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static('dist'));
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server is running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
