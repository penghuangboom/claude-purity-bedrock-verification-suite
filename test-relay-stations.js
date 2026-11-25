#!/usr/bin/env node
/**
 * 中转站测试脚本
 * 用于验证 ccmax 20x 和 Claude 官方转 API 的连接和功能
 */

const API_BASE = 'http://localhost:3000';

const TEST_CASES = [
  {
    name: '查询所有中转站',
    method: 'GET',
    endpoint: '/api/relay-stations',
  },
  {
    name: '查询 ccmax 20x 配置',
    method: 'GET',
    endpoint: '/api/relay-stations/ccmax20x',
  },
  {
    name: '查询 Claude 官方转 API 配置',
    method: 'GET',
    endpoint: '/api/relay-stations/official-converter',
  },
  {
    name: '检测 ccmax 20x 中转站信息',
    method: 'POST',
    endpoint: '/api/relay-info',
    body: {
      baseUrl: 'https://api.ccmax20x.com',
      apiKey: 'test-key'
    }
  },
  {
    name: '检测 Claude 官方转 API 中转站信息',
    method: 'POST',
    endpoint: '/api/relay-info',
    body: {
      baseUrl: 'https://api.official-converter.com',
      apiKey: 'test-key'
    }
  },
];

async function runTests() {
  console.log('🚀 开始中转站功能测试...\n');

  let passed = 0;
  let failed = 0;

  for (const test of TEST_CASES) {
    try {
      console.log(`📝 测试: ${test.name}`);

      const options = {
        method: test.method,
        headers: {
          'Content-Type': 'application/json',
        },
      };

      if (test.method === 'POST' && test.body) {
        options.body = JSON.stringify(test.body);
      }

      const response = await fetch(`${API_BASE}${test.endpoint}`, options);
      const data = await response.json();

      if (response.ok) {
        console.log(`✅ 成功 (${response.status})`);
        console.log(`   返回数据: ${JSON.stringify(data).substring(0, 100)}...`);
        passed++;
      } else {
        console.log(`❌ 失败 (${response.status})`);
        console.log(`   错误: ${JSON.stringify(data)}`);
        failed++;
      }
    } catch (error) {
      console.log(`❌ 错误: ${error.message}`);
      failed++;
    }

    console.log();
  }

  console.log(`\n📊 测试结果: ${passed}/${TEST_CASES.length} 通过`);
  console.log(`   ✅ 通过: ${passed}`);
  console.log(`   ❌ 失败: ${failed}`);

  if (failed === 0) {
    console.log('\n🎉 所有测试通过！');
  } else {
    console.log(`\n⚠️  ${failed} 个测试失败`);
  }

  process.exit(failed > 0 ? 1 : 0);
}

// 等待服务器启动后运行测试
setTimeout(() => {
  runTests().catch(error => {
    console.error('测试脚本错误:', error);
    process.exit(1);
  });
}, 2000);
