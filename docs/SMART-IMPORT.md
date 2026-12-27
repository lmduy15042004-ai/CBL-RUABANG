# Smart Import and personal drafts — 2.2.84 review candidate

## Importing answers

After confirming your member icon, choose **Tải đề Word** or **Nhập bài làm**. The DOCX export omits reference answers and embeds supported PNG, JPEG and GIF question figures. Keep the question text, figures and options intact. Write “Đáp án: B” or “Chọn B”, or prefix a choice with ✓. Bold, underline and color alone do not select an answer. Use “Độ tự tin: chắc chắn” or “Độ tự tin: không chắc” and “Giải thích: …”.

- Exported DOCX files contain hidden quiz and question IDs and fingerprints of the question, options and draft. A renumbered question can still match. A different quiz, conflicting marks, changed content or a stale draft blocks affected imports. A corrected copy can update the last import if the web draft still matches it. These tags detect mismatches and are not authentication.
- Untagged files need numbered questions with a unique match on normalized stem, options and original figures. Duplicate numbers and multiple rows matching one question are skipped. Removing all hidden tags loses the exported draft check. Recompressed figures, wrapped lines and OCR errors may prevent a match.
- Compare old and proposed values, uncheck unwanted changes and confirm. The app rechecks the current draft and skips concurrent changes. Reimporting identical values creates no revision. Changing an answer clears the old explanation, confidence and attached images unless supplied again. Submission remains separate. Keep the source file until sync completes. Analysis and preview require the open document.

## Images, OCR and Vision

Files are limited to 25 MiB and stored images to 512 KiB each. DOCX comments and simple absolute X/Y InkML strokes are supported. Delta-encoded ink, arbitrary margin marks and complex layouts may need manual entry. Plain text PDFs use local extraction. Scans, photos and annotated PDF pages use local Vietnamese/English OCR. A failed page is flagged and later pages can still be read. Raster crops use lossy JPEG, so retain originals for diagnostic review.

Matched unresolved Word notes first go through local OCR. The client can send up to four distinct unresolved JPEG/PNG regions in one Vision request per import. A crop may include question text or a whole single-question page. Check sensitive content before importing. Preview counts measure OCR attempts and submitted regions, not billed provider calls. Check every suggestion.

The private bucket stores attachments by quiz, owner and digest. Drafts reference paths and fetch attachments on demand. Failed uploads can queue in browser IndexedDB for retry on reconnect or periodic checks while the owner is signed in. If neither upload nor local queuing succeeds, the affected question is skipped. Keep this device's site data until pending images have uploaded.

## Personal sync rollout

1. Verify the existing `quiz-personal.sql` schema and policies. In an isolated disposable database, run `psql -v ON_ERROR_STOP=1 -f tests/quiz-upload-compact.sql`. This fixture creates roles and includes `tests/personal-sync.sql`. Never run the fixture on a live project.
2. After review and authorization, apply `quiz-personal-sync.sql` once after `quiz-personal.sql`. The optional security-invoker RPC applies changed fields and appends revisions under existing RLS. It checks the owner and base timestamp, deduplicates the last acknowledged operation and returns the new timestamp. Only a missing RPC (PGRST202) enables full-row inserts or timestamp-guarded updates.
3. Deploy the frontend assets together. Cold loads and manual refreshes can fetch full visible rows. Routine warm polling requests versions and progress, then reads changed rows. Compare the same workload with two test accounts and check peer visibility, completion and group unlock. Mock JSON bytes exclude transport overhead and cannot establish billed egress.
4. Draft saves use local storage with IndexedDB support, coalesce edits and retry transient failures. If local storage fails, keep the tab open until the server confirms. If a stale write conflicts, download and verify the private JSON backup before choosing the server version. Reconcile manually. The import picker does not restore JSON backups.

## Optional backend activation (not executed by this PR)
1. Review and apply `smart-import-vision.sql` to the correct Supabase project. This creates private storage and service-role-only cache/usage tables; existing quiz policies are not altered. Image import requires this migration. Check bucket remains private and test using two distinct member accounts before release.
2. Deploy `supabase/functions/smart-import-vision/index.ts` with JWT verification. Set server secrets `SMART_IMPORT_ORIGIN` (exact approved site origin), `SMART_IMPORT_PROVIDER_URL` (HTTPS OpenAI-compatible chat-completions endpoint), `SMART_IMPORT_PROVIDER_KEY`, `SMART_IMPORT_MODEL`, optional `SMART_IMPORT_TEAM_DAILY_CALLS` (default 20), `SMART_IMPORT_USER_DAILY_CALLS` (default 5), and finally `SMART_IMPORT_ENABLED=true`. No provider or API key is preselected. Do not place secrets in frontend or public repository. Confirm provider privacy and supported request options before activation. With no enabled service, local results remain available and unresolved areas are flagged.
3. Assign trusted admin app_metadata `smart_import_admin: true` through an authorized admin operation (not user_metadata). Admin sees today's provider calls, regions, reported tokens, unknown-token requests, quota, failures. No fabricated estimated costs; pricing depends on actual model. Admin totals do not currently cover all local-only uploads.
4. Check OCR CDN assets from the actual browser and test handwritten Vietnamese, Word formatting/comments, PDF annotation/scan, mobile picker, background navigation, same answer/new note, duplicate uploads, private image reads, offline failure, queue and quota. Enable provider only after quality/cost approval.

## Verification and rollback

Run `npm run check -- app.js quiz-attempt-import.js quiz-personal.js`, `npm run test:unit`, `npm run test:repeat` and `npm run test:browser` with Chromium and dependencies installed. Set `CBL_TEST_WEBKIT=1` with WebKit installed for the additional DOCX round trip. Check real Word documents, scans, mobile selection, quota behavior and storage policies separately. Local mocks do not verify a deployed service.

Before rollback, let pending changes and attachments sync and back up any conflicts. Revert the frontend release together and disable Vision or undeploy the function. Older clients can read canonical rows. Leave the optional RPC unused or, once clients no longer depend on it, remove only `public.quiz_personal_patch(text,text,uuid,timestamptz,jsonb)`. Preserve attempt history, site data, the private bucket and referenced objects.
