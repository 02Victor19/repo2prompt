/* Browser-local directory import and selection tree. */
(() => {
  "use strict";

  const omittedDirectories = new Set([
    ".git", ".hg", ".svn", "node_modules", "__pycache__", ".venv", "venv",
    ".tox", ".mypy_cache", ".pytest_cache", ".ruff_cache", ".next", ".nuxt",
    ".cache", ".pnpm-store", ".yarn-cache"
  ]);
  const omittedExtensions = new Set((
    "pt pth ckpt onnx safetensors gguf ggml h5 hdf5 npy npz pkl pickle joblib " +
    "png jpg jpeg gif webp avif ico bmp tif tiff heic heif raw psd ai " +
    "mp4 m4v mkv mov avi webm wmv mpeg mpg mp3 wav ogg opus flac m4a aac " +
    "pdf zip rar 7z tar tgz gz gzip bz2 xz zst lz4 iso cab dmg deb rpm apk " +
    "exe dll sys msi so dylib a o obj lib class jar war pyc pyo whl wasm bin " +
    "woff woff2 ttf otf eot sqlite sqlite3 db db3 parquet feather arrow " +
    "doc docx xls xlsx ppt pptx odt ods epub blend glb fbx"
  ).split(/\s+/));
  const readBlockSize = 1024 * 1024;
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  const treeCache = new WeakMap();
  const estimateCache = new WeakMap();
  const hostState = new WeakMap();
  const byName = (a, b) => collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);
  const extension = name => (name.toLowerCase().match(/\.([a-z\d]+)$/) || [])[1] || "";

  function skipped(path, reason, kind = "file", size = 0) {
    return { path, text: "", excluded: true, reason, kind, size };
  }

  function standardExclusion(path, directory) {
    const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
    if (directory && omittedDirectories.has(name)) return "依赖或缓存目录";
    if (!directory && (omittedExtensions.has(extension(name)) || name === ".ds_store" || name === "thumbs.db")) {
      return "二进制、媒体或生成文件";
    }
    return "";
  }

  function detectEncoding(bytes) {
    let encoding = "utf-8";
    if (bytes[0] === 255 && bytes[1] === 254) encoding = "utf-16le";
    if (bytes[0] === 254 && bytes[1] === 255) encoding = "utf-16be";
    if (encoding === "utf-8") {
      // Detect extensionless binary data before decoding the entire file.
      const sample = bytes.subarray(0, 8192);
      let controls = 0;
      for (const byte of sample) {
        if (byte === 0) return null;
        if (byte < 32 && ![9, 10, 12, 13, 27].includes(byte)) controls++;
      }
      if (controls > Math.max(1, sample.length * 0.02)) return null;
    }
    return encoding;
  }

  async function readText(file, signal) {
    const pieces = [];
    let decoder;
    let offset = 0;
    do {
      if (signal?.aborted) throw new DOMException("已取消导入", "AbortError");
      const end = Math.min(offset + readBlockSize, file.size);
      const block = file.size <= readBlockSize ? file : file.slice(offset, end);
      const bytes = new Uint8Array(await block.arrayBuffer());
      if (!decoder) {
        const encoding = detectEncoding(bytes);
        if (!encoding) return null;
        decoder = new TextDecoder(encoding, { fatal: true });
      }
      try {
        // Streaming preserves multibyte characters split at a block boundary.
        pieces.push(decoder.decode(bytes, { stream: end < file.size }));
      } catch {
        return null;
      }
      offset = end;
    } while (offset < file.size);
    return pieces.length === 1 ? pieces[0] : pieces.join("");
  }

  async function getRecord(path, getFile, signal) {
    try {
      const file = await getFile();
      const text = await readText(file, signal);
      if (text === null) return skipped(path, "二进制数据或不支持的文本编码", "file", file.size);
      return { path, text, excluded: false, reason: "", kind: "file", size: file.size };
    } catch {
      return skipped(path, "无法读取文件，请检查访问权限");
    }
  }

  // Walkers emit deferred reads, so at most one batch occupies temporary buffers.
  async function collect(name, entries, options = {}) {
    const { signal, onProgress } = options;
    const files = [];
    const batch = [];
    const seen = new Set();
    async function flush() {
      if (!batch.length) return;
      files.push(...await Promise.all(batch.splice(0)));
      onProgress?.(files.length);
      if (signal?.aborted) throw new DOMException("已取消导入", "AbortError");
    }
    for await (const entry of entries) {
      if (signal?.aborted) throw new DOMException("已取消导入", "AbortError");
      if (seen.has(entry.path)) continue;
      seen.add(entry.path);
      if (entry.reason) {
        files.push(skipped(entry.path, entry.reason, entry.kind, entry.size));
      } else {
        batch.push(getRecord(entry.path, entry.getFile, signal));
        if (batch.length === 6) await flush();
      }
    }
    await flush();
    files.sort((a, b) => byName(a.path, b.path));
    return { name, files };
  }

  async function* walkHandle(handle, path, isRoot = false) {
    const directory = handle.kind === "directory";
    const reason = isRoot ? "" : standardExclusion(path, directory);
    if (reason) {
      yield { path, kind: handle.kind, reason };
    } else if (!directory) {
      yield { path, getFile: () => handle.getFile() };
    } else {
      try {
        for await (const entry of handle.values()) {
          yield* walkHandle(entry, path ? path + "/" + entry.name : entry.name);
        }
      } catch (error) {
        if (isRoot) throw error;
        yield { path, kind: "directory", reason: "无法读取目录，请检查访问权限" };
      }
    }
  }

  async function* walkEntry(entry, path, isRoot = false) {
    const reason = isRoot ? "" : standardExclusion(path, entry.isDirectory);
    if (reason) {
      yield { path, kind: entry.isDirectory ? "directory" : "file", reason };
    } else if (entry.isFile) {
      yield { path, getFile: () => new Promise((resolve, reject) => entry.file(resolve, reject)) };
    } else if (entry.isDirectory) {
      const reader = entry.createReader();
      try {
        while (true) {
          const children = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
          if (!children.length) break;
          for (const child of children) {
            yield* walkEntry(child, path ? path + "/" + child.name : child.name);
          }
        }
      } catch (error) {
        if (isRoot) throw error;
        yield { path, kind: "directory", reason: "无法读取目录，请检查访问权限" };
      }
    }
  }

  function directoryInput() {
    return new Promise(resolve => {
      const input = document.createElement("input");
      input.type = "file";
      input.multiple = true;
      input.setAttribute("webkitdirectory", "");
      input.hidden = true;
      document.body.append(input);
      let finished = false;
      let timer;
      const finish = list => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        window.removeEventListener("focus", onFocus);
        input.remove();
        resolve(list);
      };
      const onFocus = () => {
        // Older browsers restore focus without emitting the input cancel event.
        if (!("oncancel" in input)) timer = setTimeout(() => finish(Array.from(input.files)), 700);
      };
      input.addEventListener("change", () => finish(Array.from(input.files)), { once: true });
      input.addEventListener("cancel", () => finish(null), { once: true });
      window.addEventListener("focus", onFocus);
      input.click();
    });
  }

  async function fromList(list, options) {
    if (!list?.length) return null;
    const root = list[0].webkitRelativePath?.split("/")[0];
    const sharedRoot = root && list.every(file => file.webkitRelativePath?.startsWith(root + "/"));
    const name = sharedRoot ? root : "本地文件";
    function* entries() {
      const excludedDirectories = new Set();
      for (const file of list) {
        const relative = file.webkitRelativePath || file.name;
        const path = sharedRoot ? relative.slice(root.length + 1) : relative;
        const parts = path.split("/");
        const omitted = parts.slice(0, -1).findIndex(part => omittedDirectories.has(part.toLowerCase()));
        if (omitted >= 0) {
          const ignoredPath = parts.slice(0, omitted + 1).join("/");
          if (!excludedDirectories.has(ignoredPath)) {
            excludedDirectories.add(ignoredPath);
            yield { path: ignoredPath, kind: "directory", reason: standardExclusion(ignoredPath, true) };
          }
        } else {
          yield { path, size: file.size, reason: standardExclusion(path, false), getFile: () => file };
        }
      }
    }
    return collect(name, entries(), options);
  }

  async function pick(options) {
    if (typeof window.showDirectoryPicker === "function") {
      let handle;
      try {
        handle = await window.showDirectoryPicker({ mode: "read" });
      } catch (error) {
        if (error.name === "AbortError") return null;
        if (!["SecurityError", "NotAllowedError", "NotSupportedError", "TypeError"].includes(error.name)) throw error;
      }
      if (handle) return collect(handle.name, walkHandle(handle, "", true), options);
    }
    return fromList(await directoryInput(), options);
  }

  async function drop(dataTransfer, options) {
    // Capture all representations synchronously: the drag store expires after the event.
    const fileList = Array.from(dataTransfer.files || []);
    const items = Array.from(dataTransfer.items || []).filter(item => item.kind === "file");
    const requests = items.map(item => {
      let handle;
      let entry;
      try { handle = item.getAsFileSystemHandle?.(); } catch { /* Try the legacy entry below. */ }
      try { entry = item.webkitGetAsEntry?.(); } catch { /* Plain files remain available. */ }
      return { handle: Promise.resolve(handle).catch(() => null), entry, file: item.getAsFile?.() };
    });
    const sources = await Promise.all(requests.map(async request => {
      const handle = await request.handle;
      if (handle) return { name: handle.name, directory: handle.kind === "directory", walk: (path, root) => walkHandle(handle, path, root) };
      if (request.entry) {
        const entry = request.entry;
        return { name: entry.name, directory: entry.isDirectory, walk: (path, root) => walkEntry(entry, path, root) };
      }
      if (!request.file) return null;
      const file = request.file;
      return {
        name: file.name, directory: false,
        walk: path => [{ path, size: file.size, reason: standardExclusion(path, false), getFile: () => file }]
      };
    }));
    const available = sources.filter(Boolean);
    if (!available.length) return fromList(fileList, options);
    const singleFolder = available.length === 1 && available[0].directory;
    async function* entries() {
      for (const source of available) yield* source.walk(singleFolder ? "" : source.name, singleFolder);
    }
    return collect(singleFolder ? available[0].name : "本地文件", entries(), options);
  }

  function indexTree(project) {
    let index = treeCache.get(project.files);
    if (index) return index;
    const root = { path: "", name: project.name, directory: true, children: [], eligible: [] };
    const byPath = new Map([["", root]]);
    for (const file of project.files) {
      if (!file.path) continue;
      const parts = file.path.split("/");
      let parent = root;
      let path = "";
      for (let i = 0; i < parts.length; i++) {
        const last = i === parts.length - 1;
        path = path ? path + "/" + parts[i] : parts[i];
        let node = byPath.get(path);
        if (!node) {
          node = { path, name: parts[i], directory: !last || file.kind === "directory", children: [], eligible: [] };
          byPath.set(path, node);
          parent.children.push(node);
        }
        if (last) node.file = file;
        if (!file.excluded && file.kind !== "directory") node.eligible.push(file.path);
        parent = node;
      }
    }
    for (const node of byPath.values()) {
      node.children.sort((a, b) => Number(b.directory) - Number(a.directory) || byName(a.name, b.name));
    }
    index = { root, byPath };
    treeCache.set(project.files, index);
    return index;
  }

  function iconKind(name) {
    const lower = name.toLowerCase();
    const ext = extension(name);
    if (["tsx", "jsx"].includes(ext)) return ["react", "⚛"];
    if (["ts", "mts", "cts"].includes(ext)) return ["typescript", "TS"];
    if (["js", "mjs", "cjs"].includes(ext)) return ["javascript", "JS"];
    if (["json", "jsonc", "jsonl"].includes(ext)) return ["json", "{}"];
    if (["md", "mdx", "markdown", "rst"].includes(ext)) return ["markdown", "M↓"];
    if (["yaml", "yml", "toml", "ini", "cfg"].includes(ext)) return ["config", "≡"];
    if (ext === "py" || ext === "pyi") return ["python", "Py"];
    if (["css", "scss", "sass", "less"].includes(ext)) return ["css", "#"];
    if (["html", "htm", "xml", "vue", "svelte", "svg"].includes(ext)) return ["markup", "‹›"];
    if (["sh", "bat", "ps1", "fish", "zsh"].includes(ext)) return ["shell", ">_"];
    if (ext === "rs") return ["rust", "Rs"];
    if (ext === "go") return ["go", "Go"];
    if (ext === "tex" || ext === "bib") return ["tex", ext === "tex" ? "Tₑ" : "Bi"];
    if (ext === "csv" || ext === "tsv") return ["table", "▦"];
    if (ext === "log") return ["log", "≡"];
    if (lower.startsWith(".git") || lower.startsWith(".env") || lower === "dockerfile") return ["config", "≡"];
    return ["plain", ""];
  }

  function el(tag, cls) {
    const element = document.createElement(tag);
    element.className = cls;
    return element;
  }

  function tokens(file) {
    if (!estimateCache.has(file)) estimateCache.set(file, window.RepoCore.estimate(file.text || ""));
    return estimateCache.get(file);
  }

  function treeRow(node, depth, options, expanded) {
    const { selected, active } = options;
    const excluded = Boolean(node.file?.excluded);
    const row = el("div", "tree-row" + (node.directory ? " is-folder" : "") + (active === node.path ? " is-active" : "") + (excluded ? " is-excluded" : ""));
    row.dataset.path = node.path;
    row.style.setProperty("--depth", depth);
    const canExpand = node.directory && node.children.length > 0;
    const caret = el("span", "tree-caret");
    caret.setAttribute("aria-hidden", "true");
    if (canExpand) caret.innerHTML = window.RPicon(expanded ? "chevron-down" : "chevron-right", 12);
    const check = el("input", "tree-check");
    check.type = "checkbox";
    check.disabled = node.eligible.length === 0;
    const count = node.eligible.reduce((sum, path) => sum + Number(selected.has(path)), 0);
    check.checked = count > 0 && count === node.eligible.length;
    check.indeterminate = count > 0 && count < node.eligible.length;
    check.setAttribute("aria-label", (node.directory ? "选择目录 " : "选择文件 ") + node.path);
    const open = el("button", "tree-open");
    open.type = "button";
    open.title = node.path + (excluded ? " · " + node.file.reason : "");
    open.setAttribute("aria-label", (node.directory ? "目录 " : "预览 ") + open.title);
    if (canExpand) open.setAttribute("aria-expanded", String(expanded));
    if (active === node.path) open.setAttribute("aria-current", "true");
    const icon = el("span", "tree-icon");
    icon.setAttribute("aria-hidden", "true");
    if (node.directory) {
      icon.dataset.kind = "folder";
      icon.innerHTML = window.RPicon(canExpand && expanded ? "folder-open" : "folder", 16);
    } else {
      const [kind, glyph] = iconKind(node.name);
      icon.dataset.kind = kind;
      if (glyph) icon.textContent = glyph;
      else icon.innerHTML = window.RPicon("file", 15);
    }
    const name = el("span", "tree-name");
    name.textContent = node.name;
    open.append(icon, name);
    row.append(caret, check, open);
    if (!node.directory && !excluded) {
      if (options.onTrace && window.RepoTrace.supports(node.path)) {
        const trace = el("button", "tree-trace");
        const latex = /\.tex$/i.test(node.path);
        const action = latex ? "勾选关联章节与文献" : "追踪依赖";
        trace.type = "button";
        trace.title = action;
        trace.setAttribute("aria-label", action + " · " + node.path);
        trace.innerHTML = window.RPicon(latex ? "link" : "zap", 13);
        row.append(trace);
      }
      const badge = el("span", "tree-tokens");
      const value = tokens(node.file);
      badge.textContent = window.RepoCore.compact(value);
      badge.title = "原文约 " + value.toLocaleString() + " tokens";
      row.append(badge);
    }
    if (excluded) row.title = node.file.reason;
    return row;
  }

  function bindHost(host) {
    let state = hostState.get(host);
    if (state) return state;
    state = { query: "", queryCollapsed: new Set() };
    hostState.set(host, state);
    host.setAttribute("role", "group");
    host.setAttribute("aria-label", "项目文件");
    function toggle(path) {
      if (!state.query) {
        state.options.onToggle(path);
        return;
      }
      if (state.queryCollapsed.has(path)) state.queryCollapsed.delete(path);
      else state.queryCollapsed.add(path);
      renderTree(host, state.project, state.options);
    }
    host.addEventListener("change", event => {
      if (!event.target.matches("input.tree-check")) return;
      const node = state.index.byPath.get(event.target.closest(".tree-row").dataset.path);
      if (node.eligible.length) state.options.onSelect(node.eligible.slice(), event.target.checked);
    });
    host.addEventListener("click", event => {
      if (event.target.closest(".tree-check")) return;
      const row = event.target.closest(".tree-row");
      if (!row) return;
      const node = state.index.byPath.get(row.dataset.path);
      if (event.target.closest(".tree-trace")) {
        state.options.onTrace(node.path);
        return;
      }
      if (node.directory && node.children.length) toggle(node.path);
      else if (node.file) state.options.onOpen(node.path);
    });
    host.addEventListener("keydown", event => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const row = event.target.closest(".tree-row");
      if (!row) return;
      const node = state.index.byPath.get(row.dataset.path);
      let target;
      switch (event.key) {
        case "ArrowDown": target = row.nextElementSibling; break;
        case "ArrowUp": target = row.previousElementSibling; break;
        case "Home": target = host.firstElementChild; break;
        case "End": target = host.lastElementChild; break;
        case "ArrowRight":
        case "ArrowLeft": {
          const expanded = row.querySelector(".tree-open").getAttribute("aria-expanded");
          if (expanded !== null && ((event.key === "ArrowRight") === (expanded === "false"))) {
            event.preventDefault();
            toggle(node.path);
            return;
          }
          if (event.key === "ArrowRight" && expanded === "true") target = row.nextElementSibling;
          if (event.key === "ArrowLeft") {
            const parent = node.path.slice(0, node.path.lastIndexOf("/"));
            if (node.path.includes("/")) target = Array.from(host.children).find(item => item.dataset.path === parent);
          }
          break;
        }
        default: return;
      }
      event.preventDefault();
      target?.querySelector(".tree-open")?.focus();
    });
    return state;
  }

  function renderTree(host, project, options) {
    const state = bindHost(host);
    const index = indexTree(project);
    const query = (options.query || "").trim().toLowerCase();
    if (state.project !== project || state.query !== query) state.queryCollapsed.clear();
    Object.assign(state, { index, options, project, query });
    const focusedItem = host.contains(document.activeElement) ? document.activeElement : null;
    const focusedPath = focusedItem?.closest(".tree-row")?.dataset.path;
    const focusSelector = focusedItem?.matches(".tree-check") ? ".tree-check" :
      focusedItem?.matches(".tree-trace") ? ".tree-trace" : ".tree-open";
    const fragment = document.createDocumentFragment();
    let refocus;
    const matched = new Set();
    function match(node, parentMatches) {
      if (node.file?.excluded && !options.showExcluded) return false;
      const label = query.includes("/") ? node.path : node.name;
      const matches = parentMatches || !query || label.toLowerCase().includes(query);
      let childMatches = false;
      for (const child of node.children) {
        if (match(child, matches)) childMatches = true;
      }
      // Hide directories containing only excluded descendants when exclusions are hidden.
      if (node.children.length ? childMatches : matches) {
        matched.add(node);
        return true;
      }
      return false;
    }
    function append(node, depth) {
      if (!matched.has(node)) return;
      const expanded = !(query ? state.queryCollapsed : options.collapsed).has(node.path);
      const row = treeRow(node, depth, options, expanded);
      fragment.append(row);
      if (focusedPath === node.path) refocus = row.querySelector(focusSelector);
      if (expanded) for (const child of node.children) append(child, depth + 1);
    }
    if (!options.collapsed.has("")) {
      for (const child of index.root.children) match(child, false);
      for (const child of index.root.children) append(child, 0);
      if (!fragment.childNodes.length) {
        const empty = el("div", "tree-empty");
        empty.textContent = query ? "未找到匹配的文件" : "没有可显示的文件";
        fragment.append(empty);
      }
    }
    host.replaceChildren(fragment);
    refocus?.focus({ preventScroll: true });
  }

  window.RepoFiles = Object.freeze({
    pick, drop, fromInput: (files, options) => fromList(Array.from(files || []), options), renderTree
  });
})();

