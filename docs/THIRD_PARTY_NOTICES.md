# 第三方开源组件声明（THIRD_PARTY_NOTICES）

肥牛文本（fnpad）为个人自用、侧载安装的应用，仅打包进 `.fpk` 供本人使用。以下列出构建产物中包含的第三方开源组件及其许可协议；各组件版权归原作者所有，完整许可文本见各组件仓库。

## 前端运行时依赖（JavaScript / TypeScript）

| 组件 | 版本 | 许可 | 用途 |
|---|---|---|---|
| Preact | 10.x | MIT | 轻量 UI 框架 |
| CodeMirror（@codemirror/state, view, commands, language, language-data, legacy-modes, search, merge, lint, autocomplete） | 6.x | MIT | 代码编辑器核心 |
| @lezer/common, @lezer/highlight | 1.x | MIT | 语法树与高亮标记 |
| markdown-it | 15.x | MIT | Markdown 渲染 |
| markdown-it-task-lists | 2.x | ISC | Markdown 任务列表 |
| DOMPurify | 3.x | MPL-2.0 OR Apache-2.0 | 渲染结果 XSS 净化 |
| highlight.js | 11.x | BSD-3-Clause | Markdown 代码块高亮 |
| yaml | 2.x | ISC | YAML 解析 / 格式化 / 校验 |
| fast-xml-parser | 5.x | MIT | XML 解析 / 格式化 / 校验 |
| PapaParse | 5.x | MIT | CSV / TSV 解析（表格视图） |
| sql-formatter | 15.x | MIT | SQL 格式化 |
| KaTeX（含 KaTeX_* 字体，`katex/dist/katex.min.css`） | 0.16.x | MIT | Markdown 数学公式渲染（懒加载） |
| @vscode/markdown-it-katex | 1.x | MIT | markdown-it KaTeX 插件（`$...$` / `$$...$$` / ```math） |
| Mermaid | 11.x | MIT | Markdown Mermaid 图表渲染（懒加载） |

Mermaid 的传递依赖（如 d3、cytoscape、dagre、khroma、marked、dompurify 等，由 `npm` 锁定并按其各自 MIT / ISC / BSD 等宽松许可分发）随 Mermaid 异步分块打包；完整依赖树以 `frontend/package-lock.json` 为准。

构建工具（不随产物分发）：Vite（MIT）、TypeScript（Apache-2.0）、@preact/preset-vite（MIT）。

## 后端 Rust crate（静态链接进 fnpad-backend，x86_64-unknown-linux-musl）

直接依赖：

| crate | 版本 | 许可 | 用途 |
|---|---|---|---|
| axum | 0.8.x | MIT | HTTP 服务（Unix socket / TCP） |
| tokio, tokio-stream, tokio-util | 1.x / 0.1 / 0.7 | MIT | 异步运行时与 IO |
| futures-util | 0.3 | MIT OR Apache-2.0 | 异步流工具 |
| serde, serde_json | 1.x | MIT OR Apache-2.0 | 序列化 |
| rust-embed | 8.x | MIT | 嵌入前端静态资源 |
| mime_guess | 2.x | MIT | 文件类型推断 |
| encoding_rs | 0.8 | (Apache-2.0 OR MIT) AND BSD-3-Clause | 多编码读写 |
| chardetng | 0.1 | Apache-2.0 OR MIT | 编码自动探测 |
| regex | 1.x | MIT OR Apache-2.0 | 正则（搜索替换） |
| ignore | 0.4 | Unlicense OR MIT | .gitignore 匹配 |
| globset | 0.4 | Unlicense OR MIT | glob 匹配（包含/排除） |
| xxhash-rust | 0.8 | BSL-1.0 | 内容哈希（变更检测） |
| tracing, tracing-subscriber | 0.1 / 0.3 | MIT | 日志 |

间接依赖（由 Cargo.lock 锁定，共约 100 个 crate，均为 MIT / Apache-2.0 / BSD / ISC / Unlicense / Zlib 等宽松许可），主要包括：hyper, hyper-util, http, http-body, tower, tower-service, bytes, futures-core/sink/task, pin-project-lite, sync_wrapper, matchit, serde_urlencoded, serde_path_to_error, form_urlencoded, percent-encoding, itoa, ryu, memchr, aho-corasick, bstr, same-file, walkdir, crossbeam-deque/epoch/utils, regex-automata, regex-syntax, regex-lite, log, once_cell, smallvec, socket2, mio, libc, errno, signal-hook-registry, parking_lot（若启用）, pin-project-lite, ahash, zerocopy 等。

## 文件图标包（SVG/PNG 图标，已内嵌进前端产物）

| 图标包 | 版本 | 许可 | 来源 |
|---|---|---|---|
| Material Icon Theme（material-extensions/vscode-material-icon-theme） | 5.41.0 | MIT | VS Code 市场扩展 `PKief.material-icon-theme` 原始发布包（`assets/icons-vendor/material/`） |
| VSCode Icons（vscode-icons-team/vscode-icons） | 13.0.0 | MIT | VS Code 市场扩展 `vscode-icons-team.vscode-icons` 原始发布包（`assets/icons-vendor/vscode/`） |
| Catppuccin Icons（catppuccin/vscode-icons） | 1.26.0 | MIT | VS Code 市场扩展 `Catppuccin.catppuccin-vsc-icons` 原始发布包（Mocha 暗色 + Latte 亮色，`assets/icons-vendor/catppuccin/`） |
| VSCode Great Icons（EmmanuelBeziat/vscode-great-icons） | 2.1.125 | MIT | VS Code 市场扩展 `emmanuelbeziat.vscode-great-icons` 原始发布包（`assets/icons-vendor/great/`） |
| Symbol Icons（miguelsolorio/vscode-symbols） | 0.0.26 | MIT | VS Code 市场扩展 `miguelsolorio.symbols` 原始发布包（`assets/icons-vendor/symbols/`） |

各图标包的 LICENSE 原文与 `package.json` 随原始数据保存在 `assets/icons-vendor/<id>/` 目录（不进入打包产物）。构建脚本 `frontend/scripts/build-icons.mjs` 解析各包的官方主题 JSON 与 SVG/PNG 图标文件，生成 `frontend/src/icons/packs/*.json`（内联 `<style>` 规则展开为行内样式、`id` 加唯一前缀、PNG 转 data URL、按包生成亮色变体覆盖）。

## 内置颜色主题

界面与语法配色参考并手工整理自各开源编辑器主题的公开配色（MIT 或同类宽松许可），包括但不限于：One Dark / One Light（Atom）、Dracula、Nord、Tokyo Night、Catppuccin（Mocha/Macchiato/Frappe/Latte）、Gruvbox、Solarized、Monokai、Material Palenight/Ocean、Ayu、Rosé Pine、Everforest、Kanagawa、Night Owl、Cobalt2、Horizon、Panda Syntax、Shades of Purple、Zenburn、Tomorrow Night/Tomorrow、Vitesse、GitHub Dark/Dimmed Light、Quiet Light、Atom One Light 等。主题名称与配色归各自作者所有；本应用仅以配色数值形式内置，不包含其源代码。

## 应用自身

肥牛文本（fnpad）应用代码为个人自用项目，未声明对外分发许可；界面图标（折角纸与牛角）为本项目原创绘制。
