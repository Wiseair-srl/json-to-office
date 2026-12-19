---
'@json-to-office/mcp-server': minor
---

`jto_docx_import`: start from an existing Word file over MCP.

The tool reads a `.docx` by `path` (or `base64`, for a small file from a client that cannot share one) and opens a workspace on its authoring JSON. It writes the theme derived from the file's styles to the output root as `<themeName>.docx.theme.json` and returns the handle, the theme path and the import's coverage report; the document itself stays behind the handle.

- Images are written under the output root and named by path by default, so a report of photographs fits the workspace limit and no picture travels through `jto_workspace_inspect`. `images: "inline"` keeps them in the JSON.
- `jto_validate` takes `themePath`, like `jto_generate` and `jto_preview`: the document is judged on that theme, and a `props.theme` the file supplies is no longer reported as `W_UNKNOWN_THEME`.
- `JTO_MCP_MAX_IMPORT_BYTES` caps the file read from a path (25 MiB by default); `base64` is held to the 4 MiB inline artifact ceiling. `jto_info.import` reports both.
