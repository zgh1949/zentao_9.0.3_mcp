/**
 * zentao-client.js
 *
 * Minimal HTTP client for the legacy zentaoPHP JSON API used by ZenTao Pro 9.x.
 *
 * Verified against ZenTao Pro 9.0.3 (PATH_INFO mode):
 *   - session:  GET  {base}/api-getsessionid.json   -> {sessionName, sessionID, rand}
 *   - login:    POST {base}/user-login.json  (account, password=md5(md5(raw)+rand))
 *   - data API: GET/POST {base}/{module}-{method}-{name}-{value}....json
 *   - every response: {status:"success"|"failed", data:"<json string>", md5}
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const md5 = (s) => crypto.createHash('md5').update(String(s), 'utf8').digest('hex');

const MIME_BY_EXT = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.bmp': 'image/bmp', '.svg': 'image/svg+xml', '.txt': 'text/plain',
  '.pdf': 'application/pdf', '.zip': 'application/zip', '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.csv': 'text/csv', '.md': 'text/markdown',
};

/**
 * 把"本地文件路径"或 "data:image/png;base64,..." 转成可上传的 {blob, filename}。
 * @param {string} ref
 * @returns {Promise<{blob: Blob, filename: string}>}
 */
export async function fileToBlob(ref) {
  const s = String(ref || '');
  if (s.startsWith('data:')) {
    const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(s);
    if (!m) throw new ZentaoError('data URI 格式无效');
    const mime = m[1] || 'application/octet-stream';
    const bytes = m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3]), 'utf8');
    const ext = '.' + (mime.split('/')[1] || 'bin').split('+')[0];
    return { blob: new Blob([bytes], { type: mime }), filename: 'upload' + ext };
  }
  const p = path.resolve(s);
  if (!fs.existsSync(p)) throw new ZentaoError(`文件不存在：${s}`);
  const data = fs.readFileSync(p);
  const ext = path.extname(p).toLowerCase();
  const mime = MIME_BY_EXT[ext] || 'application/octet-stream';
  return { blob: new Blob([data], { type: mime }), filename: path.basename(p) };
}

export class ZentaoError extends Error {
  constructor(message, opts = {}) {
    super(message);
    this.name = 'ZentaoError';
    this.status = opts.status ?? null;
    this.reason = opts.reason ?? null;
    this.locate = opts.locate ?? null;
    this.httpStatus = opts.httpStatus ?? null;
  }
}

const LOGIN_RE = /user-login/i;

/** Convert a ZenTao error message (string | array | object) into readable text. */
function msgText(message, fallback) {
  if (typeof message === 'string' && message) return message;
  if (Array.isArray(message)) return message.filter(Boolean).join('；') || fallback;
  if (message && typeof message === 'object') {
    const parts = [];
    for (const [k, v] of Object.entries(message)) {
      const t = Array.isArray(v) ? v.join('、') : v;
      if (t) parts.push(`${k}: ${t}`);
    }
    return parts.join('；') || fallback;
  }
  return fallback || '禅道操作失败';
}

/** Extract the first balanced JSON object from text that may contain concatenated JSON. */
function extractFirstJson(text) {
  const start = text.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') { inStr = true; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return text.slice(start, i + 1); }
  }
  return null;
}

export class ZentaoClient {
  /**
   * @param {object} cfg
   * @param {string} cfg.baseUrl    e.g. https://zentao.example.com/pro  (required)
   * @param {string} [cfg.account]  ZenTao login account
   * @param {string} [cfg.password] ZenTao login password
   * @param {string} [cfg.sessionId] Alternative to account/password: a valid zentaosid
   * @param {number} [cfg.timeoutMs]
   * @param {boolean} [cfg.debug]
   */
  constructor({
    baseUrl,
    account,
    password,
    sessionId,
    timeoutMs = 15000,
    debug = false,
  }) {
    this.baseUrl = String(baseUrl || '').replace(/\/+$/, '');
    this.account = account || '';
    this.password = password || '';
    this.sessionId = sessionId || '';
    this.timeoutMs = Number(timeoutMs) || 15000;
    this.debug = Boolean(debug);

    this.cookies = new Map();
    this.rand = null;
    this.loggedIn = false;
    this.user = null;
  }

  get configured() {
    return Boolean(this.sessionId || (this.account && this.password));
  }

  get sessionMode() {
    return Boolean(this.sessionId) && !(this.account && this.password);
  }

