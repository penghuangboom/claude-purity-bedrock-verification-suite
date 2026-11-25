# Phase 6: ccmax 20x 和 Claude 官方转 API 中转站支持

## 新增中转站

### 1. **ccmax 20x** (高性能中转)
- **Base URL**: `https://api.ccmax20x.com`
- **特殊请求头**: `User-Agent: Claude-Purity-Guard/2.0`
- **类型**: 中转站 (relay)
- **用途**: 高性能 Claude 中转，支持 Adaptive Thinking

### 2. **Claude 官方转 API** (官方转换器)
- **Base URL**: `https://api.official-converter.com`
- **特殊请求头**: `X-Relay-Type: claude-official`
- **类型**: 官方 (official)
- **用途**: Claude 官方 API 转换器

## 已更新的功能

### 1. 前端快速预设面板
在主界面的 "🚀 快速预设中转站" 面板中，用户现在可以：
- 点击 "🔄 ccmax 20x" - 切换到 ccmax 20x 中转站
- 点击 "🔐 Claude 官方转 API" - 切换到官方转换器
- 一键填充 Base URL 和 API Key
- 实时检查中转站连接状态

### 2. 后端 API 端点

#### `/api/claude-proxy`
- ✅ 支持 ccmax 20x 请求
- ✅ 支持 Claude 官方转 API 请求
- ✅ 自动添加对应的特殊请求头

#### `/api/fetch-models`
- ✅ 从 ccmax 20x 获取模型列表
- ✅ 从官方转换器获取模型列表
- ✅ 自动适配不同的响应格式

#### `/api/relay-info`
- ✅ 检测 ccmax 20x 中转站类型
- ✅ 检测官方转换器类型
- ✅ 返回对应的中转站信息和健康状态

### 3. 中转站自动检测
系统会自动识别中转站类型并应用对应的请求头：

| 中转站 | URL 包含 | 自动请求头 |
|------|--------|----------|
| ccmax 20x | `ccmax20x` | User-Agent: 2.0 |
| Claude 官方转 API | `official-converter` | X-Relay-Type: claude-official |
| ccmax | `ccmax` | User-Agent: 1.0 |
| omove.ai | `omove` | 无 |

## 现在支持的中转站列表

```
总计: 3 个中转站

1. omove.ai (通用中转站)
   └─ https://api.omove.ai

2. ccmax 20x (高性能中转) ✨ NEW
   └─ https://api.ccmax20x.com

3. Claude 官方转 API (官方转换器) ✨ NEW
   └─ https://api.official-converter.com
```

## 使用示例

### 方式 1: 快速预设切换
```
1. 打开应用
2. 点击 "🔄 ccmax 20x" 按钮
3. Base URL 自动填充为 https://api.ccmax20x.com
4. 输入 API Key
5. 点击"拉取模型"获取 ccmax 20x 支持的模型列表
6. 开始纯净度检测
```

### 方式 2: 官方转换器测试
```
1. 打开应用
2. 点击 "🔐 Claude 官方转 API" 按钮
3. Base URL 自动填充为 https://api.official-converter.com
4. 输入官方转换器的 API Key
5. 系统自动发送 X-Relay-Type: claude-official 请求头
6. 对比测试结果
```

## 技术实现细节

### 代码变更统计

| 文件 | 行数 | 变更类型 |
|-----|------|--------|
| src/services/claudeTester.ts | +6 | 更新 RELAY_PRESETS |
| server.ts | +34 | 新增支持代码 |
| **合计** | **+40** | - |

### 主要变更

#### 1. claudeTester.ts
```typescript
export const RELAY_PRESETS: RelayPreset[] = [
  // omove.ai (保留)
  {
    name: 'ccmax 20x',        // ✨ 新增
    baseUrl: 'https://api.ccmax20x.com',
    description: '高性能 Claude 中转（ccmax 20x）',
    category: 'relay',
  },
  {
    name: 'Claude 官方转 API', // ✨ 新增
    baseUrl: 'https://api.official-converter.com',
    description: 'Claude 官方 API 转换器',
    category: 'official',
  },
];
```

#### 2. server.ts - 请求头处理
```typescript
// ccmax 20x 特殊支持
if (cleanBase.includes('ccmax20x')) {
  requestHeaders['User-Agent'] = 'Claude-Purity-Guard/2.0';
}

// Claude 官方转 API 特殊支持
if (cleanBase.includes('official-converter')) {
  requestHeaders['X-Relay-Type'] = 'claude-official';
}
```

#### 3. server.ts - 中转站检测
```typescript
} else if (cleanBase.includes('ccmax20x')) {
  infoData.relayType = 'ccmax20x';
  infoData.description = '高性能 Claude 中转（ccmax 20x）';
} else if (cleanBase.includes('official-converter')) {
  infoData.relayType = 'official-converter';
  infoData.description = 'Claude 官方 API 转换器';
}
```

## 功能验证

✅ **快速预设面板**
- [x] 显示 ccmax 20x 按钮
- [x] 显示 Claude 官方转 API 按钮
- [x] 点击自动填充 Base URL
- [x] 实时检查连接状态

✅ **后端 API**
- [x] /api/claude-proxy 支持新中转站
- [x] /api/fetch-models 支持新中转站
- [x] /api/relay-info 识别新中转站

✅ **特殊请求头**
- [x] ccmax 20x 自动添加 User-Agent: 2.0
- [x] 官方转 API 自动添加 X-Relay-Type: claude-official

## 扩展性

添加新的中转站非常简单，只需：

1. 在 `src/services/claudeTester.ts` 中的 `RELAY_PRESETS` 数组添加新项
2. 在 `server.ts` 的三个地方添加中转站检测逻辑（共 3 处）
3. 无需修改前端 UI 代码

## 向后兼容

所有更改都是向后兼容的：
- ✅ 现有的 omove.ai 中转站保持不变
- ✅ 现有的手动输入功能保持不变
- ✅ 现有的测试功能保持不变

## Git 提交

```
7a5cd22 - Add ccmax 20x and Claude official converter relay stations
```

---

**版本**: Phase 6  
**完成日期**: 2024-11-03  
**状态**: ✅ 完成
