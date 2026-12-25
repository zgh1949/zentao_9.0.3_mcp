#!/usr/bin/env node
/**
 * selftest.js — verify the ZenTao connection without an MCP client.
 *
 *   npm run selftest              (uses ZENTAO_* env vars)
 *   ZENTAO_BASE_URL=... ZENTAO_SESSION_ID=... npm run selftest
 *   node src/selftest.js --bug 9072 --task 3521
 */

import { ZentaoClient } from './zentao-client.js';

const env = (n, f = '') => (process.env[n] || f);

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};

const baseUrl = env('ZENTAO_BASE_URL');
const client = new ZentaoClient({
  baseUrl,
  account: env('ZENTAO_ACCOUNT'),
  password: env('ZENTAO_PASSWORD'),
  sessionId: env('ZENTAO_SESSION_ID'),
  timeoutMs: Number(env('ZENTAO_TIMEOUT_MS', '15000')),
  debug: env('ZENTAO_DEBUG', '0') !== '0',
});

const ok = (name, v) => console.log(`✔ ${name}: ${typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 200)}`);
const fail = (name, e) => console.log(`✘ ${name}: ${e.message}`);

async function main() {
  if (!client.configured) {
    console.error('请先设置环境变量：ZENTAO_BASE_URL + (ZENTAO_ACCOUNT/ZENTAO_PASSWORD 或 ZENTAO_SESSION_ID)');
    process.exit(1);
  }

  const who = await client.ensureLogin().catch((e) => { fail('登录', e); return null; });
  if (!who) process.exit(1);
  ok('登录/会话', client.sessionMode ? `session-id: ${client.sessionId}` : `account: ${client.account}`);

  await run('我的Bug', () => client.api('my', 'bug', { args: ['assignedTo'] }), 'bugs');
  await run('我的任务', () => client.api('my', 'task', { args: ['assignedTo'] }), 'tasks');
  await run('产品列表', () => client.api('product', 'all'), 'products');
  await run('项目列表', () => client.api('project', 'index'), 'projects');

  const bugId = flag('--bug', env('TEST_BUG_ID'));
  if (bugId) await run(`Bug详情 #${bugId}`, () => client.api('bug', 'view', { args: [bugId] }), 'bug');
  const taskId = flag('--task', env('TEST_TASK_ID'));
  if (taskId) await run(`任务详情 #${taskId}`, () => client.api('task', 'view', { args: [taskId] }), 'task');

  console.log('\n自测完成 ✅ 若以上全部通过，即可在 MCP 客户端中配置使用本服务器。');
}

async function run(name, fn, key) {
  try {
    const data = await fn();
    const arr = data[key];
    const count = Array.isArray(arr) ? arr.length : (arr && typeof arr === 'object' ? Object.keys(arr).length : undefined);
    ok(name, count !== undefined ? `${count} 条` : 'OK');
  } catch (e) {
    fail(name, e);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
