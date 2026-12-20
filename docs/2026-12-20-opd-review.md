# OPD completed visit review · 2026-12-20

Requested a button to revisit saved clinical notes and results after completion. The queue rendered a dash on load and replaced the open button with a dash on completion. Both paths now provide ເບິ່ງຜົນ for existing encounter users. Review skips draft restoration, locks the form and opens read-only Lab, US, X-Ray and medication panels for the same visit. Closing each returns to the note. Existing edit permissions remain unchanged.

Updated src/main.js and scripts/test-opd-persistence.mjs in local and isolated production baseline 6a4b1e0. Both builds and persistence tests passed. Isolated security, clinical reads and visit results passed. Edge at http://localhost:5174/opd using synthetic fixtures only: completed row > review > saved complaint disabled, save disabled > four panels > return to same visit. Mock confirmation showed the review button immediately. A navigation timeout passed on retry. No live LIS PDF, live clinical writes, commit or deployment.

## Release request · 2026-12-20

Requested commit and production deployment of completed-visit review only. Confirmed upstream 6a4b1e0bb318. Repeated OPD persistence and visit-result tests and a fresh Vite build in tmp/review-release1941 successfully. Verify the public version and deployed JS after push. No database changes.
