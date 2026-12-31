# PKO P3-UX.2 — Daily Learning & Backup Workspace

## Scope and decision
Isolated source copy of ST.3; runtime retains 127.0.0.1:18746 intentionally, sharing browser data with ST.3 when same profile/origin is used. No package installation, no AI, no cloud, no billing, no original PKO changes. No change to existing IndexedDB schema, KnowledgeItem, KnowledgeLink or the six backup formats. New last-reader preference is separate localStorage metadata, not backed up.

## Implemented
- Daily start panel selects existing active session, incomplete due tasks, due flashcards with matching source identity, erroneous exercises, last opened item (ID + dateAdded), and queued/reading research papers. Fallback leads to library. These are deterministic suggestions, not AI-generated plans or adaptive schedules. The active-session remaining time uses wall clock, not measured engagement. Resume reader reopens item, does not resume exact PDF page or scroll offset.
- Focus mode hides navigation and has a visible exit toggle; reader expand button enlarges existing modal without changing content. Responsive CSS; not browser verified.
- Bundle export PKO-DAILY-BUNDLE v1 embeds the six established JSON representations as strings, each SHA-256 checked; checks type, duplicate entries, bounds and references. Cooperative Web Lock shared with existing writers spans snapshot collection, not export processing. Not atomic against external or noncooperative writers. Active session must end before export; missing source references are reported and preserved. Up to 180 MiB, not encrypted; integrity hashes are not signatures or authentication. Bundle inspect/split is read-only, requires explicit per-file download; actual restore uses existing empty-store mechanisms, not automatic merging or transactional multi-store restore. No data reset. Large-bundle memory/performance not stress-tested. Existing six independent export/import controls remain.
- Manifest, PNG icons 192/512, standalone configuration and correct MIME/CSP local manifest source. No service worker (avoid stale-cache risks at shared origin). PWA installation not verified, no offline capability with server stopped, no access from phone through loopback, no LAN/public hosting.
- OCR discovery adds ST.3 names. Existing local asset validation/reuse retained. No automatic network downloads.

## Actual verification
Node.js v22.16.0: 161 tests PASS, 0 FAIL (147 previous cases including expanded existing HTTP case, 14 new). All three vendor Storage checkpoint scripts exit successfully. All preview JS passes node --check; 264 unique HTML IDs. New tests cover daily priority, task filtering, source identity, error queue, research states, six-format roundtrip, digest mismatch, duplicate/mismatched type and active session. HTTP case checks manifest, icons, allowlist, absence of SW and old API/host restrictions. Browser smoke attempted: Chromium ERR_BLOCKED_BY_ADMINISTRATOR at initial navigation. No UI/persistence/mobile/installation PASS claimed. No attempt to bypass policy. Windows acceptance required. Evidence: UX2-TEST-OUTPUT.txt, UX2-BASELINE.txt, UX2-BROWSER.txt, UX2-INTEGRITY.json.

## Upgrade / safety
Export all six old backups in ST.3 first, close tabs, stop old server; extract new folder; start; open same origin/profile; check label UX.2 and existing data. Do not run versions simultaneously. If data missing, stop; never reset or import over current store. Rollback by restarting prior server, not data undo. See README. All historical evidence, source baseline, vendor and models are byte-identical to ST.3; exact counts in integrity JSON. Original ST.3 archive checksum verified before extraction.

## Next gate
User smoke on Windows: existing data, OCR, daily tasks/session across reload, reopen last reader, focus toggle, bundle export/inspect/split and optional install. Then PWA/offline design and private sync architecture separately; AI remains locked pending usage/security gates.
