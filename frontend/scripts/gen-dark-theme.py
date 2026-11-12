#!/usr/bin/env python3
"""Generates src/styles/dark.generated.css (dark-mode overrides) from the existing light styles."""
import re, colorsys

def n(h):
    h=h.lower().lstrip('#')
    if len(h)==3: h=''.join(c*2 for c in h)
    return h
def M(var,*hexes): return {h:var for h in hexes}
BG={}
BG.update(M('var(--bg-surface)','ffffff','white'))
BG.update(M('var(--bg-surface-subtle)','f8fafc','f1f5f9','f0f7fb','f1f8fa','f0f2f4','f2f4f6','f1f8fc'))
BG.update(M('var(--bg-base)','f7fbfc'))
BG.update(M('var(--green-50)','eef6fb','edf5fb','ecf5fb','ebf4fa','edf5fa'))
BG.update(M('var(--green-25)','e8f2fa'))
BG.update(M('var(--green-100)','e4f1f9','e1eff8','ddecf7'))
BG.update(M('var(--bg-surface-hover)','e4f0fa'))
BG.update(M('var(--green-200)','d4e8f5'))
BG.update(M('var(--border)','e2e8f0','e1e7ee','e2e5e8','edeff2','e6e9ed'))
BG.update(M('var(--border-dark)','cbd5e1','c7d2de','c6d1dd','d4d8dc','c9cfd6'))
BG.update(M('var(--danger-light)','fef2f2','fee2e2','fbeeed'))
BG.update(M('var(--warning-bg)','fffbeb','fef3c7'))
BG.update(M('var(--info-bg)','eff6ff','dbeafe'))
BG.update(M('var(--brand-bg)','104b7f','114f83','0f4679','104d80','0d4173','0b3a6b'))
BG.update(M('var(--brand-deep)','001f3e','062e57'))
FG={}
FG.update(M('var(--text-primary)','0a2342'))
FG.update(M('var(--text-secondary)','475569','334155','47515d'))
FG.update(M('var(--text-muted)','64748b','77828e','5e6976'))
FG.update(M('var(--text-disabled)','94a3b8','9ba6b3','8d99a7'))
FG.update(M('var(--text-heading)','001f3e'))
FG.update(M('var(--text-label)','14304f'))
FG.update(M('var(--brand-fg)','104b7f','114f83','0f4679','104d80','0b3a6b','0d4173','062e57'))
FG.update(M('var(--danger)','b91c1c','dc2626','ef4444'))
FG.update(M('var(--warning)','b45309','92400e'))
BD={}
BD.update(M('var(--border)','e2e5e8','e2e8f0','e1e7ee','e6e9ed','f0f2f4'))
BD.update(M('var(--border-light)','edeff2','f1f5f9','f2f4f6'))
BD.update(M('var(--border-dark)','cbd5e1','c7d2de','c6d1dd','d4d8dc','c9cfd6'))
BD.update(M('var(--brand-fg)','104b7f','114f83','0f4679','104d80','0b3a6b'))
BD.update(M('var(--danger-border)','fecaca'))
BD.update(M('var(--warning-border)','fde68a'))
BD.update(M('var(--info-border)','bfdbfe','c4e0f1'))
BD.update(M('var(--green-100)','e4f1f9','ddecf7'))
BD.update(M('var(--green-50)','eef6fb'))
BD.update(M('var(--bg-surface-subtle)','f8fafc'))

BD.update(M('var(--border-dark)','9ba6b3','d6dbe1'))
BD.update(M('var(--green-200)','bfddf0','c8e1f0','d7e9f6','d4e8f5','dcecf7'))
BD.update(M('var(--green-100)','e1eff8'))
BD.update(M('var(--danger-border)','fca5a5','f6caca','fee2e2'))
BD.update(M('var(--danger)','b91c1c'))
BG.update(M('var(--bg-surface-subtle)','eef0f3','f9fafb','f4f5f6','f4f5f7','f8f9fa','fafaf8','fbfaf7'))
BG.update(M('var(--green-50)','ecf5fa','eff7fb','edf6fb'))
BG.update(M('var(--warning-bg)','fdf7eb','fff7ed'))
BG.update(M('var(--danger-light)','fdf2f2'))
BG.update(M('var(--green-200)','c4e0f2'))
FG.update(M('var(--text-primary)','0f172a'))
FG.update(M('var(--brand-fg)','1d658f','1a6ca4','0b3a6c','0f477a'))
FG.update(M('var(--danger)','9c2727','991b1b'))
FG.update(M('var(--text-secondary)','555555'))

