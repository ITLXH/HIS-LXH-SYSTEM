# 2026-12-27 OPD follow-up print release

Requested release of Local 5175 OPD follow-up printing only. Based on origin/main 42616c7. Added the clinical footer button, visit-bound follow-up rendering, bold headings, medicine rows and totals, and 36/44/20 column layout. Kept the production print lifecycle and record-book preview. Clear follow-up mode after printing. No Observe, IPD or database changes.

Reference http://localhost:5175/opd → open clinical encounter → print follow-up. First Edge test exposed registration sheet also visible. Fixed cleanup timing and rebuilt into fresh tmp output. Isolated Edge synthetic retry verified hidden registration sheet, live form values, medicine total, lab and follow-up, and one A4 page via pdfinfo. OPD card, order print, persistence, vitals and investigation template checks. No live patient, long-record or physical printer test.
