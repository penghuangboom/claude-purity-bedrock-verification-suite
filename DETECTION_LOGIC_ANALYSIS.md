# 🔍 系统如何区分三个来源的判断逻辑

## 问题

系统是**如何判断一个 API Key 的来源**是：
- 🔐 Claude 官方 API
- 🔐 AWS Bedrock
- 🔄 ccmax 20x

的？

---

## 答案：基于 URL 的简单文本匹配

### 核心判断逻辑 [server.ts L223-239]

```typescript
function detectRelayType(baseUrl: string): string {
  const cleanBase = baseUrl.toLowerCase();
  
  if (cleanBase.includes('anthropic.com'))          → 官方 API
  if (cleanBase.includes('ccmax20x'))               → ccmax 20x
  if (cleanBase.includes('official-converter'))     → Claude 官方转 API
  if (cleanBase.includes('ccmax'))                  → 旧版 ccmax
  if (cleanBase.includes('omove'))                  → omove.ai
  if (cleanBase.includes('bedrock'))                → AWS Bedrock (未实现)
  
  return 'unknown'
}
```

### 具体判断表

| 输入 URL | 检测结果 | 标签 | 图标 |
|---------|---------|------|------|
| `https://api.anthropic.com` | `official` | 🔐 Claude 官方 API | 锁 |
| `https://api.ccmax20x.com` | `ccmax20x` | 🔄 ccmax 20x | 循环 |
| `https://api.official-converter.com` | `official-converter` | 🔐 Claude 官方转 API | 锁 |
| `https://api.omove.ai` | `omove` | 🔄 omove.ai | 循环 |
| `https://bedrock-runtime.amazonaws.com` | `unknown` | ❌ 未检测 | ❌ |
| `https://api.other.com` | `unknown` | ❌ 未知 | ❌ |

---

## ⚠️ 严重问题：AWS Bedrock 未检测！

### 当前问题

```typescript
// server.ts L223-239 中的检测逻辑：

if (cleanBase.includes('anthropic.com')) {        ✓ 检测官方
} else if (cleanBase.includes('ccmax20x')) {      ✓ 检测 ccmax
} else if (cleanBase.includes('official-converter')) {  ✓ 检测官方转
} else if (cleanBase.includes('omove')) {         ✓ 检测 omove
}
// ❌ 没有 AWS Bedrock 的检测！
```

### AWS Bedrock URL 的问题

AWS Bedrock 的 API 端点是：
```
https://bedrock-runtime.us-east-1.amazonaws.com
https://bedrock-runtime.us-west-2.amazonaws.com
https://bedrock-runtime.<region>.amazonaws.com
```

现在的代码**完全检测不到**它！

```typescript
// ❌ 当用户输入 AWS Bedrock URL 时：
baseUrl = 'https://bedrock-runtime.us-east-1.amazonaws.com'
cleanBase.includes('bedrock') → false (没有这个检查!)
cleanBase.includes('anthropic.com') → false
cleanBase.includes('ccmax20x') → false
...
result = 'unknown' ❌
```

---

## 🔧 需要修复

### 修复方案：添加 AWS Bedrock 检测

**文件**：[server.ts](server.ts) L224

**修改**：

```typescript
function detectRelayType(baseUrl: string): string {
  const cleanBase = baseUrl.toLowerCase();
  
  // 官方 API
  if (cleanBase.includes('anthropic.com')) 
    return 'anthropic';
  
  // AWS Bedrock ← 新增
  if (cleanBase.includes('bedrock') || cleanBase.includes('amazonaws.com'))
    return 'aws-bedrock';
  
  // ccmax 20x
  if (cleanBase.includes('ccmax20x')) 
    return 'ccmax20x';
  
  // 官方转换器
  if (cleanBase.includes('official-converter')) 
    return 'official-converter';
  
  // 旧版 ccmax
  if (cleanBase.includes('ccmax')) 
    return 'ccmax';
  
  // omove
  if (cleanBase.includes('omove')) 
    return 'omove';
  
  return 'unknown';
}
```

**同时更新** [server.ts L224-239] 的 relay-info 检测：