def rgb(h):
    h=h.lstrip('#').lower()
    if len(h)==3: h=''.join(c*2 for c in h)
    return tuple(int(h[i:i+2],16)/255 for i in (0,2,4))
def hls(h):
    r,g,b=rgb(h); hh,l,s=colorsys.rgb_to_hls(r,g,b); return hh*360,l,s
def lum(h):
    r,g,b=rgb(h); return 0.2126*r+0.7152*g+0.0722*b
def hsla(h,s,l,a=None):
    return f'hsl({h:.0f} {s*100:.0f}% {l*100:.0f}%' + (f' / {a})' if a is not None else ')')
def bluish(h): return 185<=h<=235
def chroma(hexv):
    r,g,b=rgb(hexv); return max(r,g,b)-min(r,g,b)
def hue_family(h):
    if h<20 or h>=340: return 'red'
    if h<70: return 'yellow'
    if h<170: return 'green'
    if h<235: return 'blue'
    return 'purple'
def dark_for(hexv,kind):
    h,l,s=hls(hexv); L=lum(hexv); c=chroma(hexv); fam=hue_family(h)
    if kind=='fg':
        if L>0.62: return None
        if fam=='blue' and L<0.45: return '#4fd8ab' if L<0.3 else '#5fd0b0'
        if c<0.12: return hsla(h,0.18,0.82) if L<0.3 else hsla(h,0.18,0.70)
        return hsla(h,min(s,0.85),0.72)
    if kind=='bg':
        if L<0.80: return None
        if c<0.07: return 'var(--bg-surface)' if L>=0.975 else 'var(--bg-surface-subtle)'
        return {'red':'var(--danger-light)','yellow':'var(--warning-bg)','green':'var(--success-bg)',
                'blue':('var(--green-50)' if L>0.93 else 'var(--green-100)'),'purple':hsla(h,0.28,0.24)}[fam]
    if kind=='bd':
        if L<0.62: return None
        if c<0.07: return 'var(--border)' if L<0.93 else 'var(--border-light)'
        return {'red':'var(--danger-border)','yellow':'var(--warning-border)','green':'var(--success-border)',
                'blue':'var(--green-200)','purple':'var(--border-dark)'}[fam]
def kind_of(prop):
    if prop.startswith('background'): return 'bg'
    if prop in('color','fill','stroke'): return 'fg'
    if prop.startswith('border') or prop.startswith('outline'): return 'bd'
def kind_custom(name):
    n=name.lower()
    if re.search(r'(ink|text|muted|faint|fg)',n): return 'fg'
    if re.search(r'(line|border|ring|divider)',n): return 'bd'
    if re.search(r'(soft|bg|surface|tint|wash|canvas)',n): return 'bg'
    if re.search(r'brand',n): return 'fg'
    return None

# ---------------------------------------------------------------------------
# Generator: reads the existing (light) styles and writes dark-mode OVERRIDES
# to src/styles/dark.generated.css. It never edits the source files, so light mode
# is untouched. Re-run after changing colours:  python scripts/gen-dark-theme.py
# ---------------------------------------------------------------------------
import os

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src')
OUT = os.path.join(ROOT, 'styles', 'dark.generated.css')
PFX = ":root[data-theme='dark']"
# Email bodies and the message editor carry their own (light) styling; generic app rules must never touch their contents.
EXCL = ':not(.email-html-body *):not(.rich-editor-content *)'


def with_excl(sel, extra=''):
    """Append EXCL (and any extra :not) to the last compound, before any pseudo-element (which must stay last)."""
    m = re.search(r'::?(before|after|first-line|first-letter|placeholder|selection|-webkit-[a-z-]+)', sel)
    return sel[:m.start()] + EXCL + extra + sel[m.start():] if m else sel + EXCL + extra


def pfx_for(sel):
    """Angular adds an attribute to every compound selector of a component rule, so the dark rule needs
    one more attribute than the original has compounds to be guaranteed to win."""
    depth, comps, cur = 0, 0, ''
    for ch in sel.strip():
        if ch in '([':
            depth += 1
        elif ch in ')]':
            depth -= 1
        if depth == 0 and ch in ' >+~':
            if cur:
                comps += 1
            cur = ''
        else:
            cur += ch
    if cur:
        comps += 1
    return ':root' + "[data-theme=dark]" * (comps + 1)
