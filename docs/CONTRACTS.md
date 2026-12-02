# Plugin contracts

Pinned upstream: StevenStavrakis/obsidian-mcp, npm 2.0.1 (MIT).
Build discovers all 12 original tools from an isolated temporary vault and records the original schemas in contracts/upstream-tools.json.
contracts/plugin.json declares Studio-compatible inputs and ToolResult. Unsupported schema annotations are omitted only from Studio's presentation; upstream strict validation remains authoritative on every call. Maps retain JSON values and are checked upstream.
All tools require a trusted run.identity.userId and run.identity.profile matching explicit local configuration. Missing/invalid identity or unconfigured policy denies before spawning or touching a vault. Input cannot override identity or vault roots. Tool metadata remains globally visible; note access is not global.
MCP content/structuredContent/isError are converted into Studio ok/content/data/error, not returned as raw MCP objects. Full upstream content stays in data. No plugin storage/events/RPC are used. No caller identity is cached from activation.
Child process and pending calls are disposed on unload. Abort signals are sent to MCP; cancellation does not promise rollback of an already committed upstream transaction. Writes require upstream etags when supplied, and upstream journals transactions.