```typescript
app.post('/api/relay-info', async (req, res) => {
  const { baseUrl, apiKey } = req.body;
  const cleanBase = baseUrl.replace(/\/+$/, '').toLowerCase();
  
  const infoData: Record<string, any> = {
    baseUrl: cleanBase,
    relayType: 'unknown',
    isHealthy: false,
    supportedProtocol: [],
  };

  // 官方 API
  if (cleanBase.includes('anthropic.com')) {
    infoData.relayType = 'official';
    infoData.description = 'Anthropic 官方 Claude API';
  }
  // AWS Bedrock ← 新增
  else if (cleanBase.includes('bedrock') || cleanBase.includes('amazonaws.com')) {
    infoData.relayType = 'aws-bedrock';
    infoData.description = 'AWS Bedrock Claude 服务';
  }
  // ccmax 20x
  else if (cleanBase.includes('ccmax20x')) {
    infoData.relayType = 'ccmax20x';
    infoData.description = '高性能 Claude 中转（ccmax 20x）';
  }
  // 官方转换器
  else if (cleanBase.includes('official-converter')) {
    infoData.relayType = 'official-converter';
    infoData.description = 'Claude 官方 API 转换器';
  }
  // ...其他
});
```

---

## 📊 当前检测覆盖率

| 来源 | 检测 | 状态 |
|------|------|------|
| Claude 官方 API | ✓ | 工作正常 |
| AWS Bedrock | ❌ | **不工作** |
| ccmax 20x | ✓ | 工作正常 |
| 其他中转 | ✓ | 工作正常 |

---

## 🎯 修复优先级

**🔴 高优先级**：AWS Bedrock 检测不工作，需要立即修复

### 修复步骤

1. 在 `detectRelayType()` 中添加 AWS 检测
2. 在 `/api/relay-info` 中添加 AWS 检测
3. 在 `RELAY_CONFIGS` 中添加 AWS 配置
4. 测试 AWS Bedrock URL 的检测
5. 更新报告生成逻辑

---

## 🔍 检测的局限性

### 当前方法的问题

```typescript
// 基于 URL 包含特定字符串
if (baseUrl.includes('ccmax20x')) → ccmax 20x
```

**局限性**：
- ❌ 如果用户输入了错误的 URL，系统无法判断
- ❌ 无法区分真正的 Bedrock vs 冒充的 Bedrock
- ❌ 无法通过 API 响应特征来判断

### 更好的判断方法（建议）

1. **URL 匹配**（目前）- 快速但不准确
2. **响应头分析** - 检查返回的 headers 中的标记
3. **模型特征检测** - 通过 Thinking 块、缓存等特性判断
4. **API 端点测试** - 测试特定端点是否存在

---

## 💡 示例场景

### 场景 1：用户输入 ccmax 20x URL

```
用户输入: https://api.ccmax20x.com
系统检测: baseUrl.includes('ccmax20x') → true
判断结果: 🔄 ccmax 20x
显示: "高性能 Claude 中转（ccmax 20x）"
```

✓ **工作正常**

### 场景 2：用户输入 AWS Bedrock URL

```
用户输入: https://bedrock-runtime.us-east-1.amazonaws.com
系统检测: baseUrl.includes('bedrock') → false ❌
系统检测: baseUrl.includes('anthropic.com') → false
系统检测: ...
判断结果: unknown
显示: "未知中转站"
```

❌ **不工作！**

### 场景 3：用户输入官方 API URL

```
用户输入: https://api.anthropic.com
系统检测: baseUrl.includes('anthropic.com') → true
判断结果: 🔐 Claude 官方 API
显示: "Anthropic 官方 Claude API"
```

✓ **工作正常**

---

## 📋 需要修改的文件

### 1. [server.ts](server.ts)

**第 1 处**：L32-40 的 `detectRelayType` 函数
- 添加 AWS Bedrock 检测

**第 2 处**：L224-239 的 relay-info 检测
- 添加 AWS Bedrock 的 if 分支

**第 3 处**：L2-27 的 RELAY_CONFIGS
- 添加 AWS Bedrock 配置（请求头等）

### 2. [claudeTester.ts](src/services/claudeTester.ts)

**检查** RELAY_PRESETS 中是否有 AWS Bedrock 的完整配置

### 3. [testRunner.ts](src/services/testRunner.ts)

**检查** 报告生成逻辑中的 AWS Bedrock 处理

---

## 总结

### 当前判断方式

✅ **基于 URL 文本匹配** - 简单快速  
❌ **缺少 AWS Bedrock 检测** - 严重问题  
⚠️ **容易被欺骗** - 如果用户输入错误的 URL

### 建议

1. **立即**：修复 AWS Bedrock 检测
2. **后续**：考虑基于 API 响应特征的更准确判断
3. **文档**：明确告诉用户正确的 URL 格式

