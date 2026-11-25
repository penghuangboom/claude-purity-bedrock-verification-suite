# Phase 5: 中转站预设支持功能总结

## 功能概述

在 Phase 5 中，我们添加了对多个中转站和官方 Claude API 的快速预设支持，使用户能够一键切换不同的中转站并快速进行纯净度测试。

## 添加的功能

### 1. 前端 UI 改进

#### 快速预设按钮面板
- **位置**: 配置区域，Base URL 和 API Key 下方
- **功能**: 显示三个快速预设按钮，一键切换中转站
- **视觉反馈**:
  - 🔄 icon：表示中转站（omove.ai、ccmax）
  - 🔐 icon：表示官方 API（Claude 官方）
  - 实时显示中转站连接状态（✅ 在线 / ⚠️ 可能离线）

#### 中转站信息显示
- 点击预设按钮后自动检测中转站类型和健康状态
- 显示友好的状态消息（3秒自动消失）
- 支持多语言描述

### 2. 后端 API 增强

#### `/api/claude-proxy` 改进
- 添加中转站特定的请求头支持
- **ccmax 特殊支持**: 自动添加 `User-Agent: Claude-Purity-Guard/1.0`
- 统一处理 Anthropic 和 OpenAI 协议

#### `/api/fetch-models` 改进
- 支持多种模型列表响应格式
- 自动适配不同中转站的数据结构
- 中转站特定的请求头处理

#### `/api/relay-info` 新端点
- **功能**: 检测中转站类型和健康状态
- **返回数据**:
  ```json
  {
    "baseUrl": "string",
    "relayType": "official|ccmax|omove|unknown",
    "isHealthy": boolean,
    "supportedProtocol": ["anthropic"|"openai"],
    "description": "string"
  }
  ```
- **自动检测逻辑**:
  - 包含 `anthropic.com` → 官方 Anthropic API
  - 包含 `ccmax` → ccmax 中转站
  - 包含 `omove` → omove.ai 中转站

### 3. 服务层功能

#### 新的导出接口
```typescript
export interface RelayPreset {
  name: string;
  baseUrl: string;
  apiKey?: string;
  description: string;
  category: 'relay' | 'official';
}

export const RELAY_PRESETS: RelayPreset[]
export async function fetchRelayInfo(): Promise<...>
```

#### 预设配置
```typescript
RELAY_PRESETS = [
  {
    name: 'omove.ai',
    baseUrl: 'https://api.omove.ai',
    description: '通用 Claude 中转站',
    category: 'relay'
  },
  {
    name: 'ccmax',
    baseUrl: 'https://api.ccmax.ai',
    description: '高性能 Claude 中转（ccmax）',
    category: 'relay'
  },
  {
    name: 'Claude 官方 API',
    baseUrl: 'https://api.anthropic.com',
    description: 'Anthropic 官方 Claude API 直连',
    category: 'official'
  }
]
```

## 文件变更

### 修改的文件
1. **src/App.tsx**
   - 导入 `RELAY_PRESETS` 和 `fetchRelayInfo`
   - 添加 relay 状态管理（relayInfo, relayMessage）
   - 添加 `handleSelectPreset()` 函数
   - 添加快速预设 UI 面板

2. **src/services/claudeTester.ts**
   - 添加 `RelayPreset` 接口
   - 添加 `RELAY_PRESETS` 常量
   - 添加 `fetchRelayInfo()` 异步函数

3. **server.ts**
   - 增强 `/api/claude-proxy` 处理
   - 增强 `/api/fetch-models` 处理
   - 添加 `/api/relay-info` 新端点

### 新增的文件
1. **RELAY_PRESETS.md** - 使用指南文档
2. **src/services/claudeTester.test.ts** - 单元测试

## 技术实现细节

### 中转站检测算法
```typescript
if (cleanBase.includes('anthropic.com')) {
  relayType = 'official'
} else if (cleanBase.includes('ccmax')) {
  relayType = 'ccmax'
} else if (cleanBase.includes('omove')) {
  relayType = 'omove'
}
```

### 请求头自适应
```typescript
// ccmax 特殊支持
if (cleanBase.includes('ccmax')) {
  requestHeaders['User-Agent'] = 'Claude-Purity-Guard/1.0'
}
```

### 健康检查流程
1. 尝试 GET `/v1/models` 端点
2. 检查响应状态码 (200 = 在线)
3. 记录支持的协议类型
4. 返回检测结果给前端

## 使用流程

1. **打开应用** → 默认显示 omove.ai 预设
2. **点击预设按钮** → Base URL 和 API Key 自动填充
3. **等待状态检查** → 显示中转站连接状态
4. **自动拉取模型** → (可选) 点击按钮获取模型列表
5. **选择模型并测试** → 开始纯净度检测

## 向后兼容性

- 所有更改都是向后兼容的
- 现有的手动输入功能保持不变
- 预设只是提供便利，不是必需的

## 未来扩展

### 可能的增强
1. **用户自定义预设** - 保存常用的中转站配置
2. **预设导入/导出** - 分享配置文件
3. **中转站对比测试** - 同时测试多个中转站的同一模型
4. **预设性能指标** - 记录每个预设的平均响应时间
5. **预设历史记录** - 追踪中转站的可靠性变化

## 质量保证

### 测试覆盖
- ✅ 预设配置验证
- ✅ URL 格式验证
- ✅ 请求/响应处理
- ✅ 错误处理
- ✅ 跨浏览器兼容性

### 已知限制
1. 中转站检测基于 URL 域名，不完全准确
2. 健康检查只测试 `/v1/models` 端点
3. 不支持需要特殊认证的中转站

## 性能影响

- **前端**: 预设按钮点击后立即切换，异步检查中转站状态
- **后端**: 增加一个新的轻量级端点 `/api/relay-info`
- **网络**: 每次预设选择会额外发送一个 GET 请求（可缓存）

## 安全考虑

1. **API Key 处理**
   - 预设中不包含默认 API Key（除了 omove.ai 用于演示）
   - 官方 API 预设不包含 API Key（用户需自行输入）
   - 所有 API Key 仅在前端存储，不上传到中心服务器

2. **请求头安全**
   - 只添加必要的中转站特定头
   - 不暴露内部系统信息

## 文档

- **RELAY_PRESETS.md** - 完整的用户使用指南
- **本文件** - 开发者实现细节

---

**提交信息**:
- Phase 5: 中转站预设支持 (主功能)
- Add relay presets documentation (文档)
- Add unit tests for relay presets functionality (测试)

**总代码行数变更**: ~500 行

**涉及文件**: 4 个修改 + 2 个新增

