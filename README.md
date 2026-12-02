<h1 align="center">Repo2Prompt</h1>

<p align="center"><strong>A local repo-to-prompt workbench for code, experiment data, and run logs.</strong></p>

<p align="center">
  <img alt="Zero-Backend" src="https://img.shields.io/badge/Zero--Backend-30363D?style=flat-square">
  <img alt="100% Local Privacy" src="https://img.shields.io/badge/100%25_Local_Privacy-32664A?style=flat-square">
  <img alt="Single-HTML Portable" src="https://img.shields.io/badge/Single--HTML_Portable-9A512C?style=flat-square">
</p>

<p align="center"><a href="#quick-start">Quick start</a> · <a href="#keyboard-shortcuts">Keyboard shortcuts</a> · <a href="#zh-cn">完整中文说明</a> · <a href="./LICENSE">MIT license</a></p>

![Repo2Prompt Workbench Preview](./assets/preview.png)

Pick an entry point, follow its local imports, and add the lines that explain a failed run. Repo2Prompt turns that selection into a Markdown or XML prompt with a directory tree, your task, and the contents of each file under its relative path. The three resizable panes keep the file tree, source preview, and prompt settings together in light or dark mode.

## Quick start

1. **Open the portable app.** Download the raw [repo2prompt_portable.html](./repo2prompt_portable.html) file and double-click it. The app, styles, and example project are inside. It runs offline without a server, package install, or API key. The built-in `orbit-kit` example is ready to explore.
2. **Choose your context.** Drop a project folder onto the page or click **打开文件夹** (Open folder). Import selects all eligible files. For a focused prompt, clear the root checkbox and click **⚡** beside an entry file. This selects the entry and its local dependencies. Add a table or log by checking its box. Click a filename to read its original source.
3. **Review and export.** Pick a task preset or write your own instruction. Open **Prompt 预览** (Prompt preview) to inspect the assembled text and compare its estimated size against a **32K, 128K, or 200K** window. Choose **Markdown** or **XML**, then copy the prompt or save a `.md` or `.xml` file.

> **Try the example.** In the initial `orbit-kit` tree, click ⚡ beside `src/index.ts`. Open `src/utils` to see that `clock.ts` is now checked. It was pulled in by `src/core/client.ts`, one of the entry file's imports.

## How it compares with CLI packers

| Task | Repo2Prompt | Repomix CLI | code2prompt CLI |
| --- | --- | --- | --- |
| Select files | Search a checkbox tree, toggle a whole folder, and inspect highlighted source beside it. | Select directories or use include and ignore globs. | Use include/exclude globs or the interactive terminal UI. |
| Start from one module | Click **⚡** to follow local imports recursively. The selection and token budget update together. | Supply a list of relevant paths through `--stdin`. | Scope the run to a directory or file patterns. |
| Fit experiment data into a prompt | Sample both ends of a table and keep diagnostic lines with their surrounding log context. | Configure file processors for custom transformations. | Smart readers handle formats including CSV, notebooks, and JSONL. |
| Prepare private material for sharing | Replace matching keys, credentials, emails, and home-directory paths inline with `<REDACTED>`. | Secretlint checks for sensitive content by default. | Use exclusion patterns to keep chosen files out of the prompt. |

