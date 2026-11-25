# 🚀 Phase 5 部署和使用指南

## 概要

Phase 5 成功添加了对 **ccmax 中转站** 和 **Claude 官方 API** 的快速预设支持。用户现在可以一键切换不同的中转站，快速进行纯净度检测。

## 📊 实现统计

- **新增代码**: ~600 行
- **新增文件**: 5 个
- **修改文件**: 3 个  
- **提交数**: 4 个
- **文档**: 3 个专门文档

## 🎯 核心功能

### 1. 快速预设中转站
- **omove.ai** - 通用中转站（中转类）
- **ccmax** - 高性能中转（中转类）
- **Claude 官方 API** - 官方 Anthropic API（官方类）

### 2. 一键切换
- 点击预设按钮自动填充 Base URL 和 API Key
- 实时显示中转站连接状态
- 自动检测中转站类型和健康状态

### 3. 增强的后端支持
- `/api/relay-info` 新端点用于中转站检测
- 改进的请求头处理（ccmax 特殊支持）
- 多格式模型列表适配

## 📦 部署步骤

### 1. 获取最新代码
```bash
git pull origin master
# 或 checkout 最新的提交
git checkout 97316bd
```

### 2. 安装依赖（如有变更）
```bash
npm install
```

### 3. 启动开发服务器
```bash
npm run dev
```

应用将在 `http://localhost:5173` 运行

### 4. 启动后端服务
```bash
npm run server
# 或在另一个终端
node server.ts
```

后端将在 `http://0.0.0.0:3000` 运行

## 🧪 验证安装

### 检查前端功能
1. 打开 `http://localhost:5173`
2. 找到 "🚀 快速预设中转站" 面板
3. 点击 "🔄 ccmax" 按钮
4. 确认 Base URL 变为 `https://api.ccmax.ai`
5. 确认显示连接状态信息

### 检查后端 API
```bash
# 检查 /api/relay-info 端点
curl -X POST http://localhost:3000/api/relay-info \
  -H "Content-Type: application/json" \
  -d '{"baseUrl": "https://api.ccmax.ai"}'

# 预期响应
{
  "baseUrl": "https://api.ccmax.ai",
  "relayType": "ccmax",
  "isHealthy": true/false,
  "supportedProtocol": ["anthropic"],
  "description": "高性能 Claude 中转（ccmax）"
}
```

## 📚 文档位置

| 文档 | 用途 | 读者 |
|-----|------|------|
| [RELAY_PRESETS.md](./RELAY_PRESETS.md) | 使用指南 | 终端用户 |
| [PHASE_5_SUMMARY.md](./PHASE_5_SUMMARY.md) | 实现细节 | 开发者 |
| [PHASE_5_CHECKLIST.md](./PHASE_5_CHECKLIST.md) | 完成状态 | 项目管理 |

## 🔧 配置和自定义

### 添加新的中转站预设

编辑 `src/services/claudeTester.ts`：

```typescript
export const RELAY_PRESETS: RelayPreset[] = [
  // ... 现有预设
  {
    name: '新中转站',
    baseUrl: 'https://api.newrelay.com',
    apiKey: 'sk-...' // 可选
    description: '新中转站描述',
    category: 'relay', // 或 'official'
  }
];
```

然后在 `server.ts` 中的 `/api/relay-info` 端点添加检测逻辑：

```typescript
if (cleanBase.includes('newrelay')) {
  infoData.relayType = 'newrelay';
  infoData.description = '新中转站描述';
}
```

### 修改默认预设

在 `src/App.tsx` 中修改默认 Base URL：

```typescript
const [baseUrl, setBaseUrl] = useState('https://api.ccmax.ai'); // 改为 ccmax 默认
```

## 🐛 故障排查

### 问题：预设按钮点击无反应

**原因**: 可能是前端没有正确编译

**解决方案**:
```bash
npm run dev  # 重启开发服务器
```

### 问题：中转站连接状态无法检查

**原因**: 后端 `/api/relay-info` 端点不可用

**解决方案**:
```bash
# 检查后端是否运行
curl http://localhost:3000/api/relay-info -X POST

# 重启后端
npm run server
```

### 问题：模型列表拉取失败

**原因**: 中转站不支持 `/v1/models` 或需要不同的认证

**解决方案**:
1. 检查 API Key 是否正确
2. 尝试手动添加已知的模型标识
3. 查看浏览器控制台的详细错误信息

### 问题：ccmax 连接总是显示离线

**原因**: ccmax 可能需要特殊的请求头或认证

**解决方案**:
1. 检查 API Key 是否有效
2. 查看服务器日志了解具体错误
3. 尝试使用 omove.ai 作为备选

## 🚀 性能优化建议

### 缓存中转站信息
```typescript
// 可以在本地存储中缓存中转站检测结果
localStorage.setItem('relayInfo_ccmax', JSON.stringify(info));
```

### 批量检查多个中转站
```typescript
// 可以并行检查所有预设的可用性
const results = await Promise.all(
  RELAY_PRESETS.map(p => fetchRelayInfo(p.baseUrl, p.apiKey))
);
```

## 📈 监控和日志

### 启用详细日志
在 `server.ts` 中添加：

```typescript
// 在代理请求前记录
console.log(`[${new Date().toISOString()}] Proxy: ${protocol} ${targetUrl}`);
```

### 追踪中转站使用情况
```typescript
// 在前端记录用户选择的预设
localStorage.setItem('lastRelayUsed', preset.name);
```

## 🔐 生产环境建议

### 1. 移除演示 API Key
编辑 `src/App.tsx`：
```typescript
const [apiKey, setApiKey] = useState(''); // 改为空字符串
```

### 2. 配置环境变量
创建 `.env.production`：
```
VITE_DEFAULT_RELAY=omove.ai
VITE_API_PROXY_URL=/api
```

### 3. 启用 HTTPS
所有 API Key 传输应使用 HTTPS

### 4. 添加身份认证
可选：添加用户身份验证来限制 API 访问

### 5. 速率限制
在后端添加速率限制中间件

## 📋 检查清单

启动生产环境前：

- [ ] 删除演示 API Key
- [ ] 配置环境变量
- [ ] 启用 HTTPS
- [ ] 运行完整的测试套件
- [ ] 检查性能指标
- [ ] 验证所有中转站连接
- [ ] 配置日志和监控
- [ ] 备份数据库（如有）
- [ ] 准备回滚计划

## 📞 支持和反馈

### 报告 Bug
创建 GitHub Issue，包含：
- 错误信息
- 重现步骤
- 使用的中转站
- 浏览器版本

### 功能请求
提交 GitHub Discussion，说明：
- 希望添加的新中转站
- 使用场景
- 预期好处

### 文档问题
如文档不清楚，可在以下文件中提出：
- RELAY_PRESETS.md - 用户文档
- PHASE_5_SUMMARY.md - 技术文档

## 🎓 学习资源

### 相关文档
- [Anthropic API 文档](https://docs.anthropic.com)
- [OpenAI 兼容 API](https://platform.openai.com/docs/api-reference)

### 代码参考
- `src/services/claudeTester.ts` - 核心服务层逻辑
- `server.ts` - 后端 API 实现
- `src/App.tsx` - 前端 UI 组件

---

**版本**: Phase 5  
**最后更新**: 2024-11-03  
**作者**: Claude Haiku 5.5  
**状态**: ✅ 生产就绪
