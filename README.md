# Obsidian Notes MCP for Ekko Studio

基于真实上游 [StevenStavrakis/obsidian-mcp](https://github.com/StevenStavrakis/obsidian-mcp)
的独立 Ekko Studio 插件，固定依赖 **`obsidian-mcp@2.0.1`（MIT）**。
面向 [Obsidian 笔记工具](https://obsidian.md) 的本地 Markdown vault，**不是 OBS Studio**。
不需要 Obsidian Local REST API、API Key 或打开 Obsidian。
本项目与 Obsidian、Steven Stavrakis、Ekko Studio 无隶属关系，不代表官方背书。

## 真实来源与版本

来源核实链：现有 Codex MCP `obsidian` 的命令为
`npx -y obsidian-mcp@2 serve --vault <id>=<absolute-vault-root>`；
本机 npm 缓存包为 2.0.1，包内 repository 和 npm registry 的同版本元数据均指向上述仓库。
对应依赖完整性记录保留在 `package-lock.json`。
2026-12-02 核查时 GitHub main HEAD 为 `bd900974adc6d7451f1f9d0f09d46b14307714f8`，
其 package.json 为 2.0.0；**不将这个 Git commit 冒充 npm 2.0.1 的精确构建提交**。
实际运行的是锁定的 npm 2.0.1，README、实现及全部工具接口已核对。
旧 0.1.0 草稿误选 cyanheads，未作为本版本上游；0.2.0 已替换该依赖及相关 REST 配置。

## 安装范围与安全边界（必读）

**Ekko 平台仅支持全局安装，通过运行时身份校验限定当前账号 default Profile 使用。**
这描述本次部署策略；通用安装包不含账号、私人路径或凭据。
插件条目、工具名称与输入 Schema 对其他账号仍可能可见，但每次执行都检查宿主提供的
`run.identity.userId` 和 `run.identity.profile`，与管理员显式配置精确匹配才放行。
不使用激活者身份、不相信工具参数中的身份；配置缺失、身份缺失/不确定、其他账号或 Profile 一律拒绝，
而且在拒绝之前不会启动上游进程或访问 vault。测试覆盖这些失败场景。
这不是“仅安装于 Codex/default”；平台 MCP 桥接可把工具提供给 Codex 等 Agent。

设置 `allowedUserId`、`allowedProfile`、`vaults` 后才可使用。
同账号 default 下的 Agent 均可能调用；不是额外的 Codex-only 运行时限制。
可信插件后台本身具有宿主进程的操作系统权限；身份校验保护本插件的公开工具入口，
不构成对其他可信插件、机器管理员或被攻陷宿主的沙箱。
管理员可以重新配置策略；只能信任自己信任的插件管理员。

现有 `obsidian` MCP **无需修改或移除**；新工具经 `ekko-studio-plugins` 暴露并带
`obsidian-mcp__` 前缀，避免覆盖原工具。并发编辑仍应先读 etag，再传 `if_match`。
上游事务日志位于 vault 的 `.obsidian-mcp`；备份重要笔记，审查写操作授权。
首次合法启动也会初始化或清理上游恢复日志目录。

## 构建与测试

Node.js **22+**。本仓库入口已是可执行 JavaScript，无需 TypeScript 编译。

```sh
npm ci --ignore-scripts
npm run build
npm run harness:check
npm test
npm pack
```

build 在隔离临时 vault 中真实启动固定依赖，发现全部 12 个工具，保留原始 JSON Schema，
生成 Studio SDK v1 支持的契约并检查 JavaScript 语法。
Studio 不支持的 schema 注解不进入宿主表层校验；上游完整严格输入校验仍在每次调用执行，
包括路径、标签、etag、动态 map 值等。详见 `docs/CONTRACTS.md`。
测试不访问私人 vault：覆盖全部 12 工具、创建/读取/编辑/移动/回收站删除、标签、搜索、
修订冲突、路径越界、保留目录、未知 vault、非法参数、取消与错误输出转换。
构建产物（`.mjs`、contracts）必须随包分发，Ekko 安装不会替你运行构建脚本。

## 在 Ekko 安装

需要受支持的插件中心管理员权限。先构建，再从本地绝对目录安装可信插件；
开源后也可使用固定完整提交的源 `github:jinmu666666-cmd/ekko-plugin-obsidian-mcp#<40-character-commit>`。
不要把这个包放到 Codex 原生插件缓存冒充 Ekko 插件。
宿主会创建 `.hermes-web-ui/plugins/global/versions/<UUID>/...` 独立运行副本，
实际位置以插件管理记录为准，不要手工删除该副本。

在插件配置中本地设置（以下仅示例，不含真实账号或路径）：

```json
{
  "allowedUserId": 123,
  "allowedProfile": "default",
  "vaults": [{"id": "notes", "path": "/absolute/path/to/your-vault"}],
  "nodePath": "/absolute/path/to/node"
}
```

每个 vault 必须存在且含 `.obsidian` 目录；Windows 使用本机绝对路径。
`nodePath` 可省略并自动检测 Node 22+。没有默认放行账号或默认 vault。
配置为全局，不要提交含私人路径的实际配置。卸载/停用使用插件中心，勿编辑宿主状态文件。

## 工具与结果

保留真实上游的全部工具：

- `obsidian_list_vaults`、`obsidian_read_note`
- `obsidian_create_note`、`obsidian_edit_note`、`obsidian_delete_note`、`obsidian_move_note`
- `obsidian_create_directory`、`obsidian_search_vault`
- `obsidian_add_tags`、`obsidian_remove_tags`、`obsidian_rename_tag`、`obsidian_manage_tags`

结果转换为 Studio `{ok, content, data?, error?}`，保留 MCP 原始结构化结果；
上游 `isError` 不会伪装成功。中断传递给 MCP，但不承诺回滚已经提交的事务。
当前集成暴露工具，不额外提供上游 MCP resources/recovery CLI 的 Studio 页面。

## 许可与归属

- 集成代码：Apache-2.0，见 `LICENSE`、`NOTICE`。
- 原 MCP：Copyright (c) 2024 Steven Stavrakis，MIT 全文保留于
  `THIRD_PARTY_LICENSES/obsidian-mcp-MIT.txt`，npm 依赖内也保留其 LICENSE。
- 随附 Ekko SDK、模板、harness、指南：独立 MIT，见 `sdk/LICENSE`、`sdk/NOTICE`、
  `docs/SDK-LICENSE`、`docs/SDK-NOTICE`。
- “Obsidian” 产品与商标属于各自权利人；这里只描述兼容用途，无官方背书。
- GitHub 开源、GitHub Release 与 Ekko 市场上架是不同状态；只有市场返回可验证结果才称已上架。
