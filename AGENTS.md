# Agent personas

Reusable Cursor subagents live in `.cursor/agents/`. Each file is markdown with YAML frontmatter (`name`, `description`, `model`). Cursor reads `description` when deciding whether to delegate. Invoke one with `/name`, or ask for it by name.

| Persona | Use when |
| --- | --- |
| `pipeline-builder` | Adding or changing a data pipeline, especially Bronze, Silver, or Gold stages, lineage, or data-quality checks. |
| `product-manager` | Turning an idea into user stories, a specification, a user flow, task-tracker items, a changelog, or release notes. |
| `senior-data-analyst` | Defining metrics, writing analytical SQL, checking numbers, or specifying a dashboard. |
| `senior-data-engineer` | Designing ingestion, transforms, schemas, data contracts, backfills, or pipeline reliability. |
| `senior-devops-engineer` | Changing CI/CD, infrastructure, rollouts, observability, or operational access. |
| `senior-qa-engineer` | Planning test coverage, regression risk, or release criteria for a change. |
| `senior-security-specialist` | Reviewing authentication, secrets, sensitive data, input validation, or trust boundaries. |
| `senior-software-architect` | Making cross-cutting design choices, service boundaries, or a migration plan. |
| `senior-software-engineer` | Implementing a feature, refactor, or bug fix with tests. |

Delegate when the work needs that specialist's checklist and output format. For a small, local edit, the parent agent can do the work directly.
