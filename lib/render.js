'use strict';
const ESC = '\x1b[';
const RESET = ESC + '0m';
const BOLD = ESC + '1m';
const DIM = ESC + '2m';

const C = {
  purple: ESC + '38;5;135m',  // Claudoo creature
  gold:   ESC + '38;5;220m',
  green:  ESC + '38;5;42m',
  yellow: ESC + '38;5;220m',
  red:    ESC + '38;5;203m',
  blue:   ESC + '38;5;39m',
  gray:   ESC + '38;5;245m',
};

const wrap = (code) => (s) => code + s + RESET;
const purple = wrap(C.purple);
const gold   = wrap(C.gold);
const green  = wrap(C.green);
const red    = wrap(C.red);
const blue   = wrap(C.blue);
const gray   = wrap(C.gray);
const dim    = (s) => DIM + s + RESET;
const bold   = (s) => BOLD + s + RESET;

function bar(pct, width = 10, animate = false) {
  pct = Math.max(0, Math.min(100, pct || 0));
  const filled = Math.round((pct / 100) * width);
  const color = pct >= 90 ? C.red : pct >= 70 ? C.yellow : C.green;
  const spark = animate && filled > 0 ? Math.floor(Date.now() / 350) % filled : -1;
  let s = '';
  for (let i = 0; i < width; i++) {
    if (i < filled) s += (i === spark ? BOLD + C.gold : color) + '▓' + RESET;
    else s += DIM + '░' + RESET;
  }
  return s;
}

function coin(bonus) {
  return bonus ? bold(gold('◆')) : gold('●');
}

function bombBody() {
  return ESC + '38;5;240m●' + RESET;
}
function bombFuse(lit) {
  return (lit ? ESC + '38;5;196m' : ESC + '38;5;214m') + '✦' + RESET;
}

function coinTrail(count, offset = 0) {
  count = Math.max(0, count);
  const parts = [];
  for (let i = 0; i < count; i++) parts.push(coin((i + offset) % 5 === 0));
  return parts.join(' ');
}

function thousands(n) {
  return Math.round(n || 0).toLocaleString('en-US');
}

module.exports = {
  C, RESET, BOLD, DIM, ESC,
  purple, gold, green, red, blue, gray, dim, bold,
  bar, coin, coinTrail, bombBody, bombFuse, thousands,
};
