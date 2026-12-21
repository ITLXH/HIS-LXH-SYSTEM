# 2026-12-21 Local patient book verification

Request: verify a real record with Lab, US, X-Ray and PMC plus exported PDF and privacy-protected screenshots. Local only, no clinical changes, commit or deployment.

Temporary Edge checks against http://localhost:5175/triage restricted network writes. First session closed before checks ran. Second session returned no readable visit rows. Retry ended with an unspecified error before confirmed access to Triage. No conclusion about availability of complete records. No real PDF or screenshots verified. No application code changed. Next check requires a confirmed authorized HIS session with readable visit history.

## Codex Browser follow-up
User requested the in-app browser only. Edge test ended. Opened http://localhost:5175/triage in Codex Browser and confirmed the local read-only banner and signed-out HIS screen. Awaiting user sign-in. No live record, screenshot or PDF verified. No commit or deployment.

## Local session clarification
User confirmed Edge is signed in. Left Edge untouched per browser preference. Reopened the in-app Codex Local tab at http://localhost:5175/triage and made it visible. Verified login visible and queue hidden. Live PDF and result checks remain pending authorized sign-in.

## Existing Edge Local tab
User requested checking the already signed-in Edge tab. Confirmed active Triage session at http://localhost:5175/triage. Reloaded old UI. Cover visible. First history attached 3/3. Reviewed OPD queue indicators for Dec 1–21 (503 rows). One visit with all four order indicators. Opened all four history tabs. One Lab file, six medication entries, US and X-Ray orders without visible report text or links. Edge PDF viewer showed 1 of 6 and 1/1 attached. Did not validate individual report contents or find a confirmed complete four-result record. Cropped screenshots exclude identifiers. Restored date and Triage. No patient edits, commit or deployment.
