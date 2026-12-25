/**
 * tools.js — MCP tool definitions for the ZenTao Pro 9.x server.
 *
 * All endpoints use the legacy `.json` page API (PATH_INFO mode), where URL
 * tokens map to method parameters STRICTLY BY POSITION (see zentao-client.js).
 * Method signatures verified against the ZenTao 9.x source:
 *   bug::browse($productID=0, $branch='', $browseType='unclosed', $param=0, $orderBy='')
 *   bug::view($bugID), task::view($taskID), story::view($storyID, $version=0, $from='product')
 *   my::bug($type='assignedTo', $orderBy='id_desc')
 *   my::task($type='assignedTo', $orderBy='id_desc')
 *   product::browse($productID=0, ...), product::all($productID=0, ...)
 *   project::view($projectID), project::task($projectID=0, $status='unclosed', ...)
 *   task::assignTo($projectID, $taskID)
 * Write tools POST the same field names as the real 9.0.3 forms.
 */

import { z } from 'zod';
import { fileToBlob } from './zentao-client.js';

const T = (result) => ({ content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] });

const numberId = (label) => z.coerce.number({ description: `${label} ID` }).int().positive();

const filesSchema = z.array(z.string()).optional()
  .describe('附件（本地文件路径或 data:image/...;base64,... URI），随本次操作上传到禅道');

/** 把 files 参数（路径或 data URI）解析为可上传的 blob 列表 */
async function resolveFiles(files) {
  if (!files || !files.length) return null;
  const out = [];
  for (const ref of files) out.push(await fileToBlob(ref));
  return out;
}

/**
 * Register every tool on the given MCP server.
 * @param {import('@modelcontextprotocol/sdk/server/mcp.js').McpServer} server
 * @param {import('./zentao-client.js').ZentaoClient} client
 */
