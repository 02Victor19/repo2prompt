/* Shared by the local file explorer, source preview and prompt composer. */
(function () {
  'use strict';

  const formats = {
    'TypeScript': ['typescript', 'ts tsx mts cts'],
    'JavaScript': ['javascript', 'js jsx mjs cjs'],
    'Python': ['python', 'py pyi pyw'],
    'Markdown': ['markdown', 'md markdown mdx'],
    'JSON': ['json', 'json geojson ipynb'],
    'JSONC': ['jsonc', 'jsonc'],
    'YAML': ['yaml', 'yml yaml'],
    'TOML': ['toml', 'toml'],
    'HTML': ['html', 'html htm xhtml'],
    'CSS': ['css', 'css'],
    'SCSS': ['scss', 'scss sass less'],
    'XML': ['xml', 'xml svg xsl plist'],
    'Shell': ['bash', 'sh bash zsh ksh fish'],
    'PowerShell': ['powershell', 'ps1 psm1 psd1'],
    'C': ['c', 'c h'],
    'C++': ['cpp', 'cc cpp cxx hpp hxx hh'],
    'C#': ['csharp', 'cs'],
    'Java': ['java', 'java'],
    'Kotlin': ['kotlin', 'kt kts'],
    'Go': ['go', 'go'],
    'Rust': ['rust', 'rs'],
    'Ruby': ['ruby', 'rb'],
    'PHP': ['php', 'php'],
    'Swift': ['swift', 'swift'],
    'SQL': ['sql', 'sql'],
    'Vue': ['vue', 'vue'],
    'Svelte': ['svelte', 'svelte'],
    'Dart': ['dart', 'dart'],
    'R': ['r', 'r'],
    'Lua': ['lua', 'lua'],
    'LaTeX': ['latex', 'tex sty cls'],
    'CMake': ['cmake', 'cmake'],
    'INI': ['ini', 'ini cfg conf properties'],
    'CSV': ['csv', 'csv tsv'],
    'Text': ['text', 'txt text rst'],
    'Dockerfile': ['dockerfile', 'dockerfile'],
    'Makefile': ['makefile', 'mk']
  };
  const byExtension = new Map();
  for (const [name, [, extensions]] of Object.entries(formats)) {
    for (const ext of extensions.split(' ')) byExtension.set(ext, name);
  }
  function language(path) {
    const base = String(path).split('/').pop().toLowerCase();
    if (base === 'dockerfile' || base.startsWith('dockerfile.')) return 'Dockerfile';
    if (base === 'makefile' || base === 'gnumakefile') return 'Makefile';
    if (base === 'cmakelists.txt') return 'CMake';
    if (base === '.bashrc' || base === '.zshrc') return 'Shell';
    if (base === '.editorconfig') return 'INI';
    return byExtension.get(base.split('.').pop()) || 'Text';
  }

  // A local, model-independent character heuristic. Code punctuation and CJK
  // contribute more than Latin letters; supplementary characters count once.
  function measure(text) {
    // Integer units (20 per token) can be summed exactly across cached parts.
    let units = 0;
    let chars = 0;
    for (let i = 0; i < text.length; i++) {
      const code = text.codePointAt(i);
      if (code > 0xffff) i++;
      chars++;
      if (code <= 32) units += 4;
      else if (code < 127) {
        const word = (code >= 48 && code <= 57) || (code >= 65 && code <= 90) ||
          code === 95 || (code >= 97 && code <= 122);
        units += word ? 5 : 10;
      }
      else if ((code >= 0x2e80 && code <= 0x9fff) ||
               (code >= 0xac00 && code <= 0xd7ff) ||
               (code >= 0xf900 && code <= 0xfaff) ||
               (code >= 0x20000 && code <= 0x323af)) units += 23;
      else units += code > 0xffff ? 40 : 12;
    }
    return {chars, units, tokens: Math.ceil(units / 20)};
  }
  function estimate(text) {
    return measure(String(text ?? '')).tokens;
  }
  function compact(value) {
    if (value < 1000) return String(Math.round(value));
    const divisor = value >= 1000000 ? 1000000 : 1000;
    return String(Math.round(value / divisor * 10) / 10) + (divisor === 1000 ? 'k' : 'm');
  }

  const htmlEscapes = {'&': '&amp;', '<': '&lt;', '>': '&gt;'};
  const escapeHTML = value => value.replace(/[&<>]/g, ch => htmlEscapes[ch]);
  const keywords = new Set((
    'as async await break case catch class const continue debugger default def del ' +
    'do elif else enum except export extends finally for from function global if ' +
    'implements import in instanceof interface lambda let match new nonlocal of ' +
    'pass private protected public raise readonly return satisfies static super ' +
    'switch this throw try type typeof var while with yield and or not is assert ' +
    'using namespace struct include template typedef consteval final package fun ' +
    'fn impl pub mut mod use crate self trait where defer go chan select range ' +
    'package override abstract virtual sealed get set require alias module end ' +
    'begin elsif unless until do next then local elseif let val sql select insert ' +
    'update delete from into join where on group by order having limit union as ' +
    'create table values distinct nullif coalesce inner left right outer nulls'
  ).split(/\s+/));
  const types = new Set((
    'string number boolean void null undefined unknown never any object true false ' +
    'True False None int float bool str list dict set tuple bytes long char double ' +
    'unsigned signed auto byte bool error nil i32 i64 u32 u64 usize f32 f64 String ' +
    'Array Object Promise Set Map Date RegExp Type Record Optional List Dict Tuple'
  ).split(/\s+/));

  const scanners = new Map();
  const blockComments = String.raw`\/\*[\s\S]*?(?:\*\/|$)`;
  const slashComments = String.raw`\/\/[^\r\n]*`;
  const quotes = String.raw`"(?:\\[\s\S]|[^"\\\r\n])*(?:"|(?=\r|\n|$))|'(?:\\[\s\S]|[^'\\\r\n])*(?:'|(?=\r|\n|$))`;
  const pythonTriple = String.raw`"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)`;
  const backtickString = '\x60(?:\\\\[\\s\\S]|[^\x60\\\\])*(?:\x60|$)';
  const withHash = new Set(['Python', 'Shell', 'Ruby', 'YAML', 'TOML', 'PowerShell', 'R', 'Makefile', 'Dockerfile', 'CMake', 'INI']);
  function getScanner(lang) {
    if (scanners.has(lang)) return scanners.get(lang);
    const markup = ['HTML', 'XML', 'Vue', 'Svelte'].includes(lang);
    let comment = withHash.has(lang) ? '#[^\\r\\n]*' : blockComments + '|' + slashComments;
    if (markup) comment = '<!--[\\s\\S]*?(?:-->|$)';
    else if (lang === 'SQL' || lang === 'Lua') comment = '--[^\\r\\n]*|' + blockComments;
    else if (lang === 'LaTeX') comment = '%[^\\r\\n]*';
    else if (lang === 'CSS') comment = blockComments;
    else if (lang === 'JSON') comment = '(?!)';
    let strings = quotes;
    if (lang === 'Python') strings = pythonTriple + '|' + quotes;
    if (['TypeScript', 'JavaScript', 'Go', 'Shell'].includes(lang)) strings = backtickString + '|' + strings;
    const rules = [
      '(?<comment>' + comment + ')',
      '(?<string>' + strings + ')',
      String.raw`(?<number>\b(?:0[xX][\da-fA-F_]+|0[bB][01_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?))`,
      String.raw`(?<word>[A-Za-z_$][\w$]*)`,
      String.raw`(?<op>[-+=*%<>!&|^~?]+)`,
      String.raw`(?<punct>[{}()\[\],.;:])`
    ];
    const scanner = new RegExp(rules.join('|'), 'g');
    scanners.set(lang, scanner);
    return scanner;
  }
  function highlight(source, path) {
    const lang = language(path);
    const text = source.replace(/\r\n?/g, '\n');
    if (lang === 'Text' || lang === 'CSV') return text.split('\n').map(escapeHTML);
    if (lang === 'Markdown') {
      return text.split('\n').map(line => {
        const escaped = escapeHTML(line);
        if (/^ {0,3}#{1,6}\s/.test(line)) return '<span class="tok-keyword">' + escaped + '</span>';
        return escaped.replace(/(`+[^`]*?`+)/g, '<span class="tok-string">$1</span>');
      });
    }
    const scanner = getScanner(lang);
    scanner.lastIndex = 0;
    const lines = [''];
    function append(segment, cls) {
      const chunks = segment.split('\n');
      for (let i = 0; i < chunks.length; i++) {
        if (i) lines.push('');
        const value = escapeHTML(chunks[i]);
        if (value) lines[lines.length - 1] += cls ? '<span class="tok-' + cls + '">' + value + '</span>' : value;
      }
    }
    let last = 0;
    let match;
    while ((match = scanner.exec(text))) {
      if (match.index > last) append(text.slice(last, match.index));
      const g = match.groups;
      let cls;
      if (g.word !== undefined) {
        const word = lang === 'SQL' ? g.word.toLowerCase() : g.word;
        if (keywords.has(word)) cls = 'keyword';
        else if (types.has(word) || /^[A-Z][a-zA-Z0-9]*$/.test(word)) cls = 'type';
        else if (/^[ \t]*\(/.test(text.slice(scanner.lastIndex, scanner.lastIndex + 40))) cls = 'fn';
      } else if (g.string !== undefined) {
        cls = lang.startsWith('JSON') && /^\s*:/.test(text.slice(scanner.lastIndex, scanner.lastIndex + 40)) ? 'type' : 'string';
      } else if (g.comment !== undefined) cls = 'comment';
      else if (g.number !== undefined) cls = 'number';
      else cls = g.op !== undefined ? 'op' : 'punct';
      append(match[0], cls);
      last = scanner.lastIndex;
    }
    append(text.slice(last));
    return lines;
  }

  // Compact only grammars where stand-alone comments and repeated blank lines
  // can be recognized. Preserve source bytes for exports with compression off.
  function compressSource(text, path) {
    const lang = language(path);
    if (!['TypeScript', 'JavaScript', 'Python', 'JSON', 'JSONC', 'CSS', 'Text'].includes(lang)) return text;
    if (/\.(tsx|jsx|rst)$/i.test(path) || /\\\r?\n/.test(text)) return text;
    const script = lang === 'TypeScript' || lang === 'JavaScript';
    if (lang === 'JavaScript' && /<\/[A-Za-z]|<[A-Za-z][^>\n]*\/>|<>/.test(text)) return text;
    const protectedRows = new Set();
    if (lang !== 'Text') {
      // Treat all text between the outermost backticks/triple delimiters as
      // protected, including nested interpolation and escaped terminators.
      const delimiters = script ? ['`'] : lang === 'Python' ? ['"""', "'''"] : [];
      for (const delimiter of delimiters) {
        const start = text.indexOf(delimiter);
        if (start === -1) continue;
        const last = text.lastIndexOf(delimiter);
        const end = last === start ? text.length : last;
        const startLine = text.slice(0, start).split(/\r\n?|\n/).length - 1;
        const lastLine = startLine + text.slice(start, end).split(/\r\n?|\n/).length - 1;
        for (let i = startLine; i <= lastLine; i++) protectedRows.add(i);
      }
      if (text.includes('/*') && lang !== 'Python' && lang !== 'JSON') {
        // Identify each comment as a token so delimiters in strings and
        // ordinary source between separate JSDoc blocks remain distinguishable.
        const scanner = getScanner(lang);
        scanner.lastIndex = 0;
        let endOffset = 0, endLine = 0, match;
        while ((match = scanner.exec(text))) {
          if (!match.groups.comment || !match[0].startsWith('/*')) continue;
          const startLine = endLine + text.slice(endOffset, match.index).split(/\r\n?|\n/).length - 1;
          endLine = startLine + match[0].split(/\r\n?|\n/).length - 1;
          endOffset = scanner.lastIndex;
          for (let i = startLine; i <= endLine; i++) protectedRows.add(i);
        }
      }
    }
    const lines = text.match(/[^\r\n]*(?:\r\n|\r|\n)|[^\r\n]+$/g) || [];
    let blank = false;
    const result = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (protectedRows.has(i)) { result.push(line); blank = false; continue; }
      const body = line.trim();
      // Preserve shebangs, compiler/linter pragmas, SPDX and encoding headers.
      const comment = (script || lang === 'JSONC') ? /^\/\/\s+/.test(body) :
        lang === 'Python' && /^#\s+/.test(body);
      if (comment && !/[@!#]|\b(?:coding|encoding)\s*[:=]|\b(?:type|fmt)\s*:|\b(?:pragma|region|endregion|noqa|pylint|eslint|prettier|isort|ruff|mypy|pyright|coverage|istanbul|c8|SPDX|copyright|license)\b/i.test(body.replace(/^(?:\/\/|#)\s*/, ''))) continue;
      if (body || !blank) result.push(line);
      blank = !body;
    }
    return result.join('');
  }

  function sampleTable(text, delimiter) {
    let count = 0, columns = 1, widest = 1, start = 0, fieldStart = 0, quoted = false;
    const head = [], tail = [];
    let eol = '\n';
    const record = end => {
      const row = text.slice(start, end);
      if (count < 16) head.push(row); // Header, then fifteen data records.
      else tail[(count - 16) % 15] = row;
      count++;
      widest = Math.max(widest, columns);
      columns = 1;
    };
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      if (char === '"') {
        if (quoted && text[i + 1] === '"') i++;
        else if (quoted || i === fieldStart || (i === 1 && text[0] === '\uFEFF')) quoted = !quoted;
      } else if (!quoted && char === delimiter) {
        columns++;
        fieldStart = i + 1;
      } else if (!quoted && (char === '\r' || char === '\n')) {
        const crlf = char === '\r' && text[i + 1] === '\n';
        if (!count) eol = crlf ? '\r\n' : char;
        record(i);
        if (crlf) i++;
        start = fieldStart = i + 1;
      }
    }
    if (start < text.length) record(text.length);
    if (count <= 50) return text;
    const pivot = (count - 16) % 15;
    const summary = '[表格采样 · 共 ' + count + ' 行（含表头），' + widest + ' 列]';
    const skipped = '[… 省略 ' + (count - 31) + ' 行数据 …]';
    return [summary, ...head, skipped, ...tail.slice(pivot), ...tail.slice(0, pivot)].join(eol) +
      (start === text.length ? eol : '');
  }

  function visitLines(text, visit) {
    const breaks = /\r\n|\r|\n/g;
    let start = 0, count = 0, match;
    while ((match = breaks.exec(text))) {
      visit(count++, start, match.index, breaks.lastIndex);
      start = breaks.lastIndex;
    }
    if (start < text.length) visit(count++, start, text.length, text.length);
    return count;
  }
  function sampleLog(text) {
    const ranges = [[0, 19]];
    function include(start, end) {
      // The tail may reach back across several diagnostic windows.
      while (ranges.length && start <= ranges[ranges.length - 1][1] + 1) {
        const last = ranges.pop();
        start = Math.min(start, last[0]);
        end = Math.max(end, last[1]);
      }
      ranges.push([start, end]);
    }
    const count = visitLines(text, (line, start, end) => {
      if (/error|exception|traceback|warning/i.test(text.slice(start, end))) include(Math.max(0, line - 3), line + 3);
    });
    if (count <= 100) return text;
    include(count - 20, count - 1);
    if (ranges.length === 1) return text;
    const eol = text.match(/\r\n|\r|\n/)[0];
    const parts = ['[日志采样 · 共 ' + count + ' 行，保留首尾各 20 行及异常前后各 3 行]', eol];
    let range = 0, blockStart = 0;
    visitLines(text, (line, start, end, after) => {
      const current = ranges[range];
      if (line === current[0]) blockStart = start;
      if (line === Math.min(current[1], count - 1)) {
        parts.push(text.slice(blockStart, after));
        range++;
        if (range < ranges.length) parts.push('[… 省略 ' + (ranges[range][0] - line - 1) + ' 行日志 …]', eol);
      }
    });
    return parts.join('');
  }
  function sampleFile(text, path) {
    if (/\.(csv|tsv)$/i.test(path)) return sampleTable(text, /\.tsv$/i.test(path) ? '\t' : ',');
    if (/\.(log|txt)$/i.test(path)) return sampleLog(text);
    return text;
  }

  const marker = '<REDACTED>';
  // Preserve the key and its quotes, replacing only the assigned value. This
  // covers dotenv, shell, JSON and common source-level credential settings.
  const credentialName = String.raw`\b[A-Z0-9_-]*(?:API[_-]?KEY|ACCESS[_-]?KEY(?:[_-]?ID)?|PRIVATE[_-]?KEY|SECRET(?:[_-]?KEY)?|TOKEN|PASSWORD|PASSWD|CREDENTIALS?|[_-](?:KEY|PASS))`;
  const quotedValue = String.raw`"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\x60(?:\\[\s\S]|[^\x60\\])*\x60`;
  const envLine = new RegExp('^([\\t ]*(?:(?:export|set)[\\t ]+)?' + credentialName +
    '[\\t ]*=[\\t ]*)(?!["\\x27\\x60\\s])([^\\r\\n;]+)', 'gim');
  const assignment = new RegExp('(' + credentialName + '["\\x27]?[\\t ]*[:=][\\t ]*)(' +
    quotedValue + '|Bearer[\\t ]+[A-Za-z0-9._~+/=-]+|[^\\s,;"\\x27\\x60)}\\]]+)', 'gi');
  const homeRoot = String.raw`(?:[a-z]:[\\/]+users[\\/]+|\/(?:users|home)\/)`;
  const quotedHome = new RegExp('(["\\x27\\x60])' + homeRoot + '((?:(?!\\1)[^\\r\\n])+)\\1', 'gi');
  const username = String.raw`[^\s\\/<>:"'\x60,;()\[\]{}|=]+`;
  const bareHome = new RegExp(homeRoot + '(?:' + username + '(?: +' + username + ')*(?=[\\\\/])|' +
    username + ')(?:[\\\\/]+[^\\s<>"\\x27\\x60,;()\\[\\]{}|]*)?', 'gi');
  function redact(text) {
    let count = 0;
    const hide = () => { count++; return marker; };
    // Full-line assignments can contain unquoted spaces. Keep spacing before
    // trailing comments so they cannot become part of the redacted value.
    let value = text.replace(envLine, (match, prefix, rest) => {
      const comment = rest.search(/[ \t]+#/);
      const raw = comment < 0 ? rest : rest.slice(0, comment);
      if (raw.trim() === marker) return match;
      return prefix + hide() + raw.slice(raw.trimEnd().length) + rest.slice(raw.length);
    });
    value = value.replace(assignment, (match, prefix, raw) => {
      const quoted = /^["'\x60]/.test(raw);
      if ((quoted ? raw.slice(1, -1) : raw) === marker) return match;
      return prefix + (quoted ? raw[0] + hide() + raw[0] : hide());
    });
    value = value.replace(/\bBearer[ \t]+[A-Za-z0-9._~+/=-]+/gi, hide)
      .replace(/\b(?:sk-[A-Za-z0-9_-]+|gh[pousr]_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+)/g, hide)
      .replace(quotedHome, (_match, quote) => quote + hide() + quote)
      .replace(bareHome, hide)
      .replace(/(^|[^A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,63}\b/g,
        (_match, prefix) => prefix + hide());
    return {text:value, count};
  }

  const compareName = new Intl.Collator('en', {numeric: true}).compare;
  function directoryTree(project, files) {
    const folder = () => ({dirs:new Map(), files:[]});
    const root = folder();
    for (const file of files) {
      const parts = file.path.split('/');
      const filename = parts.pop();
      let parent = root;
      for (const name of parts) {
        if (!parent.dirs.has(name)) parent.dirs.set(name, folder());
        parent = parent.dirs.get(name);
      }
      // Different original names may redact to the same label.
      parent.files.push(filename);
    }
    const lines = [project + '/'];
    function walk(entries, prefix) {
      const sorted = [...entries.dirs].sort(([a],[b]) => compareName(a,b))
        .concat(entries.files.sort(compareName).map(name => [name,null]));
      sorted.forEach(([name, children], i) => {
        const last = i === sorted.length - 1;
        lines.push(prefix + (last ? '`-- ' : '|-- ') + name + (children ? '/' : ''));
        if (children) walk(children, prefix + (last ? '    ' : '|   '));
      });
    }
    walk(root, '');
    return lines.join('\n');
  }
  function longestTicks(value) {
    let longest = 0;
    for (const match of value.matchAll(/`+/g)) longest = Math.max(longest, match[0].length);
    return longest;
  }
  function codeBlock(value, id) {
    const fence = '`'.repeat(Math.max(3, longestTicks(value) + 1));
    return fence + id + '\n' + value + (value && !/[\r\n]$/.test(value) ? '\n' : '') + fence;
  }
  function codeLabel(name) {
    const ticks = '`'.repeat(longestTicks(name) + 1);
    const pad = /^[` ]|[` ]$/.test(name) ? ' ' : '';
    return ticks + pad + name + pad + ticks;
  }
  const invalidXML = /[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;
  function xml(value, attribute = false) {
    let result = escapeHTML(value.replace(invalidXML, '\uFFFD')).replace(/\r/g, '&#13;');
    if (attribute) result = result.replace(/"/g, '&quot;').replace(/\n/g, '&#10;').replace(/\t/g, '&#9;');
    return result;
  }

  const cachedSources = new WeakMap();
  const measuredSource = text => ({text, ...measure(text)});
  function safeSource(record) {
    if (!record.safe) {
      const masked = redact(record.text);
      record.safe = {
        packed:masked.count ? measuredSource(masked.text) : record,
        count:masked.count
      };
    }
    return record.safe;
  }
  function source(file, sampled, compressed, privateMode) {
    let cached = cachedSources.get(file);
    if (!cached || cached.original !== file.text || cached.path !== file.path) {
      cached = {path:file.path, original:file.text, raw:measuredSource(file.text)};
      cachedSources.set(file, cached);
    }
    if (sampled && !cached.sampled) {
      const value = sampleFile(file.text, file.path);
      cached.sampled = value === file.text ? cached.raw : measuredSource(value);
    }
    const base = sampled ? cached.sampled : cached.raw;
    if (compressed && !base.compact) {
      const value = compressSource(base.text, file.path);
      base.compact = value === base.text ? base : measuredSource(value);
    }
    const compressedSource = compressed ? base.compact : base;
    const baseline = privateMode ? safeSource(base).packed : base;
    const safe = privateMode ? safeSource(compressedSource) : {packed:compressedSource,count:0};
    if (privateMode && !cached.safePath) cached.safePath = redact(file.path);
    return {
      packed:safe.packed, path:privateMode ? cached.safePath.text : file.path,
      savedTokens:baseline.tokens - safe.packed.tokens, sampled:base !== cached.raw,
      redactions:safe.count + (privateMode ? cached.safePath.count : 0)
    };
  }

  function build({name, files, selected, instructions = '', format = 'markdown', compress = false,
    sample = true, sanitize = true}) {
    const chosen = files.filter(f => !f.excluded && f.kind !== 'directory' && selected.has(f.path) && typeof f.text === 'string')
      .sort((a, b) => compareName(a.path, b.path));
    const displayName = sanitize ? redact(name) : {text:name,count:0};
    const task = sanitize ? redact(instructions) : {text:instructions,count:0};
    const prepared = chosen.map(file => source(file, sample, compress, sanitize));
    const tree = directoryTree(displayName.text, prepared);
    let sourceChars = 0, sourceTokens = 0, savedTokens = 0, sampledFiles = 0;
    let redactions = displayName.count + task.count;
    const xmlFormat = format === 'xml';
    const separator = xmlFormat ? '\n' : '\n\n';
    const header = (xmlFormat ? [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<prompt repository="' + xml(displayName.text, true) + '">',
      '<directory_tree>' + xml(tree) + '</directory_tree>',
      '<task>' + xml(task.text) + '</task>',
      '<files>'
    ] : ['# Repository tree', codeBlock(tree, 'text'), '## Task', task.text, '## Files']).join(separator);
    const parts = [header];
    let {chars, units} = measure(header);
    for (let i = 0; i < chosen.length; i++) {
      const file = chosen[i], item = prepared[i], packed = item.packed;
      sourceChars += packed.chars;
      sourceTokens += packed.tokens;
      savedTokens += item.savedTokens;
      sampledFiles += Number(item.sampled);
      redactions += item.redactions;
      // The source can be shared across privacy modes even when its path changes.
      const formatKey = (xmlFormat ? 'xml' : 'markdown') + (item.path !== file.path ? 'Private' : '');
      if (!packed[formatKey]) {
        const lang = language(file.path);
        const section = xmlFormat ? '<file path="' + xml(item.path, true) + '" language="' +
          xml(lang, true) + '">' + xml(packed.text) + '</file>' :
          '### ' + codeLabel(item.path) + separator + codeBlock(packed.text, formats[lang][0]);
        packed[formatKey] = {text: section, ...measure(section)};
      }
      const section = packed[formatKey];
      parts.push(section.text);
      chars += section.chars;
      units += section.units;
    }
    if (xmlFormat) {
      const footer = '</files>\n</prompt>';
      parts.push(footer);
      const footerSize = measure(footer);
      units += footerSize.units;
      chars += footerSize.chars;
    }
    const breaks = (parts.length - 1) * separator.length + 1;
    chars += breaks;
    units += breaks * 4;
    const text = parts.join(separator) + '\n';
    return {text, chars, tokens:Math.ceil(units / 20), sourceChars, sourceTokens, savedTokens,
      count:chosen.length, sampledFiles, redactions, outputName:displayName.text};
  }
  window.RepoCore = Object.freeze({estimate, compact, language, highlight, build});
})();
