---
name: user-test-steps
description: Write the user test checklist entry for a merged pull request.
argument-hint: "<PR number>"
context: fork
agent: general-purpose
model: claude-haiku-5-5
effort: medium
background: false
---

Write a user test for pull request $ARGUMENTS and return it as Markdown. Do not post or edit anything.

Read the PR body and diff with `gh api`. Return:

- `- [ ] PR $ARGUMENTS: <title>`
- numbered steps, indented 4 spaces, for the Windows desktop app: what to click or enter, and what should be seen at that step, using the on-screen labels from `frontend/src/i18n/messages/en/`
- the build needed, as "newer than X" for the newest published release X

Keep it under 10 steps, with made-up values only. If the PR changes nothing a user can see, say that in one line.

Removing resolved threads: when a thread is resolved, its entries leave the checklist. Remove the PR's `- [ ]` line and its numbered steps, along with the thread's heading if it has no entries left. Do this only for threads the coordinator confirms as resolved, and never remove a thread that is still open or has unticked boxes.
