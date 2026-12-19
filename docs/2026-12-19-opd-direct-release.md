# 2026-12-19 OPD direct opening and chart lifecycle

Requested release after local checks, excluding Observe and IPD. Isolated candidate
tmp/his-v4-clean-1219 based on production 8d95ace, rollback Pages c794be3e-65ba-4855-9ded-e9ccf2ff2dc0.
Registered datalabels before chart creation. Normalized the PMC receipt RPC thenable.
Kept queue URL, selected clinical workspace explicitly, auto-opened diagnostic
pickers with visit identity and filtered choices, and presented pharmacy full screen.
The printed US and X-Ray background remains shared.

Synthetic Edge at http://localhost:5173/opd with intercepted build files and mocked
data reproduced the pre-login chart lifecycle failure and old consultation URL.
After the change both charts updated, all five controls opened and returned to
queue without page errors. Build, diff check, dashboard, auth, auth-session,
security, clinical-reads, registry, OPD, departments, print, simple-medication,
investigation templates, external results, queue LIS and visit results passed.
No real orders, live patient reads, database changes or migrations. Live
authenticated flows and saving remain untested.
