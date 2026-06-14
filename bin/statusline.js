#!/usr/bin/env node
'use strict';
// Claudoo status line — reads Claude Code's status JSON and renders:
//
//   ▛▀▀▀▀▜     ● ● ◆ ● ● ● ● ◆ …
//   ▌◈  ◈▐     Context ▓▓▓░░ 28%
//   ▗▖  ▗▖     Limit·5h ▓▓░░░ 14%
//
// Animates at ~1 fps (refreshInterval:1 in settings).

const fs = require('fs');
const R      = require('../lib/render');
const claudoo = require('../lib/claudoo');
const state  = require('../lib/state');

function readStdin() {
  return new Promise((resolve) => {
    let raw = '';
    if (process.stdin.isTTY) return resolve('');
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => (raw += c));
    process.stdin.on('end', () => resolve(raw));
    setTimeout(() => resolve(raw), 1500).unref?.();
  });
}

function num(v, d = 0) {
  return typeof v === 'number' && isFinite(v) ? v : d;
}

function fmtReset(sec) {
  if (sec < 60) return '<1m';
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return d + 'd ' + h + 'h';
  return h > 0 ? h + 'h ' + m + 'm' : m + 'm';
}

function kfmt(n) {
  if (n >= 1000) return (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k';
  return String(Math.round(n));
}

function limitSegment(data, animate) {
  const rl = data.rate_limits || {};
  const windows = [
    { label: 'Limit·5h', w: rl.five_hour },
    { label: 'Limit·7d', w: rl.seven_day },
  ].filter((x) => x.w && typeof x.w.used_percentage === 'number');
  if (!windows.length) return null;
  windows.sort((a, b) => b.w.used_percentage - a.w.used_percentage);
  const pick     = windows[0];
  const used     = Math.max(0, Math.min(100, pick.w.used_percentage));
  const remaining = typeof pick.w.resets_at === 'number' ? pick.w.resets_at - Date.now() / 1000 : 0;
  const reset    = remaining > 0 ? R.gray(' · resets ') + fmtReset(remaining) : '';
  return { label: pick.label, seg: R.bar(used, 10, animate) + ' ' + R.dim(Math.round(used) + '%') + reset };
}

function cumulativeOutput(data, sessionId, fallback) {
  const tpath = data.transcript_path;
  if (!tpath) return fallback;
  const st    = state.read(sessionId) || {};
  const fresh = st.tokPath === tpath && st.tokV === 2;
  let offset  = fresh && typeof st.tokOffset === 'number' ? st.tokOffset : 0;
  let total   = fresh && typeof st.cumTok === 'number' ? st.cumTok : 0;
  let lastId  = fresh ? st.tokMsgId : undefined;
  let lastOt  = fresh && typeof st.tokMsgOt === 'number' ? st.tokMsgOt : 0;

  let size;
  try { size = fs.statSync(tpath).size; } catch { return total || fallback; }
  if (size < offset) { offset = 0; total = 0; lastId = undefined; lastOt = 0; }
  if (size <= offset) return total || fallback;

  try {
    const fd  = fs.openSync(tpath, 'r');
    const len = size - offset;
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, offset);
    fs.closeSync(fd);

    const chunk = buf.toString('utf8');
    const lines = chunk.split('\n');
    const partial = chunk.endsWith('\n') ? '' : lines.pop();
    for (const line of lines) {
      if (!line) continue;
      try {
        const o  = JSON.parse(line);
        const m  = o && o.type === 'assistant' && o.message;
        const ot = m && m.usage && m.usage.output_tokens;
        if (typeof ot === 'number') {
          if (m.id && m.id === lastId) {
            total += ot - lastOt;
          } else {
            total += ot;
            lastId = m.id;
          }
          lastOt = ot;
        }
      } catch {}
    }
    offset += len - Buffer.byteLength(partial, 'utf8');
    state.write(sessionId, { cumTok: total, tokOffset: offset, tokPath: tpath, tokMsgId: lastId, tokMsgOt: lastOt, tokV: 2 });
  } catch {}

  return total || fallback;
}

