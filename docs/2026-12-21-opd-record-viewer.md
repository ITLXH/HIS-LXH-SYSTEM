# 2026-12-21 Patient book

Requested clickable OPD Card, follow-up and Lab, US, X-Ray and PMC history on local.
The record viewer opens the latest OPD visit and reuses the two print sheets in an isolated preview. Select a visit in the sidebar. Category tabs aggregate loaded records by date, with unmatched LIS listed separately. The PDF remains a summary plus available attachments.

Local path http://localhost:5175/triage → history. Read-only local build reader21d returned 200 with viewer bundle. No deploy or patient changes.
Security, clinical-reads, triage-crud, opd and external-results passed before final modal timing adjustment. Fresh build and Edge fixture passed after adjustment including both sheets, Lab list, tab navigation and 3-page download with one attachment. No live data check or populated US, X-Ray and PMC verification. Profile uses current patient data. Long notes may exceed print layout, use details.
