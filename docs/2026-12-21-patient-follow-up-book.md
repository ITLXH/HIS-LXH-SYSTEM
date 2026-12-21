# Patient follow-up book · 2026-12-21

Request: local trial of an OPD-style patient file with longitudinal history, results and combined PDF preview/download. Implemented in isolated tmp/opd-1219-grid (src/main.js, src/style.css, src/patientBook.js, package files). Local 5175 uses book21b assets and index via the existing loopback preview. No commit or deployment.

Open http://localhost:5175/triage > history > ປື້ມຕິດຕາມ PDF. The browser renders Lao OPD cover, chronological index and loaded timeline text, then appends supported authenticated LIS/UXI PDF pages with pdf-lib. Explicit order identifiers link LIS orders, otherwise show separate dated entries. Unsupported attachments are listed. The generated summary pages are images. Limited to available timeline records and existing query limits. No assurance of completeness of external systems.

Synthetic Edge at 5174 with two visits and an authenticated-file mock: preview, download, parse three pages, one attachment, close. Rendered and checked sample pages. Build, security, clinical reads, triage CRUD, OPD and external results checks passed. Verified unauthenticated 5175 triage JS contains book controls. Real patient exports, long histories, imaging PDFs and concurrent session changes untested. Test data only in tmp/patient-book-demo.pdf.