SKIP_FILES = ['pages/login', 'email-frame', 'email-preview.ts', 'email-html-renderer', 'chart-palette',
              'preview/', 'dark.css', 'dark.generated.css', '.spec.ts']
SKIP_SEL = re.compile(r'sidebar|nav-item|nav-section|crm-header|header-|user-pill|rich-editor-content|\.toast\b')
COLOR_PROPS = re.compile(r'^(background(-color|-image)?|color|fill|stroke|border(-[a-z]+)*|outline(-color)?)$')
hex_or_white = re.compile(r'#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b|(?<![\w-])white\b')


def kind_of_prop(prop):
    if prop.startswith('background'):
        return 'bg'
    if prop in ('color', 'fill', 'stroke'):
        return 'fg'
    if prop.startswith('border') or prop.startswith('outline'):
        return 'bd'
    return None


DEFINED = set()
def collect_defined(text):
    DEFINED.update(re.findall(r'(--[A-Za-z0-9-]+)\s*:', text))
SPECIAL_VARS = {'--bg-body': 'var(--bg-base)'}
undef_var = re.compile(r'var\(\s*(--[A-Za-z0-9-]+)\s*,\s*([^()]+?)\s*\)')


def resolve_undefined(val):
    """var(--not-defined, #hex) always renders the fallback, so treat it as the literal colour."""
    def r(m):
        if m.group(1) in DEFINED:
            return m.group(0)
        if m.group(1) in SPECIAL_VARS:
            return SPECIAL_VARS[m.group(1)]
        return m.group(2)
    return undef_var.sub(r, val)


def dark_value(prop, val):
    """Return the dark-mode value for a declaration, or None if nothing changes."""
    val = resolve_undefined(val)
    if val.startswith('var(--bg-base)'):
        return val
    if 'var(--' in val and not hex_or_white.search(re.sub(r'var\([^)]*\)', '', val)):
        return None
    if 'url(' in val:
        return None
    custom = prop.startswith('--')
    if custom:
        m = re.fullmatch(r'\s*(#[0-9a-fA-F]{3,6})\s*', val)
        if not m:
            return None
        k = kind_custom(prop)
        if not k:
            return None
        hx = m.group(1)
        if prop.startswith('--c-') and 'brand' in prop and 'soft' not in prop and 'ring' not in prop:
            return '#2bb68c'
        return dark_hex(hx, k, {'bg': BG, 'fg': FG, 'bd': BD}[k])
    if not COLOR_PROPS.match(prop):
        return None
    if re.search(r'border(-[a-z]+)*-(radius|width|style|collapse|spacing|image)', prop):
        return None
    k = kind_of_prop(prop)
    mp = {'bg': BG, 'fg': FG, 'bd': BD}[k]
    if k == 'bg':
        rl = re.fullmatch(r'rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(0?\.\d+|1)\s*\)', val.strip())
        if rl and float(rl.group(4)) >= 0.4:
            hx = '#%02x%02x%02x' % (int(rl.group(1)), int(rl.group(2)), int(rl.group(3)))
            if lum(hx) > 0.75:
                return dark_for(hx, 'bg')
        rg = re.fullmatch(r'rgba\(\s*255\s*,\s*255\s*,\s*255\s*,\s*(0?\.\d+|1)\s*\)', val.strip())
        if rg and float(rg.group(1)) >= 0.6:
            return 'var(--bg-surface)'
    changed = [False]

    def r(m):
        tok = m.group(0)
        key = 'white' if tok == 'white' else n(tok)
        if k in ('fg', 'bd') and key in ('ffffff', 'white'):
            return tok
        d = dark_hex(tok, k, mp)
        if d is None:
            return tok
        changed[0] = True
        return d
    out = hex_or_white.sub(r, val)
    return out if changed[0] else None


def dark_hex(tok, k, mp):
    key = 'white' if tok == 'white' else n(tok)
    if key in mp:
        return mp[key]
    if tok == 'white':
        return None
    if k == 'fg' and lum(tok) > 0.9:
        return None
    return dark_for(tok, k)


# ---- tiny CSS block parser -------------------------------------------------
def strip_comments(t):
    return re.sub(r'/\*.*?\*/', '', t, flags=re.S)


