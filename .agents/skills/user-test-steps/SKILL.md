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

- Where it goes: the thread's existing section in the checklist, if it has one. Add the PR's `- [ ] PR $ARGUMENTS: <title>` line and its steps under that section's `Thread: [<thread title>](<thread link>)` line. Only start a new section when the thread has none, and link it the same way.
- The thread link: `https://claude.ai/code/project/chan_016hASEejX9BPpuuY9y9GW2N?thread=<thread root id>`, the same form as the link at the top of the checklist. Copy the id from the existing section, or from the thread's own link in the PR body.
- Numbered steps, indented 4 spaces, for the Windows desktop app: what to click or enter, and what should be seen at that step, using the on-screen labels from `frontend/src/i18n/messages/en/`.
- The build needed, as "newer than X" for the newest published release X.
- Don't repeat a step already in the thread section. Add only what is new for this PR, and change an existing step if this PR changes what it should show.

Keep it under 10 steps per PR, with made-up values only. If the PR changes nothing a user can see, say that in one line.

Removing resolved threads: when a thread is resolved, its entries leave the checklist. Remove the PR's `- [ ]` line and its numbered steps, along with the thread's heading if it has no entries left. Do this only for threads the coordinator confirms as resolved, and never remove a thread that is still open or has unticked boxes.
