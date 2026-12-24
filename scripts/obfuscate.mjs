// Vite plugin that makes our own code harder to read in the published builds; libraries are left alone.
//
// - Property names are replaced by short ones, everywhere at once (pages and workers exchange objects).
//   Only names that we read or write with a dot are touched, and never those that also appear in a library, in the
//   browser's API, in a string or template, in our HTML or JSON, as an export, or inside something marked @saved
//   (what is kept in localStorage: renaming it would lose the players' progress).
// - Texts and shaders are written with their letters swapped, and put right once, when each module loads.
//
// Neither costs anything per frame, unlike the usual obfuscators, which look every property up in a table.
// The names of a build go to node_modules/.obfuscate/names.json, to read error reports. Never publish that file.
import fs from 'node:fs';
import path from 'node:path';

const PLAIN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 ';
const DECODER = 'virtual:texts', RESOLVED = '\0virtual:texts';
/** Properties of import.meta, and what Vite looks for in the code. */
const ALWAYS = ['env', 'BASE_URL', 'DEV', 'PROD', 'MODE', 'SSR', 'url', 'hot', 'constructor', 'prototype', '__proto__'];

/** A shuffle that is the same in every build. */
function shuffled(text) {
  const a = [...text];
  let s = 0x2f6e2b1;
  for (let i = a.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    const j = (s >>> 8) % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.join('');
}
const SWAPPED = shuffled(PLAIN);
const encode = (s) => s.replace(/[a-zA-Z0-9 ]/g, (c) => SWAPPED[PLAIN.indexOf(c)]);

function walk(node, visit, parent = null, key = '') {
  if (!node || typeof node.type !== 'string') return;
  if (visit(node, parent, key) === false) return;
  for (const k in node) {
    const v = node[k];
    if (Array.isArray(v)) for (const c of v) walk(c, visit, node, k);
    else if (v && typeof v === 'object') walk(v, visit, node, k);
  }
}
const files = (dir, wanted) => (fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).map((f) => path.join(dir, f)).filter((f) => wanted.test(f) && fs.statSync(f).isFile()) : []);
const words = (text, into) => { for (const w of text.match(/[A-Za-z_$][\w$]*/g) ?? []) into.add(w); };

/** The new name of each property. */
function chooseNames(root, parse) {
  const reserved = new Set(ALWAYS), used = new Map(), modules = path.join(root, 'node_modules');
  const libraries = [
    ...files(path.join(modules, 'three/src'), /\.js$/), ...files(path.join(modules, '3d-tiles-renderer'), /\.js$/),
    ...files(path.join(modules, 'laz-perf/lib/worker'), /\.(js|wasm)$/), // the .wasm names its own classes
    ...files(path.join(modules, '@typescript'), /lib\.[^/]*\.d\.ts$/),
  ];
  if (!libraries.some((f) => f.endsWith('lib.dom.d.ts'))) throw new Error('obfuscate: the browser API (lib.dom.d.ts) was not found');
  const sources = files(path.join(root, 'src'), /\.ts$/).map((f) => {
    const code = fs.readFileSync(f, 'utf8'), { program, comments, errors } = parse(f, code);
    if (errors.length) throw new Error(`obfuscate: ${f}: ${errors[0].message}`);
    for (const [, lib] of code.matchAll(/from '(three\/examples\/[^']+)'/g)) libraries.push(path.join(modules, lib));
    return { program, comments };
  });
  for (const f of libraries) words(fs.readFileSync(f, 'utf8'), reserved);
  for (const f of files(root, /^[^]*\/[^/]+\.html$/).filter((f) => path.dirname(f) === root)) words(fs.readFileSync(f, 'utf8'), reserved);
  for (const f of files(path.join(root, 'public'), /\.json$/)) for (const [, k] of fs.readFileSync(f, 'utf8').matchAll(/"([\w$]+)"\s*:/g)) reserved.add(k);

  for (const { program, comments } of sources) {
    const saved = comments.filter((c) => c.value.includes('@saved')).map((c) => c.end);
    const use = (name) => used.set(name, (used.get(name) ?? 0) + 1);
    walk(program, (n, parent) => {
      if (n.type === 'ImportDeclaration') return false;
      if (n.type === 'Literal' && typeof n.value === 'string') words(n.value, reserved);
      else if (n.type === 'TemplateElement') words(n.value.cooked ?? n.value.raw, reserved);
      else if (n.type === 'MemberExpression' && !n.computed) {
        // data-… attributes
        if (n.object.type === 'MemberExpression' && n.object.property.name === 'dataset') reserved.add(n.property.name);
        else if (n.property.type === 'Identifier') use(n.property.name);
      } else if (n.type === 'Property' && parent.type === 'ObjectPattern' && !n.computed && n.key.type === 'Identifier') use(n.key.name);
      if (n.type === 'ExportNamedDeclaration') { // also reached as (await import(…)).name
        for (const s of n.specifiers) reserved.add(s.exported.name);
        if (n.declaration?.id) reserved.add(n.declaration.id.name);
        for (const d of n.declaration?.declarations ?? []) if (d.id.name) reserved.add(d.id.name);
      }
      if (n.type === 'ObjectExpression' || n.type === 'TSInterfaceDeclaration') {
        const i = saved.findIndex((end) => end <= n.start);
        if (i >= 0) {
          saved.splice(i, 1);
          walk(n, (m) => {
            if ((m.type === 'Property' || m.type === 'TSPropertySignature') && m.key.name) reserved.add(m.key.name);
          });
        }
      }
    });
    if (saved.length) throw new Error('obfuscate: @saved with no object or interface after it');
  }
  const names = new Map(), taken = new Set([...reserved, ...used.keys()]);
  let next = 0;
  for (const [name] of [...used].filter(([n]) => !reserved.has(n)).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))) {
    let to;
    do to = `_${(next++).toString(36)}`; while (taken.has(to));
    names.set(name, to);
  }
  return names;
}

