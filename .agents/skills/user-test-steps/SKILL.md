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
2. The checklist is grouped by category headings (for example "Super, investments and tax"). Keep those, and file each thread under the category it belongs to. Never add a "Merged since <release>" heading or any other release-based grouping, and remove any that exist, moving their entries under their thread.
3. Each thread has exactly one heading line in the whole document: `Thread: [<thread title>](https://claude.ai/code/project/chan_016hASEejX9BPpuuY9y9GW2N?thread=<thread root id>)`, followed by one check list holding every PR of that thread. Match threads by thread id, not by title, because titles change. Fold repeated headings for a thread into one, and start a new heading only when the thread has none. Add the link to any heading that lacks it, taking the id from the existing link or from the thread's own link in the PR body. Move ticked entries with their ticks; never untick or retype them.
4. Numbered steps, indented 4 spaces, for the Windows desktop app: what to click or enter, and what should be seen, using the on-screen labels from `frontend/src/i18n/messages/en/`. Under 10 steps per PR, with made-up values only. If the PR changes nothing a user can see, say that in one line and add no entry.
5. Every PR entry, for every thread, is laid out like this and no other way: a check box whose first line is `PR <number>: <title>` (nothing about builds in it), then its build line on its own line, then the numbered steps:

   ```
   - [ ] PR 209: Franking Credits category no longer counts as a tax deduction
       Needs a build newer than 1.7.0.
       1. <step>
       2. <step>
   ```

   X in "Needs a build newer than X." depends on whether the PR is already on a release page. A release page is the notes written when the user says "release": the GitHub release bodies (`gh api repos/{owner}/{repo}/releases`) and `/mnt/project-files/release-notes/github-release-v<version>.md`, which link each PR by number.
   - The PR is on a release page: leave its build line exactly as it is. Never change it.
   - The PR is on no release page: set X to the newest published release (`gh api repos/{owner}/{repo}/releases/latest`).
   - A new entry for a PR that is already on a release page: X is the newest release published before the PR merged (compare its `merged_at` with `published_at`).

   Leave the line out only when X cannot be worked out, and say so in the return. Rewrite any entry that is laid out differently, keeping its tick. No thread heading and no PR may appear twice.
6. Remove a resolved thread's entries, and its heading once it has none left. Only remove threads the coordinator confirms as resolved, or threads titled "Resolved: ...". Never remove a thread that is still open or has unticked boxes. The thread "Keep help files and documentation current" keeps its monthly check line.
7. Write "Monize Aus", never "Monize AUD", in every heading and entry.
8. Update the date at the top of the checklist. Its first line (the title) is followed by a "Last updated: <date>, latest release <tag>" line, using today's date in the Australia/Adelaide time zone and the newest published release (`gh api repos/{owner}/{repo}/releases/latest`). Replace the line if it already exists, and add it under the title if it does not. Also set the install line to name the newest published release.

Return: the entry for the PR as Markdown, then the list of changes made to the rest of the checklist (duplicates and headings merged, links added, build lines added or corrected, threads removed). Say which steps you could not check against the app.
