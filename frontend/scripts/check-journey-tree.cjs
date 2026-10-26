/* Checks the journey tree model: tree <-> step list conversion, editing rules and validation.
 * Run with: npm run check:journey */
const assert = require('assert');
const { execSync } = require('child_process');
const os = require('os');
const path = require('path');

// Compile the (pure) tree model to a temp folder, then run the checks against it.
const out = path.join(os.tmpdir(), 'econz-journey-tree-check');
const source = path.join(__dirname, '..', 'src', 'app', 'features', 'campaigns', 'journey', 'journey-tree.ts');
execSync(`npx tsc --target es2022 --module commonjs --moduleResolution node --skipLibCheck --outDir "${out}" "${source}"`,
  { cwd: path.join(__dirname, '..'), stdio: 'inherit' });
const T = require(path.join(out, 'journey', 'journey-tree.js'));

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('ok  ' + name); };

const GOTO = step => ({ action: 'GOTO', step });
const CONT = { action: 'CONTINUE', step: null };
const END = { action: 'END', step: null };

// The journey from the design preview: welcome > wait > clicked? ...
const FIXTURE = {
  stopOnReply: true,
  steps: [
    { type: 'SEND_EMAIL', emailId: 'e1' },
    { type: 'WAIT', waitMinutes: 2880 },
    { type: 'CONDITION', check: 'CLICKED', onMatch: CONT, onNoMatch: GOTO(8) },
    { type: 'SEND_EMAIL', emailId: 'e2' },
    { type: 'WAIT', waitMinutes: 1440 },
    { type: 'CONDITION', check: 'REPLIED', onMatch: END, onNoMatch: CONT },
    { type: 'SEND_EMAIL', emailId: 'e3' },
    { type: 'END' },
    { type: 'SEND_EMAIL', emailId: 'e4' },
    { type: 'WAIT', waitMinutes: 4320 },
    { type: 'CONDITION', check: 'OPENED', onMatch: CONT, onNoMatch: END },
    { type: 'SEND_EMAIL', emailId: 'e5' },
    { type: 'END' }
  ]
};

test('a saved journey survives list -> tree -> list unchanged', () => {
  const back = T.flatten(T.unflatten(FIXTURE));
  assert.deepStrictEqual(JSON.parse(JSON.stringify(back)), JSON.parse(JSON.stringify(FIXTURE)));
});

test('unflatten builds the expected tree and remembers step positions', () => {
  const tree = T.unflatten(FIXTURE);
  assert.strictEqual(tree.roots.length, 3);
  const cond = tree.roots[2];
  assert.strictEqual(cond.type, 'CONDITION');
  assert.deepStrictEqual(cond.yes.map(n => n.type), ['SEND_EMAIL', 'WAIT', 'CONDITION']);
  assert.deepStrictEqual(cond.no.map(n => n.type), ['SEND_EMAIL', 'WAIT', 'CONDITION']);
  assert.strictEqual(cond.no[0].index, 8);
  assert.strictEqual(cond.yes[2].yes.length, 0);
  assert.strictEqual(cond.yes[2].no[0].emailId, 'e3');
  assert.strictEqual(cond.no[2].yes[0].emailId, 'e5');
});

test('an empty journey is an empty tree and flattens to nothing', () => {
  assert.strictEqual(T.unflatten(null).roots.length, 0);
  assert.strictEqual(T.flatten(T.emptyTree()).steps.length, 0);
});

test('two branches that rejoin cannot be drawn as a tree and are reported', () => {
  const merged = { stopOnReply: true, steps: [
    { type: 'SEND_EMAIL', emailId: 'a' },
    { type: 'CONDITION', check: 'OPENED', onMatch: GOTO(3), onNoMatch: GOTO(3) },
    { type: 'END' },
    { type: 'SEND_EMAIL', emailId: 'b' }
  ] };
  assert.throws(() => T.unflatten(merged), T.UnsupportedJourneyError);
});

test('wait values round-trip with a sensible unit', () => {
  assert.deepStrictEqual(T.splitMinutes(2880), { value: 2, unit: 'days' });
  assert.deepStrictEqual(T.splitMinutes(120), { value: 2, unit: 'hours' });
  assert.deepStrictEqual(T.splitMinutes(45), { value: 45, unit: 'minutes' });
  const n = T.newNode('WAIT');
  n.waitValue = 3; n.waitUnit = 'hours';
  assert.strictEqual(T.waitMinutes(n), 180);
});

// ─── Random trees ────────────────────────────────────────────────────────────

let seed = 12345;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
let emailCounter = 0;

function randomChain(depth) {
  const chain = [];
  const len = Math.floor(rnd() * 4);
  for (let i = 0; i < len; i++) {
    const r = rnd();
    if (r < 0.45) { const n = T.newNode('SEND_EMAIL'); n.emailId = 'm' + (emailCounter++); chain.push(n); }
    else if (r < 0.8) { const n = T.newNode('WAIT'); n.waitValue = 1 + Math.floor(rnd() * 5); n.waitUnit = ['minutes', 'hours', 'days'][Math.floor(rnd() * 3)]; chain.push(n); }
    else if (depth < 3) {
      const n = T.newNode('CONDITION');
      n.check = ['OPENED', 'CLICKED', 'REPLIED', 'NOT_OPENED'][Math.floor(rnd() * 4)];
      n.yes = randomChain(depth + 1);
      n.no = randomChain(depth + 1);
      chain.push(n);
      break; // a condition ends its chain
    }
  }
  return chain;
}