/** One module, already without types. */
function rewrite(code, program, names) {
  const edits = [], texts = new Map();
  let prefix = '$t';
  while (code.includes(prefix)) prefix += '_';
  const text = (s) => {
    if (!texts.has(s)) texts.set(s, `${prefix}${texts.size}`);
    return texts.get(s);
  };
  const edit = (n, to) => edits.push([n.start, n.end, to]);
  /** Ids and other short words stay as they are: they are compared all the time, and a literal is faster. */
  const worth = (s) => s.length > 3 && /[a-zA-Z]{2}/.test(s) && !/^[\w-]+$/.test(s);
  walk(program, (n, parent, key) => {
    if (/^(Import|ExportAll)/.test(n.type)) return false; // import … from, import(…), import.meta
    if (n.type === 'ExpressionStatement' && n.directive) return false;
    // new URL('…', import.meta.url) and the like: Vite reads the text.
    if (n.type === 'NewExpression' && /import\.meta\.url/.test(code.slice(n.start, n.end))) return false;
    if (n.type === 'TaggedTemplateExpression') return false;
    if (n.type === 'MemberExpression' && !n.computed && names.has(n.property.name) && n.property.type === 'Identifier') edit(n.property, names.get(n.property.name));
    else if ((n.type === 'PropertyDefinition' || n.type === 'MethodDefinition' || n.type === 'AccessorProperty') && !n.computed && n.key.type === 'Identifier' && names.has(n.key.name)) edit(n.key, names.get(n.key.name));
    else if (n.type === 'Property' && !n.computed) {
      if (n.key.type === 'Identifier' && names.has(n.key.name)) {
        if (n.shorthand) edits.push([n.start, n.start, `${names.get(n.key.name)}: `]);
        else edit(n.key, names.get(n.key.name));
      }
    }
    if (n.type === 'Literal' && typeof n.value === 'string' && worth(n.value) && !(parent.type === 'ExportNamedDeclaration')) {
      if (key === 'key') {
        if (parent.type === 'Property' && !parent.computed) edit(n, `[${text(n.value)}]`);
        else if (parent.computed) edit(n, text(n.value));
      } else edit(n, ` ${text(n.value)}`); // a space: return'…'
    } else if (n.type === 'TemplateElement' && n.value.cooked && worth(n.value.cooked)) {
      // Some parsers count the quotes and braces in; find the text itself.
      const at = code.indexOf(n.value.raw, n.start);
      if (at < 0 || at > n.start + 1) throw new Error('obfuscate: template not where it should be');
      edits.push([at, at + n.value.raw.length, `\${${text(n.value.cooked)}}`]);
    }
  });
  edits.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let out = '', from = 0;
  for (const [start, end, to] of edits) {
    if (start < from) throw new Error('obfuscate: overlapping edits');
    out += code.slice(from, start) + to;
    from = end;
  }
  out += code.slice(from);
  if (!texts.size) return out;
  const head = [...texts].map(([s, id]) => `const ${id} = /* @__PURE__ */ ${prefix}d(${JSON.stringify(encode(s))});`).join('\n');
  return `import { texts as ${prefix}d } from '${DECODER}';\n${head}\n${out}`;
}

/** `parse`: Vite's parseSync. */
export function obfuscate({ root, parse }) {
  let names;
  const src = path.join(root, 'src') + path.sep;
  const once = () => {
    if (names) return names;
    names = chooseNames(root, parse);
    const dir = path.join(root, 'node_modules/.obfuscate');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'names.json'), JSON.stringify(Object.fromEntries([...names].map(([a, b]) => [b, a])), null, 1));
    console.log(`obfuscate: ${names.size} property names replaced`);
    return names;
  };
  return () => ({
    name: 'obfuscate',
    apply: 'build',
    enforce: 'post',
    resolveId: (id) => (id === DECODER ? RESOLVED : null),
    load: (id) => (id === RESOLVED
      ? `const from = ${JSON.stringify(SWAPPED)}, to = ${JSON.stringify(PLAIN)}, table = {};
for (let i = 0; i < from.length; i++) table[from[i]] = to[i];
export const texts = (s) => { let r = ''; for (const c of s) r += table[c] ?? c; return r; };`
      : null),
    transform(code, id) {
      if (!id.startsWith(src) || !id.endsWith('.ts')) return null;
      const { program, errors } = parse('module.js', code);
      if (errors.length) throw new Error(`obfuscate: ${id}: ${errors[0].message}`);
      return { code: rewrite(code, program, once()), map: null };
    },
  });
}
