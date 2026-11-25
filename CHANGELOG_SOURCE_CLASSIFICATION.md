# 更新摘要：Claude 模型来源分类升级

**日期**：2024-11-03  
**版本**：2.0  
**主题**：从二分类升级到四分类源标识系统

---

## 核心变更

### 类型定义更新

#### `PurityReport` 接口

```typescript
// 旧版
interface PurityReport {
  level: 'GENUINE_AWS_BEDROCK' | 'GENUINE_ANTHROPIC' | 'SUSPECTED_DILUTED' | 'FAKE_REVERSE' | 'FAILED';
}

// 新版
interface PurityReport {
  level: 'OFFICIAL_ANTHROPIC_API' | 'AWS_BEDROCK' | 'PERSONAL_SUBSCRIPTION' | 'SUSPECTED_DILUTED' | 'FAKE_REVERSE' | 'FAILED';
  source: 'anthropic-official' | 'aws-bedrock' | 'ccmax-personal' | 'third-party' | 'unknown';
}
```

#### `RelayPreset` 和 `RelayStationInfo` 接口

```typescript
// 新增字段
interface RelayPreset {
  category: 'relay' | 'official-api' | 'aws-bedrock' | 'personal-subscription';
  source: 'anthropic-official' | 'aws-bedrock' | 'ccmax-personal' | 'third-party';
}

interface RelayStationInfo {
  category: 'relay' | 'official-api' | 'aws-bedrock' | 'personal-subscription';
  source: 'anthropic-official' | 'aws-bedrock' | 'ccmax-personal' | 'third-party';
}
```

---

## 文件变更列表

### 1. [claudeTester.ts](src/services/claudeTester.ts)

**变更内容**：
- ✅ 更新 `PurityReport.level` 的类型定义（四个新等级）
- ✅ 新增 `PurityReport.source` 字段
- ✅ 扩展 `RelayPreset` 接口添加 `source` 字段
- ✅ 扩展 `RelayStationInfo` 接口添加 `source` 字段
- ✅ 更新 `RELAY_PRESETS` 配置：
  - ccmax 20x → `category: 'personal-subscription'`, `source: 'ccmax-personal'`
  - Claude 官方 API → `category: 'official-api'`, `source: 'anthropic-official'`
  - AWS Bedrock → `category: 'aws-bedrock'`, `source: 'aws-bedrock'`
  - omove.ai → `category: 'relay'`, `source: 'third-party'`
- ✅ 更新 `getRelayStationConfig()` 返回值和配置详情
- ✅ 更新 `fetchRelayInfo()` 返回类型，包含 `source` 和 `category` 字段

**核心改进**：
```typescript
// 标准化的四分类预设
{
  name: 'ccmax 20x',
  baseUrl: 'https://api.ccmax20x.com',
  description: '高性能 Claude 个人订阅（ccmax 20x）- 支持 Adaptive Thinking',
  category: 'personal-subscription',  // ← 新增
  source: 'ccmax-personal',            // ← 新增
}
```

### 2. [testRunner.ts](src/services/testRunner.ts)

**变更内容**：
- ✅ 更新报告生成逻辑中的 `level` 赋值：
  - `'GENUINE_AWS_BEDROCK'` → `'OFFICIAL_ANTHROPIC_API'`
  - `'GENUINE_ANTHROPIC'` → `'PERSONAL_SUBSCRIPTION'`（for ccmax）或 `'OFFICIAL_ANTHROPIC_API'`（for official）
  - 其他等级保持不变
- ✅ 新增 `source` 字段的设置逻辑：
  ```typescript
  let source: PurityReport['source'] = 'anthropic-official';
  // 根据分数和检测结果更新
  ```
- ✅ 更新报告文本内容，移除混淆的"AWS Bedrock"标签（现在更准确）

**得分和来源的映射**：
```typescript
if (totalScore >= 85) {
  level = 'OFFICIAL_ANTHROPIC_API';
  source = 'anthropic-official';  // ← 默认官方
} else if (totalScore >= 65) {
  level = 'PERSONAL_SUBSCRIPTION';
  source = 'ccmax-personal';      // ← 个人订阅
} else if (totalScore >= 40) {
  level = 'SUSPECTED_DILUTED';
  source = 'third-party';         // ← 第三方
}
```

### 3. [App.tsx](src/App.tsx)

**变更内容**：
- ✅ 更新表格展示逻辑（行979-1005）：
  - 从 2 分类（GENUINE_*）→ 4 分类（OFFICIAL_* / AWS_* / PERSONAL_*)
  - 新增颜色编码：
    - 官方 API：青色 (cyan)
    - AWS Bedrock：翠绿色 (emerald)
    - 个人订阅：蓝色 (blue)
    - 疑似/虚假：琥珀/红色
  - 新增标签文本：
    - `☑️ 正品 Claude 官網`
    - `✅ 正品 AWS Bedrock`
    - `💎 ccmax 20x 个人订阅`
