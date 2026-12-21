#!/usr/bin/env bash
# One-time local setup for Worklog (macOS).
# Usage:  bash scripts/setup.sh
# Optional: GIT_NAME="Your Name" GIT_EMAIL="you@personal.com" bash scripts/setup.sh
set -euo pipefail

cd "$(dirname "$0")/.."
ROOT="$(pwd)"
say()  { printf "\n\033[1;34m▶ %s\033[0m\n" "$1"; }
warn() { printf "\033[1;33m⚠ %s\033[0m\n" "$1"; }

# ── 1. Prerequisites ─────────────────────────────────────
say "Checking prerequisites"

have() { command -v "$1" >/dev/null 2>&1; }

if ! have node; then
  have brew || { echo "Install Homebrew first: https://brew.sh"; exit 1; }
  brew install node
fi
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "Node $NODE_MAJOR found; Next.js needs Node 20.9+. Run: brew upgrade node"; exit 1
fi

if ! have pnpm; then
  npm install -g pnpm
fi

echo "node $(node -v) · pnpm $(pnpm -v) · git $(git --version | awk '{print $3}')"

# ── 2. Scaffold Next.js (only once) ──────────────────────
if [ ! -f package.json ]; then
  say "Scaffolding Next.js app"
  rm -rf tmp-next
  pnpm create next-app@latest tmp-next \
    --ts --tailwind --eslint --app --src-dir --import-alias "@/*" \
    --use-pnpm --turbopack --disable-git --skip-install --yes

  # Merge into the project without overwriting our own files (plan.md, AGENTS.md, CLAUDE.md, README.md, .gitignore)
  shopt -s dotglob
  for item in tmp-next/*; do
    name="$(basename "$item")"
    [ -e "$name" ] || mv "$item" "./$name"
  done
  shopt -u dotglob
  rm -rf tmp-next
  npm pkg set name=worklog
else
  say "package.json exists — skipping scaffold"
fi

# ── 3. Dependencies ──────────────────────────────────────
say "Installing dependencies"
pnpm install
pnpm add drizzle-orm postgres next-auth@beta @auth/drizzle-adapter \
  grammy node-cron @google/genai zod next-themes date-fns server-only
pnpm add -D drizzle-kit tsx dotenv prettier prettier-plugin-tailwindcss

# ── 4. shadcn/ui ─────────────────────────────────────────
say "Setting up shadcn/ui"
if [ ! -f components.json ]; then
  pnpm dlx shadcn@latest init --defaults --yes || warn "shadcn init failed — run 'pnpm dlx shadcn@latest init' manually"
fi
pnpm dlx shadcn@latest add --yes \
  button card input textarea label badge avatar separator skeleton \
  dialog sheet popover tooltip dropdown-menu tabs scroll-area \
  calendar command sonner \
  || warn "Some shadcn components failed — re-run the add command later"

# ── 5. Scripts, config, folders ──────────────────────────
say "Configuring package scripts and folders"
npm pkg set scripts.typecheck="next typegen && tsc --noEmit"
npm pkg set scripts.format="prettier --write ."
npm pkg set scripts.worker="tsx watch --env-file=.env src/worker/index.ts"
npm pkg set scripts.worker:start="tsx src/worker/index.ts"
npm pkg set scripts.db:generate="drizzle-kit generate"
npm pkg set scripts.db:migrate="drizzle-kit migrate"
npm pkg set scripts.db:studio="drizzle-kit studio"

[ -f .prettierrc ] || cat > .prettierrc <<'EOF'
{
  "semi": true,
  "singleQuote": false,
  "trailingComma": "all",
  "printWidth": 100,
  "plugins": ["prettier-plugin-tailwindcss"]
}
EOF

mkdir -p src/db src/lib src/server/ai src/server/services src/worker/bot src/worker/jobs backups
for d in src/db src/server/ai src/server/services src/worker/bot src/worker/jobs; do
  [ -n "$(ls -A "$d" 2>/dev/null)" ] || touch "$d/.gitkeep"
done

[ -f src/worker/index.ts ] || cat > src/worker/index.ts <<'EOF'
// Worker entry: Telegram bot (long polling) + scheduled jobs.
// Implemented in Phase 3 (bot) and Phase 5 (jobs). See plan.md.
console.log("[worker] starting — nothing implemented yet");
EOF

[ -f .env ] || { cp .env.example .env; echo "Created .env from .env.example (fill in values later)"; }

# ── 6. Git ───────────────────────────────────────────────
say "Initialising Git"
[ -d .git ] || git init -b main

if [ -n "${GIT_NAME:-}" ];  then git config user.name  "$GIT_NAME";  fi
if [ -n "${GIT_EMAIL:-}" ]; then git config user.email "$GIT_EMAIL"; fi

EMAIL="$(git config user.email || true)"
if [ -z "$EMAIL" ]; then
  warn "No git email set. Run: git config user.email 'you@personal.com' then commit manually."
else
  echo "Commits will use: $(git config user.name) <$EMAIL>"
  warn "If that's your work email, set a personal one for this repo: git config user.email 'you@personal.com'"
  git add -A
  git commit -m "chore: project setup (Next.js, shadcn, Drizzle, Auth.js, grammY, Gemini)" || echo "Nothing to commit"
fi

say "Done! Next: fill in .env, run scripts/db-init.sql, then 'pnpm dev'."
