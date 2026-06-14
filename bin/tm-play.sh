#!/usr/bin/env bash
# Opens the claudoo game in a new terminal pane (tmux) or window (macOS Terminal / iTerm2).
# Falls back to a manual-run instruction when no multiplexer is detected.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
GAME="$SCRIPT_DIR/tm-game.js"

# ── tmux pane (Linux, WSL, macOS with tmux) ─────────────────────────────────
if command -v tmux &>/dev/null && [ -n "${TMUX:-}" ]; then
  tmux split-window -h "node '$GAME'"
  exit 0
fi

# ── iTerm2 (macOS) ────────────────────────────────────────────────────────────
if [ "${TERM_PROGRAM:-}" = "iTerm.app" ] && command -v osascript &>/dev/null; then
  osascript -e "
    tell application \"iTerm\"
      tell current window
        create tab with default profile
        tell current session
          set environment variable \"CLAUDOO_TERM\" to \"iTerm\"
          write text \"node '$GAME'\"
        end tell
      end tell
    end tell"
  exit 0
fi

# ── macOS Terminal ─────────────────────────────────────────────────────────────
if [ "$(uname)" = "Darwin" ] && command -v osascript &>/dev/null; then
  osascript -e "
    tell application \"Terminal\"
      do script \"node '$GAME'\"
      activate
    end tell"
  exit 0
fi

# ── Fallback ──────────────────────────────────────────────────────────────────
echo "Run this in a new terminal:"
echo "  node '$GAME'"
