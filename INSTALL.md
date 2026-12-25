# zentao-pro9-mcp — Agent 安装与使用说明

> 把**私有部署的老版本禅道（ZenTao Pro 9.x）** 接入 Agent / AI 客户端的 MCP 服务器。
> 让 AI 直接查询、创建、编辑、解决、关闭禅道里的 Bug 与任务。
>
> - npm 包：`zentao-pro9-mcp`（当前版本 **0.1.4**，已发布）
> - 命令行：`zentao-mcp`
> - 协议：MCP stdio（支持 opencode、Claude Desktop、Cline 等）
> - Node.js >= 18（Node 24 实测）

---

## 一、它能做什么

基于禅道 9 老版的 PATH_INFO JSON 接口实现，提供 **26 个 MCP 工具**：

- **查询**：我的 Bug/任务、产品、项目、需求、Bug 详情、任务详情、按产品浏览 Bug、项目任务列表等（13 个）
- **写操作**：创建/编辑/解决/激活/关闭/转派 Bug，创建/编辑/开始/完成/转派任务（12 个）
- **通用**：`zentao_raw_get` / `zentao_raw_post` 调用任意未预置接口（2 个）

写操作已按 9.0.3 真实表单字段实测打通（含并发校验、数组字段、防数据损坏等修复）。

---

## 二、环境要求

- **Node.js >= 18**（含内置 fetch）。检查：`node -v`
- 能访问你们的禅道服务器（内网部署需同一内网）
- 一个**有相应权限的禅道账号**（创建/解决 Bug 等需要对应模块权限）

---

## 三、安装

### 方式 1：npm 全局安装（推荐）

```powershell
npm install -g zentao-pro9-mcp
```

安装后全局出现 `zentao-mcp` 命令，任意 MCP 客户端可直接调用。

> **Windows 提示**：部分 Windows/nvm 环境自带的老 `npx` 会捆绑旧版 npm 而失效（报 `cb.apply is not a function`）。此时请用全局安装方式，并在 MCP 客户端里把命令写成 `C:\Users\<你的用户>\AppData\Roaming\npm\zentao-mcp.cmd`（或 `cmd /c zentao-mcp`），不要用 npx。

### 方式 2：npx 按需拉取（Linux/Mac 或 npx 正常的 Windows）

MCP 客户端命令填：
```
npx -y -p zentao-pro9-mcp zentao-mcp
```

### 方式 3：Git 克隆源码

```powershell
git clone <仓库地址> zentao-pro9-mcp
cd zentao-pro9-mcp
npm install
```
客户端命令指向 `node <项目路径>/src/index.js`。

---

## 四、配置（环境变量）

| 变量 | 必填 | 说明 |
|---|---|---|
| `ZENTAO_BASE_URL` | ✅ | 禅道部署根地址（PATH_INFO 模式），如 `https://zentao.example.com/pro` |
| `ZENTAO_ACCOUNT` | 二选一 | 禅道登录账号 |
| `ZENTAO_PASSWORD` | 二选一 | 禅道登录密码 |
| `ZENTAO_SESSION_ID` | 二选一 | 浏览器 Cookie 里的 `zentaosid`（会过期，不推荐长期用） |
| `ZENTAO_TIMEOUT_MS` | 可选 | 请求超时，默认 15000 |
| `ZENTAO_DEBUG` | 可选 | `1` 输出 HTTP 日志到 stderr |

**认证方式（推荐账号密码）**：
- **账号密码**：会话自动续期、永不过期，配一次就够。
- **Session Cookie**：不想在配置里放密码时临时用，会过期需更新。

> 密码/会话只存在于你的 MCP 客户端配置或环境变量里，不写入包文件、不落日志。

---

## 五、验证安装

### 登录测试（交互式，密码不回显）

```powershell
# 源码目录方式：
cd zentao-pro9-mcp && npm run login-test

# 全局安装方式：
node "$(npm root -g)\zentao-pro9-mcp\src\login-test.js"
```
按提示输入禅道地址、账号、密码，看到 `✅ 登录成功` 即通过。

### 快速自测（无需 MCP 客户端）

