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

## Compact quiz uploads (v2.2.82)

For the supplied 135-question Word fixture, the parser produced 35 image occurrences (11 unique images). JSON with original images was 6,202,180 bytes; the lossless compact RPC request was 2,023,827 bytes (including its small wrapper). At a modelled 1 Mbit/s upload, transmission alone changes from 49.6s to 16.2s. This is a local measurement/model, not a production network measurement.

Run `quiz-upload-compact.sql` once in the project's Supabase SQL editor after CI verifies the PostgreSQL fixture; new installations already include the same function in `supabase-setup.sql`. The function is SECURITY INVOKER, uses existing RLS, atomically expands the image pool back into the canonical payload before saving, and rejects stale writes. No schema/table rewrite or image quality change. If absent, a lightweight probe detects an old server and the client uses the old full row with a size-aware deadline. Permissions or application errors do not trigger an unsafe second upload. Existing clients still read the same canonical data; this does not reduce download size.

Rollback: revert the frontend commit; the additive unused function is harmless. It can be removed separately with `drop function public.quiz_upload_compact_v1(jsonb,jsonb);` if deliberately withdrawing the feature. Do not remove quiz rows or local pending drafts.
