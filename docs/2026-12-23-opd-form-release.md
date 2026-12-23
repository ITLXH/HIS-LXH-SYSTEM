# 2026-12-23 OPD order preview and printing release

Request: publish only the Local 5175 OPD Lab, US, X-Ray and PMC view/print changes. Isolated from main c671164. No Observe, IPD, database or submission changes.

Saved investigations open on the form with batch selection, results switch and PDF. Print selected pages with stronger checks and inline Others, retaining overflow and notes. Leave order numbers blank and hide duplicate saved PMC panels. Existing production dose handling retained.

Local reference http://localhost:5175/opd → completed visit → service. Fresh Vite build passed (chunk size warning). Passed investigation templates, settings route, OPD print, local RX, OPD persistence, medication draft rows and PMC source unit tests. Edge synthetic fixture against the isolated build passed switching saved forms, investigation PDF signatures and PMC view and print. Sandboxed PMC frame reported service worker access warnings. No live patient session, live LIS or physical printer check.
