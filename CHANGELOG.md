# Changelog

## 0.1.0 - 2026-12-02

- First release: Ekko Studio plugin that exposes the 12 tools of
  cyanheads/obsidian-mcp-server 3.9.0 as Studio tools.
- Adds `obsidian_mcp_status` so a missing Node 24+ runtime, missing API key,
  or unreachable Local REST API is reported instead of failing silently.
- Adds a transparent stdio launcher (`bin/stdio.mjs`) for Codex and other
  MCP clients.
- Configuration for Local REST API URL, API key, read-only mode and
  read/write/deny path scopes.
- Verified against a mock Local REST API: tool registration, list, read,
  write, tag listing and API-key forwarding.
