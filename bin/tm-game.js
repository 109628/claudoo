#!/usr/bin/env node
'use strict';
// Claudoo game — runs in its own terminal (own TTY).
// Controls: arrows/WASD move · Space jump · P pause · R restart · Q quit

const fs   = require('fs');
const path = require('path');
const R      = require('../lib/render');
const state  = require('../lib/state');

const GAMES = [
  require('../lib/games/runner'),
];

const FRAME_MS = 60;
const HUD_ROWS = 2;
const SYNC_ON  = '\x1b[?2026h';
const SYNC_OFF = '\x1b[?2026l';

const out = process.stdout;
let gameIndex = 0;
let game      = null;
let paused    = false;
let timer     = null;
let claudeTimer = null;

const BANNER_MS = 10000;
let phases    = null;
let bannerUntil = 0;
let anyThinking = false;

function pollClaude() {
  let files = [];
  try {
    files = fs.readdirSync(state.DIR).filter((f) => f.endsWith('.json') && f !== 'hiscore.json');
  } catch { files = []; }
  const next = {};
  let thinking = false;
  for (const f of files) {
    let phase;
    try { phase = (JSON.parse(fs.readFileSync(path.join(state.DIR, f), 'utf8')) || {}).phase; } catch { continue; }
    if (!phase) continue;
    next[f] = phase;
    if (phase === 'thinking') thinking = true;
    if (phases && phases[f] === 'thinking' && phase === 'idle') bannerUntil = Date.now() + BANNER_MS;
  }
  phases      = next;
  anyThinking = thinking;
}

function claudeNote() {
  if (Date.now() < bannerUntil) {
    const lit = Math.floor(Date.now() / 400) % 2 === 0;
    const msg = ' Claude is done — your turn!';
    return lit ? R.bold(R.gold('★' + msg)) : R.gold('☆' + msg);
  }
  if (anyThinking) return R.dim('● Claude is thinking…');
  return '';
}

const PID_FILE  = path.join(state.DIR, 'game.pid');
const QUIT_FILE = path.join(state.DIR, 'game.quit');

function writePidFile() {
  try {
    fs.mkdirSync(state.DIR, { recursive: true });
    fs.writeFileSync(PID_FILE, String(process.pid));
  } catch {}
}
function markQuit() {
  try {
    if (fs.readFileSync(PID_FILE, 'utf8').trim() === String(process.pid)) fs.unlinkSync(PID_FILE);
    fs.writeFileSync(QUIT_FILE, String(Date.now()));
  } catch {}
}

const HI_FILE = path.join(state.DIR, 'hiscore.json');
let hi = (() => { try { return JSON.parse(fs.readFileSync(HI_FILE, 'utf8')); } catch { return {}; } })();
const best = () => hi[game.title] || 0;
function recordBest() {
  if ((game.score || 0) > best()) {
    hi[game.title] = game.score;
    try { fs.mkdirSync(path.dirname(HI_FILE), { recursive: true }); fs.writeFileSync(HI_FILE, JSON.stringify(hi)); } catch {}
  }
}

const vlen = (s) => s.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, '').length;
function spread(left, right, cols) {
  const gap = Math.max(2, cols - vlen(left) - vlen(right));
  return left + ' '.repeat(gap) + right;
}

function dims() {
  const cols = out.columns || 80;
  const rows = out.rows || 24;
  return { cols, rows: Math.max(8, rows - HUD_ROWS - 1) };
}

function newGame(idx) {
  const { cols, rows } = dims();
  const Game = GAMES[idx];
  game = new Game(cols, rows);
}

function enter() {
  out.write('\x1b[?1049h');
  out.write('\x1b[?25l');
  out.write('\x1b[2J');
  if (process.stdin.isTTY) process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding('utf8');
}

function closeOwnWindow() {
  const term = process.env.CLAUDOO_TERM;
  if (process.platform !== 'darwin' || !term) return;
  const cp = require('child_process');
  let tty;
  try { tty = cp.execSync('ps -o tty= -p ' + process.pid, { encoding: 'utf8' }).trim(); } catch { return; }
  if (!tty || tty.indexOf('?') !== -1) return;
  const dev    = '/dev/' + tty;
  const script = term === 'iTerm'
    ? `delay 0.4\ntell application "iTerm"\n  repeat with w in windows\n    repeat with t in tabs of w\n      repeat with s in sessions of t\n        if (tty of s) is "${dev}" then close w\n      end repeat\n    end repeat\n  end repeat\nend tell`
    : `delay 0.4\ntell application "Terminal"\n  repeat with w in windows\n    repeat with t in tabs of w\n      if (tty of t) is "${dev}" then close w saving no\n    end repeat\n  end repeat\nend tell`;
  try {
    cp.spawn('osascript', ['-e', script], { detached: true, stdio: 'ignore' }).unref();
  } catch {}
}

function leave() {
  if (timer) clearInterval(timer);
  if (claudeTimer) clearInterval(claudeTimer);
  if (process.stdin.isTTY) { try { process.stdin.setRawMode(false); } catch {} }
  out.write('\x1b[?25h');
  out.write('\x1b[?1049l');
  markQuit();
  closeOwnWindow();
  process.exit(0);
}

function draw() {
  const { cols } = dims();
  const lines    = game.draw();
  let buf        = SYNC_ON + '\x1b[H';

  const left =
    R.bold(R.purple(' claudoo ')) + R.gray('· ') + R.bold(game.title) +
    (paused ? R.red('  [PAUSED]') : '');
  const right =
    R.coin(true) + ' ' + R.bold(R.gold('TOKENS ' + R.thousands(game.score || 0))) +
    R.gray('   HI ' + R.thousands(best()));
  buf += '\x1b[K' + spread(left, right, cols) + '\n';
  buf += '\x1b[K' + spread(R.dim(game.status()), claudeNote(), cols) + '\n';

  for (const line of lines) buf += '\x1b[K' + line + '\n';

  buf += '\x1b[K' + R.dim('space jump · [p]ause · [r]estart · [q]uit') + SYNC_OFF;
  out.write(buf);
}

function loop() {
  if (!paused) game.tick();
  if (game.over) recordBest();
  draw();
}

function handle(key) {
  if (key === '\x03' || key === 'q' || key === 'Q') return leave();
  if (key === 'p' || key === 'P') { paused = !paused; return; }
  if (key === 'r' || key === 'R') { game.input('restart'); return; }

  if (key === '\x1b[A') return game.input('up');
  if (key === '\x1b[B') return game.input('down');
  if (key === '\x1b[C') return game.input('right');
  if (key === '\x1b[D') return game.input('left');

  switch (key) {
    case ' ': return game.input('jump');
    case 'w': case 'W': return game.input('up');
    case 's': case 'S': return game.input('down');
    case 'a': case 'A': return game.input('left');
    case 'd': case 'D': return game.input('right');
  }
}

function main() {
  enter();
  writePidFile();
  newGame(gameIndex);

  process.stdin.on('data', (chunk) => {
    let s = String(chunk);
    while (s.length) {
      if (s.startsWith('\x1b[') && s.length >= 3) {
        handle(s.slice(0, 3));
        s = s.slice(3);
      } else if (s[0] === '\x1b') {
        s = s.slice(1);
      } else {
        handle(s[0]);
        s = s.slice(1);
      }
    }
  });

  out.on('resize', () => newGame(gameIndex));
  process.on('SIGINT', leave);
  process.on('SIGTERM', leave);

  pollClaude();
  claudeTimer = setInterval(pollClaude, 1000);
  timer       = setInterval(loop, FRAME_MS);
  draw();
}

main();
