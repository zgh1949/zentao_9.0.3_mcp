# zentao-pro9-mcp 安装与使用说明

> 针对**私有部署的老版本禅道（ZenTao Pro 9.x）** 的 MCP（Model Context Protocol）服务器。
> 通过 MCP 协议把禅道的 Bug、任务、需求、产品、项目等能力接入各类 **Agent / AI 客户端**（opencode、Claude Desktop、Cline 等），让 AI 可以直接查询、创建、解决禅道里的工作项。
>
> - npm 包：`zentao-pro9-mcp`（已发布）
> - 命令行：`zentao-mcp`
> - Node.js >= 18（Node 24 实测）

---

## 一、环境要求

- **Node.js >= 18**（含内置 `fetch`）。检查：`node -v`
- 一台能访问你们禅道服务器的机器（内网部署时需在同一内网）

---

## 二、安装

### 方式 1：全局安装（推荐，一条命令）

```powershell
npm install -g zentao-pro9-mcp
```

安装后全局出现 `zentao-mcp` 命令，可被任意 MCP 客户端直接调用。

### 方式 2：Git 克隆（源码方式）

```powershell
git clone <仓库地址> zentao-pro9-mcp
cd zentao-pro9-mcp
npm install
```

### 方式 3：本地目录直接使用

拿到项目目录后 `npm install`，MCP 客户端命令指向 `node <项目路径>/src/index.js` 即可。

---

## 三、配置（环境变量）

| 变量 | 必填 | 说明 |
|---|---|---|
| `ZENTAO_BASE_URL` | ✅ | 禅道部署根地址（PATH_INFO 模式），如 `https://zentao.example.com/pro` |
| `ZENTAO_ACCOUNT` | 二选一 | 禅道登录账号 |
| `ZENTAO_PASSWORD` | 二选一 | 禅道登录密码 |
| `ZENTAO_SESSION_ID` | 二选一 | 浏览器 Cookie 里的 `zentaosid` 值（会过期） |
| `ZENTAO_TIMEOUT_MS` | 可选 | 请求超时，默认 15000 |
| `ZENTAO_DEBUG` | 可选 | `1` 时输出 HTTP 日志 |

**两种认证方式（推荐账号密码）：**

- **账号密码**：会话自动续期，长期可用。每个人用**自己的禅道账号**。
- **Session Cookie**：不想在配置里放密码时用。从浏览器 F12 → Application → Cookies 复制 `zentaosid` 的值。**会过期**，过期后重新复制。

> 密码/会话都是运行时环境变量，不写死在代码里，也不会被 MCP 客户端以外的渠道读取。

---

## 四、验证安装

### 登录测试（交互式，密码不回显）

```powershell
# 全局安装的包（用 npm root -g 找到包路径，避免写死盘符）
node "$(npm root -g)\zentao-pro9-mcp\src\login-test.js"

# 或源码目录
cd zentao-pro9-mcp && npm run login-test
```

按提示输入禅道地址、账号、密码，看到 `✅ 登录成功` 即为通过。

### 自测（无需 MCP 客户端）

```powershell
# 源码目录下：
ZENTAO_BASE_URL=https://zentao.example.com/pro ZENTAO_SESSION_ID=你的zentaosid npm run selftest
# 或账号密码方式：
ZENTAO_BASE_URL=https://zentao.example.com/pro ZENTAO_ACCOUNT=xxx ZENTAO_PASSWORD=xxx npm run selftest
```

全部 `✔` 即安装成功。

---

## 五、接入 Agent（MCP）客户端

### opencode

项目根目录 `opencode.jsonc`（或全局 `~/.config/opencode/opencode.json`）：

```jsonc
{
  "mcp": {
    "servers": {
      "zentao": {
        "type": "local",
        "command": ["npx", "-y", "-p", "zentao-pro9-mcp", "zentao-mcp"],
        "environment": {
          "ZENTAO_BASE_URL": "https://zentao.example.com/pro",
          "ZENTAO_ACCOUNT": "你的禅道账号",
          "ZENTAO_PASSWORD": "你的禅道密码"
        }
      }
    }
  }
}
```

也可用命令行添加全局配置（所有项目可用）：

```powershell
opencode mcp add zentao --global --env ZENTAO_BASE_URL=https://zentao.example.com/pro --env ZENTAO_ACCOUNT=账号 --env ZENTAO_PASSWORD=密码 -- zentao-mcp
```

保存后自动加载；若工具未出现，运行 `/mcps` 查看连接状态或 `/reload` 重载。

### Claude Desktop

`claude_desktop_config.json`：

```json
{
  "mcpServers": {
    "zentao": {
      "command": "npx",
      "args": ["-y", "-p", "zentao-pro9-mcp", "zentao-mcp"],
      "env": {
        "ZENTAO_BASE_URL": "https://zentao.example.com/pro",
        "ZENTAO_ACCOUNT": "你的禅道账号",
        "ZENTAO_PASSWORD": "你的禅道密码"
      }
    }
  }
}
```

