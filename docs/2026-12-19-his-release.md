# 2026-12-19 HIS release
User approved delivery based on local verification. Base b482f759627a, previous production deployment 72f56497-794e-4483-baa6-f1d6eb23e4f2.
Parallel startup and scoped queue reads, fixed blue OPD icons and status dots, faster registry lookup and formatted phone support, separate Triage demographic columns. Observe and IPD unchanged. No migrations.
Local synthetic Edge http://localhost:5173/patients search 221–253 ms, /triage 13 cells without horizontal overflow at 1908 px, /opd four services. Auth, security, registry, clinical reads, OPD, Triage and startup checks passed. Authenticated live latency remains unmeasured. Public version and login to be verified after delivery.
