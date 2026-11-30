# Coordinated release readiness — 22 November 2026

**Historical candidate. The current develop reconciliation and validation are recorded in [the November 25 report](single-release-readiness-20261125.md).**

The external exercise extraction is implemented and validated locally. All work remains uncommitted; nothing was pushed, published, deployed or applied to a live database. The user will create the external repository later. Target image publication, real environment values, backups/migrations and cluster staging remain release operations.

`learning-exercises` is an independent sibling project owning the SQL worker/PGlite dependency, number-base/unit tools, exercise/quiz UI and authoring presets, six curriculum catalogs and their seed definitions. It reuses shared UI/tokens and the activity SDK without importing EEVEE application source or receiving database credentials. EEVEE no longer builds those runtimes or embeds that curriculum. A source boundary scan checks the moved paths, runtime dependency/build scripts and forbidden source imports.

EEVEE keeps canonical assessment records and attempts so existing IDs, grades and class links survive the move. An experience can register independently from its provider. The class feed shows all activity sources with generic launch and staff authoring links; ESPEON retains external content ownership, and authorized Ninetails assignments retain the same programming activity identity. Historical exercise URLs resolve through the configured external experience. Closed exercise views remain usable for released feedback; current host rules still reject late submissions.

External staff seeding offers preview/apply through the shared SDK. A source key or explicit same-class ID reuses existing records, preserving teacher changes/publication/attempts byte for byte. Ambiguous matches fail. Apply serializes per class in one transaction; new records stay drafts with feedback unreleased. Preview uses SELECT only. Staff authoring retains frozen-question and feedback-release rules. Native quiz callbacks commit a UUID receipt and canonical attempt atomically; replay cannot create another grade. Every operation reloads current actor/class authority. Public contexts omit private quiz keys and staff detection evidence.

Observed validation:

| Check | Result |
| --- | --- |
| EEVEE API | 566 passed, 12 platform/opt-in tests skipped on this host |
| EEVEE frontend | 91 passed, 7 platform-specific tests skipped |
| Ninetails | 107 passed |
| ESPEON backend | 106 passed, 1 opt-in PostgreSQL test skipped |
| Shared activity SDK | 27 passed, formatting and compilation passed; cookie renewal, concurrent refresh and cross-tab race cases included |
| External exercise UI/runtime | 8 UI/conversion tests and 5 curriculum tests passed; all 30 SQL reference solutions executed against real in-memory PostgreSQL |
| External SQL worker | Guided INSERT/UPDATE/DELETE/ROLLBACK, error recovery, bounded results and reset passed |
| Builds | Current API, EEVEE frontend and external exercise production images built locally |
| Helm | Host overlay and external chart lint/render passed with synthetic public origin; no install/upgrade |
| Source boundary | No moved runtime/catalog/dependency remains active in the host; no host-to-external application imports |
| Current external production dependency audit | 0 known vulnerabilities reported by npm |

The disposable assembled rehearsal ran the current API/exercise images with ESPEON, PostgreSQL 16 and Redis. It applied all 39 real EEVEE migrations, loaded only synthetic accounts/classes/content, and passed 18 HTTP protocol cases plus the migration case. Those checks include mixed class feed, ESPEON source ownership, existing Ninetails assignment identity, actual external app/worker assets, private authoring, Origin/session guards, real host-cookie renewal through the shared SDK, read-only preview, seed reentry without content/grade changes, hidden new drafts, atomic quiz retries, frozen questions, released feedback, deadline behavior and immediate membership/role revocation. All eight owned resources were removed or confirmed absent.

Evidence is in `../../output/external-learning-extraction-20261122/`. The November 19 report/images remain historical validation for unchanged components; the extraction requires the updated API/frontend plus the new external app. Previously published archives are not overwritten. Git HEADs remain EEVEE `0087898a` and ESPEON `6d711b9`; no new repository or branch was created.

No claim is made that local tests establish target-cluster TLS/DNS, CNI enforcement, persistent-volume recovery, real grading Jobs or classroom load. Those staging checks remain in `../../infrastructure/release/README.md` and must be completed before release traffic.
