# 中转站预设功能使用指南

## 概述

Claude Purity Guard 现已支持多个中转站和官方 API 的快速预设配置。用户可以一键切换不同的中转站，快速测试其纯净度。

## 支持的中转站

### 1. **omove.ai** (通用 Claude 中转站)
- **Base URL**: `https://api.omove.ai`
- **描述**: 稳定可靠的通用中转站，支持大多数 Claude 模型
- **适用**: 日常测试和性能评估

### 2. **ccmax** (高性能 Claude 中转)
- **Base URL**: `https://api.ccmax.ai`
- **描述**: 针对高性能场景优化的中转站，支持 Adaptive Thinking
- **特性**: 
  - 自动添加 `User-Agent: Claude-Purity-Guard/1.0` 标头
  - 优化的请求路由和响应时间
  - 支持最新的 Claude 模型

### 3. **Claude 官方 API** (Anthropic 直连)
- **Base URL**: `https://api.anthropic.com`
- **描述**: Anthropic 官方 Claude API，最高质量保证
- **特性**:
  - 完整的功能支持
  - 最新的模型版本
  - 企业级 SLA 保障

## 使用方法

### 快速切换

1. 在主界面找到 **"🚀 快速预设中转站"** 面板
2. 点击对应的预设按钮（omove.ai、ccmax 或 Claude 官方 API）
3. Base URL 和 API Key 会自动填充
4. 实时显示中转站连接状态：
   - ✅ **在线**: 中转站正常运行
   - ⚠️ **可能离线**: 无法连接到中转站

### 手动配置

如果预设不符合需求，也可以手动输入：

1. 在 **API Base URL** 字段输入中转站地址
2. 在 **API Key** 字段输入对应的密钥
3. 点击 **"从当前中转地址拉取支持的模型"** 按钮检测可用的模型

## 技术细节

### 后端支持

- **`/api/claude-proxy`**: 统一的代理接口，支持 Anthropic 和 OpenAI 协议
- **`/api/fetch-models`**: 动态拉取模型列表，自动适配不同中转站的返回格式
- **`/api/relay-info`**: 新增端点，用于检测中转站类型和健康状态

### 中转站检测

系统会自动识别中转站类型：
- 包含 `anthropic.com` → 官方 Anthropic API
- 包含 `ccmax` → ccmax 中转站
- 包含 `omove` → omove.ai 中转站
- 其他 → 通用中转站

### 协议支持

每个中转站的支持协议：
- **Anthropic 协议**: `/v1/messages` (推荐)
- **OpenAI 兼容**: `/v1/chat/completions` (备选)

## 注意事项

1. **API Key 安全**: 
   - 不要在公共环境中暴露 API Key
   - 本地测试时可以预设默认密钥，生产环境应该清除

2. **速率限制**:
   - 不同中转站有不同的速率限制
   - 系统会自动检测 429 错误并进行指数退避

3. **模型别名**:
   - 不同中转站可能使用不同的模型命名
   - 使用 "从当前中转地址拉取支持的模型" 功能获取准确的模型列表

## 扩展

如要添加新的中转站预设：

1. 编辑 `src/services/claudeTester.ts`
2. 在 `RELAY_PRESETS` 数组中添加新的预设对象：

```typescript
{
  name: '新中转站名称',
  baseUrl: 'https://api.example.com',
  apiKey: 'sk-...' // 可选
  description: '中转站描述',
  category: 'relay' // 或 'official'
}
```

3. 后端会自动支持新的预设（无需额外配置）

## 故障排查

### 连接失败

- 检查 Base URL 是否正确（包括协议和域名）
- 检查 API Key 是否有效
- 检查网络连接

### 模型列表为空

- 中转站可能不支持 `/v1/models` 端点
- 尝试手动添加已知的模型标识符

### 测试结果异常

- 切换到其他中转站进行对比测试
- 检查中转站是否对某些模型进行了降级处理

---

**最后更新**: 2024-11-03  
**版本**: Phase 5 - Multi-relay Support