def parse_blocks(t):
    """Yield ('rule', selector, body) or ('at', header, [children])."""
    i, out, n_ = 0, [], len(t)
    while i < n_:
        j = t.find('{', i)
        if j < 0:
            break
        head = t[i:j].strip()
        depth, k = 1, j + 1
        while k < n_ and depth:
            if t[k] == '{':
                depth += 1
            elif t[k] == '}':
                depth -= 1
            k += 1
        body = t[j + 1:k - 1]
        if head.startswith('@'):
            if re.match(r'@(media|supports|container|layer)', head):
                out.append(('at', head, parse_blocks(body)))
        else:
            out.append(('rule', head, body))
        i = k
    return out


def split_top(s, sep):
    parts, depth, cur = [], 0, ''
    for ch in s:
        if ch in '([':
            depth += 1
        elif ch in ')]':
            depth -= 1
        if ch == sep and depth == 0:
            parts.append(cur)
            cur = ''
        else:
            cur += ch
    if cur.strip():
        parts.append(cur)
    return parts


GLOBAL_FILE = [False]


# Campaigns and Contracts are written with short class names (.head, .title, .steps, .row ...). Dark rules made
# from other components used to repaint those names there, so these pages are fenced off: see prefix_selector.
FAMILY_DIRS = ('features/campaigns/', 'features/contracts/')
IN_FAMILY = [False]
FAMILY_VOCAB = set()
FAMILY_NOT = ''


def prefix_selector(sel, hosts):
    outs = []
    for part in split_top(sel, ','):
        p = part.strip().replace('::ng-deep', '').strip()
        if not p or (SKIP_SEL.search(p) and GLOBAL_FILE[0]):
            continue
        if ':host-context' in p:
            continue
        if p.startswith(':host'):
            if not hosts:
                continue
            rest = re.sub(r'^:host(\(([^)]*)\))?', lambda m: ('' + (m.group(2) or '')), p)
            for h in hosts:
                outs.append(with_excl(f'{pfx_for(p)} {h}{rest}'))
            continue
        if re.match(r'^(html|body|:root)\b', p):
            continue
        own = ''
        if hosts:
            own = (hosts[0] if len(hosts) == 1 else ':is(' + ', '.join(sorted(set(hosts))) + ')') + ' '
        if GLOBAL_FILE[0] or not own:
            outs.append(with_excl(f'{pfx_for(p)} {p}'))
        elif IN_FAMILY[0]:
            # Campaigns / Contracts rules stay inside their own component
            outs.append(with_excl(f'{pfx_for(p)} {own}{p}'))
        elif FAMILY_VOCAB & set(re.findall(r'\.([A-Za-z][\w-]*)', p)):
            # This rule uses a class name that Campaigns / Contracts also use (.head, .steps, .title ...).
            # It still applies everywhere it did, except inside those pages, where it only reaches its own component.
            outs.append(with_excl(f'{pfx_for(p)} {own}{p}'))
            outs.append(with_excl(f'{pfx_for(p)} {p}', FAMILY_NOT))
        else:
            outs.append(with_excl(f'{pfx_for(p)} {p}'))
    return outs


def decls_of(body):
    for d in split_top(body, ';'):
        if ':' not in d:
            continue
        prop, val = d.split(':', 1)
        prop, val = prop.strip(), val.strip()
        imp = ''
        if val.endswith('!important'):
            val, imp = val[:-10].strip(), ' !important'
        yield prop, val, imp


def emit(nodes, hosts, indent=''):
    lines = []
    for node in nodes:
        if node[0] == 'rule':
            _, sel, body = node
            if '${' in body:
                continue
            ds = []
            for prop, val, imp in decls_of(body):
                dv = dark_value(prop, val)
                if dv is not None:
                    ds.append(f'{prop}: {dv}{imp}')
            if not ds:
                continue
            sels = prefix_selector(sel, hosts)
            if not sels:
                continue
            lines.append(indent + ',\n'.join(indent + s for s in sels).lstrip() + ' { ' + '; '.join(ds) + '; }')
        else:
            inner = emit(node[2], hosts, indent + '  ')
            if inner:
                lines.append(f'{indent}{node[1]} {{\n' + '\n'.join(inner) + f'\n{indent}}}')
    return lines


# ---- collect sources ---------------------------------------------------------
style_arr = re.compile(r'styles\s*:\s*\[\s*((?:`(?:[^`\\]|\\.)*`\s*,?\s*)+)\]')
style_str = re.compile(r'styles\s*:\s*(`(?:[^`\\]|\\.)*`)')
tick = re.compile(r'`((?:[^`\\]|\\.)*)`')
sel_re = re.compile(r"selector\s*:\s*'([^']+)'")
url_re = re.compile(r"styleUrls?\s*:\s*\[?\s*'([^']+)'")

