// Fails if a colour literal is written outside the design tokens file. Usage: node frontend/scripts/check-colors.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', 'src');
const allow = ['styles/tokens.css', 'preview/', '.spec.ts', 'musubi-logo', 'signin-transition', 'pages/login', 'pages/sign', 'signature-pad', 'rich-text-editor','email-frame', 'email-preview', 'email-html-renderer'];
// white overlays (spinners/text on coloured fills) are allowed; signature ink and editor defaults are real document colours
const re = /#[0-9a-fA-F]{3,8}\b|rgba?\(\s*(?!255\s*,\s*255\s*,\s*255)\d/g;
let bad = 0;
(function walk(d) {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name), rel = p.replace(/\\/g, '/');
    if (f.isDirectory()) { walk(p); continue; }
    if (!/\.(ts|css|html)$/.test(f.name) || allow.some(a => rel.includes(a))) continue;
    const lines = fs.readFileSync(p, 'utf8').split(/\r?\n/);
    lines.forEach((l, i) => { const m = l.match(re); if (m && !/shadow|&#\d|href="#|url\(#|\/\/.*#/.test(l)) { bad++; console.log(`${path.relative(root, p)}:${i + 1}  ${l.trim().slice(0, 100)}`); } });
  }
})(root);
console.log(bad ? `\n${bad} colour literal(s) outside tokens.css` : 'OK: no colour literals outside tokens.css');
process.exit(bad ? 1 : 0);
