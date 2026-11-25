# 🔍 当前区分方式分析

## 现状：预设按钮的区分

### 当前显示 (App.tsx L582-594)

```typescript
{RELAY_PRESETS.map((preset) => (
  <button>
    {preset.category === 'official-api' || preset.category === 'aws-bedrock' 
      ? '🔐'  // 锁图标 - 官方/AWS
      : '🔄'  // 循环图标 - 其他(ccmax/relay)
    } {preset.name}
  </button>
))}
```

### 问题分析

| 来源 | 显示 | 图标 | 样式 | 问题 |
|------|------|------|------|------|
| `Claude 官方 API` | 🔐 Claude 官方 API | 锁 | 通用灰色 | ✓ 清晰 |
| `AWS Bedrock` | 🔐 AWS Bedrock | 锁 | 通用灰色 | ✓ 清晰 |
| `ccmax 20x` | 🔄 ccmax 20x | 循环 | 通用灰色 | ❌ 不够突出 |
| 其他中转 | 🔄 omove.ai | 循环 | 通用灰色 | ✓ 可区分 |

### 现在的分类逻辑

```
官方 API        → 🔐 (官方来源)
AWS Bedrock     → 🔐 (官方来源)
ccmax 20x       → 🔄 (非官方来源) ← 不太准确！
其他中转        → 🔄 (非官方来源)
```

**问题**：ccmax 20x 是个人官方订阅，但被归到"非官方"类别

---

## 🎨 改进建议：更清晰的视觉区分

### 方案 1：按来源分类（推荐）

```typescript
const getPresetStyle = (preset: RelayPreset) => {
  switch (preset.source) {
    case 'anthropic-official':
      return { icon: '🔐', color: 'cyan', label: '官方' };
    case 'aws-bedrock':
      return { icon: '☁️', color: 'emerald', label: 'AWS' };
    case 'ccmax-personal':
      return { icon: '💎', color: 'blue', label: '个人订阅' };
    case 'third-party':
      return { icon: '🔄', color: 'amber', label: '第三方' };
    default:
      return { icon: '⚠️', color: 'slate', label: '未知' };
  }
};
```

**效果**：
```
🔐 Claude 官方 API    (青色，有背景)
☁️  AWS Bedrock      (翠绿色，有背景)
💎 ccmax 20x        (蓝色，有背景) ← 突出显示
🔄 omove.ai         (琥珀色，通用)
```

### 方案 2：使用徽章标签

```typescript
<button>
  <span>{preset.name}</span>
  <span className={`ml-2 px-2 py-0.5 text-xs rounded-full ${
    preset.source === 'anthropic-official' ? 'bg-cyan-500/20 text-cyan-300' :
    preset.source === 'aws-bedrock' ? 'bg-emerald-500/20 text-emerald-300' :
    preset.source === 'ccmax-personal' ? 'bg-blue-500/20 text-blue-300' :
    'bg-amber-500/20 text-amber-300'
  }`}>
    {preset.source === 'anthropic-official' ? 'Official' :
     preset.source === 'aws-bedrock' ? 'AWS' :
     preset.source === 'ccmax-personal' ? 'Premium' :
     'Relay'}
  </span>
</button>
```

**效果**：
```
Claude 官方 API  [Official]   ← 青色徽章
AWS Bedrock     [AWS]        ← 翠绿徽章
ccmax 20x       [Premium]    ← 蓝色徽章
omove.ai        [Relay]      ← 琥珀徽章
```

---

## 📊 测试报告中的区分

### 汇总显示

```
✓ 正品测试结果 (3 个)
├─ ☑️  官方 API: 3 个通过
├─ ✅ AWS: 0 个通过
└─ 💎 个人订阅: 0 个通过

⚠️ 疑似问题 (0 个)

❌ 虚假/异常 (0 个)
```

### 详细卡片显示

每个报告清晰显示来源：

```
模型: claude-opus-5
来源: 💎 ccmax 20x 个人订阅 (source: ccmax-personal)
等级: PERSONAL_SUBSCRIPTION
得分: 72/100
```

---

## 🔧 现有的区分机制

### 1. 数据层 (claudeTester.ts)

```typescript
// RELAY_PRESETS 中已有明确定义
{
  name: 'ccmax 20x',
  category: 'personal-subscription',
  source: 'ccmax-personal',
  description: '高性能 Claude 个人订阅（ccmax 20x）'
}
```

✓ 数据结构清晰

### 2. 报告层 (testRunner.ts)

```typescript
// 根据测试结果赋值
if (totalScore >= 85) {
  level = 'OFFICIAL_ANTHROPIC_API';
  source = 'anthropic-official';
} else if (totalScore >= 65) {
  level = 'PERSONAL_SUBSCRIPTION';
  source = 'ccmax-personal';  // ← 明确标记
}
```

✓ 报告清晰标记来源

### 3. UI 层 (App.tsx)

```typescript
// 表格显示
rep.level === 'PERSONAL_SUBSCRIPTION'
  ? '💎 ccmax 20x 个人订阅'

// 详细卡片
activeReport.source === 'ccmax-personal'
  ? '💎 个人订阅通道'
```

✓ UI 中已区分

---

## 💡 建议改进

### 优先级 1：增强预设按钮区分

将预设按钮改为：

```
🔐 Claude 官方 API  [Official]
☁️  AWS Bedrock     [AWS]
💎 ccmax 20x       [Premium]
🔄 omove.ai        [Relay]
```

**代码修改** (App.tsx L582-594)

```typescript
{RELAY_PRESETS.map((preset) => {
  const config = {
    'anthropic-official': { icon: '🔐', badge: 'Official', color: 'cyan' },
    'aws-bedrock': { icon: '☁️', badge: 'AWS', color: 'emerald' },
    'ccmax-personal': { icon: '💎', badge: 'Premium', color: 'blue' },
    'third-party': { icon: '🔄', badge: 'Relay', color: 'amber' },
  }[preset.source] || { icon: '❓', badge: 'Unknown', color: 'slate' };

  return (
    <button
      className={`px-3 py-1.5 rounded-lg bg-${config.color}-900/20 
                  border border-${config.color}-500/30 
                  hover:bg-${config.color}-900/30 
                  text-${config.color}-300`}
    >
      {config.icon} {preset.name}
      <span className={`ml-2 text-xs text-${config.color}-300/70`}>
        [{config.badge}]
      </span>
    </button>
  );
})}
```

### 优先级 2：测试结果中增强来源显示

在表格中添加"来源"列：

```
模型名称          | 得分 | 来源 | 结果 | 操作
claude-opus-5    | 85分 | 💎 ccmax 20x | ✅ 正品 | 详情
claude-sonnet-5  | 92分 | 🔐 官方 API  | ✅ 正品 | 详情
```

---

## 📋 总结

### 现状

✓ **数据层**：完全区分（source 字段）  
✓ **报告层**：完全区分（level + source）  
⚠️ **UI 层**：部分区分（预设按钮可更清晰）

### 建议

1. **即时改进**：增强预设按钮的视觉区分
2. **进阶改进**：在测试结果表中显示来源列

### 当前足够吗？

✓ **足够**：用户已能通过测试结果清楚看到来源  
⚠️ **可改进**：预设按钮的区分度还可以提高

---

## 🎯 你想要的效果？

请告诉我你想要的改进方向：

- [ ] 增强预设按钮的视觉区分
- [ ] 在测试结果表中显示来源列
- [ ] 在汇总统计中按来源分组显示
- [ ] 其他建议？

