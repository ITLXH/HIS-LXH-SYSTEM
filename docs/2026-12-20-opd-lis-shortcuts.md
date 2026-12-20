# OPD Lab PDF shortcuts · 2026-12-20

Request: show clickable numbers above the saved encounter for LIS files, including separate uploads on one order. Previously HIS summary and LIS file counts differed and labels grouped by order. Added numbered shortcuts to encounter and Lab titles, latest first, and aligned Lab badge and file labels with the loaded list. Guard against stale requests and patient switches. The HIS order total remains separate.

Both builds and authenticated result client tests passed. On the isolated 73fb080 baseline, OPD persistence, visit results, security, clinical reads and external results passed. Edge http://localhost:5174/opd mock review with zero HIS orders and two LIS uploads on one order showed 2 and opened distinct mock file URLs in newest-first order. No live PDF or live writes. This baseline retrieves by HN and date, not guaranteed visit linkage for multiple visits that day. Root retains stricter order matching. Local only.

## 2026-12-20 · Replace shortcuts with one Lab results modal

Requested direct click on the green Lab count and selection by time, then commit and deploy. Supersedes the title buttons above. The green count opens the newest available PDF. In completed review, clicking the Lab button also opens it. In active encounters the rest of the button retains ordering. The same dialog switches authenticated PDF blobs by upload time and file sequence. Existing HN/day scope on production remains a limitation when several encounters occur on the same day.

Tested on http://localhost:5174/opd with Edge, two synthetic PDFs for one order and no HIS lab rows. Confirmed count, newest first, second URL, close and reopen. Fresh local and release builds, result file client, OPD persistence, visit results, result toast, external results, security and clinical reads passed. No live records used. Production check limited to public assets.
