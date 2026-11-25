# Claude Purity & Bedrock 验证套件 优化方案

## 背景：基于 AWS Bedrock 官方文档（2025-11-24）

### 关键发现

从 AWS Bedrock 文档提取的事实：

#### 1. 思考链两代制（Extended Thinking vs Adaptive Thinking）

**旧代模型**（Claude 3.7 Sonnet、4.5、4.6）：
- 使用 `thinking.type: "enabled"` + `budget_tokens: 1024`（最小值 1024）
- 温度必须为 1
- 不支持预填充
- 完整思考块在 3.7 Sonnet 上可见，4.x 上被红化（redacted_thinking）

**新代模型**（Claude 5.5、4.8、4.7、Fable 5.1、Mythos 5.1）：
- 默认开启 **Adaptive Thinking**（`thinking.type: "adaptive"`）
- 不需要 `budget_tokens`，而是用 `output_config.effort: "high"|"medium"|"low"|"xhigh"|"max"`
- **温度兼容**：可以与任意温度组合
- 支持 `thinking.display: "summarized"` 返回摘要而非完整思考
- Fable 5.1/Mythos 5.1 **仅支持 Adaptive**，不支持 Manual Extended（会返回 400）

#### 2. 提示词缓存最小值

| 模型代                  | 最小 Token | TTL 选项 |
|----------------------|----------|---------|
| Claude 3.7 Sonnet    | 1,024    | 5 min   |
| Claude 3.5 Sonnet v2 | 1,024    | 5 min   |
| Claude 4.5           | 1,024    | 5 min / 1 h |
| Claude 4.6           | 1,024    | 5 min / 1 h |
| Claude 4.7           | 4,096    | 5 min / 1 h |
| Claude 4.8           | 1,024    | 5 min / 1 h |
| Claude Sonnet 5      | 1,024    | 5 min / 1 h |
| Claude Sonnet 5.5    | **512**  | 5 min / 1 h |
| Claude Opus 5        | **512**  | 5 min / 1 h |
| Claude Opus 5.5      | **512**  | 5 min / 1 h |
| Claude Haiku 5.5     | **512**  | 5 min / 1 h |

#### 3. 思考签名校验（Thinking Signature）

- 仅在多轮对话中传回时需要验证
- 但新模型支持 `thinking.display: "summarized"` 时，签名可能为空
- 不能用来判断"正品"vs"假冒"（两者都支持）

#### 4. 参数互斥规则消失

**旧模型**：Thinking + temperature ≠ 1 → HTTP 400 ❌

**新模型**：任意温度 + adaptive thinking → 200 OK ✅

---

## 优化方案

### Phase 1：检测模型代数（优先级：高）

在所有测试之前，先执行一个"模型代数探测"，判断是新代还是旧代，然后切换不同的探针套件。

**探针：Model Generation Probe**

```javascript
// 先试 adaptive thinking（新模型通路）
POST /v1/messages
{
  "thinking": { "type": "adaptive" },
  "max_tokens": 100,
  "messages": [{ "role": "user", "content": "Say OK." }]
}
```

- 如果返回 200 且含 `thinking` 块 → **新代模型**（5.5、4.8、4.7、Fable 5.1 等）
- 如果返回 400（参数错误）或 200 但无 thinking → 尝试**旧代 Manual Extended**

### Phase 2：针对新代模型的新探针

#### Test 2A：Adaptive Thinking with Effort Level（替代原 Test 3）

```javascript
{
  "thinking": { "type": "adaptive" },
  "output_config": { "effort": "high" },
  "max_tokens": 2048,
  "messages": [...]
}
```

验证点：
- 返回 `thinking` 块 → **分数 100**（正品）
- 无 thinking 块但 200 → **分数 60**（可能被中转剥离）
- 400 错误 → **分数 20**（不兼容）

#### Test 2B：Summarized Thinking Display（新增）

```javascript
{
  "thinking": { "type": "adaptive", "display": "summarized" },
  "max_tokens": 2048,
  "messages": [...]
}
```

验证点：
- 返回带摘要的 thinking 块 → **100 分**（官方独有）
- 返回空 thinking（仅签名）→ **70 分**（部分支持）
- 完整 thinking（非摘要）→ **50 分**（中转未正确转换）

#### Test 2C：缓存最小值探测（替代原 Test 4）

