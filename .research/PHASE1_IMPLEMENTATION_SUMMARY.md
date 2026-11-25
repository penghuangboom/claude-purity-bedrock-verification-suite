# Phase 1 实现总结：模型代数自动检测

## 实现内容

### 1. 新增模型分类（claudeTester.ts）

```typescript
// 新代模型集合（Adaptive Thinking 专属）
export const NEW_GEN_MODELS = new Set([
  'claude-opus-5-5', 'claude-opus-5', 'claude-opus-4-8', 'claude-opus-4-7',
  'claude-sonnet-5-5', 'claude-sonnet-5', 'claude-haiku-5-5',
  'claude-fable-5-1', 'claude-fable-5', 'claude-mythos-5-1', 'claude-mythos-5',
]);

// 旧代模型集合（Manual Extended Thinking 专属）
export const OLD_GEN_MODELS = new Set([
  'claude-opus-4-6', 'claude-opus-4-5',
  'claude-sonnet-4-6', 'claude-sonnet-4-5',
  'claude-haiku-4-5',
]);
```

### 2. 模型代数检测函数（claudeTester.ts）

新增 `detectModelGeneration()` 函数：
- 首先检查预设列表（快速路径）
- 如果未知，先尝试 `thinking.type: "adaptive"` 
- 如果返回 400，再尝试 `thinking.type: "enabled" + budget_tokens`
- 返回检测结果：`'new_gen_adaptive' | 'old_gen_extended' | 'unknown'`

### 3. 更新 PurityReport 接口（claudeTester.ts）

```typescript
export interface PurityReport {
  // ... 现有字段
  detectedGeneration?: 'new_gen_adaptive' | 'old_gen_extended' | 'unknown';
}
```

### 4. 自动检测集成到测试流程（testRunner.ts）

在 `runAllTests()` 开始时：
```typescript
// Phase 1：检测模型代数（新代 Adaptive vs 旧代 Extended）
let detectedGeneration: 'new_gen_adaptive' | 'old_gen_extended' | 'unknown' = 'unknown';
try {
  detectedGeneration = await detectModelGeneration(baseUrl, apiKey, modelName);
} catch (err) {
  // 检测失败，默认为 unknown，后续测试会自适应
}
```

### 5. Phase 2A：Thinking 探针自适应实现（testRunner.ts）

根据检测结果动态切换测试参数：

**新代模型（Adaptive）：**
```javascript
{
  thinking: { type: 'adaptive' },
  output_config: { effort: 'high' },
  max_tokens: 2048,
  messages: [...]
}
```

**旧代模型（Extended）：**
```javascript
{
  thinking: { type: 'enabled', budget_tokens: 1024 },
  max_tokens: 2048,
  messages: [...]
}
```

### 6. Phase 2C：缓存最小值自适应实现（testRunner.ts）

```typescript
// 根据模型代数选择缓存最小值
const cacheMinTokens = detectedGeneration === 'new_gen_adaptive' ? 512 : 1024;

// 动态生成缓存前缀（512 vs 1024 token）
if (cacheMinTokens === 512) {
  longContext = '...' .repeat(18);  // ~512 tokens
} else {
  longContext = '...'.repeat(36);   // ~1024 tokens
}
```

## 改进效果

### ❌ 之前的问题

| 场景 | 行为 | 结果 |
|-----|------|------|
| Claude 5.5 用 `budget_tokens` | 返回 400 | 误判为"不支持思考"，score=0 |
| Claude 5.5 缓存（512最小） | 缓存未触发 | 误判为"中转剥离缓存"，score=40 |
| Claude 3.7 用 `adaptive` | 返回 400 | 可能误判 |

### ✅ 现在的行为

| 场景 | 行为 | 结果 |
|-----|------|------|
| Claude 5.5 | 自动检测→用 `adaptive` | 正确识别并评分 ✅ |
| Claude 5.5 缓存 | 自动调整最小值到 512 | 正确判断缓存工作 ✅ |
| Claude 3.7 | 自动检测→用 `budget_tokens` | 正确识别并评分 ✅ |
| Claude 4.8 | 自动检测→用 `adaptive` | 正确识别并评分 ✅ |

## 代码变更

### claudeTester.ts
- ✅ 新增 `PurityReport.detectedGeneration` 字段
- ✅ 新增 `NEW_GEN_MODELS` 集合
- ✅ 新增 `OLD_GEN_MODELS` 集合
- ✅ 新增 `detectModelGeneration()` 函数

### testRunner.ts
- ✅ 导入新增的检测函数和模型集合
- ✅ `runAllTests()` 开始时执行检测
- ✅ Test 3（Thinking）改为自适应：
  - 新代→ adaptive + effort: "high"
  - 旧代→ enabled + budget_tokens: 1024
- ✅ Test 4（Cache）改为自适应：
  - 新代→ 512 token 最小值
  - 旧代→ 1024 token 最小值
- ✅ Test 4 描述文案加入模型代数标签
- ✅ `computePurityReport()` 接收 `detectedGeneration` 参数
- ✅ 返回 results 时附加 `detectedGeneration`

### App.tsx
- ✅ `computePurityReport()` 调用传入 `detectedGeneration`

## 待处理（Phase 2 / 3 / 4）

### Phase 2B：Summarized Thinking Display（新增探针）
- 测试 `thinking.display: "summarized"` 参数
- 验证是否返回摘要而非完整思考块
- 仅新代模型支持

### Phase 2D：温度兼容性验证（新增探针）
- 测试 thinking + 任意温度的组合
- 新代模型应返回 200
- 旧代模型（≤4.6）应返回 400

### Phase 3：评分逻辑重写
- 根据 `detectedGeneration` 分别评分
- 新代权重：Adaptive 40% + Summarized 20% + ...
- 旧代权重：Extended 35% + Signature 25% + ...

### Phase 4：UI 增强
- 报告顶部显示 `[新代 Adaptive]` 或 `[旧代 Extended]`
- 动态文案适配
- Bedrock 概率重新计算

## 验证方式

1. **新代模型测试**
   ```
   Base URL: 任何 Bedrock 中转站
   Model: claude-opus-5-5 或 claude-sonnet-5-5
   预期：Thinking 探针返回 adaptive block，score 100
   ```

2. **旧代模型测试**
   ```
   Base URL: 任何中转站
   Model: claude-opus-4-5 或 claude-sonnet-4-6
   预期：Thinking 探针返回 extended block with signature，score 100
   ```

3. **缓存精准性**
   ```
   新代模型缓存最小值应为 512
   旧代模型缓存最小值应为 1024
   ```

## 类型安全

✅ TypeScript `tsc --noEmit` 通过，无编译错误

## 下一步

在主分支上合并此 PR，然后依次实现 Phase 2B、2D、3、4。
