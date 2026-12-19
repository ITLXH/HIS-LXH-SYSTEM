# 2026-12-19 V4 login and clinical lists

Requested a verified release of Login, registration, queue and history with clinical reads, excluding Observe and IPD. Based on production 7b7803acb9f4ed0bb0e3551729d501d2cee4ef67, Cloudflare Pages his-lxh-system deployment 6ae9d40a-7b29-439e-87fb-36d1e5c20530 for rollback.

Updated login branding and removed V3. Added separate title and birth date columns alongside name, gender and age. Remapped registry filters and ordering. Paginate scoped patient and visit reads with deterministic ordering. Preserve complete results on read failure, label stale ranges and clear summary data on session end. No schema or production data writes.

Verified on Edge at http://localhost:5173/patients with a loopback-only synthetic backend, then /report and /visit_history. Login, title and populated five-field sequence passed. No live authentication or clinical writes tested. Test server and screenshots remain outside the release.

Passed production build, login layout, auth, auth-session, security, notification boundary, registry, OPD persistence, departments and print. Candidate clinical-reads covers summary pagination, partial failures and stale requests. The wider development suite passed in its original workspace only. It depends on dashboard and picker features absent on main and is not part of this release. No Observe/IPD, backup, workflow or migration edits. Export issues from the separate development branch were not included. Verify deployment revision after push.
