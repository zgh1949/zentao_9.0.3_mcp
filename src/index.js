#!/usr/bin/env node
/**
 * index.js — MCP server entry (stdio transport).
 *
 * Environment:
 *   ZENTAO_BASE_URL    required, e.g. https://zentao.example.com/pro
 *   ZENTAO_ACCOUNT     ZenTao login account
 *   ZENTAO_PASSWORD    ZenTao login password
 *   ZENTAO_SESSION_ID  alternative to account/password: a valid zentaosid cookie value
 *   ZENTAO_TIMEOUT_MS  request timeout (default 15000)
 *   ZENTAO_DEBUG=1     verbose HTTP logging to stderr
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ZentaoClient } from './zentao-client.js';
import { registerTools } from './tools.js';

function env(name, fallback = '') {
  const v = process.env[name];
  return v === undefined || v === '' ? fallback : v;
}

const baseUrl = env('ZENTAO_BASE_URL');
const account = env('ZENTAO_ACCOUNT');
const password = env('ZENTAO_PASSWORD');
const sessionId = env('ZENTAO_SESSION_ID');
const timeoutMs = Number(env('ZENTAO_TIMEOUT_MS', '15000')) || 15000;
const debug = env('ZENTAO_DEBUG', '0') !== '0';

const client = new ZentaoClient({ baseUrl, account, password, sessionId, timeoutMs, debug });

const server = new McpServer({
  name: 'zentao-pro9-mcp',
  version: '0.1.0',
});

registerTools(server, client);

if (!client.configured) {
  process.stderr.write(
    '[zentao-mcp] 警告：未配置登录信息。请设置 ZENTAO_ACCOUNT+ZENTAO_PASSWORD 或 ZENTAO_SESSION_ID（在 MCP 客户端配置的 env 中）。\n'
  );
}

const transport = new StdioServerTransport();
await server.connect(transport);
process.stderr.write('[zentao-mcp] ZenTao Pro 9 MCP server ready (stdio).\n');

// Graceful shutdown on SIGINT/SIGTERM.
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, async () => {
    await server.close().catch(() => {});
    process.exit(0);
  });
}
