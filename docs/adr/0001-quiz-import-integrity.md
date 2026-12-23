# 0001 — Review quiz imports before publishing

Status: Accepted (2026-12-23)

## Context
The supplied Word file contained two quiz tables (62 and 137 rows), source OCR noise, and questions referring to absent charts. The old parser consumed only the first table and automatically saved any nonempty result. A personal quiz's identity and its question IDs are referenced by attempt history.

## Decision
- Import every matching quiz table; retain source question numbering independently of display order.
- Require a review step, highlight suspect content and missing figures; let the uploader edit wording and attach figures, then explicitly accept the remaining flags before publishing.
- Never infer or automatically delete medically relevant text. A flag is a warning, not a clinical judgment.
- Allow a contiguous range from the draft to become a new independent quiz. For the supplied incident, create the 63–199 range independently; do not extend or delete the existing 62-question set.
- Enable restricted repair of existing question content and figures without changing question IDs or history; do not expose hidden reference answers to unfinished personal attempts.

## Consequences
Review adds a deliberate user step and may leave acknowledged flags on published quizzes. Source files containing no chart cannot have their missing chart recovered automatically. Import/repair changes require regression fixtures and separate production authorization.