```powershell
$env:ZENTAO_BASE_URL='https://zentao.example.com/pro'
$env:ZENTAO_ACCOUNT='你的账号'
$env:ZENTAO_PASSWORD='你的密码'
npm run selftest     # 或 node src/selftest.js
```
全部 `✔` 即安装成功。

---

## 六、接入 Agent 客户端

### opencode

命令行添加（`--global` 则所有项目可用）：

```powershell
opencode mcp add zentao --global --env ZENTAO_BASE_URL=https://zentao.example.com/pro --env ZENTAO_ACCOUNT=账号 --env ZENTAO_PASSWORD=密码 -- zentao-mcp
```

或写配置文件 `opencode.jsonc`：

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

保存后自动加载；工具未出现时运行 `/mcps` 查看连接，或 `/reload` 重载。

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

### Cline / 其他 stdio 客户端

- 命令：`npx -y -p zentao-pro9-mcp zentao-mcp`（或全局安装后 `zentao-mcp`）
- env 填上面的环境变量即可。

---

## 七、工具清单（26 个）

**查询**：`zentao_whoami`、`zentao_my_bugs`、`zentao_my_tasks`、`zentao_list_products`、`zentao_get_product`、`zentao_list_product_stories`、`zentao_get_story`、`zentao_list_projects`、`zentao_get_project`、`zentao_get_bug`、`zentao_list_bugs`、`zentao_get_task`、`zentao_list_tasks`

**写操作**：`zentao_create_bug`、`zentao_update_bug`、`zentao_resolve_bug`、`zentao_activate_bug`、`zentao_close_bug`、`zentao_assign_bug`、`zentao_create_task`、`zentao_update_task`、`zentao_start_task`、`zentao_finish_task`、`zentao_assign_task`

**通用**：`zentao_raw_get`、`zentao_raw_post`

---

## 八、对 Agent 的用法示例

接入后直接说人话，例如：

- **"看看我名下有哪些 Bug"**
- **"统计项目 58 的任务状态分布"**
- **"Bug 9091 是什么，详细讲讲"**
- **"在 CCMS 建一个 Bug：标题 xxx，指派给 yyy，优先级 2"**
- **"把任务 3569 标记为开始"** / **"完成它，消耗 3 小时"**
- **"解决 Bug 9072，方案是已修复"**

写操作会改动真实数据，建议先让 AI 确认再执行。

---

## 九、常见问题

| 现象 | 原因 / 处理 |
|---|---|
| `未配置禅道登录信息` | 没设账号密码或 session，检查环境变量 |
| `禅道会话已失效` | session 过期。改用账号密码（自动续期），或重新拿 `zentaosid` |
| `登录失败` | 账号/密码错误。**连错 5 次会锁账号 30 分钟** |
| `权限不足（user-deny）` | 当前账号无该模块权限，需管理员在后台开通 |
| Windows 下 npx 报 `cb.apply is not a function` | 你机器的 npx 捆绑了旧 npm。改用全局安装 + `zentao-mcp` 命令 |
| `zentao_raw_get/post` 报错 | 禅道 9 的 PATH_INFO **严格按位置传参**，`args` 顺序必须与方法签名一致 |
| 创建/编辑报"该记录可能已被改动" | edit 并发校验：`lastEditedDate` 不要手动传，工具已自动处理 |

---

## 十、版本历史

| 版本 | 内容 |
|---|---|
| 0.1.0 | 首个版本：查询 + 写操作工具集 |
| 0.1.1 | 文档：INSTALL.md、README 通用化 |
| 0.1.2 | 修复：会话失效识别（不再静默返回空数据） |
| 0.1.3 | 修复：动作接口响应格式、`openedBuild[]` 数组字段、edit 并发校验、错误信息格式化（**写操作全流程可用**） |
| 0.1.4 | 修复：拼接 JSON 响应解析；update_bug/update_task 自动保留 product/project/openedBuild（**防数据损坏**） |

---

## 十一、安全说明

- 认证基于 zentaoPHP 老接口（`getSessionID` 拿 rand → `md5(md5(密码)+rand)` 登录 → 携带 `zentaosid` cookie 调 `.json` 接口）。
- 密码不写入包文件或日志；`ZENTAO_DEBUG` 也只打 URL 不含表单。
- 接入生产环境前，建议先用测试账号/测试产品演练写操作。

## License

MIT
