// Vite plugin that makes our shaders smaller in production builds. Minifiers leave what is inside strings alone: this
// takes comments, indentation and empty lines out of the template strings that hold GLSL. Those of libraries stay as
// they are, because our code looks for pieces of them to change.

const GLSL = /#include <|\bgl_[A-Z]|\b(uniform|varying|attribute) \w+ \w+|\b(vec[234]|mat[34]|float|void|int|bool) \w+ ?[=(;]|\b(vec[234]|texture2D|smoothstep)\(/;

function walk(node, visit) {
  if (!node || typeof node.type !== 'string') return;
  visit(node);
  for (const k in node) {
    const v = node[k];
    if (Array.isArray(v)) for (const c of v) walk(c, visit);
    else if (v && typeof v === 'object') walk(v, visit);
  }
}

/** The pieces of text of one template, between its ${…}. A comment that goes on after a ${…} stays. */
function shrink(pieces) {
  let open = false; // inside a // comment that began in an earlier piece
  return pieces.map((text, i) => {
    let kept = '';
    if (open) {
      const end = text.indexOf('\n');
      if (end < 0) return text;
      kept = text.slice(0, end);
      text = text.slice(end);
      open = false;
    }
    const last = i === pieces.length - 1;
    text = text.replace(/\/\*[^]*?\*\/|\/\/[^\n]*/g, (c, at) => {
      if (c.startsWith('/*')) return ' ';
      if (at + c.length < text.length || last) return '';
      open = true;
      return c;
    });
    return kept + text.replace(/[ \t]+\n/g, '\n').replace(/\n\s+/g, '\n');
  });
}

/** `parse`: Vite's parseSync. */
export const smallShaders = (parse) => ({
  name: 'small-shaders',
  apply: 'build',
  enforce: 'pre',
  transform(code, id) {
    if (!/\/src\/.*\.ts$/.test(id) || id.includes('/node_modules/') || !code.includes('`')) return;
    const { program, errors } = parse(id, code), edits = [];
    if (errors.length) throw new Error(`small-shaders: ${id}: ${errors[0].message}`);
    walk(program, (n) => {
      if (n.type !== 'TemplateLiteral') return;
      const pieces = n.quasis.map((q) => q.value.raw);
      if (!GLSL.test(pieces.join(' '))) return;
      shrink(pieces).forEach((to, i) => {
        if (to === pieces[i]) return;
        // Some parsers count the quotes and braces in; find the text itself.
        const at = code.indexOf(pieces[i], n.quasis[i].start);
        if (at < 0 || at > n.quasis[i].start + 1) throw new Error(`small-shaders: ${id}: template not where it should be`);
        edits.push([at, at + pieces[i].length, to]);
      });
    });
    let out = '', from = 0;
    for (const [start, end, to] of edits.sort((a, b) => a[0] - b[0])) {
      out += code.slice(from, start) + to;
      from = end;
    }
    return out + code.slice(from);
  },
});
