# 🚀 Phase 5 快速参考指南

## 功能一览

### 快速预设中转站
在主界面找到 **"🚀 快速预设中转站"** 面板，点击任何按钮一键切换：

| 按钮 | 中转站 | Base URL | 用途 |
|-----|------|---------|------|
| 🔄 omove.ai | omove.ai | https://api.omove.ai | 通用中转 |
| 🔄 ccmax | ccmax | https://api.ccmax.ai | 高性能中转 |
| 🔐 Claude 官方 API | Anthropic | https://api.anthropic.com | 官方直连 |

## 快速开始

```bash
# 1. 启动开发服务器
npm run dev

# 2. 启动后端（另一个终端）
npm run server

# 3. 访问应用
http://localhost:5173
```

## 使用步骤

1. 点击预设按钮 → Base URL 自动填充
2. 输入 API Key → 或使用预设的 Key
3. 看到连接状态 → ✅ 在线 或 ⚠️ 离线
4. 点击"拉取模型" → 获取支持的模型列表
5. 选择模型并测试 → 开始纯净度检测

## API 端点参考

### 获取中转站信息
```bash
POST /api/relay-info
{
  "baseUrl": "https://api.ccmax.ai",
  "apiKey": "sk-..."
}
```

### 代理请求
```bash
POST /api/claude-proxy
{
  "baseUrl": "https://api.ccmax.ai",
  "apiKey": "sk-...",
  "protocol": "anthropic",
  "endpoint": "/v1/messages",
  "body": { ... }
}
```

### 获取模型列表
```bash
POST /api/fetch-models
{
  "baseUrl": "https://api.ccmax.ai",
  "apiKey": "sk-..."
}
```

## 文件位置速览

| 功能 | 文件 | 行数 |
|-----|-----|-----|
| 前端 UI | src/App.tsx | +80 |
| 核心逻辑 | src/services/claudeTester.ts | +50 |
| 后端 API | server.ts | +100 |
| 测试 | src/services/claudeTester.test.ts | 104 |
| 用户指南 | RELAY_PRESETS.md | 125 |
| 部署指南 | DEPLOYMENT_GUIDE.md | 280 |

## 故障排查速记

| 问题 | 解决方案 |
|-----|--------|
| 按钮无反应 | 重启 `npm run dev` |
| 连接状态无法检查 | 检查后端是否运行 |
| 模型列表为空 | 检查 API Key 有效性 |
| ccmax 显示离线 | 尝试其他中转站 |

## 添加新预设

编辑 `src/services/claudeTester.ts`：

```typescript
export const RELAY_PRESETS: RelayPreset[] = [
  // ... 现有预设
  {
    name: '新中转站',
    baseUrl: 'https://api.example.com',
    description: '描述信息',
    category: 'relay'
  }
]
```

## 关键代码片段

### 获取中转站信息（前端）
```typescript
const info = await fetchRelayInfo(baseUrl, apiKey);
```

### 检测中转站类型（后端）
```typescript
if (cleanBase.includes('ccmax')) relayType = 'ccmax'
```

### 自动填充 URL（前端）
```typescript
onClick={() => {
  setBaseUrl(preset.baseUrl);
  if (preset.apiKey) setApiKey(preset.apiKey);
}}
```

## 生产检查清单

- [ ] 删除演示 API Key
- [ ] 启用 HTTPS
- [ ] 配置环境变量
- [ ] 运行完整测试
- [ ] 检查性能指标
- [ ] 验证所有预设

## 相关文档

- 📖 [RELAY_PRESETS.md](./RELAY_PRESETS.md) - 用户指南
- 🔧 [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md) - 部署指南
- 📋 [PHASE_5_SUMMARY.md](./PHASE_5_SUMMARY.md) - 技术文档
- ✅ [PHASE_5_CHECKLIST.md](./PHASE_5_CHECKLIST.md) - 完成清单
- 📊 [FINAL_REPORT.md](./FINAL_REPORT.md) - 最终报告

## 快速命令

```bash
# 开发
npm run dev              # 启动前端
npm run server           # 启动后端
npm test                 # 运行测试

# 构建
npm run build            # 生产构建

# 查看提交
git log --oneline -6     # 查看最近提交
git show HEAD            # 查看最新提交详情

# 中转站测试
curl -X POST http://localhost:3000/api/relay-info \
  -H "Content-Type: application/json" \
  -d '{"baseUrl": "https://api.ccmax.ai"}'
```

## 支持的中转站协议

- ✅ **Anthropic Protocol** - `/v1/messages`
- ✅ **OpenAI Compatible** - `/v1/chat/completions`
- ✅ **Custom Formats** - `/v1/models`

## 状态图标速记

| 图标 | 含义 | 颜色 |
|-----|------|------|
| ✅ | 在线且连接成功 | 绿色 |
| ⚠️ | 可能离线或超时 | 黄色 |
| ❌ | 连接失败 | 红色 |
| 🔄 | 中转站 | 蓝色 |
| 🔐 | 官方 API | 紫色 |

## 常见配置

### 默认 omove.ai
在 `src/App.tsx` 中：
```typescript
const [baseUrl, setBaseUrl] = useState('https://api.omove.ai');
```

### 默认 ccmax
在 `src/App.tsx` 中：
```typescript
const [baseUrl, setBaseUrl] = useState('https://api.ccmax.ai');
```

### 默认官方 API
在 `src/App.tsx` 中：
```typescript
const [baseUrl, setBaseUrl] = useState('https://api.anthropic.com');
```

## 调试技巧

### 启用详细日志
在浏览器控制台：
```javascript
// 查看最后一个请求
console.log(localStorage.lastRelayUsed)

// 查看中转站信息
console.log(relayInfo)
```

### 服务器日志
添加到 `server.ts`：
```typescript
console.log(`[${new Date().toISOString()}] Proxy: ${protocol} ${targetUrl}`)
```

---

**版本**: Phase 5  
**最后更新**: 2024-11-03  
**快速参考卡**: v1.0
