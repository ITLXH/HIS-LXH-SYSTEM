# OPD Lab PDF viewer · 2026-12-21

Request: maximize the report and reduce repeated scrolling. Changed src/style.css and src/main.js locally and on the isolated production baseline. Fill the browser viewport, move actions and time picker to the header, compact patient information, request PDF Fit on initial and subsequent loads. Retain native PDF zoom controls.

Edge synthetic http://localhost:5174/opd completed review > Lab count. Tested 390x844, 1366x768 and 1920x1030. Frame heights 684, 696 and 958 px with no outer dialog scroll. Switched two mock reports and closed/reopened. Both builds and isolated result file, OPD persistence and external result checks passed. Native viewer zoom depends on browser support. No real patient access, commit or deployment.

## Production release requested 2026-12-21

Publish only the fullscreen Lab viewer used at http://localhost:5175/opd. Confirmed main at 16101ab94ccd. Fresh tmp/full21-release0642 JS and CSS matched full21a by SHA-256. Repeated authenticated result client, OPD persistence and external results checks passed. Excludes the local preview server. Verify deployed static assets after push.
