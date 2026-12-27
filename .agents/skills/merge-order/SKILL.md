---
name: merge-order
description: List open pull requests, which are ready, and the order to merge them.
context: fork
agent: general-purpose
model: claude-haiku-5-5
effort: medium
background: false
---

Report the merge order of the open pull requests. Change nothing on GitHub.

For each open PR (`gh api repos/{owner}/{repo}/pulls?state=open`): draft or not, `mergeable_state`, failing or pending checks, unresolved review threads (`pulls/{n}/ccr/review_threads` where available), and which other open PRs touch the same files or must merge first.

Return a table in merge order: PR link, ready or what blocks it, prerequisites (or "none"). Say "unknown" for anything you could not read.
