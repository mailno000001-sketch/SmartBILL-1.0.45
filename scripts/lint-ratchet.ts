
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const BASELINE_PATH = join(ROOT, '.lint-ratchet.json');

interface EslintFileResult {
  filePath: string;
  errorCount: number;
  warningCount: number;
  messages: { ruleId: string | null; severity: number }[];
}

interface Baseline {
  warningCount: number;
  updatedAt: string;
  note?: string;
}

function fail(msg: string): never {
  console.error(`\n[lint-ratchet] FAIL — ${msg}`);
  process.exit(1);
}

let raw: string;
try {
  raw = execFileSync('bunx', ['eslint', '.', '--format', 'json'], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  }).toString();
} catch (err) {
  const e = err as { stdout?: string | Buffer; status?: number };
  if (e.stdout) {
    raw = e.stdout.toString();
  } else {
    fail(`eslint invocation failed (status ${e.status ?? 'unknown'})`);
  }
}

let results: EslintFileResult[];
try {
  results = JSON.parse(raw) as EslintFileResult[];
} catch {
  fail('could not parse eslint JSON output');
}

let totalErrors = 0;
let totalWarnings = 0;
const byRule = new Map<string, number>();
for (const file of results) {
  totalErrors += file.errorCount;
  totalWarnings += file.warningCount;
  for (const msg of file.messages) {
    if (msg.severity === 2) {
      const key = msg.ruleId ?? '(eslint core)';
      byRule.set(key, (byRule.get(key) ?? 0) + 1);
    }
  }
}
const warnByRule = new Map<string, number>();
for (const file of results) {
  for (const msg of file.messages) {
    if (msg.severity === 1) {
      const key = msg.ruleId ?? '(eslint core)';
      warnByRule.set(key, (warnByRule.get(key) ?? 0) + 1);
    }
  }
}

if (totalErrors > 0) {
  console.error(`\n[lint-ratchet] ${totalErrors} ERROR(S) present — fix these first; the ratchet never passes a tree with errors.`);
  for (const [rule, n] of [...byRule.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)) {
    console.error(`  ${String(n).padStart(5)}  ${rule}`);
  }
  process.exit(1);
}

const args = process.argv.slice(2);
const UPDATE = args.includes('--update');

let baseline: Baseline | null = null;
if (existsSync(BASELINE_PATH)) {
  try {
    baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8')) as Baseline;
  } catch {
    fail(`baseline file ${'.lint-ratchet.json'} is not valid JSON — fix or delete it, then re-baseline`);
  }
}

if (UPDATE) {
  const noteIdx = args.indexOf('--note');
  const note = noteIdx >= 0 ? args[noteIdx + 1] : undefined;
  const next: Baseline = { warningCount: totalWarnings, updatedAt: new Date().toISOString(), ...(note ? { note } : {}) };
  writeFileSync(BASELINE_PATH, `${JSON.stringify(next, null, 2)}\n`);
  const prev = baseline ? ` (was ${baseline.warningCount})` : '';
  console.log(`[lint-ratchet] baseline updated${prev}: ${totalWarnings} warnings — commit .lint-ratchet.json together with the change that moved the number`);
  process.exit(0);
}

if (!baseline) {
  fail(`no baseline found — run \`bun run lint:ratchet -- --update\` once to record the current count (${totalWarnings} warnings), commit the file, and never let the number rise again`);
}

if (totalWarnings > baseline.warningCount) {
  const delta = totalWarnings - baseline.warningCount;
  console.error(`\n[lint-ratchet] WARNING COUNT ROSE: ${totalWarnings} > ${baseline.warningCount} (+${delta}, baseline set ${baseline.updatedAt})`);
  console.error('Top warning rules right now:');
  for (const [rule, n] of [...warnByRule.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)) {
    console.error(`  ${String(n).padStart(5)}  ${rule}`);
  }
  console.error('\nFix the new warnings, or if the increase is deliberate run:\n  bun run lint:ratchet -- --update --note "why"\nand explain the bump in your commit message.');
  process.exit(1);
}

if (totalWarnings < baseline.warningCount) {
  console.log(`[lint-ratchet] PASS — ${totalWarnings} warnings (baseline ${baseline.warningCount}). Improvement available: tighten the baseline with`);
  console.log('  bun run lint:ratchet -- --update --note "tighten after <change>"');
} else {
  console.log(`[lint-ratchet] PASS — ${totalWarnings} warnings (baseline ${baseline.warningCount})`);
}
