(() => {
  'use strict';

  const projects = new WeakMap();
  const jsExtensions = ['.ts', '.tsx', '.js', '.jsx', '.mts', '.mjs', '.cts', '.cjs', '.json'];

  function language(path) {
    const ext = path.split('.').pop().toLowerCase();
    if (['ts', 'tsx', 'js', 'jsx', 'mts', 'cts', 'mjs', 'cjs'].includes(ext)) return 'js';
    if (['py', 'pyi'].includes(ext)) return 'python';
    if (['c', 'cc', 'cpp', 'cxx', 'h', 'hh', 'hpp', 'hxx'].includes(ext)) return 'c';
    if (ext === 'lua' || ext === 'tex') return ext;
    return '';
  }
  const dirname = path => path.slice(0, Math.max(0, path.lastIndexOf('/')));
  function join(base, relative) {
    if (/^(?:\/|[a-z]:[\\/])/i.test(relative)) return null;
    const parts = base ? base.split('/') : [];
    for (const part of relative.replace(/\\/g, '/').split('/')) {
      if (part === '..') {
        if (!parts.length) return null;
        parts.pop();
      } else if (part && part !== '.') parts.push(part);
    }
    return parts.join('/');
  }
  function indexFor(files) {
    if (projects.has(files)) return projects.get(files);
    const entries = new Map(), dirs = new Set(['']);
    const headers = new Map();
    for (const file of files) {
      if (file.excluded || file.kind === 'directory' || typeof file.text !== 'string') continue;
      entries.set(file.path, file);
      for (let dir = dirname(file.path); !dirs.has(dir); dir = dirname(dir)) dirs.add(dir);
      if (/\.(?:h|hh|hpp|hxx|inc|inl)$/i.test(file.path)) {
        const name = file.path.split('/').pop();
        if (!headers.has(name)) headers.set(name, []);
        headers.get(name).push(file.path);
      }
    }
    const index = {entries, dirs, headers};
    projects.set(files, index);
    return index;
  }

  function resolveFile(index, roots, spec, suffixes) {
    for (const root of new Set(roots)) {
      const base = join(root, spec);
      if (base === null) continue;
      for (const suffix of suffixes) {
        if (index.entries.has(base + suffix)) return base + suffix;
      }
    }
    return '';
  }

  // Replace quoted literals with numbered markers before matching statement shapes.
  // Keywords inside comments, ordinary strings and JS template text cannot become imports.
  const cTokens = /\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\\r\n])*"|'(?:\\[\s\S]|[^'\\\r\n])*'|\x60(?:\\[\s\S]|[^\x60\\])*(?:\x60|$)/g;
  const luaTokens = /--\[(=*)\[[\s\S]*?(?:\]\1\]|$)|--[^\r\n]*|\[(=*)\[[\s\S]*?(?:\]\2\]|$)|"(?:\\[\s\S]|[^"\\\r\n])*"|'(?:\\[\s\S]|[^'\\\r\n])*'/g;
  function quotedSpecs(text, lang, pattern) {
    const literals = [];
    const masked = text.replace(/\u0001|\u0002/g, ' ').replace(lang === 'lua' ? luaTokens : cTokens, token => {
      if (token.startsWith('//') || token.startsWith('/*') || token.startsWith('--') || token.startsWith('\x60')) {
        return token.replace(/[^\r\n]+/g, ' ');
      }
      const value = token[0] === '[' ? token.replace(/^\[=*\[|\]=*\]$/g, '') : token.slice(1, -1);
      literals.push(value);
      return '\u0001' + (literals.length - 1) + '\u0002';
    });
    return Array.from(masked.matchAll(pattern), match => literals[Number(match[1])]);
  }

  function javascript(file, index, add) {
    const specs = quotedSpecs(file.text, 'js', /(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)\u0001(\d+)\u0002/g);
    for (let spec of specs) {
      if (!/^\.\.?\//.test(spec)) continue;
      spec = spec.split(/[?#]/, 1)[0];
      const root = dirname(file.path);
      let found = resolveFile(index, [root], spec, ['']);
      // TypeScript projects frequently write the emitted JavaScript filename.
      const emitted = spec.match(/\.(js|jsx|mjs|cjs)$/i);
      if (!found && emitted) {
        const replacements = {js:['.ts', '.tsx', '.d.ts'], jsx:['.tsx', '.ts'], mjs:['.mts'], cjs:['.cts']};
        found = resolveFile(index, [root], spec.slice(0, -emitted[0].length), replacements[emitted[1].toLowerCase()]);
      }
      if (!found) found = resolveFile(index, [root], spec, [...jsExtensions, ...jsExtensions.map(ext => '/index' + ext)]);
      add(found);
    }
  }

  const pyLiterals = /"""(?:\\[\s\S]|(?!""")[^\\])*(?:"""|$)|'''(?:\\[\s\S]|(?!''')[^\\])*(?:'''|$)|"(?:\\[\s\S]|[^"\\\r\n])*"|'(?:\\[\s\S]|[^'\\\r\n])*'|#[^\r\n]*/g;
  function python(file, index, add) {
    const source = file.text.replace(pyLiterals, token => token.replace(/[^\r\n]+/g, ' ')).replace(/\\\r?\n/g, ' ');
    const importer = dirname(file.path);
    const packageInit = base => resolveFile(index, [base], '__init__', ['.py', '.pyi']);
    let packageRoot = importer;
    while (packageRoot && packageInit(packageRoot)) packageRoot = dirname(packageRoot);
    function moduleAt(base) {
      return packageInit(base) || (base && resolveFile(index, [''], base, ['.py', '.pyi']));
    }
    function load(module, names) {
      const dots = module.match(/^\.+/)?.[0].length || 0;
      const relative = module.slice(dots).replace(/\./g, '/');
      const roots = dots ? [join(importer, '../'.repeat(dots - 1))] :
        [packageRoot, '', 'src', importer];
      for (const root of new Set(roots)) {
        if (root === null) continue;
        const base = join(root, relative);
        if (base === null) continue;
        const target = moduleAt(base);
        if (!target && !index.dirs.has(base)) continue;
        // Python also executes __init__.py for each regular parent package.
        add(target);
        const importRoot = dots ? packageRoot : root;
        for (let parent = dirname(base); parent && parent !== importRoot; parent = dirname(parent)) add(packageInit(parent));
        if (index.dirs.has(base) && (!target || packageInit(base))) {
          for (const name of names) add(moduleAt(join(base, name)));
        }
        break;
      }
    }
    const names = clause => clause.replace(/[()]/g, '').split(',').map(part => part.trim().split(/\s+/)[0])
      .filter(name => /^[\p{L}_][\p{L}\p{N}_.]*$/u.test(name));
    const statements = /(?:^|[;:])[ \t]*(?:from[ \t]+([\p{L}\p{N}_.]+)[ \t]+import[ \t]*(\([^)]*\)|[^;\r\n]+)|import[ \t]+([^;\r\n]+))/gmu;
    for (const match of source.matchAll(statements)) {
      if (match[1]) load(match[1], names(match[2]));
      else for (const module of names(match[3])) load(module, []);
    }
  }

  function lua(file, index, add) {
    const specs = quotedSpecs(file.text, 'lua', /\brequire\s*(?:\(\s*)?\u0001(\d+)\u0002/g);
    for (const literal of specs) {
      const relative = /^\.\.?\//.test(literal);
      const name = literal.replace(/\.lua$/i, '');
      const spec = relative || name.includes('/') ? name : name.replace(/\./g, '/');
      const roots = relative ? [dirname(file.path)] : ['', dirname(file.path), 'lua', 'src'];
      add(resolveFile(index, roots, spec, ['.lua', '/init.lua']));
    }
  }
  function cpp(file, index, add) {
    const specs = quotedSpecs(file.text, 'c', /^[ \t]*#[ \t]*include[ \t]*\u0001(\d+)\u0002/gm);
    for (const spec of specs) {
      let found = resolveFile(index, [dirname(file.path), '', 'include'], spec, ['']);
      if (!found && !/^(?:[./\\]|[a-z]:)/i.test(spec)) {
        const suffix = '/' + spec.replace(/\\/g, '/');
        const candidates = (index.headers.get(suffix.split('/').pop()) || []).filter(p => p.endsWith(suffix));
        if (candidates.length === 1) found = candidates[0];
      }
      add(found);
    }
  }

  function latex(file, index, add, documentRoot) {
    const roots = [documentRoot, dirname(file.path)];
    for (let parent = dirname(documentRoot); parent; parent = dirname(parent)) roots.push(parent);
    roots.push('');
    const source = file.text
      .replace(/\\begin\{(verbatim\*?|lstlisting|minted|comment)\}[\s\S]*?\\end\{\1\}/g, ' ')
      .replace(/\\verb\*?([^\s\w])([^\r\n]*?)\1/g, ' ')
      .replace(/\\[\s\S]|%[^\r\n]*/g, token => token[0] === '%' ? '' : token);
    const commands = /\\(input|include|bibliography)\s*\{([^{}]+)\}/g;
    for (const match of source.matchAll(commands)) {
      let i = match.index;
      while (i && source[i - 1] === '\\') i--;
      if ((match.index - i) % 2) continue;
      const bib = match[1] === 'bibliography';
      for (const item of bib ? match[2].split(',') : [match[2]]) {
        const name = item.trim().replace(/\\([%_ ])/g, '$1');
        if (!name || name.includes('\\')) continue;
        add(resolveFile(index, roots, name, ['', bib ? '.bib' : '.tex']));
      }
    }
  }

  const parsers = {js: javascript, python, lua, c: cpp, tex: latex};
  function related(project, path) {
    const index = indexFor(project.files);
    if (!index.entries.has(path)) return [];
    const visited = new Set([path]), queue = [path];
    const documentRoot = dirname(path);
    function add(target) {
      if (!target || visited.has(target)) return;
      visited.add(target);
      queue.push(target);
    }
    for (let i = 0; i < queue.length; i++) {
      const entry = index.entries.get(queue[i]);
      parsers[language(entry.path)]?.(entry, index, add, documentRoot);
    }
    return queue.slice(1);
  }
  window.RepoTrace = Object.freeze({supports: path => Boolean(language(path)), related});
})();
