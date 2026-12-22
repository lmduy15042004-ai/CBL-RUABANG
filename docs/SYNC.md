# Sync and domain invariants

## Account / data protection

- Scope data and cached responses by project and account; personal quiz progress also by member identity. Ignore late responses after switching accounts.
- Treat local unsynced work as pending. Handle retries, tombstones, concurrent edits and remote deletes without overwriting pending text, explanations, transcript, or attempts.
- Verify authorization from current SQL/RLS policies, not only UI gates. Do not expand read/write permissions or expose answers prematurely as a side effect of optimization.
- Use synthetic fixtures; don't query or alter live Supabase without user request. Explicitly separate local/mock tests from production.

## Egress (v2.2.76 design)

Observed Dec 2026: repeated full responses when switching tabs (~3.08 MB notes, 630 kB quizzes, 297 kB events). Inspect request initiators, frequency, response size and network trigger.

Current design to verify on active branch: account-scoped IndexedDB snapshots when remembering login; fetch lightweight ID/version manifest, then changed rows; coalesce overlapping jobs; Realtime invalidates affected rows; foreground minimum 60s; full reconciliation 24h or manual. A cold cache still needs full rows. Changes in content must update version timestamp; handle same-timestamp Realtime invalidation. Keep cache failure recoverable.

Do not introduce repeated full-table heavy-column background reads. For every altered sync path compare cold, unchanged warm, one changed row, burst focus, overlapping requests, reconnect, account switch, offline retry and deletion. Report actual bytes/requests on same fixture; mock JSON is not billed Egress.

## Study rules to preserve

- A lesson transcript and manual notes should be represented in the linked library note without duplicate notes or destroying unrelated edits.
- Member selects their own icon and confirms identity; auto-save per account/member and question. Allow unfinished submission, but require explanations on answered questions being submitted. Identify missing explanations.
- Preserve each answer/explanation revision (L1, L2…); use latest attempt for current result. Personal confidence has two levels; group review retains its existing three levels.
- After a member completes the whole set, allow that member to see other members' available answers and explanations, including unfinished members' available answers. Enable group review only after all required members complete the set. Preserve per-attempt bubbles and explanation history. Validate against current product decisions before changing semantics.
