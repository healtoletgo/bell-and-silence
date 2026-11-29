// What the style guide shows from the stylesheet itself, read at build time so it never drifts:
// the colour tokens in both themes, and a census of every size, space, radius, duration and
// literal colour the rules use (how often, and where), so inconsistency is visible at a glance.

export interface Token {
  name: string;
  dark: string;
  light: string;
}
export interface Use {
  value: string;
  count: number;
  /** a few selectors that use it */
  where: string[];
}
export interface Census {
  fontSize: Use[];
  fontWeight: Use[];
  space: Use[];
  radius: Use[];
  duration: Use[];
  zIndex: Use[];
  literal: Use[];
  mix: Use[];
}
export interface GuideData {
  tokens: Token[];
  census: Census;
  rules: number;
  lines: number;
}

interface Rule {
  selector: string;
  decls: [string, string][];
}

/** Every rule, flattened out of @media blocks, with its declarations. */
function rulesOf(css: string): Rule[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: Rule[] = [];
  const stack: string[] = [];
  let buf = '';
  for (const ch of text) {
    if (ch === '{') {
      stack.push(buf.trim());
      buf = '';
    } else if (ch === '}') {
      const selector = stack.pop() ?? '';
      const body = buf.trim();
      buf = '';
      if (!body) continue;
      const decls: [string, string][] = [];
      for (const d of body.split(';')) {
        const i = d.indexOf(':');
        if (i > 0) decls.push([d.slice(0, i).trim(), d.slice(i + 1).trim()]);
      }
      out.push({ selector: stack.length ? `${stack.join(' ')} ${selector}` : selector, decls });
    } else buf += ch;
  }
  return out;
}

function tally(): {
  add: (v: string, where: string) => void;
  list: (order?: (a: string, b: string) => number) => Use[];
} {
  const m = new Map<string, { count: number; where: Set<string> }>();
  return {
    add(v, where) {
      const e = m.get(v) ?? { count: 0, where: new Set() };
      e.count++;
      if (e.where.size < 6) e.where.add(where.replace(/\s+/g, ' ').slice(0, 80));
      m.set(v, e);
    },
    list(order) {
      const all = [...m].map(([value, e]) => ({ value, count: e.count, where: [...e.where] }));
      return order ? all.sort((a, b) => order(a.value, b.value)) : all.sort((a, b) => b.count - a.count);
    },
  };
}
const px = (v: string): number => Number.parseFloat(v) || 0;
const byNumber = (a: string, b: string): number => px(a) - px(b);

export function guideData(css: string): GuideData {
  const rules = rulesOf(css);
  // tokens: the bare :root block is dark; the light block overrides
  const dark = new Map<string, string>();
  const light = new Map<string, string>();
  for (const r of rules) {
    const target =
      r.selector === ':root'
        ? dark
        : r.selector.includes('prefers-color-scheme: light') && r.selector.endsWith(')')
          ? light
          : null;
    if (!target) continue;
    for (const [k, v] of r.decls) if (k.startsWith('--')) target.set(k, v);
  }
  const tokens = [...dark].map(([name, d]) => ({ name, dark: d, light: light.get(name) ?? d }));

  // a token shows as its value and its name, so a literal beside the scale stands out
  const named = (v: string): string =>
    v.replace(/var\((--[\w-]+)\)/g, (all, name: string) => (dark.has(name) ? `${dark.get(name)} · ${name}` : all));
  const fontSize = tally();
  const fontWeight = tally();
  const space = tally();
  const radius = tally();
  const duration = tally();
  const zIndex = tally();
  const literal = tally();
  const mix = tally();
  for (const r of rules) {
    const sel = r.selector;
    const isRoot = sel === ':root' || sel.includes('prefers-color-scheme') || sel.includes('data-theme');
    for (const [k, v] of r.decls) {
      if (k === 'font-size') fontSize.add(named(v), sel);
      if (k === 'font-weight') fontWeight.add(v, sel);
      if (k === 'z-index') zIndex.add(v, sel);
      if (k === 'border-radius') radius.add(named(v), sel);
      if (/^(padding|margin|gap|row-gap|column-gap)(-|$)/.test(k))
        for (const part of v.match(/-?\d+(\.\d+)?px/g) ?? []) space.add(part.replace('-', ''), `${sel} (${k})`);
      if (/^(transition|animation)/.test(k)) for (const d of v.match(/\d*\.?\d+m?s\b/g) ?? []) duration.add(d, sel);
      if (!isRoot && !k.startsWith('--'))
        for (const c of v.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g) ?? []) literal.add(c, `${sel} (${k})`);
      for (const c of v.match(/color-mix\([^;]*?\)\s*\)?/g) ?? []) mix.add(c.replace(/\s+/g, ' '), sel);
    }
  }
  return {
    tokens,
    census: {
      fontSize: fontSize.list(byNumber),
      fontWeight: fontWeight.list(),
      space: space.list(byNumber),
      radius: radius.list(byNumber),
      duration: duration.list(),
      zIndex: zIndex.list(byNumber),
      literal: literal.list(),
      mix: mix.list(),
    },
    rules: rules.length,
    lines: css.split('\n').length,
  };
}
