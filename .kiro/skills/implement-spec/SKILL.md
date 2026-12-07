---
name: implement-spec
description: "Implement the result of /to-spec and /to-tickets in code."
disable-model-invocation: true
---

Implement the spec ticket by ticket in the current working tree. Follow `.kiro/steering/workspace-rules.md`, including when delegating: hand off a local diff; the user handles Git. Do not create branches, extra worktrees, commits or PRs.

1. Read the spec, its tickets and `docs/agents/issue-tracker.md`. If the tracker is missing, ask the user to run `/setup-matt-pocock-skills`. Note existing changes so they are preserved and not reported as ticket work.
2. Map the **task graph**: a ticket is ready when its blockers have been implemented and verified. If unresolved tickets remain but none are ready, report the blocking edges rather than skipping them.
3. Where useful, delegate independent read-only exploration in parallel. Pass context pointers to the spec, ticket, affected files and relevant findings. For long briefs, put the details in `.scratch/<feature>/instrucoes-NN.md` and pass its path; keep each dispatch prompt within 2000 characters.
4. Pick one ready ticket. Use `/tdd` at the agreed seams, implement in the current tree and verify its acceptance criteria. Work on one ticket at a time so edits cannot race. Record the ticket ID, affected paths and check results; then reassess which tickets are ready.
5. After the last ticket, run the project checks and use `/code-review` on the cumulative local changes against the spec, including new files. Fix confirmed findings and rerun affected checks.
6. Hand off the local diff and new-file paths, verification per ticket and any remaining blockers. Stop at human review.
