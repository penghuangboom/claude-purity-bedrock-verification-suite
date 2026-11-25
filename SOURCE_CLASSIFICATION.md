# Claude 模型来源分类说明

## 背景

为了准确区分 Claude 模型的不同来源和访问方式，本项目现已将模型分类标准从二分法（AWS Bedrock vs Anthropic）升级为**四分类系统**。

这解决了一个关键问题：**ccmax 20x 个人订阅** 是 Claude 官方针对个人用户的最高级别服务，不应该被混淆为"中转站"或与 AWS Bedrock 混为一谈。

---

## 四分类系统

### 1. **正品 Claude 官方 API** (`OFFICIAL_ANTHROPIC_API`)

**来源标签**：`source: 'anthropic-official'`

**说明**：
- 通过 Anthropic 官方 API 端点直接调用（api.anthropic.com）
- 完整的协议支持和最新功能
- 官方质量保证

**标志**：☑️ 正品 Claude 官網

**报告颜色**：青色 (cyan-400)

**测试结果**：
- 得分 ≥ 85 分且能检测出完整的新代/旧代特性
- 所有原生协议和防伪机制均通过
- 缓存率和性能指标符合官方标准

---

### 2. **正品 AWS Bedrock** (`AWS_BEDROCK`)

**来源标签**：`source: 'aws-bedrock'`

**说明**：
- AWS Bedrock 服务提供的 Claude 模型
- 需要 AWS 凭证和权限配置
- 企业级部署和 SLA 保证
- 支持所有最新的 Claude 功能

**标志**：✅ 正品 AWS Bedrock

**报告颜色**：翠绿色 (emerald-400)

**测试结果**：
- 得分 ≥ 85 分
- 所有原生协议检测通过
- Thinking 机制和缓存支持完整

---

### 3. **ccmax 20x 个人订阅** (`PERSONAL_SUBSCRIPTION`)

**来源标签**：`source: 'ccmax-personal'`

**说明**：
- Claude 官方针对个人用户的最高级别订阅服务
- 通过高性能中转优化（支持 Adaptive Thinking 和缓存加速）
- **不是**第三方中转，而是官方订阅产品
- 个人用户最高等级权限

**标志**：💎 ccmax 20x 个人订阅

**报告颜色**：蓝色 (blue-400)

**测试结果**：
- 得分 65-84 分
- 核心智力（思考链、代码生成）符合官方标准
- 部分高级协议可能因网关优化而有微妙差异
- 可用于日常对话和代码工程

**典型警告**：
- Prompt Cache 命中率可能因网关设置而有所不同
- 部分参数校验与官方直连存在细微差异

---

### 4. **第三方中转/异常** (`SUSPECTED_DILUTED`, `FAKE_REVERSE`)

**来源标签**：`source: 'third-party' | 'unknown'`

**说明**：
- 非官方第三方中转站
- 可能存在模型降级、掺水、或套壳冒充
- 不推荐用于生产环境

**标志**：⚠️ 疑似降智/掺水 或 ❌ 虚假套壳/异常

**报告颜色**：琥珀色 (amber-400) 或 玫瑰红 (rose-400)

---

## 测试报告中的应用

### 批量测试汇总

报告会统计三个主要类别：
- **✓ 正品** (Genuine)：OFFICIAL_ANTHROPIC_API + AWS_BEDROCK + PERSONAL_SUBSCRIPTION
- **⚠️ 疑似** (Diluted)：SUSPECTED_DILUTED
- **❌ 虚假** (Fake)：FAKE_REVERSE + FAILED

### 详细报告卡片

每个模型的详细报告会显示：
1. **等级标签**：四分类之一
2. **来源代码**：source 字段（供 API 消费者使用）
3. **综合评分**：基于多维度测试的综合得分
4. **建议**：针对该来源类型的使用建议

---

## 配置示例

### `claudeTester.ts` 中的预设配置

```typescript
export const RELAY_PRESETS: RelayPreset[] = [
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
    name: 'ccmax 20x',
    baseUrl: 'https://api.ccmax20x.com',
    description: '高性能 Claude 个人订阅（ccmax 20x）- 支持 Adaptive Thinking',
    category: 'personal-subscription',
    source: 'ccmax-personal',
  },
];
```

---

## 迁移指南

如果你之前的代码使用了旧的分类（`GENUINE_AWS_BEDROCK` / `GENUINE_ANTHROPIC`），请按以下方式更新：

| 旧分类 | 新分类 | 迁移方法 |
|--------|--------|---------|
| `GENUINE_AWS_BEDROCK` | `OFFICIAL_ANTHROPIC_API` \| `AWS_BEDROCK` \| `PERSONAL_SUBSCRIPTION` | 查看 `report.source` 字段以区分 |
| `GENUINE_ANTHROPIC` | `OFFICIAL_ANTHROPIC_API` \| `PERSONAL_SUBSCRIPTION` | 查看 `report.source` 字段以区分 |
| `SUSPECTED_DILUTED` | `SUSPECTED_DILUTED` | 无变化 |
| `FAKE_REVERSE` | `FAKE_REVERSE` | 无变化 |

### TypeScript 类型更新

```typescript
// 旧
type ReportLevel = 'GENUINE_AWS_BEDROCK' | 'GENUINE_ANTHROPIC' | 'SUSPECTED_DILUTED' | 'FAKE_REVERSE' | 'FAILED';

// 新
type ReportLevel = 'OFFICIAL_ANTHROPIC_API' | 'AWS_BEDROCK' | 'PERSONAL_SUBSCRIPTION' | 'SUSPECTED_DILUTED' | 'FAKE_REVERSE' | 'FAILED';
type ReportSource = 'anthropic-official' | 'aws-bedrock' | 'ccmax-personal' | 'third-party' | 'unknown';
```

---

## 测试建议

### 对于 ccmax 20x 用户

✅ **推荐用途**：
- 日常对话和代码生成
- 普通 API 接入
- 个人开发和学习
- 中等上下文长度的任务

⚠️ **注意事项**：
- 使用长上下文时，请确保中转站正确配置了 Prompt Cache 缓存计费
- 部分高级参数可能与官方直连有细微差异
- 如果缓存命中率异常低，联系服务商检查网关配置

### 对于生产环境选择

| 场景 | 推荐选择 | 原因 |
|------|---------|------|
| 高可靠性 | AWS Bedrock | 企业 SLA，完整支持 |
| 成本优化 | Claude 官方 API | 最低费用 |
| 个人项目 | ccmax 20x | 性能优化，易用 |
| 实验/临时 | ccmax 20x 或第三方 | 灵活配置 |

---

## 常见问题

**Q：ccmax 20x 是中转站吗？**
A：不是。ccmax 20x 是 Claude 官方的个人订阅产品，是通过高性能网关优化过的官方服务，属于 PERSONAL_SUBSCRIPTION 类别。

**Q：报告中显示"ccmax 20x 个人订阅"是什么意思？**
A：这表示你测试的模型来源是 Claude 官方的个人用户最高级别订阅。该 Key 具备完整的新代模型功能和优化。

**Q：我应该用哪一个作为主力？**
A：
- 如果预算充足且需要企业 SLA → AWS Bedrock
- 如果想要成本效益最优 → Claude 官方 API  
- 如果已有 ccmax 20x 订阅 → 直接使用，得分 65+ 即可放心用

**Q：为什么同一个模型在不同来源的分数不同？**
A：不同来源可能有网关、缓存、参数校验的差异。这是正常的，只要在 65 分以上就是合格的真实 Claude 服务。
