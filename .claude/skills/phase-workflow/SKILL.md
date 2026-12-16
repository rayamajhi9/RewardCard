---
name: phase-workflow
description: The required workflow for each RewardCard roadmap phase, with the plan and completion-report templates. Use when starting, executing or closing a phase.
---

# Phase workflow

1. Read the phase in `docs/implementation/roadmap.md`.
2. Inspect the code and migrations it touches (agent `phase-planner` can draft this).
3. Ask the owner about ambiguous business rules. Propose a default for each.
4. Write the plan to `docs/implementation/phase-N-plan.md` using the template below.
5. **Stop and wait for the owner's approval of the plan.**
6. Build in small tasks, one commit each; one PR per coherent slice.
7. After each meaningful change run the `run-baseline` skill (re-run only what failed while fixing).
8. Run the `security-reviewer` agent on the diff.
9. Update the docs the change makes out of date.
10. Write `docs/implementation/phase-N-report.md` using the report template.
11. **Stop and wait for approval before the next phase.** If the gate fails, do not move on.

## Plan template

```markdown
# Phase N plan: <name>
Status: draft | approved (date)

## Goal and gate
## In scope / out of scope
## Questions for the owner (with proposed defaults)
## Data model changes (tables, columns, functions, policies)
## App changes (routes, server actions, components)
## Migrations and rollback
## Tests (named pgTAP cases, app checks)
## Risks
## Tasks (ordered, each PR-sized)
```

## Completion report template

```markdown
# Phase N report: <name>
## What shipped (PRs, migrations to run on hosted DB)
## Gate result (each criterion: pass/fail, with evidence)
## Test results (counts)
## Security review outcome
## Deviations from the plan
## Known issues carried forward
```
