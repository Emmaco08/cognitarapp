# CogniTara Mobile Workspace Instructions

- **Build Guide:** [appdesign.md](../../cognitara-reference/appdesign.md) (authoritative on branch `mobile-design` @ `bbcbf8595603aba32a3cc50557bb7303659f7d46`)
- **Design Decisions:** [DESIGN_DECISIONS.md](../../cognitara-reference/DESIGN_DECISIONS.md)
- **Progress Tracker:** [PROGRESS.md](PROGRESS.md)
- **Architecture & Parity Docs:** [docs/](docs/)
- **166-State Review Checklist:** [review.csv](review.csv)

## Resume Protocol

1. Read `mobile/PROGRESS.md` first and check `git status` on branch `mobile/android-ios`.
2. Verify `../cognitara-reference` against `origin/mobile-design` for any recorded amendments in `DESIGN_DECISIONS.md`.
3. Never commit, push, deploy, publish, or mutate production records without explicit owner approval.
4. Preserve monochrome V11 fidelity, strict server-backed RBAC (Admin authoring = Common Entrance only), and single-codebase Android + iOS compatibility.
