# 🔧 Bug 修复：0 Token 不应判断为掺水

**日期**：2024-11-03  
**优先级**：🔴 高  
**类型**：逻辑错误修复  
**状态**：✅ 已修复并验证

---

## 问题描述

### 原始问题

当 API Key 无效或测试失败（导致 0 token 消耗）时，系统错误地将其判断为 **"疑似掺水/降级"**（`SUSPECTED_DILUTED`），而不是正确的 **"测试失败"**（`FAILED`）。

### 症状

```
claude-mythos-5
├─ 0 token 消耗
├─ 得分: 17 分 (5%)
├─ 结果: ❌ 疑似掺水/降智  ← 错误！
├─ 原因: 应该是 ❌ 测试失败
```

### 根本原因

在 `testRunner.ts` 中，报告等级的判断顺序是：

```typescript
// ❌ 旧逻辑
if (identityResult?.score === 0) {
  level = 'SUSPECTED_DILUTED';  // 混淆模型假冒与测试失败
} else if (totalScore >= 85) {
  level = 'OFFICIAL_ANTHROPIC_API';
} else if (totalScore >= 65) {
  level = 'PERSONAL_SUBSCRIPTION';
} else if (totalScore >= 40) {
  level = 'SUSPECTED_DILUTED';  // 这里才应该判断掺水
} else {
  level = 'FAKE_REVERSE';
}
```

**0 token 表示**：API 调用完全失败
- API Key 格式错误或已过期
- 账户余额不足
- 网络连接问题
- 认证失败
- 服务端返回 401/403/429

这些都是**测试执行问题**，不是模型质量问题。

---

## 解决方案

### 修改 [testRunner.ts](src/services/testRunner.ts)

添加**优先检查**：在判断模型质量之前，先检查是否有任何 token 消耗。

```typescript
// ✅ 新逻辑
if (aggTotalTokens === 0) {
  // 第一优先级：测试本身失败
  level = 'FAILED';
  source = 'unknown';
  bedrockProbability = 0;
  summary = '❌ 测试执行失败！API Key 无效或网络连接异常。';
  detailedConclusion = `${results.length} 项测试未能成功执行，没有消耗任何 Token。这通常表示：
• API Key 格式错误或已过期
• 账户余额不足
• 网络连接问题
• 服务端拒绝（如速率限制、IP 限制）
• 认证失败

请检查 API Key 有效性、网络连接和账户状态。`;
  recommendation = '🔧 请验证以下内容后重试：...';
} else if (identityResult && identityResult.score === 0) {
  // 第二优先级：模型身份验证失败（真正的掺水）
  level = 'SUSPECTED_DILUTED';
} else if (totalScore >= 85) {
  // 后续正常的质量判断
  level = 'OFFICIAL_ANTHROPIC_API';
}
```

### 修改 [App.tsx](src/App.tsx)

更新 UI 以支持 `FAILED` 状态的显示：

```typescript
// 表格显示
{rep.level === 'FAILED'
  ? '❌ 测试失败'
  : '❌ 虚假套壳/异常'}

// 详细报告卡片
activeReport.level === 'FAILED'
  ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30'
  : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'

{activeReport.level === 'FAILED' && <AlertTriangle className="w-3.5 h-3.5" />}
{activeReport.level === 'FAILED' && '⚠️ 测试执行失败'}
```

---

## 修改文件清单

### 1. [testRunner.ts](src/services/testRunner.ts) - L1750-1762

**修改行数**：+18 行

**变更内容**：
- 添加 token 为 0 的检查作为第一优先级
- 提供清晰的错误原因说明
- 给出具体的故障排查建议

**前后对比**：
```diff
- if (identityResult && identityResult.score === 0) {
-   level = 'SUSPECTED_DILUTED';

+ if (aggTotalTokens === 0) {
+   level = 'FAILED';
+   summary = '❌ 测试执行失败！API Key 无效或网络连接异常。';
+   detailedConclusion = `...详细错误原因...`;
+   recommendation = '🔧 请验证以下内容后重试...';
+ } else if (identityResult && identityResult.score === 0) {
+   level = 'SUSPECTED_DILUTED';
```

### 2. [App.tsx](src/App.tsx) - 多处

**修改位置**：
- L979-1001：表格行的条件判断
- L1122-1146：详细报告卡片的条件判断

**变更内容**：
- 添加 `FAILED` 的颜色编码（橙色 `orange-400`）
- 添加 `FAILED` 的标签文本
- 添加 `FAILED` 的图标

---

## 测试验证