  /** Lazily establish a logged-in session (idempotent). */
  async ensureLogin() {
    if (this.loggedIn) return this.user;
    if (!this.baseUrl) {
      throw new ZentaoError('未配置 ZENTAO_BASE_URL');
    }

    if (this.sessionMode) {
      // Cookie mode: use the caller-provided zentaosid directly.
      this.cookies.set('zentaosid', this.sessionId);
      this.loggedIn = true;
      this.user = { mode: 'session-id', account: 'unknown' };
      return this.user;
    }

    if (!this.account || !this.password) {
      throw new ZentaoError(
        '未配置禅道登录信息：请设置 ZENTAO_ACCOUNT + ZENTAO_PASSWORD，或提供有效的 ZENTAO_SESSION_ID'
      );
    }

    await this.getSession();
    const passwordHash = md5(md5(this.password) + this.rand);
    const body = new URLSearchParams({ account: this.account, password: passwordHash });
    const res = await this._fetch(`${this.baseUrl}/user-login.json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
      body: body.toString(),
    });
    const text = await res.text();
    const parsed = this._parse(text, res.status);

    if (parsed.status === 'failed') {
      throw new ZentaoError(parsed.reason || '禅道登录失败', {
        status: 'failed',
        reason: parsed.reason,
      });
    }

    this.loggedIn = true;
    this.user = parsed.data && typeof parsed.data === 'object' ? parsed.data : { account: this.account };
    this.log('info', `logged in as ${this.account}`);
    return this.user;
  }

  /** Fetch a fresh session id + rand. Sets the zentaosid cookie. */
  async getSession() {
    const res = await this._fetch(`${this.baseUrl}/api-getsessionid.json`);
    const text = await res.text();
    const parsed = this._parse(text, res.status);
    if (!parsed.data || typeof parsed.data !== 'object' || !parsed.data.sessionID) {
      throw new ZentaoError('获取禅道会话失败（api-getsessionid 无 sessionID）', { httpStatus: res.status });
    }
    this.rand = parsed.data.rand ?? null;
    this.cookies.set('zentaosid', parsed.data.sessionID);
    this.log('debug', `sessionID=${parsed.data.sessionID} rand=${this.rand}`);
    return parsed.data;
  }

  /**
   * Call a ZenTao PATH_INFO .json endpoint.
   *
   * IMPORTANT: ZenTao 9's PATH_INFO router (setParamsByPathInfo) maps URL tokens
   * to the method's parameters STRICTLY BY POSITION — there are no key=value pairs.
   * So `args` must be an ordered list matching the method signature.
   *   bug view  ($bugID)          -> api('bug', 'view', { args: [9072] })
   *   my bug    ($type='assignedTo') -> api('my', 'bug', { args: ['assignedTo'] })
   *   bug browse($productID, $branch, $browseType, $param, $orderBy)
   *                              -> api('bug', 'browse', { args: [26, '0', 'all'] })
   * @param {string} module  e.g. "bug", "task", "my", "product", "project"
   * @param {string} method  e.g. "view", "browse", "create", "resolve"
   * @param {object} [opts]
   * @param {Array<string|number>} [opts.args]  positional PATH_INFO values
   * @param {Record<string,string|number|string[]>} [opts.formData]  POST form fields
   * @param {'GET'|'POST'} [opts.method]
   */
  async api(module, method, opts = {}) {
    await this.ensureLogin();
    const args = opts.args || [];
    const formData = opts.formData || null;
    const files = opts.files || null;
    const verb = (opts.method || (formData || (files && files.length) ? 'POST' : 'GET')).toUpperCase();
    const path = this._pathInfo(module, method, args);
    return this._request(path, verb, formData, files);
  }

  async _request(path, method, formData, files = null, isRetry = false) {
    const url = `${this.baseUrl}/${path}`;
    const options = { method };
    if (formData || (files && files.length)) {
      if (files && files.length) {
        // 附件上传：multipart/form-data（fetch 自动设置 boundary）
        const fd = new FormData();
        for (const [k, v] of Object.entries(formData || {})) {
          if (Array.isArray(v)) {
            for (const item of v) if (item !== undefined && item !== null && item !== '') fd.append(k, String(item));
          } else if (v !== undefined && v !== null && v !== '') {
            fd.append(k, String(v));
          }
        }
        for (const f of files) fd.append('files', f.blob, f.filename);
        options.body = fd;
      } else {
        const body = new URLSearchParams();
        for (const [k, v] of Object.entries(formData || {})) {
          if (Array.isArray(v)) {
            for (const item of v) if (item !== undefined && item !== null && item !== '') body.append(k, String(item));
          } else if (v !== undefined && v !== null && v !== '') {
            body.append(k, String(v));
          }
        }
        options.body = body.toString();
        options.headers = { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' };
      }
    }

    const res = await this._fetch(url, options);
    const text = await res.text();

    // Session expired -> 302 to user-login, or an HTML page redirecting to user-login.
    const location = (res.headers.get('location') || '');
    const htmlLogin = /<html/i.test(text) && LOGIN_RE.test(text);
    if ((res.status === 302 && LOGIN_RE.test(location)) || htmlLogin) {
      if (!isRetry && !this.sessionMode) {
        this.loggedIn = false;
        await this.ensureLogin();
        return this._request(path, method, formData, files, true);
      }
      throw new ZentaoError(
        '禅道会话已失效：请更新 ZENTAO_SESSION_ID（或确认账号密码仍有效）',
        { httpStatus: res.status }
      );
    }

    // A redirect (not to login) is a normal outcome for some actions
    // (e.g. a POST that ends in "location: /pro/bug-view-XXX.html").
    if (res.status === 301 || res.status === 302 || res.status === 303) {
      return { redirected: true, locate: location };
    }

    const parsed = this._parse(text, res.status);

    // A locate to user-deny means the account lacks permission for that action.
    const located = parsed.data && typeof parsed.data === 'object' ? parsed.data.locate : undefined;
    // A locate pointing to user-login means the session expired (server asks to re-login).
    if (typeof located === 'string' && LOGIN_RE.test(located)) {
      if (!isRetry && !this.sessionMode) {
        this.loggedIn = false;
        await this.ensureLogin();
        return this._request(path, method, formData, files, true);
      }
      throw new ZentaoError(
        '禅道会话已失效：请更新 ZENTAO_SESSION_ID（或确保账号密码仍有效）',
        { locate: located, httpStatus: res.status }
      );
    }
    // A locate to user-deny means the account lacks permission for that action.
    if (typeof located === 'string' && /user-deny/i.test(located)) {
      throw new ZentaoError(`权限不足：禅道拒绝了 ${path}（当前账号无此权限）`, { locate: located });
    }

    if (parsed.status === 'failed') {
      const reason = parsed.reason || parsed.message || `禅道接口返回 failed: ${path}`;
      throw new ZentaoError(reason, { status: 'failed', reason });
    }

    // Action endpoints respond with {result, message, locate} (no status field),
    // possibly wrapped inside the view envelope as data.
    const actionData = parsed.data && typeof parsed.data === 'object' ? parsed.data : null;
    if (actionData && actionData.result === 'fail') {
      throw new ZentaoError(msgText(actionData.message, path), { result: 'fail' });
    }
    if (parsed.result === 'fail') {
      throw new ZentaoError(msgText(parsed.message, path), { result: 'fail' });
    }

    // Success: prefer data for view endpoints; keep the full action response for writes.
    if (parsed.result) {
      return parsed;
    }
    if (parsed.data && typeof parsed.data === 'object') {
      return parsed.data;
    }
    if (parsed.locate) {
      return { locate: parsed.locate };
    }
    return parsed.data ?? {};
  }

  /** Parse the {status, data, md5} envelope or {result, message, locate} action response. */
  _parse(text, httpStatus) {
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
    if (!parsed) {
      // ZenTao sometimes concatenates two JSON objects; take the first one.
      const frag = extractFirstJson(text);
      if (frag) {
        try { parsed = JSON.parse(frag); } catch { parsed = null; }
      }
    }

    if (!parsed || typeof parsed !== 'object') {
      if (/<html/i.test(text)) {
        throw new ZentaoError('禅道返回了 HTML（通常是登录页/权限页），会话可能已失效', { httpStatus });
      }
      throw new ZentaoError(`禅道接口返回无法解析的内容（HTTP ${httpStatus}）：${String(text).slice(0, 160)}`, { httpStatus });
    }

    let data = parsed.data;
    if (typeof data === 'string') {
      try {
        data = JSON.parse(data);
      } catch {
        data = parsed.data; // keep the raw string (e.g. "true", "success")
      }
    }
    return { ...parsed, data };
  }

  _pathInfo(module, method, args) {
    let p = `${module}-${method}`;
    if (args) {
      for (const v of args) {
        if (v === undefined || v === null || v === '') continue;
        p += `-${encodeURIComponent(String(v))}`;
      }
    }
    return `${p}.json`;
  }

  async _fetch(url, options = {}) {
    const headers = {
      'User-Agent': 'zentao-pro9-mcp/0.1',
      Accept: 'application/json, text/plain, */*',
      ...(options.headers || {}),
    };
    const cookie = this._cookieHeader();
    if (cookie) headers.Cookie = cookie;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(url, {
        ...options,
        headers,
        signal: controller.signal,
        redirect: 'manual',
      });
      this._saveCookies(res);
      this.log('debug', `HTTP ${res.status} ${url}`);
      return res;
    } catch (err) {
      if (err.name === 'AbortError') {
        throw new ZentaoError(`请求超时（${this.timeoutMs}ms）：${url}`);
      }
      throw new ZentaoError(`网络请求失败：${url}（${err.message}）`);
    } finally {
      clearTimeout(timer);
    }
  }

  _saveCookies(res) {
    const getSetCookie = res.headers && typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : [];
    for (const line of getSetCookie) {
      const semi = line.indexOf(';');
      const pair = (semi >= 0 ? line.slice(0, semi) : line).trim();
      const eq = pair.indexOf('=');
      if (eq < 1) continue;
      this.cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
    }
  }

  _cookieHeader() {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  log(level, msg) {
    if (level === 'debug' && !this.debug) return;
    process.stderr.write(`[zentao-mcp] ${msg}\n`);
  }
}
