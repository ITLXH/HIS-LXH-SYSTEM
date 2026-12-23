# 2026-12-23 PMC prescribing and A4 printing

Requested production release of the OPD medication changes from Local 5175 only. Isolated on origin/main 34c87a3. Observe and IPD excluded.

Updated inline dose/unit, routes, frequency and timing, draft print, saved prescription selector, A4 layout and hospital artwork. Retained numeric PMC dose validation, source unit code and catalogue identity. Selected dose unit travels in directions.

Verification with synthetic data: local-rx-form, medication-draft-rows, medication-order-options, opd-order-print, simple-medication, medication-directions, native-submission-client and pmc-source-unit. Vite production build passed in a fresh tmp directory after installing locked dependencies. Chunk size warning. No live prescription submission or physical printing tested.

Local reference http://localhost:5175/opd → PMC → draft print or completed prescription. Production keeps existing permissions and submission workflow.
