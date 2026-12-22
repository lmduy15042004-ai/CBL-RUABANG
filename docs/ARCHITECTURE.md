# Architecture map

Verify paths and function names on the active branch. Map based on v2.2.76 PR #1, not a claim that it is deployed.

Static browser app: `index.html` loads classic scripts; order matters. `app.js` owns global state and orchestration. Supabase client configuration in `supabase-config.js`; schema in `supabase-setup.sql` and `quiz-personal.sql`. Never copy credentials into docs or fixtures.

| Area | Files | Search anchors |
|---|---|---|
| Auth, navigation, global state, library list, file sync | app.js, index.html | currentUser, triggerAutoSyncIfNeeded, syncSharedFiles |
| Sync snapshots / coalescing (v2.2.76) | cloud-sync-cache.js | cloudSyncScope, runCloudSync, fetchVersionedRows, markCloudRowDirty |
| Bài soạn, blocks, transcript-to-note | note-editor.js, app.js | syncSharedNotes, pushNoteToCloud, syncEventStudy, renderUnifiedOutlineSection |
| Questions, read status | questions-module.js | syncQuestionsInitial, syncQuestionsDelta, connectQuestionsStream |
| Shared exams and review | quiz-module.js | syncSharedQuizzes, connectQuizStream |
| Personal exams, attempts and group unlock | quiz-personal.js, quiz-personal.css, quiz-personal.sql | search attempt, member, unlock, explanation |
| Calendar/events, study state | study-sync.js, app.js | pushUserEvent, syncUserEvents, syncUserStudyState, connectStudySyncStreams |
| Upload/view/import | batch-upload.js, file-viewer.js, markitdown-docx.js, gdrive-bridge.js | search upload, viewer, parse |
| Curriculum, static data | syllabi.js, curriculum.js, study-log-data.js | subject, topic |
| Styling and releases | style.css, index.html, version.json | app-version, checkAppVersion |

Start with `rg -n 'functionName|table_name' <target files>`. Read bounded ranges, then follow call sites and relevant tests. Preserve script loading order and legacy global interfaces. Locate authoritative data in the current schema before editing permissions or storage.
