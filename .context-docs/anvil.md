# Anvil sandbox: shipping work to JedForge (JFR-203)

Anvil is a local clone of this repo at `C:\Users\Jamie\Documents\GitHub\anvil` (branch `anvil`), used by an improvement agent. Its push URL is disabled, it uses its own `anvil` database on `taskforge-db` (port 5433), and its dev server runs on :3100. `ANVIL.md` in the clone holds the run log, backlog and guardrails. That file and `.claude/launch.json` never go into a JedForge PR.

## Rules
- Anvil never pushes and never touches production. Work reaches `main` only through the protected PR flow (`release-controls.md`); never break-glass.
- Shipping a run needs Jamie's explicit go-ahead in chat, each time.
- No scheduled or unattended Anvil run without his approval.

## Shipping recipe (used for run 2, PR 193)
Run in this checkout:

```bash
git fetch ../anvil anvil:refs/remotes/anvil-local/anvil
git checkout -b <branch> origin/main
git diff --binary origin/main anvil-local/anvil -- . ':!ANVIL.md' ':!.claude/launch.json' | git apply --index
```

Then run the full pre-commit checklist plus `npx prisma migrate deploy` and `npm run test:integration`, open the PR, wait for `CLEAN`, `gh pr merge --squash --delete-branch`, and confirm `.deployed-sha` on the VM.

The diff only applies cleanly when the `anvil` branch was based on the current `main`. If `main` has moved, sync Anvil first (`git merge` or rebase onto the `jedforge` remote's `main` inside the clone) before building or shipping.

## After shipping
- Proxy/middleware changes: check that a signed-out `/projects` returns 307 to `/login`, `/api/v1` without the key returns 401, and both carry `x-request-id`.
- Migration evidence on the VM: `docker logs jedforge-app-1` (`docker compose exec` there fails with "no configuration file provided").