- ✅ 更新汇总统计逻辑（行1037-1039）：
  - `genuineCount` 现在包含三个类别而非两个
- ✅ 更新详细报告卡片（行1118-1144）：
  - 扩展条件判断到 5 个分支（之前 4 个）
  - 更新所有标签、颜色、图标

**UI 变更示例**：
```typescript
// 旧
{rep.level === 'GENUINE_AWS_BEDROCK' && '✅ 正品 AWS Bedrock'}
{rep.level === 'GENUINE_ANTHROPIC' && '☑️ 正品 Claude 直转'}

// 新
{rep.level === 'OFFICIAL_ANTHROPIC_API' && '☑️ 正品 Claude 官網'}
{rep.level === 'AWS_BEDROCK' && '✅ 正品 AWS Bedrock'}
{rep.level === 'PERSONAL_SUBSCRIPTION' && '💎 ccmax 20x 个人订阅'}
```

---

## 功能改进

### 1. 更清晰的来源识别

| 指标 | 旧系统 | 新系统 |
|------|-------|-------|
| 区分维度 | 2 个（Bedrock vs Anthropic） | 4 个（+ 个人订阅 + 第三方） |
| 来源代码 | 隐含在 level 中 | 显式 `source` 字段 |
| ccmax 20x 标签 | 被归类为"relay" | 正确标记为 "personal-subscription" |
| API 消费 | 需要猜测来源 | 明确的 `source` 字段 |

### 2. 改进的用户指导

- ccmax 20x 用户：明确显示"个人订阅"标签，给出针对性建议
- 官方 API 用户：明确显示"官方 API"标签
- AWS 用户：保持"AWS Bedrock"标签
- 企业选型：基于 source 字段，更容易做决策

### 3. 测试报告更准确

不再将不同来源的模型混淆，每个等级有清晰的语义：
- ✅ **OFFICIAL_ANTHROPIC_API**：官方质量保证，完全支持
- ✅ **AWS_BEDROCK**：企业级部署，完全支持
- ✅ **PERSONAL_SUBSCRIPTION**：个人用户最高级别，部分网关优化
- ⚠️ **SUSPECTED_DILUTED**：非官方中转，可能有问题
- ❌ **FAKE_REVERSE**：假冒或严重问题

---

## 向后兼容性

### 破坏性变更

⚠️ 此更新包含**破坏性变更**，依赖旧等级的代码需要更新：

```typescript
// 旧代码需要更新
if (report.level === 'GENUINE_AWS_BEDROCK') { ... }
// 改为
if (report.level === 'OFFICIAL_ANTHROPIC_API' || 
    report.level === 'AWS_BEDROCK' ||
    report.level === 'PERSONAL_SUBSCRIPTION') { ... }

// 或使用新的 source 字段
if (['anthropic-official', 'aws-bedrock', 'ccmax-personal'].includes(report.source)) { ... }
```

### 迁移清单

- [ ] 更新所有 `level` 的比较代码
- [ ] 添加 `source` 字段的处理逻辑
- [ ] 测试 UI 中的所有 4 个新等级的渲染
- [ ] 更新文档和帮助文本
- [ ] 运行完整的集成测试

---

## 测试建议

### 单元测试

```typescript
// 验证四个等级都能正确赋值
expect(report.level).toMatch(/^(OFFICIAL_ANTHROPIC_API|AWS_BEDROCK|PERSONAL_SUBSCRIPTION|SUSPECTED_DILUTED|FAKE_REVERSE|FAILED)$/);
expect(report.source).toMatch(/^(anthropic-official|aws-bedrock|ccmax-personal|third-party|unknown)$/);
```

### 集成测试

1. 使用各类型的 API Key 测试（官方 / AWS / ccmax）
2. 验证报告中显示的标签正确
3. 验证汇总统计计数正确
4. 验证推荐文案准确

### 手动测试清单

- [ ] 官方 API Key 测试 → 应显示"正品 Claude 官網"
- [ ] AWS Bedrock Key 测试 → 应显示"正品 AWS Bedrock"
- [ ] ccmax 20x Key 测试 → 应显示"💎 ccmax 20x 个人订阅"
- [ ] 虚假 Key 测试 → 应显示"❌ 虚假套壳/异常"

---

## 文档

新增文档：[SOURCE_CLASSIFICATION.md](SOURCE_CLASSIFICATION.md)
- 详细说明四分类系统
- 包含测试建议和常见问题
- 迁移指南和配置示例

---

## 总结

此次升级提升了系统的**准确性**和**清晰性**，特别是对 ccmax 20x 个人订阅的正确识别。通过引入显式的 `source` 字段，API 消费者现在可以更准确地识别模型来源，做出更好的选择。
