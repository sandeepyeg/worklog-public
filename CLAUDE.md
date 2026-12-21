@AGENTS.md

# Claude-specific notes

- Start every task by reading `plan.md` and the relevant section of `node_modules/next/dist/docs/`.
- Work one phase (see `plan.md` §10) at a time; propose a short plan before large changes.
- After finishing a phase: run `pnpm lint && pnpm typecheck`, tick the checklist in `plan.md`, and commit.
- Do not read `.env` files; use `.env.example` for variable names.
