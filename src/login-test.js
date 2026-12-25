#!/usr/bin/env node
/**
 * login-test.js — 交互式登录测试
 *
 * 在终端输入禅道账号/密码（密码不回显），用真实账号验证：
 *   1. 获取会话 getSessionID（拿 rand）
 *   2. md5(md5(密码)+rand) 登录 user-login.json
 *   3. 输出登录结果和当前可用的 zentaosid
 *
 * 用法：
 *   npm run login-test
 *   ZENTAO_BASE_URL=https://zentao.example.com/pro node src/login-test.js
 *
 * 注意：连续输错密码 5 次，禅道会锁定该账号 30 分钟，请确认密码正确再提交。
 */

import readline from 'node:readline';
import { ZentaoClient } from './zentao-client.js';

const env = (n, f = '') => process.env[n] || f;

const baseUrl = env('ZENTAO_BASE_URL');
if (!baseUrl) console.log('未设置 ZENTAO_BASE_URL，将交互式询问禅道地址。');

async function main() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: !!process.stdin.isTTY,
  });

  const askLine = (query) =>
    new Promise((resolve) => rl.question(query, (ans) => resolve(ans.trim())));

  // 密码输入：临时开启掩码回显（只显示星号，不回显真实字符）
  const askHidden = (query) => {
    process.stdout.write(query);
    const original = rl._writeToOutput;
    let masked = true;
    rl._writeToOutput = (stringToWrite) => {
      try {
        readline.clearLine(rl.output, 0);
        readline.cursorTo(rl.output, 0);
        rl.output.write(query + '*'.repeat([...stringToWrite].length));
      } catch {
        // 终端不支持掩码控制序列：回退为明文回显，并提示
        masked = false;
        rl.output.write(stringToWrite);
      }
    };
    return new Promise((resolve) => {
      rl.question('', (answer) => {
        rl._writeToOutput = original;
        process.stdout.write('\n');
        if (!masked) console.log('（当前终端不支持密码掩码，密码以明文显示，注意遮挡屏幕）');
        resolve(answer);
      });
    });
  };

  const base = baseUrl || (await askLine('禅道地址 (例如 https://zentao.example.com/pro): '));
  if (!base) {
    console.error('未提供禅道地址（ZENTAO_BASE_URL 或交互输入）');
    process.exit(1);
  }
  const account = env('ZENTAO_ACCOUNT') || (await askLine('禅道账号: '));
  const password = env('ZENTAO_PASSWORD') || (await askHidden('密码(输入时不显示): '));
  rl.close();

  if (!account || !password) {
    console.error('账号/密码不能为空');
    process.exit(1);
  }

  const client = new ZentaoClient({ baseUrl: base, account, password, timeoutMs: 20000 });
  try {
    const user = await client.ensureLogin();
    console.log('✅ 登录成功');
    console.log('   mode   : account+password');
    console.log('   account:', account);
    console.log('   realname:', (user && (user.realname || user.account)) || account);
    console.log('   zentaosid（当前会话）:', client.cookies.get('zentaosid'));
    console.log('\n你可以把这个 zentaosid 填到 ZENTAO_SESSION_ID 走 cookie 模式。');
  } catch (e) {
    console.error('❌ 登录失败:', e.message);
    console.error('   请检查账号/密码是否正确（连续错 5 次会锁定 30 分钟）。');
    process.exit(1);
  }
}

main();