/** Every route a contact can take through the tree, as a list of step descriptions. */
function treePaths(chain, prefix = []) {
  const path = [...prefix];
  for (let i = 0; i < chain.length; i++) {
    const n = chain[i];
    if (n.type === 'CONDITION') {
      path.push('C:' + n.check);
      return [...treePaths(n.yes, [...path, 'yes']), ...treePaths(n.no, [...path, 'no'])];
    }
    path.push(n.type === 'SEND_EMAIL' ? 'S:' + n.emailId : 'W:' + T.waitMinutes(n));
  }
  return [path.concat('END')];
}

/** The same routes, read from the flat list the engine runs. */
function listPaths(steps) {
  const results = [];
  const run = (index, path) => {
    for (let i = index; ; ) {
      if (i >= steps.length) { results.push([...path, 'END']); return; }
      const s = steps[i];
      if (s.type === 'END') { results.push([...path, 'END']); return; }
      if (s.type === 'SEND_EMAIL') { path = [...path, 'S:' + s.emailId]; i++; continue; }
      if (s.type === 'WAIT') { path = [...path, 'W:' + s.waitMinutes]; i++; continue; }
      const next = t => t.action === 'END' ? null : t.action === 'GOTO' ? t.step : i + 1;
      const base = [...path, 'C:' + s.check];
      for (const [label, t] of [['yes', s.onMatch], ['no', s.onNoMatch]]) {
        const to = next(t);
        if (to === null) results.push([...base, label, 'END']); else run(to, [...base, label]);
      }
      return;
    }
  };
  run(0, []);
  return results;
}

const strip = chain => chain.map(n => ({ type: n.type, emailId: n.emailId, waitMinutes: n.type === 'WAIT' ? T.waitMinutes(n) : 0,
  check: n.type === 'CONDITION' ? n.check : null, yes: strip(n.yes), no: strip(n.no) }));

test('random trees: the flat list is valid, runs the same routes, and reads back to the same tree', () => {
  for (let k = 0; k < 400; k++) {
    emailCounter = 0;
    const tree = { stopOnReply: true, roots: randomChain(0) };
    if (tree.roots.length === 0) continue;
    const def = T.flatten(tree);
    // Every jump goes forward and lands inside the list.
    def.steps.forEach((s, i) => {
      for (const t of [s.onMatch, s.onNoMatch]) {
        if (t && t.action === 'GOTO') assert.ok(t.step > i && t.step < def.steps.length, 'bad jump at ' + i);
      }
    });
    // Same routes through both representations.
    const a = treePaths(tree.roots).map(p => p.join('>')).sort();
    const b = listPaths(def.steps).map(p => p.join('>')).sort();
    assert.deepStrictEqual(b, a);
    // And the list reads back as the same tree.
    const back = T.unflatten(def);
    assert.deepStrictEqual(strip(back.roots), strip(tree.roots));
    assert.deepStrictEqual(JSON.parse(JSON.stringify(T.flatten(back))), JSON.parse(JSON.stringify(def)));
  }
});

test('normalize moves steps dropped after a condition into its Yes branch', () => {
  const c = T.newNode('CONDITION');
  const s1 = T.newNode('SEND_EMAIL'); const s2 = T.newNode('WAIT');
  const chain = [c, s1, s2];
  T.normalize(chain);
  assert.deepStrictEqual(chain, [c]);
  assert.deepStrictEqual(c.yes, [s1, s2]);
});

test('normalize keeps a condition that is already last', () => {
  const s = T.newNode('SEND_EMAIL'); const c = T.newNode('CONDITION');
  const chain = [s, c];
  T.normalize(chain);
  assert.deepStrictEqual(chain, [s, c]);
});

test('containsChain stops a step being dropped into its own branches', () => {
  const c = T.newNode('CONDITION'); const inner = T.newNode('CONDITION');
  c.yes.push(inner);
  assert.ok(T.containsChain(c, c.yes));
  assert.ok(T.containsChain(c, inner.no));
  assert.ok(!T.containsChain(inner, c.yes));
});

test('analyze reports what is wrong, per step', () => {
  const s = T.newNode('SEND_EMAIL');
  const c = T.newNode('CONDITION');
  const a = T.analyze({ stopOnReply: true, roots: [s, c] });
  assert.ok(a.byNode.get(s.id).some(i => i.level === 'error'), 'send without an email');
  assert.ok(a.byNode.get(c.id).some(i => i.level === 'warn'), 'check straight after sending');
  assert.ok(a.errors >= 1);

  const w = T.newNode('WAIT'); w.waitValue = 2; w.waitUnit = 'days';
  const s2 = T.newNode('SEND_EMAIL'); s2.emailId = 'x';
  const c2 = T.newNode('CONDITION');
  const ok = T.analyze({ stopOnReply: true, roots: [s2, w, c2] });
  assert.strictEqual(ok.errors, 0);
  assert.strictEqual(ok.warnings, 0);
  assert.strictEqual(ok.steps, 3);
  assert.strictEqual(ok.conditions, 1);

  const bad = T.analyze({ stopOnReply: true, roots: [T.newNode('WAIT')] });
  assert.ok(bad.general.some(i => i.level === 'error'), 'must start with an email');
  assert.ok(T.analyze(T.emptyTree()).general.length === 1);
});

test('the same email cannot be sent twice', () => {
  const a = T.newNode('SEND_EMAIL'); a.emailId = 'x';
  const b = T.newNode('SEND_EMAIL'); b.emailId = 'x';
  const r = T.analyze({ stopOnReply: true, roots: [a, b] });
  assert.ok(r.byNode.get(b.id).some(i => i.level === 'error'));
});

console.log('\n' + passed + ' tests passed');
