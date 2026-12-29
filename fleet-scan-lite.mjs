#!/usr/bin/env node
// Republic Ops - Single-Instance OpenAI Model-Retirement Scanner (Free)
// Zero dependencies. Node.js 18+. Read-only: reads exported n8n workflow JSON files and prints a report.
// It never connects to n8n, never calls any model API, and never writes to a workflow.
//
// Usage:
//   node fleet-scan-lite.mjs <workflow.json | directory> [--format markdown|json] [--out <file>] [--today YYYY-MM-DD]
//
// Exit codes: 0 = scan completed, 1 = usage error, 2 = input error (missing path, malformed JSON, no workflow files)

import fs from 'node:fs';
import path from 'node:path';

export const VERSION = '1.0.0';
export const SOURCE = 'https://platform.openai.com/docs/deprecations (checked 2026-12-27)';

// Dated list of OpenAI API shutdowns. Edit this table when OpenAI announces changes.
export const RETIRING_MODELS = [
  { id: 'tts-1', shutdown: '2027-01-06', replacement: 'gpt-realtime-2.1-mini (Realtime API; not /v1/audio/speech)' },
  { id: 'tts-1-hd', shutdown: '2027-01-06', replacement: 'gpt-realtime-2.1-mini (Realtime API; not /v1/audio/speech)' },
  { id: 'gpt-4o-mini-tts', shutdown: '2027-01-06', replacement: 'gpt-realtime-2.1-mini (Realtime API; not /v1/audio/speech)' },
  { id: 'gpt-4o', shutdown: '2027-01-14', replacement: 'gpt-6-luna' },
  { id: 'gpt-4o-mini', shutdown: '2027-01-14', replacement: 'gpt-6-luna' },
  { id: 'gpt-4.1', shutdown: '2027-01-14', replacement: 'gpt-6-luna' },
  { id: 'gpt-4.1-mini', shutdown: '2027-01-14', replacement: 'gpt-6-luna' },
  { id: 'gpt-realtime', shutdown: '2027-01-20', replacement: 'gpt-realtime-2.1' },
  { id: 'gpt-4o-realtime', shutdown: '2027-01-20', replacement: 'gpt-realtime-2.1' },
  { id: 'gpt-realtime-mini', shutdown: '2027-01-20', replacement: 'gpt-realtime-2.1-mini' },
  { id: 'gpt-4o-mini-realtime', shutdown: '2027-01-20', replacement: 'gpt-realtime-2.1-mini' },
  { id: 'gpt-audio', shutdown: '2027-01-20', replacement: 'gpt-audio-1.5' },
  { id: 'gpt-4o-audio', shutdown: '2027-01-20', replacement: 'gpt-audio-1.5' },
  { id: 'gpt-audio-mini', shutdown: '2027-01-20', replacement: 'gpt-audio-1.5' },
  { id: 'gpt-4o-mini-audio', shutdown: '2027-01-20', replacement: 'gpt-audio-1.5' },
  { id: 'gpt-5.5-cyber-preview', shutdown: '2027-02-01', replacement: 'the most capable cyber model available to you' },
  { id: 'gpt-image-2', shutdown: '2027-02-10', replacement: 'gpt-image-2.6-sunburst or gpt-image-2.6-flare' },
  { id: 'whisper-1', shutdown: '2027-02-26', replacement: 'gpt-live-transcribe or gpt-transcribe' },
  { id: 'gpt-4o-transcribe', shutdown: '2027-02-26', replacement: 'gpt-live-transcribe or gpt-transcribe' },
  { id: 'gpt-4o-mini-transcribe', shutdown: '2027-02-26', replacement: 'gpt-live-transcribe or gpt-transcribe' },
  { id: 'gpt-4o-transcribe-diarize', shutdown: '2027-02-26', replacement: 'gpt-live-transcribe or gpt-transcribe' },
  { id: 'gpt-5.3-codex', shutdown: '2027-04-01', replacement: 'gpt-6.2-sol' },
  { id: 'gpt-5.4-nano', shutdown: '2027-04-01', replacement: 'gpt-6-luna' },
  { id: 'gpt-5.1', shutdown: '2027-04-01', replacement: 'gpt-6.2-sol' },
  { id: 'gpt-realtime-2', shutdown: '2027-06-01', replacement: 'gpt-realtime-2.1' },
  { id: 'gpt-live-1', shutdown: '2027-06-01', replacement: 'gpt-live-1.1' },
];

