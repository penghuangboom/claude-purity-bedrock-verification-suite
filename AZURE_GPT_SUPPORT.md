# Azure OpenAI 官方 Key 支持说明

## 地址与认证

工具按 baseUrl 的域名区分两种情况：

| baseUrl | 识别为 | 请求方式 |
|---|---|---|
| `https://{资源名}.openai.azure.com`、`*.cognitiveservices.azure.com`、`*.services.ai.azure.com` | Azure 官方资源直连 | `api-key` 请求头；先走 `/openai/v1/...`，返回 404 时退回 `/openai/deployments/{部署名}/chat/completions?api-version=2025-04-01-preview` |
| 其他任何地址（包括带 `/v1`、`/openai/v1` 后缀的中转地址） | OpenAI 兼容中转 | `Authorization: Bearer`；地址已以 `/v1` 结尾时不再重复拼 `/v1` |

实现见 `src/services/openaiUrl.ts`（地址拼接）和 `server.ts` 的 `/api/claude-proxy`（`protocol === 'openai'` 分支）。

## 模型名

- Azure 直连时，模型名填 **部署名**（在 Azure Portal 里自己起的名字）。部署名可以任意取，所以直连时不拿它和响应回显的模型名比较，只检查回显是否变成了别家模型（claude / gemini / qwen 等）。
- 中转时，OpenAI 官方回显的是带日期的快照名（`gpt-4o` → `gpt-4o-2024-08-06`），比较前会去掉日期后缀。请求名或回显名不是 OpenAI 的模型名（中转自定义别名）时不比较。
- 「拉取模型」对 Azure 返回的是资源可用的模型列表，不是部署名。

## Azure 来源的判定依据

| 证据 | 位置 | 强度 |
|---|---|---|
| 内容过滤结果 | chat：`choices[].content_filter_results`、顶层 `prompt_filter_results`；Responses API：顶层 `content_filters` | 强 |
| Azure 响应头 | `apim-request-id`、`x-ms-region`、`x-ms-deployment-name` 等 | 强（中转经常剥离） |
| Azure 专属错误 | `DeploymentNotFound`、`ResponsibleAIPolicyViolation` | 强 |
| Responses API 接受 `store: true` | `/v1/responses` 回显 `store: true` | 支持证据，不单独判定 |

声称 Azure 时：
- 有强证据且没有注入 → match / high。经中转时结论里会注明「中转透传了上游的原始响应」。
- 出现 OpenAI 官方或 Codex 号池的强证据 → mismatch / high。
- 出现 Codex 身份、其他产品提示词，或握手请求的 prompt_tokens 膨胀 → mismatch / medium（Azure 不会注入任何内容）。
- 什么证据都没有 → unconfirmed / low。

## 使用示例

### Azure 官方 Key 直连

```
baseUrl:   https://<你的资源名>.openai.azure.com
apiKey:    <Azure 资源的 Key>
modelName: <部署名>
```

### 经中转转发的 Azure Key

```
baseUrl:   https://<中转域名>/openai/v1
apiKey:    <中转发的 sk- Key>
modelName: <中转提供的模型名>
```

不少中转（如 xctoken）内部把 chat 请求转成 Responses API 再转回 chat 格式，转换时会丢掉 Azure 的过滤结果，但 `/v1/responses` 会原样透传 `content_filters`。所以 Azure 探针优先直接请求 Responses API，接口不可用时才看 chat 响应。两边都拿不到过滤结果时只能得到 unconfirmed。

`service_tier` 不作为来源证据：实测 Azure 的 Responses API 也返回 `service_tier: "default"`。

## 局限

判定规则来自 OpenAI / Azure 公开接口的行为，尚未用对照 Key 实测校准。
