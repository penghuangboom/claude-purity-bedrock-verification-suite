# 中转站功能验证指南

## 🚀 快速开始

### 1. 启动项目
```bash
npm run dev
```

等待看到:
```
Server is running at http://0.0.0.0:3000
```

### 2. 测试中转站 API

#### 方式 A: 使用测试脚本（推荐）
```bash
node test-relay-stations.js
```

#### 方式 B: 手动测试

**获取所有中转站**:
```bash
curl http://localhost:3000/api/relay-stations
```

**获取 ccmax 20x 配置**:
```bash
curl http://localhost:3000/api/relay-stations/ccmax20x
```

**获取 Claude 官方转 API 配置**:
```bash
curl http://localhost:3000/api/relay-stations/official-converter
```

**检测 ccmax 20x 中转站**:
```bash
curl -X POST http://localhost:3000/api/relay-info \
  -H "Content-Type: application/json" \
  -d '{
    "baseUrl": "https://api.ccmax20x.com",
    "apiKey": "your-api-key"
  }'
```

**检测 Claude 官方转 API**:
```bash
curl -X POST http://localhost:3000/api/relay-info \
  -H "Content-Type: application/json" \
  -d '{
    "baseUrl": "https://api.official-converter.com",
    "apiKey": "your-api-key"
  }'
```

### 3. 前端验证

1. 打开浏览器: http://localhost:5173
2. 找到 "🚀 快速预设中转站" 面板
3. 点击 "🔄 ccmax 20x" 按钮
   - Base URL 应自动填充为 `https://api.ccmax20x.com`
   - 应显示连接状态提示
4. 点击 "🔐 Claude 官方转 API" 按钮
   - Base URL 应自动填充为 `https://api.official-converter.com`
   - 应显示连接状态提示

## ✅ 预期结果

### 后端 API 测试

**`/api/relay-stations` 应返回**:
```json
{
  "total": 3,
  "stations": [
    {
      "id": "ccmax20x",
      "name": "ccmax 20x",
      "protocols": ["anthropic"],
      "hasSpecialHeaders": true
    },
    {
      "id": "official-converter",
      "name": "Claude 官方转 API",
      "protocols": ["anthropic"],
      "hasSpecialHeaders": true
    },
    {
      "id": "omove",
      "name": "omove.ai",
      "protocols": ["anthropic"],
      "hasSpecialHeaders": false
    }
  ],
  "timestamp": "..."
}
```

**`/api/relay-stations/ccmax20x` 应返回**:
```json
{
  "id": "ccmax20x",
  "name": "ccmax 20x",
  "specialHeaders": {
    "User-Agent": "Claude-Purity-Guard/2.0",
    "X-Client-Version": "2.0"
  },
  "supportedProtocols": ["anthropic"],
  "description": "高性能 Claude 中转（ccmax 20x）"
}
```

**`/api/relay-stations/official-converter` 应返回**:
```json
{
  "id": "official-converter",
  "name": "Claude 官方转 API",
  "specialHeaders": {
    "X-Relay-Type": "claude-official",
    "X-Client-Version": "1.0"
  },
  "supportedProtocols": ["anthropic"],
  "description": "Claude 官方 API 转换器"
}
```

### 前端验证

- ✅ 快速预设按钮能正确填充 Base URL
- ✅ 连接状态实时显示
- ✅ 可以拉取模型列表
- ✅ 可以进行纯净度测试

## 🔧 故障排查

### 问题 1: API 返回 404

**原因**: 中转站 ID 拼写错误或中转站不存在

**解决**: 
1. 检查中转站 ID (ccmax20x / official-converter / omove)
2. 使用 `/api/relay-stations` 查看可用的中转站

### 问题 2: 特殊请求头未被应用

**原因**: Base URL 中转站标识未被正确识别

**解决**:
1. 确保 Base URL 包含正确的标识符
   - ccmax 20x: URL 中包含 `ccmax20x`
   - 官方转换器: URL 中包含 `official-converter`
2. Base URL 应为小写

### 问题 3: 连接状态显示离线

**原因**: 中转站实际上不可达或认证失败

**解决**:
1. 检查 API Key 是否正确
2. 检查网络连接
3. 检查中转站是否真实存在和运行中

## 📊 测试检查清单

- [ ] 后端服务正常启动 (3000 端口)
- [ ] 前端应用可访问 (5173 端口)
- [ ] `/api/relay-stations` 返回 3 个中转站
- [ ] 可以查询 ccmax 20x 配置
- [ ] 可以查询 Claude 官方转 API 配置
- [ ] ccmax 20x 按钮工作正常
- [ ] Claude 官方转 API 按钮工作正常
- [ ] 能拉取模型列表（使用真实的 API Key）
- [ ] 能进行纯净度测试（使用真实的 API Key）

## 📝 相关文件

- 后端代码: [server.ts](./server.ts)
- 前端代码: [src/services/claudeTester.ts](./src/services/claudeTester.ts)
- 测试脚本: [test-relay-stations.js](./test-relay-stations.js)
- 文档: [PHASE_6_1_ENHANCEMENTS.md](./PHASE_6_1_ENHANCEMENTS.md)

## 🎯 下一步

1. 使用真实的 API Key 测试实际的中转站连接
2. 验证模型列表拉取
3. 验证纯净度检测功能
4. 对比不同中转站的性能差异

---

**最后更新**: 2024-11-03  
**版本**: Phase 6.1