css_hosts = {}  # css path -> component tags that include it
ts_files, css_files = [], []
for dp, _, fs in os.walk(ROOT):
    for f in fs:
        p = os.path.join(dp, f).replace(os.sep, '/')
        if any(s in p for s in SKIP_FILES):
            continue
        if f.endswith('.ts'):
            ts_files.append(p)
        elif f.endswith('.css'):
            css_files.append(p)

for p in ts_files:
    t = open(p, encoding='utf-8').read()
    sm = sel_re.search(t)
    for u in re.findall(r"styleUrls?\s*:\s*\[?([^\]\n]*)", t):
        for name in re.findall(r"'([^']+\.css)'", u):
            full = os.path.normpath(os.path.join(os.path.dirname(p), name)).replace(os.sep, '/')
            if sm:
                css_hosts.setdefault(full, []).append(sm.group(1))

for _p in ts_files + css_files + [os.path.join(ROOT, 'styles', 'dark.css')]:
    collect_defined(open(_p, encoding='utf-8').read())

_pages = []
for p in ts_files:
    if not any(d in p for d in FAMILY_DIRS):
        continue
    t = open(p, encoding='utf-8').read()
    sm = sel_re.search(t)
    if sm and sm.group(1).endswith('-page'):
        _pages.append(sm.group(1))
    for m in re.finditer(r'class="([^"]*)"', t):
        FAMILY_VOCAB.update(c for c in m.group(1).split() if re.fullmatch(r'[A-Za-z][\w-]*', c))
    FAMILY_VOCAB.update(re.findall(r'\[class\.([A-Za-z][\w-]*)\]', t))
FAMILY_NOT = ':not(:is(' + ', '.join(sorted(_pages)) + ') *)'

blocks = []   # (label, css text, hosts)
for p in sorted(ts_files):
    t = open(p, encoding='utf-8').read()
    sm = sel_re.search(t)
    hosts = [sm.group(1)] if sm else []
    chunks = []
    for m in style_arr.finditer(t):
        chunks += tick.findall(m.group(1))
    for m in style_str.finditer(t):
        chunks += tick.findall(m.group(1))
    chunks += re.findall(r'<style[^>]*>([\s\S]*?)</style>', t)
    for c_ in chunks:
        blocks.append((p, c_, hosts))
for p in sorted(css_files):
    t = open(p, encoding='utf-8').read()
    blocks.append((p, t, css_hosts.get(os.path.normpath(p).replace(os.sep, '/'), [])))

out = ['/* GENERATED by scripts/gen-dark-theme.py from the existing light styles. Do not edit by hand.',
       '   Every rule is scoped under :root[data-theme=\'dark\'], so light mode is never affected. */']
count = 0
for label, text, hosts in blocks:
    GLOBAL_FILE[0] = label.endswith(('styles.css', 'modern.css'))
    IN_FAMILY[0] = any(d in label.replace(os.sep, '/') for d in FAMILY_DIRS)
    rules = emit(parse_blocks(strip_comments(text)), hosts)
    if rules:
        count += len(rules)
        out.append(f'\n/* {os.path.relpath(label, ROOT).replace(os.sep, "/")} */')
        out += rules

# ---- inline style="" attributes in templates ---------------------------------
inline = {}
style_attr = re.compile(r'style="([^"]*)"')
for p in ts_files + [os.path.join(ROOT, 'index.html')]:
    t = open(p, encoding='utf-8').read()
    for m in style_attr.finditer(t):
        if '{{' in m.group(1):
            continue
        for piece in m.group(1).split(';'):
            if ':' not in piece:
                continue
            prop, val = piece.split(':', 1)
            dv = dark_value(prop.strip(), val.strip())
            if dv is not None:
                inline[piece.strip()] = (prop.strip(), dv)
for piece, (prop, dv) in sorted(inline.items()):
    out.append(f'{PFX} [style*="{piece}"]{EXCL} {{ {prop}: {dv} !important; }}')

os.makedirs(os.path.dirname(OUT), exist_ok=True)
open(OUT, 'w', encoding='utf-8', newline='\n').write('\n'.join(out) + '\n')
print('rules', count, 'inline', len(inline), 'bytes', os.path.getsize(OUT))
