#!/bin/sh
# Invoked through ssh -T. No terminal, public port, or credentials in Codex config.
set -eu
worklog_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
exec docker run --rm --interactive \
  --network worklog_default \
  --env-file "$worklog_root/.env.mcp" \
  --read-only --tmpfs /tmp:rw,noexec,nosuid,size=64m \
  --cap-drop ALL --security-opt no-new-privileges \
  worklog-mcp:latest