// Already shut down (past deprecations). Any hit here is already broken.
export const SHUTDOWN_MODELS = [
  { id: 'gpt-5', shutdown: '2026-12-11', replacement: 'gpt-6.2-sol' },
  { id: 'gpt-5-mini', shutdown: '2026-12-11', replacement: 'gpt-6.1-terra' },
  { id: 'gpt-5-nano', shutdown: '2026-12-11', replacement: 'gpt-6-luna' },
  { id: 'gpt-5-pro', shutdown: '2026-12-11', replacement: 'gpt-6.2-sol' },
  { id: 'o3', shutdown: '2026-12-11', replacement: 'gpt-6.2-sol' },
  { id: 'o3-pro', shutdown: '2026-12-11', replacement: 'gpt-6.2-sol' },
  { id: 'gpt-image-1-mini', shutdown: '2026-12-01', replacement: 'gpt-image-2.6-sunburst or gpt-image-2.6-flare' },
  { id: 'gpt-image-1.5', shutdown: '2026-12-01', replacement: 'gpt-image-2.6-sunburst or gpt-image-2.6-flare' },
  { id: 'chatgpt-image-latest', shutdown: '2026-12-01', replacement: 'gpt-image-2.6-sunburst or gpt-image' },
];

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_FILES = 5000;
const MAX_DEPTH = 12;

