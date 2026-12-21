# 2026-12-21 OPD book cover

Request — cover first, latest history first, local check of four categories and PDF with screenshots.
Shared bookCover.js draws the logo, HN and name for the viewer and PDF. Initial page is cover. Profile remains available via its tab. Existing descending event order retained.
Edge mock on 5174 verified cover, newest through oldest records, OPD and follow-up, Lab, US, X-Ray and PMC. Six downloaded pages rendered with pdftoppm and inspected. Three placeholder reports appended, PMC in summary. No live integration or clinical contents verified.
Build cover21a and security, clinical-reads, triage-crud, opd and external-results passed. Local http://localhost:5175/triage → history returned 200 with matching read-only bundle. No commit, deployment or real record changes.
