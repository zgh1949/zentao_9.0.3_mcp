# zentao-pro9-mcp

针对**私有部署的老版本禅道（ZenTao Pro 9.x）** 的 MCP（Model Context Protocol）服务器，npm 包。

> 已针对禅道 Pro 9.x（PATH_INFO 模式）实测打通：查询、登录、MCP 握手全部验证通过。

## 为什么需要这个包？

禅道开源版的 **RESTful API v1（`/api.php/v1`）是从 16.5 之后才有的**，9.x 老版本没有这套接口。老版本（9.x/Pro）提供的是 zentaoPHP 框架的两套 API 机制：

1. **页面直接转 JSON**：把 `.html` 换成 `.json`（PATH_INFO 模式），如 `/pro/my-bug-assignedTo.json`
2. **超级 model 调用**：`index.php?m=api&f=getModel&...`（需要后台给账号开通权限，实测普通账号无此权限）

本包基于第 1 种机制实现，兼容性最好、权限要求最低。

## 技术要点（均已实测）

- **认证**：`GET api-getsessionid.json` 拿 `sessionID + rand` → 计算 `md5(md5(密码) + rand)` → `POST user-login.json` 登录，后续请求携带 `zentaosid` cookie。
- **PATH_INFO 严格按位置传参**（禅道 9 路由源码 `setParamsByPathInfo` 确认）：URL `{module}-{method}-{值1}-{值2}....json`，值依次对应方法签名参数。
- **返回格式**：`{status:"success", data:"<json字符串>", md5}`，`data` 需要二次 `JSON.parse`。
- **会话失效自动重登**：检测到跳转 `user-login` 或登录页时自动用账号密码重新登录并重试一次。

## 安装

```bash
# Node.js >= 18（本机 24 已测）
npm install
```

## 配置

通过环境变量配置（MCP 客户端的 `env` 或 `.env`）：

| 变量 | 必填 | 说明 |
|---|---|---|
| `ZENTAO_BASE_URL` | ✅ | 禅道部署根地址，如 `https://zentao.example.com/pro` |
| `ZENTAO_ACCOUNT` | 二选一 | 禅道登录账号 |
| `ZENTAO_PASSWORD` | 二选一 | 禅道登录密码 |
| `ZENTAO_SESSION_ID` | 二选一 | 浏览器 Cookie 里的 `zentaosid` 值（会话会过期，需更新） |
| `ZENTAO_TIMEOUT_MS` | 可选 | 请求超时，默认 15000 |
| `ZENTAO_DEBUG` | 可选 | `1` 时输出 HTTP 日志到 stderr |

**两种认证方式：**
- **账号密码**（推荐）：会话自动续期，长期可用。
- **Session Cookie**：从浏览器 F12 → Application → Cookies 复制 `zentaosid` 的值；适合不想暴露密码的场景，但会话过期后要重新复制。

## 自测（不依赖 MCP 客户端）

```bash
# 方式一：交互式登录测试（终端输入账号/密码，密码不回显；地址直接回车用默认）
npm run login-test

# 方式二：环境变量自测
# cookie 方式
ZENTAO_BASE_URL=https://zentao.example.com/pro ZENTAO_SESSION_ID=你的zentaosid npm run selftest
# 账号密码方式
ZENTAO_BASE_URL=https://zentao.example.com/pro ZENTAO_ACCOUNT=xxx ZENTAO_PASSWORD=xxx npm run selftest
```

## 接入 MCP 客户端

三种方式任选其一：

**方式 A：npm 全局安装（推荐）**
```powershell
npm install -g zentao-pro9-mcp
```
MCP 客户端命令直接填 `zentao-mcp`（也可用 `npx -y -p zentao-pro9-mcp zentao-mcp`）。

**方式 B：源码目录**
命令填 `node <项目路径>/src/index.js`，`<项目路径>` 换成你克隆/放置的目录。

**方式 C：Claude Desktop / Cline 配置示例**
```json
{
  "mcpServers": {
    "zentao": {
      "command": "npx",
      "args": ["-y", "-p", "zentao-pro9-mcp", "zentao-mcp"],
      "env": {
        "ZENTAO_BASE_URL": "https://zentao.example.com/pro",
        "ZENTAO_ACCOUNT": "你的禅道账号",
        "ZENTAO_PASSWORD": "你的密码"
      }
    }
  }
}
```

