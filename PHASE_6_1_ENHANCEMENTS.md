# Phase 6.1: 中转站支持增强

## 功能增强

### 1. 中转站配置映射
添加了中转站配置系统，统一管理所有中转站的：
- 特殊请求头
- 支持的协议
- 描述信息

```typescript
const RELAY_CONFIGS = {
  'ccmax20x': {
    name: 'ccmax 20x',
    specialHeaders: { 'User-Agent': 'Claude-Purity-Guard/2.0', ... },
    supportedProtocols: ['anthropic'],
  },
  'official-converter': {
    name: 'Claude 官方转 API',
    specialHeaders: { 'X-Relay-Type': 'claude-official', ... },
    supportedProtocols: ['anthropic'],
  },
  // ...
}
```

### 2. 中转站自动检测
新增 `detectRelayType()` 函数，根据 URL 自动识别中转站类型

```typescript
function detectRelayType(baseUrl: string): string {
  if (baseUrl.includes('ccmax20x')) return 'ccmax20x'
  if (baseUrl.includes('official-converter')) return 'official-converter'
  // ...
}
```

### 3. 特殊请求头自动应用
新增 `getRelaySpecialHeaders()` 函数，自动为请求添加对应的特殊请求头

```typescript
function getRelaySpecialHeaders(baseUrl: string): Record<string, string> {
  const relayType = detectRelayType(baseUrl);
  const config = RELAY_CONFIGS[relayType];
  return config?.specialHeaders || {};
}
```

### 4. 新增 API 端点

#### `/api/relay-stations` (GET)
获取所有支持的中转站列表

**响应示例**:
```json
{
  "total": 3,
  "stations": [
    {
      "id": "ccmax20x",
      "name": "ccmax 20x",
      "description": "高性能 Claude 中转（ccmax 20x）",
      "protocols": ["anthropic"],
      "hasSpecialHeaders": true
    },
    {
      "id": "official-converter",
      "name": "Claude 官方转 API",
      "description": "Claude 官方 API 转换器",
      "protocols": ["anthropic"],
      "hasSpecialHeaders": true
    },
    // ...
  ],
  "timestamp": "2024-11-03T..."
}
```

#### `/api/relay-stations/:relayId` (GET)
获取指定中转站的配置信息

**示例**: `GET /api/relay-stations/ccmax20x`

**响应**:
```json
{
  "id": "ccmax20x",
  "name": "ccmax 20x",
  "specialHeaders": {
    "User-Agent": "Claude-Purity-Guard/2.0",
    "X-Client-Version": "2.0"
  },
  "supportedProtocols": ["anthropic"],
  "description": "高性能 Claude 中转（ccmax 20x）",
  "timestamp": "2024-11-03T..."
}
```

## 代码改进

### 文件变更

| 文件 | 行数 | 变更内容 |
|-----|------|--------|
| src/services/claudeTester.ts | +70 | 新增 RelayStationInfo 接口和 getRelayStationConfig() 函数 |
| server.ts | +60 | 新增中转站配置、检测函数和 API 端点 |

### 核心改进

1. **配置中心化**: 所有中转站配置集中在 `RELAY_CONFIGS` 中
2. **自动检测**: 无需手动指定中转站类型
3. **易于扩展**: 添加新中转站只需在 `RELAY_CONFIGS` 中添加配置
4. **API 化**: 可通过 API 查询中转站信息

## 使用示例

### 前端调用

```typescript
// 获取所有中转站
const response = await fetch('/api/relay-stations');
const { stations } = await response.json();

// 获取 ccmax 20x 的配置
const response = await fetch('/api/relay-stations/ccmax20x');
const config = await response.json();
```

### 后端自动处理

```typescript
// 自动检测中转站类型并应用特殊请求头
const specialHeaders = getRelaySpecialHeaders('https://api.ccmax20x.com');
// 返回: { 'User-Agent': 'Claude-Purity-Guard/2.0', 'X-Client-Version': '2.0' }
```

## 支持的中转站

| 中转站 | ID | Base URL | 特殊请求头 |
|------|--|---------|----------|
| omove.ai | omove | https://api.omove.ai | 无 |
| ccmax 20x | ccmax20x | https://api.ccmax20x.com | User-Agent: 2.0 |
| Claude 官方转 API | official-converter | https://api.official-converter.com | X-Relay-Type: claude-official |

## 向后兼容

所有改进都是向后兼容的：
- ✅ 现有的代理请求照常工作
- ✅ 现有的模型拉取照常工作
- ✅ 现有的 UI 和功能不受影响

## 下一步计划

1. 前端集成中转站选择器（显示所有可用的中转站）
2. 模型列表缓存（减少 API 调用）
3. 中转站性能监控（记录响应时间）
4. 用户偏好存储（记住用户选择）

---

**版本**: Phase 6.1  
**完成日期**: 2024-11-03  
**状态**: ✅ 完成
