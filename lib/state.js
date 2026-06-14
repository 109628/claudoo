'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const DIR =
  process.platform === 'win32' || !process.getuid
    ? path.join(os.tmpdir(), 'claudoo')
    : path.join('/tmp', 'claudoo-' + process.getuid());

function fileFor(sessionId) {
  const safe = String(sessionId || 'default').replace(/[^A-Za-z0-9_-]/g, '_');
  return path.join(DIR, safe + '.json');
}

function read(sessionId) {
  try {
    return JSON.parse(fs.readFileSync(fileFor(sessionId), 'utf8'));
  } catch {
    return null;
  }
}

function write(sessionId, patch) {
  try {
    fs.mkdirSync(DIR, { recursive: true });
    const next = Object.assign(read(sessionId) || {}, patch);
    fs.writeFileSync(fileFor(sessionId), JSON.stringify(next));
    return next;
  } catch {
    return null;
  }
}

function clear(sessionId) {
  try {
    fs.unlinkSync(fileFor(sessionId));
  } catch {}
}

module.exports = { read, write, clear, fileFor, DIR };