export function registerTools(server, client) {
  const tool = (name, description, shape, handler) =>
    server.tool(name, description, shape, async (args) => {
      await client.ensureLogin();
      return T(await handler(args));
    });

  // ------------------------------------------------------------------ auth
  tool(
    'zentao_whoami',
    '返回当前禅道登录账号及会话方式（session-id 或 account+password）。用于验证 MCP 配置是否正确。',
    {},
    async () => ({ user: client.user })
  );

  // ------------------------------------------------------------ my bugs/tasks
  tool(
    'zentao_my_bugs',
    '获取"我的地盘"下的 Bug 列表。type 决定筛选维度，默认 assignedTo（指派给我的）。',
    {
      type: z
        .enum(['assignedTo', 'openedBy', 'resolvedBy', 'closedBy', 'all'])
        .default('assignedTo')
        .describe('筛选维度：assignedTo=指派给我, openedBy=我创建的, resolvedBy=我解决的, closedBy=我关闭的, all=全部'),
    },
    async ({ type }) => client.api('my', 'bug', { args: [type] })
  );

  tool(
    'zentao_my_tasks',
    '获取"我的地盘"下的任务列表。type 默认 assignedTo（指派给我的）。',
    {
      type: z
        .enum(['assignedTo', 'openedBy', 'finishedBy', 'closedBy', 'canceledBy', 'all'])
        .default('assignedTo')
        .describe('筛选维度：assignedTo=指派给我, openedBy=我创建的, finishedBy=我完成的, closedBy=我关闭的, canceledBy=我取消的, all=全部'),
    },
    async ({ type }) => client.api('my', 'task', { args: [type] })
  );

  // ------------------------------------------------------------- products
  tool(
    'zentao_list_products',
    '列出所有产品（含产品统计 productStats，19 个产品左右）。',
    {},
    async () => client.api('product', 'all')
  );

  tool(
    'zentao_get_product',
    '获取单个产品详情及其未关闭需求（stories）列表、模块等。',
    { productID: numberId('产品') },
    async ({ productID }) => client.api('product', 'browse', { args: [productID] })
  );

  tool(
    'zentao_list_product_stories',
    '获取某产品下的需求列表（返回 stories 与 storyStages 字段）。',
    { productID: numberId('产品') },
    async ({ productID }) => {
      const data = await client.api('product', 'browse', { args: [productID] });
      return { productID, productName: data.productName, stories: data.stories, storyStages: data.storyStages, summary: data.summary };
    }
  );

  tool(
    'zentao_get_story',
    '获取单个需求详情。',
    { storyID: numberId('需求') },
    async ({ storyID }) => client.api('story', 'view', { args: [storyID] })
  );

  // ------------------------------------------------------------- projects
  tool(
    'zentao_list_projects',
    '列出所有项目（返回 projects 字典 id->name 及当前项目 project 详情）。',
    {},
    async () => client.api('project', 'index')
  );

  tool(
    'zentao_get_project',
    '获取单个项目详情（项目主页数据：项目信息、团队成员等）。',
    { projectID: numberId('项目') },
    async ({ projectID }) => client.api('project', 'view', { args: [projectID] })
  );

  // ------------------------------------------------------------------ bugs
  tool(
    'zentao_get_bug',
    '获取单个 Bug 详情（含标题、状态、优先级、严重程度、指派人、复现步骤等）。',
    { bugID: numberId('Bug') },
    async ({ bugID }) => client.api('bug', 'view', { args: [bugID] })
  );

  tool(
    'zentao_list_bugs',
    '按产品浏览 Bug 列表（默认未关闭 unclosed）。browseType 可选 unclosed/all/openedbyme/assignedtome/resolvedbyme/closedbyme 等；orderBy 如 id_desc/id_asc/severity_desc。',
    {
      productID: numberId('产品'),
      browseType: z.string().optional().describe('浏览类型，默认 unclosed；可选 all、assignedtome、openedbyme、resolvedbyme、closedbyme、unconfirmed'),
      orderBy: z.string().optional().describe('排序，如 id_desc、severity_desc'),
    },
    async ({ productID, browseType, orderBy }) =>
      // browse($productID, $branch, $browseType, $param, $orderBy)
      client.api('bug', 'browse', { args: [productID, browseType ? '0' : undefined, browseType, undefined, orderBy] })
  );

  // ----------------------------------------------------------------- tasks
  tool(
    'zentao_get_task',
    '获取单个任务详情（含名称、类型、状态、优先级、指派人、工时、描述等）。',
    { taskID: numberId('任务') },
    async ({ taskID }) => client.api('task', 'view', { args: [taskID] })
  );

  tool(
    'zentao_list_tasks',
    '获取项目下的任务列表（默认未关闭 unclosed）。projectID 必填；status 可传 wait/doing/done/pause/cancel/closed。',
    {
      projectID: numberId('项目'),
      status: z.string().optional().describe('状态过滤：wait、doing、done、pause、cancel、closed'),
      orderBy: z.string().optional().describe('排序，如 id_desc、pri_asc'),
    },
    async ({ projectID, status, orderBy }) =>
      // project::task($projectID, $status, $param, $orderBy)
      client.api('project', 'task', { args: [projectID, status, undefined, orderBy] })
  );

  // ------------------------------------------------------------- bug write
  tool(
    'zentao_create_bug',
    '创建 Bug。productID 必填，title 必填；severity 严重程度(1-4)、pri 优先级(1-4)、type 类型（codeerror/designerror/interface/...）、assignedTo 指派给、steps 复现步骤、openedBuild 版本（默认 trunk）。',
    {
      productID: numberId('产品'),
      title: z.string().min(1).describe('Bug 标题（必填）'),
      severity: z.coerce.number().int().min(1).max(4).default(3).describe('严重程度 1-4，默认 3'),
      pri: z.coerce.number().int().min(1).max(4).default(3).describe('优先级 1-4，默认 3'),
      type: z.string().default('codeerror').describe('类型：codeerror/designerror/interface/performance/... 默认 codeerror'),
      module: z.coerce.number().int().optional().describe('模块 ID'),
      project: z.coerce.number().int().optional().describe('项目 ID'),
      assignedTo: z.string().optional().describe('指派给（禅道账号），留空则指派给当前账号'),
      steps: z.string().optional().describe('复现步骤（可含 <p> HTML）'),
      openedBuild: z.union([z.string(), z.array(z.string())]).optional().describe('版本，默认 trunk'),
      deadline: z.string().optional().describe('截止日期 YYYY-MM-DD'),
      keywords: z.string().optional().describe('关键词'),
      os: z.string().optional().describe('操作系统'),
      browser: z.string().optional().describe('浏览器'),
      files: filesSchema,
    },
    async (args) => {
      const { productID, openedBuild, files, ...rest } = args;
      const formData = {
        product: productID,
        ...rest,
        steps: rest.steps ?? '[步骤]\n\n[结果]\n\n[期望]',
        'openedBuild[]': Array.isArray(openedBuild) ? openedBuild : [openedBuild || 'trunk'],
        status: 'active',
      };
      return client.api('bug', 'create', { args: [productID], formData, files: await resolveFiles(files) });
    }
  );

  tool(
    'zentao_update_bug',
    '编辑 Bug 信息（标题/步骤/优先级/严重程度/类型/指派/状态/模块等）。会自动保留未修改字段（含 product、openedBuild），避免破坏数据。',
    {
      bugID: numberId('Bug'),
      title: z.string().optional(),
      steps: z.string().optional(),
      comment: z.string().optional().describe('变更备注，会记录到操作历史'),
      severity: z.coerce.number().int().min(1).max(4).optional(),
      pri: z.coerce.number().int().min(1).max(4).optional(),
      type: z.string().optional(),
      status: z.string().optional().describe('状态：active/resolved/closed'),
      assignedTo: z.string().optional(),
      product: z.coerce.number().int().optional().describe('所属产品 ID（默认保持原值）'),
      module: z.coerce.number().int().optional(),
      project: z.coerce.number().int().optional(),
      deadline: z.string().optional(),
      keywords: z.string().optional(),
      os: z.string().optional(),
      browser: z.string().optional(),
      files: filesSchema,
    },
    async ({ bugID, files, ...changes }) => {
      const cur = await client.api('bug', 'view', { args: [bugID] });
      const b = cur.bug;
      const formData = {
        product: changes.product ?? b.product,
        module: changes.module ?? b.module,
        project: changes.project ?? b.project,
        plan: b.plan ?? 0,
        title: changes.title ?? b.title,
        steps: changes.steps ?? b.steps,
        severity: changes.severity ?? b.severity,
        pri: changes.pri ?? b.pri,
        type: changes.type ?? b.type,
        status: changes.status ?? b.status,
        assignedTo: changes.assignedTo ?? b.assignedTo,
        deadline: changes.deadline ?? b.deadline,
        keywords: changes.keywords ?? b.keywords,
        os: changes.os ?? b.os,
        browser: changes.browser ?? b.browser,
        'openedBuild[]': String(b.openedBuild || 'trunk').split(',').filter(Boolean),
        ...(changes.comment ? { comment: changes.comment } : {}),
      };
      return client.api('bug', 'edit', { args: [bugID], formData, files: await resolveFiles(files) });
    }
  );

  tool(
    'zentao_resolve_bug',
    '解决 Bug。resolution 必填（fixed=已解决, wontfix=不予解决, bydesign=设计如此, notrepro=无法重现, duplicate=重复Bug, external=外部原因, postponed=延期处理）；resolvedBuild 解决版本；assignedTo 可转派。',
    {
      bugID: numberId('Bug'),
      resolution: z.enum(['fixed', 'wontfix', 'bydesign', 'notrepro', 'duplicate', 'external', 'postponed']).describe('解决方案'),
      resolvedBuild: z.string().optional().describe('解决版本/build'),
      assignedTo: z.string().optional().describe('解决后指派给（默认当前账号）'),
      comment: z.string().optional().describe('解决备注'),
      resolvedDate: z.string().optional().describe('解决日期 YYYY-MM-DD，默认今天'),
      files: filesSchema,
    },
    async ({ bugID, files, ...rest }) =>
      client.api('bug', 'resolve', {
        args: [bugID],
        formData: { ...rest, status: 'resolved', resolvedDate: rest.resolvedDate ?? new Date().toISOString().slice(0, 10) },
        files: await resolveFiles(files),
      })
  );

  tool(
    'zentao_activate_bug',
    '重新激活已解决/关闭的 Bug。',
    {
      bugID: numberId('Bug'),
      assignedTo: z.string().optional().describe('重新指派给'),
      comment: z.string().optional().describe('激活备注'),
      files: filesSchema,
    },
    async ({ bugID, assignedTo, comment, files }) =>
      client.api('bug', 'activate', {
        args: [bugID],
        formData: { assignedTo, comment, status: 'active' },
        files: await resolveFiles(files),
      })
  );

  tool(
    'zentao_close_bug',
    '关闭 Bug。',
    {
      bugID: numberId('Bug'),
      comment: z.string().optional().describe('关闭备注'),
      files: filesSchema,
    },
    async ({ bugID, comment, files }) =>
      client.api('bug', 'close', { args: [bugID], formData: { comment, status: 'closed' }, files: await resolveFiles(files) })
  );

  tool(
    'zentao_assign_bug',
    '将 Bug 转派给其他人。assignedTo 必填（禅道账号）。',
    {
      bugID: numberId('Bug'),
      assignedTo: z.string().min(1).describe('转派给（禅道账号）'),
      comment: z.string().optional().describe('转派备注'),
      files: filesSchema,
    },
    async ({ bugID, assignedTo, comment, files }) =>
      client.api('bug', 'assignTo', { args: [bugID], formData: { assignedTo, comment }, files: await resolveFiles(files) })
  );

  // ------------------------------------------------------------ task write
  tool(
    'zentao_create_task',
    '创建任务。projectID 必填，name 必填；type 默认 develop；estimate 预计工时；assignedTo 指派给；desc 描述。',
    {
      projectID: numberId('项目'),
      name: z.string().min(1).describe('任务名称（必填）'),
      type: z.string().default('develop').describe('类型：develop/test/study/discuss/fix/design/... 默认 develop'),
      module: z.coerce.number().int().optional().describe('模块 ID'),
      assignedTo: z.string().optional().describe('指派给（禅道账号）'),
      pri: z.coerce.number().int().min(1).max(4).default(3).describe('优先级 1-4，默认 3'),
      estimate: z.coerce.number().optional().describe('预计工时（小时）'),
      desc: z.string().optional().describe('任务描述'),
      estStarted: z.string().optional().describe('预计开始 YYYY-MM-DD'),
      deadline: z.string().optional().describe('截止日期 YYYY-MM-DD'),
      mailto: z.array(z.string()).optional().describe('抄送账号列表'),
      after: z.string().optional().describe('完成后动作，默认空'),
      files: filesSchema,
    },
    async ({ projectID, mailto, files, ...rest }) =>
      client.api('task', 'create', {
        args: [projectID],
        formData: { project: projectID, ...rest, 'mailto[]': mailto ?? [], status: 'wait' },
        files: await resolveFiles(files),
      })
  );

  tool(
    'zentao_update_task',
    '编辑任务信息（名称/描述/类型/状态/优先级/指派/工时/日期等）。会自动保留未修改字段（含 project），避免破坏数据。',
    {
      taskID: numberId('任务'),
      name: z.string().optional(),
      desc: z.string().optional(),
      comment: z.string().optional(),
      type: z.string().optional(),
      status: z.string().optional().describe('状态：wait/doing/done/pause/cancel/closed'),
      pri: z.coerce.number().int().min(1).max(4).optional(),
      assignedTo: z.string().optional(),
      module: z.coerce.number().int().optional(),
      estimate: z.coerce.number().optional(),
      left: z.coerce.number().optional().describe('剩余工时'),
      consumed: z.coerce.number().optional().describe('已消耗工时'),
      estStarted: z.string().optional(),
      deadline: z.string().optional(),
      files: filesSchema,
    },
    async ({ taskID, files, ...changes }) => {
      const cur = await client.api('task', 'view', { args: [taskID] });
      const t = cur.task;
      const formData = {
        project: t.project,
        module: changes.module ?? t.module,
        name: changes.name ?? t.name,
        desc: changes.desc ?? t.desc,
        type: changes.type ?? t.type,
        status: changes.status ?? t.status,
        pri: changes.pri ?? t.pri,
        assignedTo: changes.assignedTo ?? t.assignedTo,
        estimate: changes.estimate ?? t.estimate,
        left: changes.left ?? t.left,
        consumed: changes.consumed ?? t.consumed,
        estStarted: changes.estStarted ?? t.estStarted,
        deadline: changes.deadline ?? t.deadline,
        ...(changes.comment ? { comment: changes.comment } : {}),
      };
      return client.api('task', 'edit', { args: [taskID], formData, files: await resolveFiles(files) });
    }
  );

  tool(
    'zentao_start_task',
    '开始任务（任务进入进行中）。realStarted 实际开始日期默认今天；consumed 已消耗工时。',
    {
      taskID: numberId('任务'),
      realStarted: z.string().optional().describe('实际开始日期 YYYY-MM-DD，默认今天'),
      consumed: z.coerce.number().optional().describe('开始前已消耗工时'),
      left: z.coerce.number().optional().describe('剩余工时'),
      comment: z.string().optional().describe('备注'),
      files: filesSchema,
    },
    async ({ taskID, realStarted, files, ...rest }) =>
      client.api('task', 'start', {
        args: [taskID],
        formData: { ...rest, realStarted: realStarted ?? new Date().toISOString().slice(0, 10), status: 'doing' },
        files: await resolveFiles(files),
      })
  );

  tool(
    'zentao_finish_task',
    '完成任务。consumed 本次消耗工时（累计已消耗）；left 剩余工时（默认 0 即完成）；assignedTo 完成后转派给谁。',
    {
      taskID: numberId('任务'),
      consumed: z.coerce.number().optional().describe('累计已消耗工时（必填项之一）'),
      currentConsumed: z.coerce.number().optional().describe('本次消耗工时'),
      left: z.coerce.number().default(0).describe('剩余工时，0 表示完成'),
      assignedTo: z.string().optional().describe('完成后指派给'),
      finishedDate: z.string().optional().describe('完成日期 YYYY-MM-DD，默认今天'),
      comment: z.string().optional().describe('完成备注'),
      files: filesSchema,
    },
    async ({ taskID, files, ...rest }) =>
      client.api('task', 'finish', {
        args: [taskID],
        formData: { ...rest, finishedDate: rest.finishedDate ?? new Date().toISOString().slice(0, 10), status: 'done' },
        files: await resolveFiles(files),
      })
  );

  tool(
    'zentao_assign_task',
    '将任务转派给其他人。projectID 与 taskID 必填；assignedTo 必填（禅道账号）。',
    {
      projectID: numberId('项目'),
      taskID: numberId('任务'),
      assignedTo: z.string().min(1).describe('转派给（禅道账号）'),
      comment: z.string().optional().describe('转派备注'),
      files: filesSchema,
    },
    async ({ projectID, taskID, assignedTo, comment, files }) =>
      // task::assignTo($projectID, $taskID)
      client.api('task', 'assignTo', { args: [projectID, taskID], formData: { assignedTo, comment }, files: await resolveFiles(files) })
  );

  // ------------------------------------------------------------- raw access
  tool(
    'zentao_raw_get',
    '通用只读接口：调用任意禅道 PATH_INFO .json 端点。args 为按方法签名顺序排列的位置参数（禅道 9 的 PATH_INFO 严格按位置传参）。用于覆盖未预置的查询（如 story-browse、doc、build、my-todo 等）。',
    {
      module: z.string().min(1).describe('禅道模块名，如 bug/task/story/product/project/my/doc/build'),
      method: z.string().min(1).describe('方法名，如 browse/view/all/export/todo'),
      args: z.array(z.string()).optional().describe('位置参数数组，按该方法的参数顺序，如 ["26"] 或 ["assignedTo"]'),
    },
    async ({ module, method, args }) => client.api(module, method, { args: args || [] })
  );

  tool(
    'zentao_raw_post',
    '通用写接口：向任意禅道 PATH_INFO .json 端点 POST 表单数据。args 为位置参数。用于覆盖未预置的操作。',
    {
      module: z.string().min(1).describe('禅道模块名'),
      method: z.string().min(1).describe('方法名，如 create/edit/close/cancel'),
      args: z.array(z.string()).optional().describe('位置参数数组'),
      formData: z.record(z.union([z.string(), z.array(z.string())])).describe('POST 表单字段（键值对或数组，如 openedBuild 传 ["trunk"]）'),
    },
    async ({ module, method, args, formData }) =>
      client.api(module, method, { args: args || [], formData: formData || {} })
  );
}
