/**
 * Finds user-facing English literals that never go through t().
 *
 * Heuristic, so it reports candidates for human review rather than verdicts.
 * It looks at:
 *   - text children of <Text>, <TextInput>, <SectionTitle>, <ChapterHeader>
 *   - accessibilityLabel / placeholder / title / label / message props
 *   - TextWidget `text="..."` in the home-screen widgets
 *
 * It deliberately ignores short lowercase tokens, URLs, pure numbers and a
 * small allowlist of product, provider and unit names.
 *
 * Run: npm run audit:hardcoded
 * Exit code 1 when anything is found, so CI can gate on it.
 */
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const dirs = ['components', 'screens', 'hooks', 'utils', 'widget', 'tasks', 'api'];

const TEXTY = new Set(['Text', 'TextInput', 'SectionTitle', 'ChapterHeader', 'TextWidget']);
const LABEL_ATTRS = new Set(['accessibilityLabel', 'placeholder', 'title', 'label', 'message', 'text']);
const ALLOWED = new Set([
  'MU Weather',
  'Open-Meteo',
  'RainViewer',
  'MeteoAlarm',
  'Environment Canada',
  'NOAA',
  'NWS',
  'ECMWF',
  'GFS',
  'ICON',
  'JMA',
  'CAPE',
  'UV',
  'AQI',
]);

const findings = [];

function report(sf, node, reason, text) {
  const value = text.replace(/\s+/g, ' ').trim();
  if (!value) return;
  if (!/[A-Za-z]{3}/.test(value)) return;
  if (ALLOWED.has(value)) return;
  if (/^(https?:|mailto:)/.test(value)) return;
  if (/^[a-z][a-z0-9_\-]*$/.test(value)) return;
  const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
  findings.push({
    file: path.relative(root, sf.fileName).replace(/\\/g, '/'),
    line: line + 1,
    reason,
    text: value,
  });
}

function analyze(file) {
  const source = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );

  function visit(node) {
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const opening = ts.isJsxElement(node) ? node.openingElement : node;
      const name = ts.isIdentifier(opening.tagName) ? opening.tagName.text : null;

      if (ts.isJsxElement(node) && name && TEXTY.has(name)) {
        for (const child of node.children) {
          if (ts.isJsxText(child)) report(sf, child, `<${name}> text`, child.text);
          else if (ts.isJsxExpression(child) && child.expression && ts.isStringLiteral(child.expression)) {
            report(sf, child, `<${name}> text`, child.expression.text);
          }
        }
      }

      for (const attr of opening.attributes.properties) {
        if (!ts.isJsxAttribute(attr)) continue;
        const attrName = ts.isIdentifier(attr.name) ? attr.name.text : null;
        if (!attrName || !LABEL_ATTRS.has(attrName)) continue;
        if (!attr.initializer || !ts.isStringLiteral(attr.initializer)) continue;
        report(sf, attr, attrName, attr.initializer.text);
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(sf);
}

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.') || entry.name === 'tests' || entry.name === '__tests__') {
        continue;
      }
      walk(full);
      continue;
    }
    if (!/\.(ts|tsx)$/.test(entry.name)) continue;
    if (/\.test\.|\.d\.ts$/.test(entry.name)) continue;
    analyze(full);
  }
}

for (const dir of dirs) {
  const full = path.join(root, dir);
  if (fs.existsSync(full)) walk(full);
}

const byFile = new Map();
for (const finding of findings) {
  if (!byFile.has(finding.file)) byFile.set(finding.file, []);
  byFile.get(finding.file).push(finding);
}

for (const [file, rows] of [...byFile.entries()].sort((a, b) => b[1].length - a[1].length)) {
  console.log(`\n${file} (${rows.length})`);
  for (const row of rows) console.log(`  ${row.line}: [${row.reason}] ${JSON.stringify(row.text)}`);
}

if (findings.length === 0) {
  console.log('PASS: no hardcoded user-facing strings found outside the catalogs.');
} else {
  console.log(`\nFAIL: ${findings.length} candidate(s) in ${byFile.size} file(s).`);
  process.exitCode = 1;
}
