---
name: user-test-steps
description: Write or update the user test checklist entries for merged pull requests, and keep the checklist clean.
argument-hint: "<PR number>"
context: fork
agent: general-purpose
model: claude-haiku-5-5
effort: medium
background: false
---

Write the checklist entry for pull request $ARGUMENTS, and tidy the checklist, and return the result as Markdown. Do not post or edit anything on GitHub.

Read the PR body and diff with `gh api`. Then read the checklist document (https://claude.ai/artifact/9h8gPyg3GJ36iSRjXjtE7P, body node d0ae2538-11a8) and apply these rules.

1. One entry per PR. If the PR already has an entry anywhere in the checklist, update that entry in place with what is new, and do not add a second one. Remove any duplicate entries for the same PR.
2. Each thread section's heading links back to its thread: `Thread: [<thread title>](https://claude.ai/code/project/chan_016hASEejX9BPpuuY9y9GW2N?thread=<thread root id>)`. Add the link to any heading that lacks it. Take the id from the existing link, or from the thread's own link in the PR body.
3. A new PR's steps go into its thread's existing section. Start a new section only when the thread has none.
4. Numbered steps, indented 4 spaces, for the Windows desktop app: what to click or enter, and what should be seen, using the on-screen labels from `frontend/src/i18n/messages/en/`. Under 10 steps per PR, with made-up values only. If the PR changes nothing a user can see, say that in one line and add no entry.
5. The build line is "needs a build newer than X", where X is the newest published release (`gh api repos/{owner}/{repo}/releases/latest`). Update every build line that names an older release.
6. Remove a resolved thread's entries, and its heading once it has none left. Only remove threads the coordinator confirms as resolved, or threads titled "Resolved: ...". Never remove a thread that is still open or has unticked boxes. The thread "Keep help files and documentation current" keeps its monthly check line.
7. Write "Monize Aus", never "Monize AUD", in every heading and entry.
8. Update the date at the top of the checklist. Its first line (the title) is followed by a "Last updated: <date>, latest release <tag>" line, using today's date in the Australia/Adelaide time zone and the newest published release from step 5. Replace the line if it already exists, and add it under the title if it does not. Also set the install line to name the newest published release.

Return: the entry for the PR as Markdown, then the list of changes made to the rest of the checklist (duplicates merged, links added, build lines changed, threads removed). Say which steps you could not check against the app.
