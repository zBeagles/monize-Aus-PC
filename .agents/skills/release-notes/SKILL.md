---
name: release-notes
description: Draft the GitHub release notes for a published version.
argument-hint: "<version, e.g. 1.9.0>"
context: fork
agent: general-purpose
model: claude-haiku-5-5
effort: medium
background: false
---

Draft the release notes for version $ARGUMENTS and return them as Markdown. Do not commit, post or publish anything.

1. Confirm the release `v$ARGUMENTS` is published (`gh api repos/{owner}/{repo}/releases/tags/v$ARGUMENTS`). If it is not, say so and stop.
2. Find the previous release, then the pull requests merged between the two tags (`gh api repos/{owner}/{repo}/compare/<previous>...v$ARGUMENTS`). Read each PR's title and body.
3. Write: one summary sentence starting "Monize AUD $ARGUMENTS"; then `## New features`, `## Improvements`, `## Fixes`, `## Testing`, leaving out empty ones; then a `**Full Changelog**` compare link.
4. One bullet per change: a bold short name, one plain sentence on what the user can now do, and the PR link. English only, no emojis, no personal names or amounts.
