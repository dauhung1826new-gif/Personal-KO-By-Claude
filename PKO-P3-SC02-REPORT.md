# P3-SC.2 — Smart Capture OCR & Document Reader

## Decision
Isolated candidate delivered, dependency preparation and browser acceptance pending. No production integration. User approved adding Tesseract.js/PDF.js; no billing, cloud, AI, schema or Backup JSON v1.0 change. New origin 18744; SC01 18743 untouched.

## Actual changes
- `preview/document-reader.js`: validation, in-batch hash dedup, serial multi-file processing, PDF text extraction or page OCR, limits, warnings, provenance labels, manual metadata fallback.
- `preview/ocr-engine.js`: same-origin Tesseract worker and PDF.js module, explicit local asset paths; no CDN fallback; text-only display; PDF eval disabled; no full viewer or PDF scripting layer.
- `preview/app.js`, HTML/CSS: multi-file, drop, clipboard, language selection, auto OCR, progress, cancel, editable capture, no overwrite of existing content, explicit insertion, metadata note, duplicate review. OCR body compared separately from document provenance labels.
- `server.mjs`: bind loopback only, allowlisted static resources and manifest checks, CSP restricts connections to same origin and allows local workers/WASM; no API POST, no URL fetch. Compared with SC01 CSP, local worker and local fetch are newly allowed. Not a proof against compromised engine or browser.
- No durable attachment storage; files exist in session only; text saved via unchanged repository schema. Existing backup Merge issue remains.

## Dependencies and provenance
Pinned candidate tesseract.js 6.0.1, tesseract.js-core 6.1.2, pdfjs-dist 4.10.38; Apache-2.0 metadata based on npm/upstream docs. These are explicit test pins, not claim of latest or comprehensive security audit. PDF.js 4.10.38 precedes affected range >=5.6.83 in GHSA-hq66-cqwq-w95j; older CVE-2024-4367 was fixed in 4.2.67. `isEvalSupported:false`, strict CSP and no scripting/viewer. Untrusted PDFs not approved. Full supply chain/engine test pending.
- https://github.com/naptha/tesseract.js/blob/master/docs/local-installation.md
- https://www.npmjs.com/package/tesseract.js/v/6.0.1
- https://www.npmjs.com/package/tesseract.js-core/v/6.1.2
- https://www.npmjs.com/package/pdfjs-dist/v/4.10.38
- https://github.com/mozilla/pdf.js/security/advisories/GHSA-hq66-cqwq-w95j
- https://github.com/mozilla/pdf.js/security/advisories/GHSA-wgrm-67xf-hhpq

Network DNS failure prevented package retrieval. ZIP does NOT contain JS/WASM engine bundles; contains actual three traineddata models, license and SHA256, setup script to fetch only exact npm tarballs, check registry integrity and package metadata, retain notices and hash copied assets. Registry-provided integrity is not independently pinned upstream trust root; local manifest detects changes relative to setup, not hostile replacement of manifest itself. Setup not executed on Windows. npm/tar already required; no lifecycle scripts, no paid service. No user file passed to setup.

## Verification
- Node 22.16.0 Linux: 56/56 tests passed (36 SC01 regression, 20 SC02 new); 3 baseline storage suites passed. 36 includes one regression documenting old merge limitation. New tests mock OCR/PDF engine; actual HTTP static/server test.
- Native Tesseract 5.5.0: three synthetic rendered text fixtures matched exactly in vie, eng, kor. Only model smoke; not Tesseract.js.
- Chromium browser attempt blocked by ERR_BLOCKED_BY_ADMINISTRATOR (localhost); no bypass. UI, IndexedDB, clipboard, real browser engines, PDF layout and scan accuracy NOT TESTED.
- Protected prior files 338/338 unchanged; baseline 48/48 and vendor 13/13 match SC01. See evidence/INTEGRITY.json.
- Synthetic fixtures only, no user images sent or processed.

## Remaining gates
Dependency preparation BLOCKED here; Windows setup and OCR/PDF engine acceptance NOT TESTED. Browser/UI acceptance pending. PDF parsing can exhaust resources, limits mitigate but not guarantee. Cancellation best effort. Full OCR text for mixed pages requires forced OCR. No file originals, no production, no cloud sync, no mobile assurance. User next: PREPARE-OCR.cmd, START-PREVIEW.cmd, test fixtures offline; send setup/recognition screenshot. See README.
