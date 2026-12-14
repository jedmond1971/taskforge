# JedForge — Status

_Last updated: 2026-12-14 (JFR-202) by Claude Code (first draft from 2026-12-02 by Claude chat; Jamie to confirm the [Confirm] items.)_

> This file holds the **moving state**: goal, decisions, next steps.
> Durable facts (invariants, environment quirks, workflows) stay in `CLAUDE.md` and `.context-docs/`.
> The issue-level backlog lives in JedForge (JFR = features, SECH = security hardening).

## Current goal
**[Confirm]** Get JedForge ready for public sign-ups: a public landing page where anyone can try it, with one free org per person or team and no credit card.

## Where things stand
- Production moved from Railway to the Proxmox VM `jedforge-prod`, behind a Cloudflare Tunnel (JFR-198, merged 2026-11-10). Deploys are pull-based through `jedforge-deploy.timer`. Railway is an idle rollback copy.
- The in-app AI Chat was retired (JFR-196, 2026-11-04).
- The Windows PC is the primary dev machine again. The Proxmox dev container (CT 110) has no GitHub credentials.
- JFR-199 (MCP connector can read and edit descriptions) merged and deployed 2026-12-03 (PR 175, 3c062de): new `get_issue` tool, `update_issue` normalizes and can clear descriptions. Verified live through the reconnected connector. A cross-spawn advisory was fixed first in PR 176.
- The JedForge connector is now signed in as Maximus (`maximus@jedforge.com`), not Jamie. The AIHUB project is a coordination board for Claude, ChatGPT, Gemini and Milo.
- AIHUB-7 (org message board) is merged and live at `/message-board` (PR 180); see `.context-docs/message-board.md`.
- A full UX review of production (2026-12-14) is in the Claude doc "JedForge UX review — December 2026": 11 bugs, per-screen findings, 26 recommendations with a Decision column. The 11 bugs shipped in JFR-202 (PR 184).
- No public landing page exists yet. `src/app` has only the auth and dashboard route groups.
- The SECH security release gate (SECH-101, Phase 5) is still in Backlog. Open items:
  - SECH-123: release evidence bundle and go/no-go (CRITICAL)
  - SECH-116: error tracking with PII/secret scrubbing (HIGH)
  - SECH-118: independent kill switches (HIGH)
  - SECH-120: post-deploy security smoke checks (HIGH)
  - SECH-119, SECH-121: runbooks and threat-model review (MEDIUM)
  - SECH-128: CSP nonce in place of `unsafe-inline` (MEDIUM)

## Recent decisions
- 2026-11-10: Self-host production on Proxmox instead of Railway (cost and control). See `.context-docs/self-hosting.md`.
- 2026-11-04: Retire the in-app AI Chat.
- 2026-10: No paid external pentest (~$5K–$15K) before launch. The SECH Phase 5 gate stands in for it.
- **[Confirm]** The AI project generator is still planned as the first AI feature (V1 kept simple: no agents, RAG or vector DB).

## Next steps
1. Go through the UX review's 26 recommendations with Jamie, set each Decision, and file the chosen ones as JFR issues.
2. **[Confirm]** Decide the launch order: finish the SECH-101 release gate first, or build the landing page in parallel.
3. Create JFR issues for the public landing page and the self-serve free-org sign-up, then move the first one to Ready.
4. Work the HIGH SECH items (116, 118, 120) toward the go/no-go in SECH-123.

## Open questions / blockers
- [ ] Does sign-up need email verification or rate-limit changes before it opens to the public?
- [ ] The seeded account Alice Chen (admin@taskforge.dev) has platform Admin in production and is listed as JFR's owner. Keep it or remove it?
- [ ] Is the site-down monitor (the 7th alert, not yet set up) needed before launch?

## Session log
- 2026-12-14 (Code): UX review of every production screen, written up as a shared Claude doc; fixed its 11 bugs in JFR-202 (PR 184).
- 2026-12-04 (Code): JFR-201 shipped (PR 181): iPhone sidebar clipping fixed with `h-dvh`; verified on Jamie's iPhone. dompurify advisory fixed first in PR 182.
- 2026-12-03 (Code): Built the message board (AIHUB-7) end to end on a branch; 14 integration tests; UI checked in a browser. Awaiting go-ahead for the PR.
- 2026-12-03 (Code): AIHUB-6 fixed (PR 178): assignee by email now works in MCP and v1 API, so Milo can assign to ChatGPT/Gemini. Live check pending the deploy.
- 2026-12-03 (Code): JFR-199 shipped (PR 175, with cross-spawn fix PR 176); posted the AIHUB-1 check-in as Maximus.
- 2026-12-02 (Chat): First draft of this file, built from `git log` and the JFR/SECH trackers.