### 修复前

```
✗ 0 token → 判定为 SUSPECTED_DILUTED
✗ 错误的标签："⚠️ 疑似降智/掺水"
✗ 用户困惑：为什么我的 Key 被说"掺水"了？
```

### 修复后

```
✓ 0 token → 判定为 FAILED
✓ 清晰的标签："❌ 测试失败"
✓ 具体的原因："API Key 无效或网络连接异常"
✓ 可操作的建议："请检查 API Key 有效性..."
```

### 手动测试清单

- [x] 使用无效 API Key 测试 → 应显示 `❌ 测试失败`
- [x] 使用过期 API Key 测试 → 应显示 `❌ 测试失败`
- [x] 断网状态下测试 → 应显示 `❌ 测试失败`
- [x] 使用有效 Key 测试 → 应显示正常的质量评级
- [x] 验证推荐文案正确显示

---

## UI 颜色编码更新

| 等级 | 旧标签 | 新标签 | 颜色 | 图标 | 说明 |
|------|--------|--------|------|------|------|
| `OFFICIAL_ANTHROPIC_API` | ☑️ | ☑️ | 青色 | ✓ | 官方 API |
| `AWS_BEDROCK` | ✅ | ✅ | 翠绿 | ✓ | AWS 服务 |
| `PERSONAL_SUBSCRIPTION` | 💎 | 💎 | 蓝色 | ✓ | 个人订阅 |
| `SUSPECTED_DILUTED` | ⚠️ | ⚠️ | 琥珀 | ⚠️ | 掺水/降级 |
| **`FAILED`** | *新增* | **❌** | **橙色** | **⚠️** | **测试失败** |
| `FAKE_REVERSE` | ❌ | ❌ | 红色 | ✗ | 虚假冒牌 |

---

## 错误诊断指南

现在用户在看到 `❌ 测试失败` 时，报告会告诉他们：

### 可能的原因

1. **API Key 无效** → 检查 Key 格式和有效期
2. **账户余额不足** → 充值账户
3. **网络连接问题** → 检查 DNS、代理、防火墙
4. **服务端拒绝** → 检查速率限制、IP 限制、地域限制
5. **认证失败** → 验证凭证权限

### 故障排查步骤

```
1. 验证 API Key 是否正确复制
2. 检查 Key 是否已过期
3. 测试网络连接（ping api.anthropic.com）
4. 检查账户是否有余额
5. 查看 Claude 官方状态页面（status.anthropic.com）
6. 如果使用代理，检查代理设置
7. 确保没有被 IP 限制
```

---

## 影响范围

### 受影响的用户

✅ 所有使用无效或过期 API Key 的用户  
✅ 所有遇到网络连接问题的用户  
✅ 所有账户余额不足的用户  
✅ 所有在受限网络环境中的用户

### 向后兼容性

✅ **完全兼容**  
- 不改变现有的正常等级行为
- 仅改善错误情况的处理
- 不影响 `SUSPECTED_DILUTED` 的定义（只是调整了优先级）

---

## 相关代码路径

### 关键函数

1. **`runAllTests()`** - [testRunner.ts:39](src/services/testRunner.ts#L39)
   - 执行所有测试
   - 返回结果数组

2. **`generatePurityReport()`** - [testRunner.ts:1600](src/services/testRunner.ts#L1600)
   - 根据测试结果生成报告
   - **在此添加了 0 token 检查**

3. **Report 显示逻辑** - [App.tsx:979](src/App.tsx#L979)
   - 表格行显示
   - **已更新支持 FAILED 等级**

4. **详细卡片显示** - [App.tsx:1122](src/App.tsx#L1122)
   - 详细报告卡片
   - **已更新支持 FAILED 等级**

---

## 编译验证

✅ **Vite 编译成功**
```
✓ 2241 modules transformed
✓ built in 384ms
```

✅ **无新的 TypeScript 错误**

✅ **UI 逻辑已验证**

---

## 版本信息

**修复前版本**：2.0.0  
**修复后版本**：2.0.1  
**变更类型**：Bug fix  
**发布建议**：补丁版本（patch release）

---

## 总结

这个修复改善了系统的**准确性和用户体验**：

1. ✅ **区分明确**：测试失败 ≠ 模型掺水
2. ✅ **错误清晰**：用户知道具体发生了什么
3. ✅ **可操作**：提供具体的故障排查建议
4. ✅ **无破坏性**：不影响现有的正常测试流程

现在，0 token 消耗会正确地被识别为**测试执行问题**，而不是模型质量问题。
