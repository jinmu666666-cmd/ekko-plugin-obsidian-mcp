# Obsidian MCP for Ekko Studio

把 [cyanheads/obsidian-mcp-server](https://github.com/cyanheads/obsidian-mcp-server)（`obsidian-mcp-server@3.9.0`）
适配为 **Ekko Studio 插件**，让 Studio 内的 Agent（含 Codex）直接读写、搜索、批量修改 Obsidian 笔记。

- 上游项目：`cyanheads/obsidian-mcp-server`，作者 Casey Hand，Apache-2.0。
- 本仓库只做集成层：插件清单、MCP stdio 客户端、Studio 工具注册、Codex 启动器、测试。
- 上游以 npm 依赖原样安装，未修改其源码。
- **非官方项目**：与 Obsidian（Dynalist Inc.）及 cyanheads 均无隶属、赞助或背书关系。

## 它做什么

```
Obsidian Desktop
  └─ Local REST API 插件 (127.0.0.1:27123 / :27124)
        ▲ HTTP + Bearer API Key
        │
obsidian-mcp-server 3.9.0  (stdio MCP, 未修改)
        ▲ JSON-RPC over stdio
        │
Ekko 插件 server.mjs ──► 12 个 Studio 工具（obsidian_*）
        └─ bin/stdio.mjs ──► Codex / 其他 MCP 客户端（透明转发）
```

插件启动时拉起上游 MCP 服务、读取 `tools/list`，把每个工具注册进 Studio（保留原始 JSON Schema 与 `readOnlyHint`）。
工具调用原样转发，返回 MCP `content` 结果。

## 前置条件

1. **Obsidian 桌面版**，并安装社区插件 **Local REST API**（`obsidian-local-rest-api`）。
2. 在插件设置里启用 HTTP（默认 `http://127.0.0.1:27123`）或使用 HTTPS 端口 `https://127.0.0.1:27124`。
3. 复制该插件的 **API Key**。
4. **Node.js 24+**：上游 3.9.0 强制要求。插件会依次尝试
   `nodePath` 配置 → `OBSIDIAN_MCP_NODE` → 当前进程 → PATH 中每个 `node` → `C:\Program Files\nodejs\node.exe`，
   取第一个主版本 ≥ 24 的二进制。

没有 API Key 时，插件仍可加载，但只注册 `obsidian_mcp_status`，并在结果里说明缺什么。

## 在 Ekko Studio 安装

插件中心 → 从 GitHub 安装，源填：

```
github:jinmu666666-cmd/ekko-plugin-obsidian-mcp#<40 位 commit SHA>
```

或本地目录安装：`<本仓库绝对路径>`（需要 `trusted: true`）。

安装后在插件设置里填写：

| 配置 | 说明 |
| --- | --- |
| `apiKey` | Local REST API 的 API Key（本地保存，不写入仓库） |
| `baseUrl` | 默认 `http://127.0.0.1:27123` |
| `verifySsl` | 自签证书保持 `false` |
| `readOnly` | 只读开关 |
| `readPaths` / `writePaths` / `denyPaths` | 目录范围限制 |
| `enableCommands` | 是否暴露命令面板工具（默认关闭） |
| `nodePath` | 可选，指定 Node 24+ 路径 |

保存后重载插件，工具列表出现 12 个 `obsidian_*`（只读模式或未启用命令时会少几个）。

## 在 Codex 安装

Codex 直接以 stdio 启动本仓库的透明启动器（它会自己找 Node 24+ 并拉起上游）：

```powershell
codex mcp add obsidian-mcp -- "C:\Program Files\nodejs\node.exe" "<仓库绝对路径>\bin\stdio.mjs" `
  --env OBSIDIAN_API_KEY=<你的 API Key> `
  --env OBSIDIAN_BASE_URL=http://127.0.0.1:27123
codex mcp list
```

也可在 `~/.codex/config.toml` 写入：

```toml
[mcp_servers.obsidian-mcp]
command = 'C:\Program Files\nodejs\node.exe'
args = ['<仓库绝对路径>\bin\stdio.mjs']

[mcp_servers.obsidian-mcp.env]
OBSIDIAN_API_KEY = '<你的 API Key>'
OBSIDIAN_BASE_URL = 'http://127.0.0.1:27123'
```

> 不要把 API Key 提交到仓库或贴进聊天记录。

## 工具

由上游提供，按配置动态出现：

`obsidian_get_note`、`obsidian_list_notes`、`obsidian_list_tags`、`obsidian_open_in_ui`、
`obsidian_search_notes`、`obsidian_write_note`、`obsidian_append_to_note`、`obsidian_patch_note`、
`obsidian_replace_in_note`、`obsidian_manage_frontmatter`、`obsidian_manage_tags`、`obsidian_delete_note`。

外加本插件自带的 `obsidian_mcp_status`（诊断：Node 版本、连接状态、API Key 是否已配置、错误原因）。

## 验证

```powershell
npm install
node scripts/verify-mcp.mjs        # 以 Codex 的方式启动 launcher，initialize + tools/list
node scripts/verify-plugin.mjs     # 用 mock Local REST API 跑通注册、列表、读取、写入、标签、鉴权转发
```

`verify-plugin.mjs` 不需要 Obsidian 或真实 API Key：它启动一个本地 mock REST 服务，
设置 `OBSIDIAN_API_KEY=test-key`，并断言写入真的到达 mock vault。

## 许可与归属

- 本仓库代码：Apache-2.0（见 `LICENSE`）。
- 上游 `obsidian-mcp-server`：Apache-2.0，版权归 Casey Hand / cyanheads，见 `NOTICE`。
- “Obsidian” 是 Dynalist Inc. 的商标；本项目为独立集成，不代表官方。