根据模型自适应调整最小值：

```javascript
// 新模型：512 tokens
const minTokens = isNewGenModel ? 512 : 1024;
const cachePrefix = generatePrefixWithTokens(minTokens);

{
  "system": [{
    "type": "text",
    "text": cachePrefix,
    "cache_control": { "type": "ephemeral", "ttl": "1h" }
  }],
  "max_tokens": 24,
  "messages": [...]
}
```

验证点：
- 两次请求都命中缓存 → **100 分**
- 第一次创建，第二次读取 → **100 分**
- 都没命中 → **40 分**

#### Test 2D：温度与思考兼容性（新增，替代原 Test 16）

```javascript
// 新模型应该支持这个组合
{
  "thinking": { "type": "adaptive" },
  "temperature": 0.8,  // 任意非 1 的值
  "max_tokens": 1024,
  "messages": [...]
}
```

验证点：
- 返回 200 + thinking 块 → **100 分**（新代模型）
- 返回 400（temperature 冲突）→ **100 分**（旧代模型，正常行为）
- 返回 200 但无 thinking → **40 分**（中转干扰）

### Phase 3：改进评分逻辑

#### 更新 `computePurityReport()` 逻辑

根据 **detected model generation** 调整评分权重：

```typescript
interface PurityReport {
  overallScore: number;
  level: 'GENUINE_AWS_BEDROCK' | 'GENUINE_ANTHROPIC' | 'SUSPECTED_DILUTED' | 'FAKE_REVERSE' | 'FAILED';
  detectedGeneration: 'new_gen_adaptive' | 'old_gen_extended' | 'unknown';
  summary: string;
  // ...
}
```

**新代模型评分标准**（权重调整）：
- Adaptive Thinking 支持：40%（而非 Thinking 块 100%）
- Summarized Display：20%
- 缓存最小值正确：15%
- 温度兼容性：15%
- 其他协议（Tool Use、Vision、Prefill）：10%

**旧代模型评分标准**（保持现状）：
- Extended Thinking 块：35%
- Signature 校验：25%
- 参数互斥（温度冲突）：20%
- 缓存（1024 最小值）：20%

#### 动态调整报告文案

```javascript
if (detectedGeneration === 'new_gen_adaptive') {
  summary = `Claude 5.5/4.8 新代模型探测。Adaptive Thinking 自动调度，缓存最小值 512 tokens。`;
} else if (detectedGeneration === 'old_gen_extended') {
  summary = `Claude 3.7/4.5 旧代模型探测。Extended Thinking 需固定 budget_tokens。`;
}
```

### Phase 4：UI 显示改进

1. **模型代数标签**：在报告顶部显示 `[新代 Adaptive] 或 [旧代 Extended]`
2. **针对性建议**：
   - 新代 → "默认启用 Adaptive Thinking，推荐用 effort 参数"
   - 旧代 → "需显式设置 budget_tokens，温度必须为 1"
3. **Bedrock 概率调整**：不再简单根据 score，而是考虑：
   - 是否准确返回该代数模型的特性
   - 响应头是否含 AWS 特征（`X-Amzn-Bedrock-*`）

---

## 实现优先级

| 优先级 | 任务 | 工作量 |
|------|------|--------|
| 🔴 高 | Phase 1：模型代数探测 | 2h |
| 🔴 高 | Phase 2A：Adaptive Thinking 替代 | 1h |
| 🟡 中 | Phase 2B：Summarized Display | 1h |
| 🟡 中 | Phase 2C：自适应缓存最小值 | 1.5h |
| 🟡 中 | Phase 3：评分逻辑重写 | 2h |
| 🟢 低 | Phase 4：UI 标签增强 | 1h |
| 🟢 低 | Phase 2D：温度兼容探针 | 0.5h |

---

## 预期改进

✅ 新模型（Claude 5.5/4.8）不再误判为"掺水"  
✅ 缓存检测更精准（512 vs 1024 自动识别）  
✅ 思考链两代制兼容  
✅ 报告文案更准确  
✅ Bedrock 置信度评估更科学  

---

## 维护建议

- 每当 AWS 发布新模型时，更新模型代数检测表
- Bedrock API 版本 `bedrock-2023-05-31` 目前稳定，短期无需更改
- 监控 `anthropic_beta` 头的新功能（如 Interleaved Thinking）并择时集成
