(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const icon = window.RPicon;
  const core = window.RepoCore;
  const io = window.RepoFiles;
  const fmt = new Intl.NumberFormat('zh-CN').format;
  const presets = {
    debug: '请分析所选代码，定位潜在 Bug。说明触发条件和根本原因，并给出最小修复方案与验证步骤。',
    refactor: '请梳理模块职责与依赖关系，指出当前架构中的耦合问题，并提出保留现有行为的分步重构方案。',
    script: '请根据所选文件梳理重复操作，编写可直接运行的自动化脚本，并说明输入参数、错误处理和使用示例。',
    writing: '请润色所选论文或技术文档，保留原意、术语与引用。改善论证衔接和表达清晰度，并列出主要修改理由。',
    diagnose: '请根据所选配置、源码与运行日志，按时间顺序定位首次异常及后续连锁报错。引用文件路径、时间戳或日志原句，区分已证实的原因与待验证的假设。给出最小验证步骤、修复建议及预期结果。若日志已经采样，请指出还需查看哪些原始区间。',
    chart: '请根据实验表格的列名、单位、实验分组和重复次数，编写可直接读取完整原始数据的 Python 绘图脚本。选择适合研究问题的图型，用注释说明误差线的含义及缺失值处理方式。标清坐标轴、单位和图例，使用色盲友好配色，同时输出矢量 PDF 和 600 dpi PNG。采样行仅用于识别数据结构，所有统计量由脚本读取完整数据后计算。',
    custom: ''
  };
  const state = {
    project: window.RepoDemo, selected: new Set(window.RepoDemo.selected), active: window.RepoDemo.active,
    collapsed: new Set(['experiments', 'src/utils', 'tests']), query: '', showExcluded: false, view: 'source',
    format: 'markdown', compress: false, sample: true, sanitize: true, result: null
  };
  let fileIndex, eligible, currentImport, updateTimer, toastTimer, copiedTimer;
  let lastPreview = null, virtualPreview = null, scrollFrame = 0;
  const escapeText = value => String(value).replace(/[&<>]/g, key => ({'&':'&amp;','<':'&lt;','>':'&gt;'})[key]);
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  function readPreference(key) {
    try { return localStorage.getItem('repo2prompt.' + key); } catch { return null; }
  }
  function writePreference(key, value) {
    try { localStorage.setItem('repo2prompt.' + key, value); } catch { /* Private browsing can disable storage. */ }
  }
  function iconButton(id, name, label) {
    const button = $(id);
    button.innerHTML = icon(name);
    button.title = label;
    button.setAttribute('aria-label', label);
  }
  function setTheme(theme) {
    document.documentElement.dataset.theme = theme;
    iconButton('theme', theme === 'dark' ? 'sun' : 'moon', theme === 'dark' ? '切换到浅色模式' : '切换到深色模式');
    window.RPdrawHero?.();
  }
  function notify(message, error = false) {
    const host = $('toast');
    host.innerHTML = icon(error ? 'warning' : 'check');
    host.append(document.createTextNode(message));
    host.classList.toggle('error', error);
    host.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => host.classList.remove('visible'), 2700);
  }
  function indexProject() {
    fileIndex = new Map(state.project.files.map(file => [file.path,file]));
    eligible = state.project.files.filter(file => !file.excluded && file.kind !== 'directory');
    $('project-name').textContent = $('hero-project').textContent = state.project.name;
    $('root-name').title = state.project.name;
    $('demo-tag').hidden = state.project !== window.RepoDemo;
    const excluded = state.project.files.filter(file => file.excluded).length;
    $('workspace-files').textContent = fmt(eligible.length) + ' 个可用文件' + (excluded ? ' · ' + fmt(excluded) + ' 个排除项' : '');
  }
  function selectPaths(paths, checked) {
    for (const path of paths) checked ? state.selected.add(path) : state.selected.delete(path);
    renderTree();
    refreshOutput();
  }
  function toggleFolder(path) {
    if (!state.collapsed.delete(path)) state.collapsed.add(path);
    renderTree();
  }
  function openFile(path) {
    state.active = path;
    state.view = 'source';
    renderTree();
    renderPreview();
  }
  function traceFile(path) {
    const related = window.RepoTrace.related(state.project, path);
    const added = related.filter(dependency => !state.selected.has(dependency));
    selectPaths([path, ...added], true);
    const latex = /\.tex$/i.test(path);
    const noun = latex ? '关联章节或文献' : '关联依赖文件';
    let message = '已自动勾选 ' + fmt(added.length) + ' 个' + noun;
    if (!added.length) message += related.length ? '（已全部选中）' : '（未找到本地引用）';
    notify(message);
  }
  function renderTree() {
    const root = $('root-check');
    root.checked = !!eligible.length && state.selected.size === eligible.length;
    root.indeterminate = state.selected.size > 0 && state.selected.size < eligible.length;
    root.disabled = !eligible.length;
    const open = !state.collapsed.has('');
    iconButton('root-toggle', open ? 'chevron-down' : 'chevron-right', open ? '折叠项目目录' : '展开项目目录');
    $('root-toggle').setAttribute('aria-expanded', String(open));
    $('root-name').setAttribute('aria-expanded', String(open));
    io.renderTree($('tree'), state.project, {
      selected: state.selected, active: state.active, query: state.query, showExcluded: state.showExcluded,
      collapsed: state.collapsed, onSelect: selectPaths, onOpen: openFile, onToggle: toggleFolder, onTrace: traceFile
    });
  }

  const fileGlyphs = {
    TypeScript:'TS', JavaScript:'JS', Python:'Py', Markdown:'M↓', JSON:'{}', CSS:'#',
    HTML:'<>', XML:'<>', Rust:'Rs', Go:'Go', Shell:'$_', YAML:'Y', TOML:'T', Text:'≡', LaTeX:'Tₑ', CSV:'▦'
  };
  function pathBar(parts) {
    const fragment = document.createDocumentFragment();
    parts.forEach((part, i) => {
      if (i) {
        const arrow = document.createElement('i');
        arrow.innerHTML = icon('chevron-right', 11);
        fragment.append(arrow);
      }
      const span = document.createElement('span');
      span.textContent = part;
      fragment.append(span);
    });
    $('breadcrumb').replaceChildren(fragment);
  }
  function rowHTML(line, index) {
    return '<div class="code-line"><span class="line-no" aria-hidden="true">' + (index + 1) +
      '</span><code>' + line + '</code></div>';
  }
  function renderVirtual() {
    scrollFrame = 0;
    if (!virtualPreview) return;
    const {raw, highlighted, path} = virtualPreview;
    const view = $('code-view');
    const lines = $('code-lines');
    const rowHeight = parseFloat(getComputedStyle(lines).getPropertyValue('--row-height')) || 23;
    const start = Math.max(0, Math.min(raw.length - 1, Math.floor(view.scrollTop / rowHeight) - 20));
    const end = Math.min(raw.length, start + Math.ceil(view.clientHeight / rowHeight) + 45);
    if (virtualPreview.start === start && virtualPreview.end === end) return;
    virtualPreview.start = start;
    virtualPreview.end = end;
    const chunk = raw.slice(start, end);
    const markup = highlighted ? highlighted.slice(start,end) :
      chunk.some(line => line.length > 18000) ? chunk.map(escapeText) : core.highlight(chunk.join('\n'), path);
    lines.style.paddingTop = (start * rowHeight) + 'px';
    lines.style.paddingBottom = ((raw.length - end) * rowHeight) + 'px';
    lines.innerHTML = markup.map((line,i) => rowHTML(line, start + i)).join('');
  }
  function showLines(text, path) {
    const view = $('code-view'), lines = $('code-lines');
    virtualPreview = null;
    lines.removeAttribute('style');
    lines.classList.remove('virtual');
    view.scrollTop = view.scrollLeft = 0;
    const raw = text.split(/\r\n|\r|\n/);
    // A terminal newline ends the preceding line, rather than creating another one.
    if (raw.length > 1 && raw[raw.length - 1] === '') raw.pop();
    if (raw.length > 600 || text.length > 300000) {
      lines.classList.add('virtual');
      virtualPreview = {raw, path, highlighted: text.length < 300000 ? core.highlight(text,path) : null};
      renderVirtual();
    } else {
      lines.innerHTML = core.highlight(text, path).slice(0,raw.length).map(rowHTML).join('');
    }
    $('line-count').textContent = fmt(raw.length) + ' 行';
  }
  function renderPreview() {
    const file = fileIndex.get(state.active);
    const inSource = state.view === 'source';
    const sourceLang = file ? core.language(file.path) : 'Text';
    const path = inSource ? file?.path : (state.format === 'xml' ? 'prompt.xml' : 'prompt.md');
    const text = inSource ? file?.text : state.result?.text;
    $('tab-name').textContent = file ? file.path.split('/').pop() : '源码';
    $('tab-icon').textContent = fileGlyphs[sourceLang] || '≡';
    $('tab-icon').dataset.language = sourceLang;
    for (const [id, on] of [['source-tab',inSource],['prompt-tab',!inSource]]) {
      $(id).classList.toggle('active',on);
      $(id).setAttribute('aria-pressed',String(on));
    }
    if (lastPreview && lastPreview.file === file && lastPreview.path === path && lastPreview.text === text && lastPreview.view === state.view) return;
    lastPreview = {file,path,text,view:state.view};
    pathBar([state.project.name,...(path ? path.split('/') : [])]);
    if (inSource && (!file || file.excluded)) {
      virtualPreview = null;
      $('code-lines').removeAttribute('style');
      $('code-lines').classList.remove('virtual');
      const box = document.createElement('div');
      box.className = 'preview-empty';
      box.textContent = file ? '已排除 · ' + file.reason : '选择一个文件以预览源码';
      $('code-lines').replaceChildren(box);
      $('line-count').textContent = '—';
      $('code-size').textContent = '';
      $('language').textContent = file ? '排除项' : '未选择文件';
      return;
    }
    showLines(text || '', path);
    $('language').textContent = core.language(path);
    // Byte size refers to the source on disk or the generated UTF-8 output.
    const bytes = inSource ? file.size : new Blob([text]).size;
    $('code-size').textContent = bytes < 1024 ? fmt(bytes) + ' B' : (bytes / 1024).toLocaleString('zh-CN',{maximumFractionDigits:1}) + ' KB';
  }
  function budget() {
    const result = state.result;
    const limit = Number($('capacity').value);
    const used = result.tokens / limit;
    const percent = (used * 100).toLocaleString('zh-CN', {maximumFractionDigits:1}) + '%';
    $('token-num').textContent = fmt(result.tokens);
    $('percentage').textContent = percent;
    $('selection-count').textContent = '已选 ' + fmt(result.count) + ' 个文件';
    $('char-count').textContent = fmt(result.sourceChars) + ' 字符';
    $('char-count').title = '所选文件经过当前输出处理后的字符数。完整 Prompt 共 ' + fmt(result.chars) + ' 字符。';
    $('selection-count').title = '所选源码约 ' + fmt(result.sourceTokens) + ' tokens';
    $('token-num').title = '完整 Prompt 估算，含所选代码、目录树和指令。不同模型的实际分词结果可能有差异。';
    $('over-budget').hidden = used <= 1;
    const meter = $('meter');
    const bars = 40;
    if (!meter.children.length) meter.innerHTML = '<span></span>'.repeat(bars);
    const lit = Math.ceil(Math.min(1, used) * bars);
    [...meter.children].forEach((bar,i) => bar.classList.toggle('used', i < lit));
    meter.setAttribute('aria-valuemax', limit);
    meter.setAttribute('aria-valuemin','0');
    meter.setAttribute('aria-valuenow', Math.min(limit,result.tokens));
    meter.setAttribute('aria-valuetext', fmt(result.tokens) + ' tokens，占用 ' + percent);
    $('compress-info').textContent = state.compress && result.savedTokens > 0 ? '省 ' + core.compact(result.savedTokens) : '';
    $('sample-info').textContent = state.sample && result.sampledFiles ? fmt(result.sampledFiles) + ' 个文件' : '';
    $('sanitize-info').textContent = state.sanitize && result.redactions ? fmt(result.redactions) + ' 处' : '';
  }
  function refreshOutput() {
    clearTimeout(updateTimer);
    updateTimer = null;
    state.result = core.build({name:state.project.name,files:state.project.files,selected:state.selected,
      instructions:$('instructions').value,format:state.format,compress:state.compress,
      sample:state.sample,sanitize:state.sanitize});
    budget();
    const empty = !state.result.count;
    $('copy').disabled = $('export').disabled = empty;
    $('copy').title = empty ? '请先选择要打包的文件' : '复制完整 Prompt';
    if (state.view === 'prompt') renderPreview();
  }
  function chooseFormat(format) {
    state.format = format;
    for (const [id,value] of [['format-md','markdown'],['format-xml','xml']]) {
      $(id).classList.toggle('chosen', value === format);
      $(id).setAttribute('aria-pressed', String(value === format));
    }
    $('export-label').textContent = '导出 .' + (format === 'xml' ? 'xml' : 'md');
    refreshOutput();
  }
  function copyFallback(text) {
    const focused = document.activeElement;
    const input = document.createElement('textarea');
    input.value = text;
    input.setAttribute('readonly','');
    input.style.cssText = 'position:fixed;left:0;top:0;opacity:0;pointer-events:none;';
    document.body.append(input);
    input.select();
    let ok;
    try { ok = document.execCommand('copy'); }
    finally { input.remove(); focused?.focus({preventScroll:true}); }
    if (!ok) throw new Error('clipboard unavailable');
  }
  async function copy() {
    if (updateTimer) refreshOutput();
    if (!state.result.count) { notify('请先选择要打包的文件',true); return; }
    const text = state.result.text;
    try {
      if (navigator.clipboard?.writeText) {
        try { await navigator.clipboard.writeText(text); } catch { copyFallback(text); }
      } else copyFallback(text);
      notify('Prompt 已复制到剪贴板');
      const original = $('copy').querySelector('i');
      original.innerHTML = icon('check');
      clearTimeout(copiedTimer);
      copiedTimer = setTimeout(() => { original.innerHTML = icon('copy'); },1600);
    } catch { notify('浏览器未允许复制，可使用下方导出按钮', true); }
  }
  function download() {
    if (updateTimer) refreshOutput();
    if (!state.result.count) return;
    const xml = state.format === 'xml';
    const blob = new Blob([state.result.text],{type:xml ? 'application/xml;charset=utf-8' : 'text/markdown;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = state.result.outputName.replace(/[<>:"/\\|?*\u0000-\u001F]/g,'_') + '-context.' + (xml ? 'xml' : 'md');
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    notify('已生成 ' + a.download);
  }
  async function importProject(reader) {
    currentImport?.abort();
    const job = new AbortController();
    currentImport = job;
    $('status').textContent = '正在打开项目…';
    try {
      const project = await reader({signal:job.signal,onProgress:count => {
        if (currentImport === job) $('status').textContent = '已读取 ' + fmt(count) + ' 项…';
      }});
      if (!project || currentImport !== job) return;
      state.project = project;
      indexProject();
      state.selected = new Set(eligible.map(f => f.path));
      const first = eligible.find(f => /(?:^|\/)(?:readme\.md|index\.[jt]s|main\.py)$/i.test(f.path)) || eligible[0];
      state.active = first?.path || '';
      state.collapsed = new Set();
      if (eligible.length > 100) {
        for (const file of eligible) {
          const parts = file.path.split('/');
          if (parts.length > 1 && !state.active.startsWith(parts[0] + '/')) state.collapsed.add(parts[0]);
        }
      }
      $('search').value = state.query = '';
      state.view = 'source';
      lastPreview = null;
      renderTree();
      refreshOutput();
      renderPreview();
      notify('已打开 ' + project.name + ' · ' + fmt(eligible.length) + ' 个可用文件');
    } catch (error) {
      if (currentImport === job && error.name !== 'AbortError') notify('无法读取项目，请重新选择文件夹或将其拖入页面',true);
    } finally {
      if (currentImport === job) { currentImport = null; $('status').textContent = '工作区就绪'; }
    }
  }
  function toggleFocus(force) {
    const host = $('workspace');
    const on = typeof force === 'boolean' ? force : !host.classList.contains('focus-mode');
    host.classList.toggle('focus-mode',on);
    iconButton('expand',on ? 'shrink' : 'expand',on ? '退出展开预览 (Esc)' : '展开预览');
    $('expand').setAttribute('aria-pressed',String(on));
    if (virtualPreview) renderVirtual();
  }
  function bindResizers() {
    const host = $('workspace');
    const splitters = [...document.querySelectorAll('.splitter')];
    let ratios = {};
    try { ratios = JSON.parse(readPreference('widths') || '{}') || {}; } catch {}
    const resize = (side, pixels, save = false) => {
      if (window.innerWidth <= 900) return;
      const width = host.clientWidth;
      const other = host.querySelector(side === 'left' ? '.composer' : '.explorer').offsetWidth;
      const minimum = side === 'left' ? 184 : 230;
      const max = Math.max(minimum,width - other - 270);
      const value = Math.min(Math.max(pixels,minimum),max);
      ratios[side] = value / width;
      host.style.setProperty('--' + side,(ratios[side] * 100) + '%');
      const separator = splitters.find(el => el.dataset.split === side);
      separator.setAttribute('aria-valuemin',minimum);
      separator.setAttribute('aria-valuemax',max);
      separator.setAttribute('aria-valuenow',Math.round(value));
      if (save) writePreference('widths',JSON.stringify(ratios));
    };
    function fit() {
      if (host.classList.contains('focus-mode') || innerWidth <= 900) return;
      for (const el of splitters) {
        const side = el.dataset.split;
        const panel = host.querySelector(side === 'left' ? '.explorer' : '.composer');
        const value = ratios[side];
        resize(side, Number.isFinite(value) && value > 0 ? value * host.clientWidth : panel.offsetWidth);
      }
    }
    fit();
    window.addEventListener('resize',fit);
    splitters.forEach(el => {
      const side = el.dataset.split;
      const direction = side === 'left' ? 1 : -1;
      let move = null;
      el.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        event.preventDefault();
        move = {id:event.pointerId,start:event.clientX,width:host.querySelector(side === 'left' ? '.explorer' : '.composer').offsetWidth};
        document.body.classList.add('resizing');
        el.setPointerCapture(event.pointerId);
      });
      el.addEventListener('pointermove', event => {
        if (move && event.pointerId === move.id) resize(side,move.width + direction * (event.clientX - move.start));
      });
      const finish = () => { if (!move) return; move = null; document.body.classList.remove('resizing'); writePreference('widths',JSON.stringify(ratios)); };
      el.addEventListener('lostpointercapture',finish);
      el.addEventListener('pointerup',finish);
      el.addEventListener('keydown', e => {
        if (!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
        e.preventDefault();
        const current = host.querySelector(side === 'left' ? '.explorer' : '.composer').offsetWidth;
        resize(side,e.key === 'Home' ? 0 : e.key === 'End' ? host.clientWidth : current + direction * (e.key === 'ArrowRight' ? 16 : -16),true);
      });
    });
  }

  document.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });
  setTheme(readPreference('theme') === 'light' ? 'light' : 'dark');
  $('instructions').value = presets.debug;
  $('shortcut-hint').textContent = mac ? '⌘ ↵' : 'Ctrl ↵';
  $('copy-keys').textContent = mac ? '⌘ + Enter' : 'Ctrl + Enter';
  $('theme').onclick = () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    writePreference('theme',next);
  };
  $('keys').onclick = () => $('shortcuts').showModal();
  $('close-keys').onclick = () => $('shortcuts').close();
  $('shortcuts').addEventListener('click',e => { if(e.target === $('shortcuts')) {
    const r = $('shortcuts').getBoundingClientRect();
    if(e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) $('shortcuts').close();
  }});
  $('import').onclick = $('drop-prompt').onclick = () => importProject(options => io.pick(options));
  $('root-check').onchange = e => selectPaths(eligible.map(f => f.path),e.target.checked);
  $('root-name').onclick = $('root-toggle').onclick = () => toggleFolder('');
  $('exclusions').onclick = () => {
    state.showExcluded = !state.showExcluded;
    $('exclusions').setAttribute('aria-pressed',String(state.showExcluded));
    iconButton('exclusions',state.showExcluded ? 'eye' : 'eye-off',state.showExcluded ? '隐藏排除项' : '显示排除项');
    renderTree();
  };
  $('search').oninput = e => { state.query = e.target.value; if (state.query) state.collapsed.delete(''); renderTree(); };
  $('source-tab').onclick = () => { state.view = 'source'; renderPreview(); };
  $('prompt-tab').onclick = () => { state.view = 'prompt'; if (updateTimer) refreshOutput(); else renderPreview(); };
  $('expand').onclick = () => toggleFocus();
  $('code-view').onscroll = () => { if (virtualPreview && !scrollFrame) scrollFrame = requestAnimationFrame(renderVirtual); };
  $('preset').onchange = e => { $('instructions').value = presets[e.target.value]; refreshOutput(); if (e.target.value === 'custom') $('instructions').focus(); };
  $('instructions').oninput = () => { clearTimeout(updateTimer); updateTimer = setTimeout(refreshOutput,70); };
  $('format-md').onclick = () => chooseFormat('markdown');
  $('format-xml').onclick = () => chooseFormat('xml');
  for (const key of ['compress', 'sample', 'sanitize']) {
    $(key).onclick = () => {
      state[key] = !state[key];
      $(key).setAttribute('aria-checked', String(state[key]));
      refreshOutput();
    };
  }
  $('capacity').onchange = budget;
  $('copy').onclick = copy;
  $('export').onclick = download;
  document.addEventListener('keydown', e => {
    if (e.isComposing || $('shortcuts').open) return;
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); copy(); return; }
    if (e.key === 'Escape' && $('workspace').classList.contains('focus-mode')) { toggleFocus(false); $('expand').focus(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input,textarea,select,[contenteditable=true]')) return;
    if (e.key === '/') { e.preventDefault(); if ($('workspace').classList.contains('focus-mode')) toggleFocus(false); $('search').focus(); }
    if (e.key === '?') { e.preventDefault(); $('shortcuts').showModal(); }
  });
  let dragDepth = 0;
  const isFileDrag = e => Array.from(e.dataTransfer?.types || []).includes('Files');
  window.addEventListener('dragenter',e => { if (!isFileDrag(e)) return; e.preventDefault(); dragDepth++; $('drop-overlay').hidden = false; });
  window.addEventListener('dragover',e => { if (isFileDrag(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  window.addEventListener('dragleave',e => { if (isFileDrag(e) && --dragDepth <= 0) { dragDepth = 0; $('drop-overlay').hidden = true; } });
  window.addEventListener('drop', e => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    dragDepth = 0;
    $('drop-overlay').hidden = true;
    importProject(options => io.drop(e.dataTransfer, options));
  });
  window.addEventListener('dragend', () => { dragDepth = 0; $('drop-overlay').hidden = true; });
  indexProject();
  renderTree();
  refreshOutput();
  renderPreview();
  bindResizers();
  new ResizeObserver(() => window.RPdrawHero?.()).observe($('hero-art'));
  new ResizeObserver(() => { if (virtualPreview) renderVirtual(); }).observe($('code-view'));
})();