export function normalizeModelId(raw) {
  let s = String(raw ?? '').trim().toLowerCase();
  s = s.replace(/^openai\//, '').replace(/^ft:/, '');
  // fine-tuned ids look like ft:gpt-4o-mini:org:name:id -> base model follows the prefix
  if (s.includes(':')) s = s.split(':')[0];
  return s;
}

// Candidate ids: the id itself, without a trailing -YYYY-MM-DD snapshot date,
// and either of those without a trailing -preview (e.g. gpt-4o-realtime-preview-2024-12-17).
export function modelCandidates(id) {
  const out = [id];
  const dated = id.match(/^(.*)-(\d{4}-\d{2}-\d{2})$/);
  if (dated) out.push(dated[1]);
  for (const c of [...out]) if (c.endsWith('-preview') && c.length > 8) out.push(c.slice(0, -8));
  return [...new Set(out)];
}

export function lookupModel(raw) {
  const id = normalizeModelId(raw);
  if (!id) return null;
  const cands = modelCandidates(id);
  for (const [list, status] of [[RETIRING_MODELS, 'retiring'], [SHUTDOWN_MODELS, 'shutdown']]) {
    for (const m of list) {
      if (cands.includes(m.id)) return { ...m, status, matched: id };
    }
  }
  return null;
}

function isExpression(v) {
  return typeof v === 'string' && v.trimStart().startsWith('=');
}

function looksLikeModelKey(key) {
  return /^(model|modelid|model_id|modelname|model_name|chatmodel|deployment|deploymentname)$/i.test(key);
}

// Collect model references from one node. Returns [{ value, where, dynamic }]
export function collectModelRefs(node) {
  const refs = [];
  const seen = new Set();
  const push = (value, where, dynamic, modelField = false) => {
    const k = where + '|' + String(value);
    if (seen.has(k)) return;
    seen.add(k);
    refs.push({ value, where, dynamic, modelField });
  };
  const walk = (val, keyPath, parentKey) => {
    if (val === null || val === undefined) return;
    if (typeof val === 'string') {
      if (parentKey && looksLikeModelKey(parentKey)) {
        push(val, keyPath, isExpression(val), true);
      } else if (!isExpression(val)) {
        // literal model ids embedded in URLs or JSON bodies, e.g. HTTP Request to api.openai.com
        const re = /\b(ft:)?(gpt-[a-z0-9.\-]+|o3(?:-[a-z0-9.\-]+)?|whisper-1|tts-1(?:-hd)?|chatgpt-[a-z0-9.\-]+)\b/gi;
        let m;
        while ((m = re.exec(val))) push(m[0], keyPath, false);
      } else {
        push(val, keyPath, true); // expression outside a model field: checked for literal ids below
      }
      return;
    }
    if (typeof val !== 'object') return;
    if (Array.isArray(val)) { val.forEach((v, i) => walk(v, keyPath + '[' + i + ']', parentKey)); return; }
    // name/value pair, e.g. HTTP Request bodyParameters/queryParameters: { name: "model", value: "={{ $json.selected_ai }}" }
    if (typeof val.name === 'string' && looksLikeModelKey(val.name.trim().replace(/^=/, '')) && 'value' in val && val.__rl !== true) {
      const v = val.value;
      if (typeof v === 'string') { push(v, keyPath + '.value', isExpression(v), true); return; }
      if (typeof v === 'number') { push(String(v), keyPath + '.value', false, true); return; }
      if (v && typeof v === 'object' && typeof v.value === 'string') { push(v.value, keyPath + '.value.value', isExpression(v.value), true); return; }
    }
    // resource locator: { "__rl": true, "value": "gpt-4o", "mode": "list" }
    if (val.__rl === true && parentKey && looksLikeModelKey(parentKey)) {
      const v = val.value;
      if (typeof v === 'string') push(v, keyPath + '.value', isExpression(v) || val.mode === 'expression', true);
      return;
    }
    for (const [k, v] of Object.entries(val)) walk(v, keyPath ? keyPath + '.' + k : k, k);
  };
  walk(node.parameters ?? {}, 'parameters', null);
  return refs;
}

export function scanWorkflow(wf, fileLabel) {
  const findings = [];
  const nodes = Array.isArray(wf.nodes) ? wf.nodes : [];
  const wfName = typeof wf.name === 'string' ? wf.name : path.basename(fileLabel);
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    if (node.type === 'n8n-nodes-base.stickyNote') continue;
    const disabled = node.disabled === true;
    for (const ref of collectModelRefs(node)) {
      if (ref.dynamic) {
        // An expression can still contain a literal fallback, e.g. ={{ $json.model || 'gpt-4o' }}
        const literals = String(ref.value).match(/['"`]([a-z0-9.:\-]+)['"`]/gi) || [];
        let foundLiteral = false;
        for (const lit of literals) {
          const hit = lookupModel(lit.slice(1, -1));
          if (hit) {
            foundLiteral = true;
            findings.push(mk(wfName, fileLabel, node, hit, lit.slice(1, -1), ref.where, disabled, 'expression-literal'));
          }
        }
        if (!foundLiteral && (ref.modelField || (/(model|\$json|\$node|\$\()/i.test(String(ref.value)) && /model/i.test(ref.where + ' ' + ref.value)))) {
          findings.push({
            workflow: wfName, file: fileLabel, node: node.name ?? '(unnamed)', node_type: node.type ?? '',
            kind: 'dynamic-model', severity: 'review', model: String(ref.value).slice(0, 160),
            shutdown: null, replacement: null, where: ref.where, disabled,
            note: 'Model ID is chosen at runtime. Open the node and check which model it resolves to.',
          });
        }
        continue;
      }
      const hit = lookupModel(ref.value);
      if (hit) findings.push(mk(wfName, fileLabel, node, hit, ref.value, ref.where, disabled, 'literal'));
    }
  }
  return { workflow: wfName, file: fileLabel, active: wf.active === true, nodes: nodes.length, findings };
}

function mk(wfName, fileLabel, node, hit, value, where, disabled, how) {
  return {
    workflow: wfName, file: fileLabel, node: node.name ?? '(unnamed)', node_type: node.type ?? '',
    kind: hit.status === 'shutdown' ? 'model-already-shutdown' : 'retiring-model',
    severity: hit.status === 'shutdown' ? 'critical' : (hit.shutdown <= '2027-01-14' ? 'high' : 'medium'),
    model: String(value), shutdown: hit.shutdown, replacement: hit.replacement, where, disabled, how,
    note: hit.status === 'shutdown' ? 'This model is already shut down.' : 'Retires on ' + hit.shutdown + '. Suggested replacement: ' + hit.replacement + '.',
  };
}

export function extractWorkflows(parsed) {
  if (Array.isArray(parsed)) return parsed.filter((w) => w && typeof w === 'object' && Array.isArray(w.nodes));
  if (parsed && typeof parsed === 'object') {
    if (Array.isArray(parsed.nodes)) return [parsed];
    if (Array.isArray(parsed.data)) return parsed.data.filter((w) => w && Array.isArray(w.nodes));
    if (Array.isArray(parsed.workflows)) return parsed.workflows.filter((w) => w && Array.isArray(w.nodes));
  }
  return null;
}

export function listJsonFiles(target) {
  const st = fs.statSync(target);
  if (st.isFile()) return [target];
  if (!st.isDirectory()) throw new Error('not a file or directory: ' + target);
  const out = [];
  const walk = (dir, depth) => {
    if (depth > MAX_DEPTH) return;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.name === 'node_modules' || ent.name.startsWith('.')) continue;
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(p, depth + 1);
      else if (ent.isFile() && ent.name.toLowerCase().endsWith('.json')) out.push(p);
      if (out.length > MAX_FILES) throw new Error('too many JSON files (limit ' + MAX_FILES + ')');
    }
  };
  walk(target, 0);
  return out.sort();
}

export function scanPath(target) {
  if (typeof target !== 'string' || !target || target.includes('\0')) throw new Error('invalid input path');
  if (!fs.existsSync(target)) throw new Error('input not found: ' + target);
  const files = listJsonFiles(target);
  const results = [];
  const errors = [];
  for (const f of files) {
    const label = path.relative(process.cwd(), f) || f;
    try {
      const st = fs.statSync(f);
      if (st.size > MAX_FILE_BYTES) throw new Error('file larger than 25 MB');
      let text = fs.readFileSync(f, 'utf8');
      if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
      let parsed;
      try { parsed = JSON.parse(text); } catch (e) { throw new Error('malformed JSON: ' + e.message); }
      const wfs = extractWorkflows(parsed);
      if (!wfs) {
        if (files.length === 1) throw new Error('not an n8n workflow export (no "nodes" array)');
        continue; // unrelated JSON in a directory
      }
      for (const wf of wfs) results.push(scanWorkflow(wf, label));
    } catch (e) {
      errors.push({ file: label, error: e.message });
    }
  }
  if (!results.length && !errors.length) errors.push({ file: target, error: 'no n8n workflow JSON files found' });
  return { results, errors };
}

export function summarize(scan, today) {
  const findings = scan.results.flatMap((r) => r.findings);
  const byModel = {};
  for (const f of findings) if (f.kind !== 'dynamic-model') byModel[f.model.toLowerCase()] = (byModel[f.model.toLowerCase()] || 0) + 1;
  const affected = new Set(findings.map((f) => f.file + '|' + f.workflow));
  return {
    tool: 'fleet-scan-lite', version: VERSION, scan_date: today, source: SOURCE,
    workflows_scanned: scan.results.length,
    workflows_with_findings: affected.size,
    findings_total: findings.length,
    retiring: findings.filter((f) => f.kind === 'retiring-model').length,
    already_shutdown: findings.filter((f) => f.kind === 'model-already-shutdown').length,
    dynamic_needs_review: findings.filter((f) => f.kind === 'dynamic-model').length,
    by_model: byModel,
    errors: scan.errors,
    workflows: scan.results,
  };
}

function mdCell(s) {
  return String(s ?? '').replace(/[\r\n]+/g, ' ').replace(/\|/g, '\\|').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function toMarkdown(sum) {
  const L = [];
  L.push('# OpenAI Model-Retirement Scan (single instance)');
  L.push('');
  L.push('- Scan date: ' + sum.scan_date);
  L.push('- Workflows scanned: ' + sum.workflows_scanned);
  L.push('- Workflows with findings: ' + sum.workflows_with_findings);
  L.push('- Retiring model references: ' + sum.retiring);
  L.push('- Already shut down: ' + sum.already_shutdown);
  L.push('- Dynamic model expressions (needs review): ' + sum.dynamic_needs_review);
  L.push('- Source: ' + sum.source);
  L.push('');
  if (sum.errors.length) {
    L.push('## Input errors');
    L.push('');
    for (const e of sum.errors) L.push('- ' + mdCell(e.file) + ': ' + mdCell(e.error));
    L.push('');
  }
  const rows = sum.workflows.flatMap((w) => w.findings);
  if (rows.length) {
    L.push('## Findings');
    L.push('');
    L.push('| Workflow | Node | Model / expression | Shutdown | Suggested replacement | Severity |');
    L.push('| --- | --- | --- | --- | --- | --- |');
    for (const f of rows) {
      L.push('| ' + mdCell(f.workflow) + ' | ' + mdCell(f.node) + (f.disabled ? ' (disabled)' : '') + ' | ' + mdCell(f.model) + ' | ' + (f.shutdown ?? '-') + ' | ' + mdCell(f.replacement ?? 'check manually') + ' | ' + f.severity + ' |');
    }
  } else if (!sum.errors.length) {
    L.push('No retiring OpenAI model references found in the scanned workflow exports.');
  }
  L.push('');
  L.push('_Static scan of exported workflow JSON. Model IDs resolved at runtime, and n8n version or node issues, are outside this free scan._');
  return L.join('\n') + '\n';
}

function parseArgs(argv) {
  const opts = { format: 'markdown', out: null, today: new Date().toISOString().slice(0, 10), target: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--format') opts.format = argv[++i];
    else if (a === '--json') opts.format = 'json';
    else if (a === '--out') opts.out = argv[++i];
    else if (a === '--today') opts.today = argv[++i];
    else if (a.startsWith('--')) throw new Error('unknown option ' + a);
    else if (!opts.target) opts.target = a;
    else throw new Error('unexpected argument ' + a);
  }
  return opts;
}

export const HELP = `fleet-scan-lite ${VERSION} - Republic Ops single-instance OpenAI model-retirement scanner

Usage: node fleet-scan-lite.mjs <workflow.json | directory> [options]

Options:
  --format markdown|json   Output format (default markdown)
  --json                   Same as --format json
  --out <file>             Write the report to a file instead of stdout
  --today YYYY-MM-DD       Override the scan date printed in the report
  -h, --help               Show this help
`;

export async function main(argv) {
  let opts;
  try { opts = parseArgs(argv); } catch (e) { process.stderr.write('Error: ' + e.message + '\n\n' + HELP); return 1; }
  if (opts.help) { process.stdout.write(HELP); return 0; }
  if (!opts.target) { process.stderr.write('Error: missing input path\n\n' + HELP); return 1; }
  if (!['markdown', 'json'].includes(opts.format)) { process.stderr.write('Error: --format must be markdown or json\n'); return 1; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(opts.today)) { process.stderr.write('Error: --today must be YYYY-MM-DD\n'); return 1; }
  let scan;
  try { scan = scanPath(opts.target); } catch (e) { process.stderr.write('Error: ' + e.message + '\n'); return 2; }
  const sum = summarize(scan, opts.today);
  const text = opts.format === 'json' ? JSON.stringify(sum, null, 2) + '\n' : toMarkdown(sum);
  if (opts.out) {
    if (opts.out.includes('\0')) { process.stderr.write('Error: invalid --out path\n'); return 1; }
    fs.mkdirSync(path.dirname(path.resolve(opts.out)), { recursive: true });
    fs.writeFileSync(opts.out, text);
  } else process.stdout.write(text);
  return scan.errors.length ? 2 : 0;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) main(process.argv.slice(2)).then((c) => { process.exitCode = c; });