### opencode

推荐用 CLI 添加（加 `--global` 则所有项目可用）：

```powershell
opencode mcp add zentao --global --env ZENTAO_BASE_URL=https://zentao.example.com/pro --env ZENTAO_ACCOUNT=账号 --env ZENTAO_PASSWORD=密码 -- zentao-mcp
```

或编辑 `opencode.jsonc`：

```jsonc
{
  "mcp": { "servers": { "zentao": {
    "type": "local",
    "command": ["npx", "-y", "-p", "zentao-pro9-mcp", "zentao-mcp"],
    "environment": {
      "ZENTAO_BASE_URL": "https://zentao.example.com/pro",
      "ZENTAO_ACCOUNT": "你的禅道账号",
      "ZENTAO_PASSWORD": "你的禅道密码"
    }
  } } }
}
```

保存后自动加载；若工具未出现，运行 `/mcps` 查看连接状态，或 `/reload` 强制重载。

## 工具清单（26 个）

**查询：**
| 工具 | 说明 |
|---|---|
| `zentao_whoami` | 当前登录账号 / 会话方式 |
| `zentao_my_bugs` | 我的 Bug（assignedTo/openedBy/resolvedBy/closedBy/all） |
| `zentao_my_tasks` | 我的任务（assignedTo/openedBy/finishedBy/closedBy/canceledBy/all） |
| `zentao_list_products` | 全部产品 |
| `zentao_get_product` | 产品详情 + 需求列表 |
| `zentao_list_product_stories` | 产品下的需求列表 |
| `zentao_get_story` | 需求详情 |
| `zentao_list_projects` | 全部项目 |
| `zentao_get_project` | 项目详情 |
| `zentao_get_bug` | Bug 详情 |
| `zentao_list_bugs` | 按产品浏览 Bug（browseType/orderBy） |
| `zentao_get_task` | 任务详情 |
| `zentao_list_tasks` | 项目任务列表（status/orderBy） |

**写操作：**
| 工具 | 说明 |
|---|---|
| `zentao_create_bug` | 创建 Bug |
| `zentao_update_bug` | 编辑 Bug |
| `zentao_resolve_bug` | 解决 Bug（resolution 枚举） |
| `zentao_activate_bug` | 重新激活 Bug |
| `zentao_close_bug` | 关闭 Bug |
| `zentao_assign_bug` | 转派 Bug |
| `zentao_create_task` | 创建任务 |
| `zentao_update_task` | 编辑任务 |
| `zentao_start_task` | 开始任务 |
| `zentao_finish_task` | 完成任务 |
| `zentao_assign_task` | 转派任务（需 projectID + taskID） |

**通用：**
| 工具 | 说明 |
|---|---|
| `zentao_raw_get` | 任意 GET `.json` 端点（位置参数数组） |
| `zentao_raw_post` | 任意 POST `.json` 端点（表单字段） |

## 注意事项

1. **写操作尚未在真实数据上演练**：创建/编辑/解决等工具的表单字段取自 9.0.3 真实页面（`bug-create`、`task-create`、`bug-resolve`、`task-finish` 等），端点机制与登录 POST 一致。建议先用低风险数据（如测试产品/草稿任务）验证一次。
2. **PATH_INFO 位置参数**：使用 `zentao_raw_get/post` 时，`args` 必须按该方法签名的参数**顺序**传值（禅道 9 不识别 `key=value` 形式）。
3. **超级 model 接口需单独授权**：`m=api&f=getModel` 需要后台「二次开发 → API」给账号开通权限，本包默认不走该路径。
4. **Session 过期**：`ZENTAO_SESSION_ID` 方式会话过期后需从浏览器重新复制；账号密码方式会自动续期。
5. **密码不会被打到日志**：仅在 `ZENTAO_DEBUG=1` 时输出 HTTP 请求 URL（不含表单体）。
6. 本包面向禅道 9.x / Pro 9.x。若将来升级到开源版 16.5+ / 新版，可改走官方 `/api.php/v1` REST 接口。

## 目录结构

```
src/
  index.js           # MCP stdio 服务器入口
  zentao-client.js   # 会话/登录/位置参数 JSON API 客户端
  tools.js           # 26 个工具定义
  selftest.js        # CLI 自测脚本
.env.example         # 配置示例
```

## License

MIT
