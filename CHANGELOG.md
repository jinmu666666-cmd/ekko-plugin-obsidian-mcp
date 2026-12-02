# Release notes

## 0.2.0 — 2026-12-02

- Correct upstream to verified [StevenStavrakis/obsidian-mcp](https://github.com/StevenStavrakis/obsidian-mcp), pinned npm 2.0.1 (MIT). This integrates [Obsidian notes](https://obsidian.md), not OBS Studio.
- Replace the unpublished 0.1.0 cyanheads/REST draft; no API key or Local REST API dependency.
- Expose all 12 upstream vault tools through Ekko SDK v1 and preserve structured errors, revision guards, transaction and path protections.
- **Ekko 平台仅支持全局安装，通过运行时身份校验限定当前账号 default Profile 使用。** Package policy is unset and denies everyone until an administrator explicitly configures an account/Profile and vaults. All accounts may see the global plugin entry; other identities cannot access notes.
- Require actual caller identity on every invocation, never activation identity or input identity. Reject unknown, missing and mismatched identities before starting upstream.
- Preserve existing standalone MCP configuration. Include isolated real-upstream functional tests, SDK harness, full upstream MIT attribution and SDK MIT notices.
- Independent integration; no affiliation, sponsorship or endorsement by Obsidian, Steven Stavrakis or Ekko Studio.