function render(data) {
  const cols      = Math.max(24, parseInt(process.env.COLUMNS, 10) || 80);
  const sessionId = data.session_id || 'default';

  const cw     = data.context_window || {};
  const outTok = num(cw.total_output_tokens);
  const cost   = num((data.cost || {}).total_cost_usd);
  const ctxPct = num(cw.used_percentage, 0);

  const st      = state.read(sessionId) || { phase: 'idle' };
  const thinking = st.phase === 'thinking';

  const walk = Math.floor(Date.now() / 400) % 2;
  const art  = claudoo.lines(thinking ? walk : 0, false).map((l) => R.purple(l));

  const limit = limitSegment(data, thinking);

  const label = (s) => R.gray(s.padEnd(9));

  const contextLine = label('Context') + R.bar(ctxPct, 10) + ' ' + R.dim(Math.round(ctxPct) + '%');

  let limitLine;
  if (limit) {
    limitLine = label(limit.label) + limit.seg;
  } else if (cost > 0) {
    limitLine = label('Cost') + R.gray('~') + R.gold('$' + cost.toFixed(2)) + R.gray(' session (est.)');
  } else {
    limitLine = label('Limit') + R.dim('—');
  }

  const totalTok = cumulativeOutput(data, sessionId, outTok);
  const tokStr   = totalTok > 0 ? R.gold('↓ ' + kfmt(totalTok) + ' tok') + R.gray(' this session') : '';

  const model    = (data.model || {}).display_name || '';
  const modelStr = model ? R.gray(' · ') + R.dim(model) : '';

  let right0;
  if (thinking) {
    const reserve  = (tokStr ? 26 : 0) + (model ? model.length + 3 : 0);
    const room     = cols - claudoo.WIDTH - 4 - reserve;
    const coinCount = Math.max(3, Math.min(24, Math.floor(room / 2)));
    const offset   = Math.floor(Date.now() / 450);
    right0 = R.coinTrail(coinCount, offset) + (tokStr ? '  ' + tokStr : '') + modelStr;
  } else {
    right0 = R.dim('z z z   claudoo is resting…') + (tokStr ? R.gray('   ') + tokStr : '') + modelStr;
  }

  const gap    = '  ';
  const indent = ' '.repeat(claudoo.WIDTH + 2);
  const STAR_URL = 'https://github.com/109628/claudoo';
  const link = (text) => '\x1b]8;;' + STAR_URL + '\x1b\\' + text + '\x1b]8;;\x1b\\';
  const nudgeLine = indent +
    R.green('▶') + R.dim(' Play: ') + R.bold(R.blue('/doo')) +
    R.gray('  ·  ') +
    R.gold('★') + R.dim(' Star me: ') + link(R.blue(STAR_URL));

  return [
    art[0] + gap + right0,
    art[1] + gap + contextLine,
    art[2] + gap + limitLine,
    nudgeLine,
  ].join('\n');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function demo() {
  const out = process.stdout;
  let restored = false;
  const restore = () => {
    if (restored) return;
    restored = true;
    state.clear('demo');
    out.write('\x1b[?25h\x1b[?1049l');
  };
  process.on('SIGINT', () => { restore(); process.exit(0); });

  out.write('\x1b[?1049h\x1b[?25l');
  const sample = {
    session_id: 'demo',
    model: { id: 'claude-sonnet-4-6', display_name: 'Sonnet 4.6' },
    context_window: { total_output_tokens: 0, used_percentage: 18 },
    cost: { total_cost_usd: 0 },
  };
  state.write('demo', { phase: 'thinking', baseTokens: 0, baseCost: 0 });
  for (let i = 0; i < 14; i++) {
    sample.context_window.total_output_tokens = i * 137;
    sample.context_window.used_percentage = Math.min(95, 18 + i * 6);
    sample.cost.total_cost_usd = i * 0.0031;
    const body = render(sample).split('\n').map((l) => '\x1b[2K' + l).join('\n');
    out.write('\x1b[H\n  claudoo demo — Ctrl-C to exit\n\n' + body + '\n');
    await sleep(450);
  }
  await sleep(700);
  restore();
}

(async () => {
  if (process.argv.includes('--demo')) {
    await demo();
    process.exit(0);
  }
  const raw = await readStdin();
  let data = {};
  try { data = JSON.parse(raw); } catch {}
  let line;
  try {
    line = render(data);
  } catch {
    line = R.purple('claudoo');
  }
  process.stdout.write(line + '\n', () => process.exit(0));
})();
