@AGENTS.md

## Claude Code specifics

The rules are in `AGENTS.md`, imported above. What follows applies to Claude Code only.

- **Navigate with LSP** (`workspaceSymbol`, `findReferences`, `goToDefinition`, `hover`) before Grep or Read; check LSP diagnostics after every edit and fix them before moving on.
- **Run the safe local actions yourself**: `.claude/settings.json` pre-approves lint, type-check, unit tests, the repo-level check scripts and read-only git. Ask before anything `AGENTS.md` lists under "Ask first".
- **A subagent pays for itself on a wide search, noisy output or a cheaper model** (see "Model handoffs"). A single-file change or a question one file answers is cheaper in-context, and no subagent re-runs a suite that already ran.
- **Verify, do not assert.** Quote the focused test result and say the rest is CI's until it is green; "should pass" is not a result. Do not re-run the same test hoping for a different outcome; find the cause.
- **Scope.** Change what was asked and the tests that prove it. A refactor, a new abstraction, a new dependency or a change under `.github/`, `helm/` or `database/migrations/` beyond the task is a separate proposal, stated to the user rather than done.
- **Output.** Report the diff and what you verified; no transcript, no restating the instructions, no emojis.

## Model handoffs

Hand work to the cheapest agent in `.claude/agents/` that can do it, and give it the files, the goal and the expected answer, because it sees none of this conversation.

| Work | Hand to |
|---|---|
| Search or sweep across many files | `Explore` (Haiku) |
| A noisy focused test, or reproducing a CI failure | `check-runner` (Haiku) |
| Small, fully specified edit | `mechanical-editor` (Haiku) |
| Feature or fix needing judgement, when this session runs on Haiku | `builder` (Sonnet) |
| Plan for a change spanning several layers or PRs, or a new money calculation | `architect` (Opus) |
| Regular review of a finished change | `reviewer` (Sonnet) |
| Review of hard design, FIRE or tax maths, a cross-cutting change, 10 or more files or more than 3 PRs | `advanced-reviewer` (Opus) |
| Release notes, user test entry, merge order | the `release-notes`, `user-test-steps`, `merge-order` skills (Haiku) |
