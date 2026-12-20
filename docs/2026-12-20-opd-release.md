# OPD release · 2026-12-20

Request: publish the requested OPD changes only. For every subsequent change, keep a dated Markdown note under docs/ with the request, changes, checks, local path and gaps. Omit patient identifiers and secrets.

Based on production fb55cd295b5e. Queue now places HN after time and combines title with name. Open encounter, history and edit are explicit. Lab, US, X-Ray and PMC use colored indicators with hover/focus details. The full-screen encounter combines patient details, vitals and history, separates draft and final confirmation, and restores the encounter after closing each order form. Order history is expandable and sheet pagination sits by the sheet. Updated queue assertions.

Verified with a fresh Vite build in tmp/opd-release20c and npm tests opd, security, auth, clinical-reads, opd-departments, opd-print and simple-medication. Node visit-results, pmc-orders and pmc-prescriptions checks passed. No test-opd-pmc-results.mjs in this baseline. Edge synthetic preview http://localhost:5174/opd with outbound application requests blocked: check HN and pending/ready states, open history, return from all four pickers, toggle history, confirm mock completion. PMC uses Rx rows, not a separate results panel. No live saves or real order submissions tested.

Excluded Observe/IPD features, experimental cross-doctor Auto Typing SQL and unrelated local work. Deployment must be verified separately against the public version endpoint.