The CLI columns describe the local workflows documented by each project. [Repomix usage](https://repomix.com/guide/usage) · [File processors](https://repomix.com/guide/configuration) · [Security checks](https://repomix.com/guide/security) · [code2prompt features](https://github.com/mufeedvh/code2prompt#-features) · [code2prompt filters](https://code2prompt.dev/docs/tutorials/learn_filters/)

## What goes into the prompt

**Code and papers.** Dependency tracing resolves recognizable static references in Python, JavaScript/TypeScript, Lua, and C/C++. A file reached through two imports is included once. For a LaTeX paper, use the **link icon** beside its `.tex` file to include chapters referenced by `\input` or `\include` and `.bib` files referenced by `\bibliography`. Add files with runtime-generated paths manually.

**Tables and logs.** Smart sampling is on by default. The original file stays available in the source preview.

| Input | When sampling starts | What the prompt keeps |
| --- | --- | --- |
| `.csv` / `.tsv` | More than 50 records, including the header. A quoted field can span multiple lines. | Row and column counts, the header, the first and last 15 data records, and an omission count. |
| `.log` / `.txt` | More than 100 lines. | The first and last 20 lines, plus every `Error`, `Exception`, `Traceback`, or `Warning` match with three lines on each side. Matching is case-insensitive. Overlapping ranges are merged. |

**Privacy and size.** Files are processed in browser memory. The app makes no model calls or uploads. Automatic redaction is on by default and applies pattern matching to task instructions, file contents, paths, and the project name used for export. Review **Prompt 预览** for any project-specific secrets before sharing. Optional compression removes redundant blank lines and standalone comments in supported formats. The budget estimates the complete output, including the tree, instructions, and formatting.

**Task presets.** Start with bug diagnosis, architecture refactoring, automation scripting, or paper/document editing. The two research presets help you ask a model to trace a simulation failure back to log evidence or write a plotting script that computes statistics from the full dataset and exports vector PDF and 600 dpi PNG.

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| `Ctrl` + `Enter` / `⌘` + `Enter` | Copy the assembled prompt. |
| `/` | Focus the file search. |
| `?` | Show keyboard help. |
| `Esc` | Close keyboard help or leave the expanded preview. |
| `↑` / `↓` · `←` / `→` · `Home` / `End` | With the file tree focused, move between rows, collapse/expand or move to a parent/child, and jump to the first/last visible row. |
| `←` / `→` · `Home` / `End` | With a pane divider focused, adjust the width or jump to its minimum/maximum. |

The `/` and `?` shortcuts work outside text inputs.

## Rebuild the portable file

To work on the app, open [index.html](./index.html) with its sibling CSS and JavaScript files, directly or through a local static server. After editing the source, run the [builder](./build_portable.py) from the project directory with Python 3:

```sh
python build_portable.py
```

The script uses the Python standard library and writes `repo2prompt_portable.html` beside `index.html`. Commit the refreshed HTML with the source so readers can download a working copy immediately. Distributed under the [MIT License](./LICENSE).

---

<a name="zh-cn"></a>

## 中文说明

Repo2Prompt 是一个在浏览器本地运行的 AI 上下文工作台。你可以从一个入口文件开始，沿导入关系勾选代码，再加入能解释问题的实验数据和日志。三栏依次显示文件树、源码预览和 Prompt 组装面板，支持拖动分隔线和切换深浅主题。生成的 Markdown 或 XML 包含所选目录树、任务指令，以及按相对路径排列的文件内容。

### 三步上手

1. **双击打开。** 从 GitHub 下载 [repo2prompt_portable.html](./repo2prompt_portable.html) 的原始文件，保存到本地后双击。样式、脚本和 `orbit-kit` 示例都在这一个 HTML 中，无需联网、安装依赖、启动服务器或配置 API Key。
2. **选取文件。** 将项目文件夹拖入页面，或点击右上角 **打开文件夹**。导入后会选中全部可用文件。如果只想分析一个入口，先取消根目录的勾选，再点入口文件旁的 **⚡**，即可选中入口和本地依赖。表格和日志可单独勾选。点击文件名可查看带行号和语法高亮的原文。
3. **检查并导出。** 选择任务模板或填写自定义指令，在 **Prompt 预览** 中检查拼接后的全文。预算条会估算包含目录树、指令和格式标记的完整输出，可切换 **32K、128K、200K** 窗口。选择 Markdown 或 XML 后，点击 **复制 Prompt**，或导出对应的 `.md`、`.xml` 文件。

> **用示例试一下。** 在初始的 `orbit-kit` 文件树中，点 `src/index.ts` 旁的 ⚡，再展开 `src/utils`。你会看到 `clock.ts` 也已勾选，它是由入口引用的 `src/core/client.ts` 间接导入的。

### 与命令行工具的工作方式对比

| 任务 | Repo2Prompt | Repomix CLI | code2prompt CLI |
| --- | --- | --- | --- |
| 挑选文件 | 在可搜索的文件树中勾选，支持目录级联；旁边即可预览源码。 | 指定目录，或用包含和忽略规则选择文件。 | 使用包含／排除规则，也提供交互式终端界面。 |
| 聚焦一个入口 | 点击 **⚡** 递归勾选仓库内的依赖，同步更新预算。 | 通过 `--stdin` 传入相关文件的路径清单。 | 通过目录或文件匹配规则限定本次范围。 |
| 处理大表格与日志 | 自动保留表格首尾记录，以及异常日志和前后文。 | 可配置文件处理器，自定义内容转换。 | 提供 CSV、Notebook、JSONL 等格式的智能读取。 |
| 处理敏感内容 | 用 `<REDACTED>` 就地替换匹配到的密钥、凭证、邮箱及用户目录路径。 | 默认使用 Secretlint 检查敏感内容。 | 可用排除规则将指定文件移出打包范围。 |

对比依据为两款工具的官方 CLI 文档。[Repomix 用法](https://repomix.com/guide/usage) · [文件处理器](https://repomix.com/guide/configuration) · [安全检查](https://repomix.com/guide/security) · [code2prompt 功能](https://github.com/mufeedvh/code2prompt#-features) · [文件筛选](https://code2prompt.dev/docs/tutorials/learn_filters/)

### 追踪、采样与脱敏

- **本地依赖和论文引用。** 支持 Python、JS/TS、Lua、C/C++ 的常见静态导入，同一文件只打包一次。点击 `.tex` 旁的**链接图标**，会递归勾选 `\input`、`\include` 引用的章节和 `\bibliography` 引用的 `.bib` 文献。运行时才拼出的路径可手动补选。
- **实验表格。** CSV／TSV 超过 **50 条逻辑记录（含表头）**时，输出总行列数、表头、首尾各 **15 条数据**及省略数量。引号字段中的换行属于同一条记录。
- **运行日志。** `.log`／`.txt` 超过 **100 行**时，保留首尾各 **20 行**，并保留每处 `Error`、`Exception`、`Traceback`、`Warning` 匹配行及其前后各 **3 行**。匹配忽略大小写，重叠区间自动合并。
- **隐私与压缩。** 项目内容在浏览器内存中处理，无上传或模型调用。采样和脱敏默认开启，压缩默认关闭。脱敏覆盖指令、正文、路径和导出用的项目名，可识别常见令牌、环境变量密钥赋值、邮箱和本机用户目录。分享前可在 **Prompt 预览** 中复核项目特有的敏感信息。打开压缩后，支持的源码会精简多余空行与独立注释；原文件始终保留。
- **工程与科研模板。** 内置 Bug 深度诊断、代码架构重构、自动化脚本编写、论文／文档润色、仿真／运行日志报错归因、实验结果转高清科研图表脚本六种预设。绘图模板要求模型编写读取完整原始数据的脚本，输出矢量 PDF 和 600 dpi PNG。

### 快捷键速查

| 快捷键 | 操作 |
| --- | --- |
| `Ctrl` + `Enter` ／ `⌘` + `Enter` | 复制当前完整 Prompt。 |
| `/` | 聚焦文件搜索框。 |
| `?` | 打开快捷键帮助。 |
| `Esc` | 关闭帮助或退出展开的预览。 |
| `↑`／`↓`、`←`／`→`、`Home`／`End` | 焦点在文件树中时，上下移动、折叠／展开或切换父子行、跳到首行／末行。 |
| `←`／`→`、`Home`／`End` | 焦点在分隔线上时，调整栏宽或切换到最窄／最宽。 |

输入文本时，`/` 和 `?` 会作为普通字符输入。

### 从源码生成便携版

开发时可直接打开 [index.html](./index.html)，或使用本地静态服务器预览，保留同目录的 CSS 和 JavaScript 文件。修改源码后，在项目目录中运行 `python build_portable.py` 即可重新生成 `repo2prompt_portable.html`。打包脚本只使用 Python 3 标准库，使用便携版无需 Python。发布时将更新后的 HTML 与源码一起提交。[打包脚本](./build_portable.py) · [MIT 许可证](./LICENSE)