### Cline / 其他支持 stdio 的客户端

- 命令：`npx -y -p zentao-pro9-mcp zentao-mcp`（或全局安装后直接用 `zentao-mcp`）
- env 填上述环境变量即可。

---

## 六、功能与用法

### 工具清单（26 个）

**查询：**

| 工具 | 功能 |
|---|---|
| `zentao_whoami` | 当前登录账号 / 会话方式 |
| `zentao_my_bugs` | 我的 Bug（assignedTo/openedBy/resolvedBy/closedBy/all） |
| `zentao_my_tasks` | 我的任务（同维度） |
| `zentao_list_products` | 全部产品 |
| `zentao_get_product` | 产品详情 + 需求列表 |
| `zentao_list_product_stories` | 产品下的需求清单 |
| `zentao_get_story` | 需求详情 |
| `zentao_list_projects` | 全部项目 |
| `zentao_get_project` | 项目详情 |
| `zentao_get_bug` | Bug 详情（含步骤/历史） |
| `zentao_list_bugs` | 按产品浏览 Bug |
| `zentao_get_task` | 任务详情 |
| `zentao_list_tasks` | 项目任务列表 |

**写操作：**

| 工具 | 功能 |
|---|---|
| `zentao_create_bug` | 创建 Bug |
| `zentao_update_bug` | 编辑 Bug |
| `zentao_resolve_bug` | 解决 Bug（7 种方案） |
| `zentao_activate_bug` | 重新激活 Bug |
| `zentao_close_bug` | 关闭 Bug |
| `zentao_assign_bug` | 转派 Bug |
| `zentao_create_task` | 创建任务 |
| `zentao_update_task` | 编辑任务 |
| `zentao_start_task` | 开始任务 |
| `zentao_finish_task` | 完成任务（登记工时） |
| `zentao_assign_task` | 转派任务 |

**通用：**

| 工具 | 功能 |
|---|---|
| `zentao_raw_get` | 任意 GET 接口（未预置的查询） |
| `zentao_raw_post` | 任意 POST 接口（未预置的操作） |

### 对 Agent 的用法示例

接入后，直接用自然语言让 Agent 操作禅道，例如：

- **"看看我名下有哪些 Bug"** → 返回你的 Bug 清单
- **"统计项目 58 的任务状态分布"** → 返回 wait/doing/done 分布
- **"Bug 9091 是什么，详细讲讲"** → 返回标题、产品、步骤、历史
- **"在 CCMS 建一个 Bug：标题是 xxx，指派给 yyy，优先级 2"** → 创建 Bug
- **"把任务 3569 标记为开始"** / **"完成它，消耗 3 小时"** → 任务流转
- **"解决 Bug 9072，方案是已修复"** → 解决 Bug

> 建议在使用前先让 Agent 执行一次 `zentao_whoami` 确认登录正常。

---

## 七、常见问题

| 现象 | 原因/处理 |
|---|---|
| `未配置禅道登录信息` | 没设账号密码或 session，检查环境变量 |
| `禅道会话已失效` | session 过期。重新跑 login-test 拿新 `zentaosid`，或改用账号密码 |
| `登录失败` | 账号/密码错误。**注意连错 5 次账号锁 30 分钟** |
| `权限不足（user-deny）` | 当前账号无该模块权限，需管理员在后台开通，或换账号 |
| 写操作后无变化 | 表单字段缺失，用 `zentao_raw_post` 补齐或核对必填项 |
| `zentao_raw_get/post` 报错 | 禅道 9 的 PATH_INFO **严格按位置传参**，`args` 顺序必须与方法签名一致 |

---

## 八、安全与权限说明

- 本包走禅道 9 老版 **页面 JSON API**（`.json` 后缀），不依赖"超级 model"权限；部分模块（测试用例、工时、产品计划等）仍受账号权限限制。
- 认证基于 `zentaosid` 会话 cookie；账号密码模式会自动续期。
- 密码仅存在于你的 MCP 客户端配置/env 中，不会写入包文件或日志（`ZENTAO_DEBUG` 也只打印 URL 不含表单）。
- 写操作会改动真实数据，接入生产环境前建议先用低权限测试账号或测试产品演练。

---

## 附：技术背景（为什么需要这个包）

禅道开源版 RESTful API v1（`/api.php/v1`）**16.5 之后才有**，9.x 老版本没有。老版本提供的是 zentaoPHP 的 PATH_INFO JSON 页面 API（`xxx.json`）。本包基于该机制实现：`getSessionID` 拿 rand → `md5(md5(密码)+rand)` 登录 → 携带 `zentaosid` cookie 调用 `.json` 接口。返回统一为 `{status, data(JSON字符串), md5}`。
