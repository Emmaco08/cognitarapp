# Mobile loading and recovery review

**Scope.** Static inventory of the 75 non-index screens in the preview baseline
`abb538f4`; excludes navigation layouts and new routes added by parallel work.
This is not a claim that 75 screens were tested on a device. The UI uses the
existing monochrome palette, school identity, safe insets and typography.
Skeletons represent content that has not arrived. A submit, save, real-time
exam or local screen should not be replaced by a full-page skeleton.

## Route inventory

| Role | Screens | Loading, empty and failure treatment |
| --- | --- | --- |
| Public | intro, school, login, pending | Local opening and confirmation screens. Lookup/sign-in keep their own button feedback and inline errors. |
| Public | register | Form placeholder during school lookup; unavailable options are distinct from no classes. |
| Student | home, exams, results | Next-exam hero and counts, exam tiles, score gauge and transcript. A failed or paused first read is not an empty term. |
| Student | brief, score, summary | Exam briefing, score slip, summary rows. Keep status, retry or access messages separate from actual marks. |
| Student | sit, finished | Keep the active session, answer-saving state and submission receipt visible. Recovery is owned by the exam flow, not a decorative loader. |
| Teacher | home, classes, papers | Totals and recents, class selector and roster, grid or list matching the selected view. A partial class read must not turn recent sign-ups into a roster. Paper-count failure does not empty a valid roster. |
| Teacher | add-person, person | Verify registration metadata before offering edits. Reports and script links remain distinct from missing results. |
| Teacher | create, compose, organise, paper, preview | Preserve the editor or paper shape. Use PaperLoadState for guarded paper reads. A bad paper ID is not a blank editable document. |
| Teacher | bank, import, jamb, entrance | Separate bank, destination, catalogue and grants states. A partial question search must not be presented as a complete empty bank. |
| Teacher | workspace | Local links filtered by permissions, no fetch placeholder needed. |
| Admin | home, papers, people, member, member-form, pending-list | School status, live lists, roster rows and forms. Suppress unknown counts; retry unavailable data. Invalidate stale bulk confirmations. |
| Admin | entrance, entry-desk, ce-compose, decisions, paper | Admissions lists and details, question form and oversight. Keep unavailable separate from zero applicants or missing paper. |
| Admin | cloud, settings, logs, warnings, usage, releases | Access dial, settings, filtered logs, totals and release lists. Unknown status must not imply disabled access or a clean record. |
| Teacher + Admin | analytics, reports, live, progression | Matched stats/chart, grade ledger, active sessions, class and student selectors. Keep unavailable data out of destructive controls. Legacy tour sample actions never send real support commands. |
| Teacher + Admin | copilot, copilot-toolbox, copilot-memory, copilot-favorites, copilot-library | The Copilot workspace owns generation, local content and remote retrieval. Its shared placeholders inherit the same motion and accessibility rules. |
| All signed-in roles | profile, edit-me, password, system | Show local identity or editable fields immediately; display asynchronous badges or operation feedback only in the affected area. |

## Verification and remaining device checks

- `__tests__/schoolLists.test.ts` and `__tests__/analyticsPayload.test.ts`
  cover partial and malformed reads, valid empty arrays, genuine zero scores,
  current and older portal fields, and absence of an aggregate pass rate.
- Synthetic Expo web fixtures hold portal responses before resolving them.
  At 320 px the student home hero and totals land on the same top and bottom
  edges before and after the fixture returns. At 390 px the dark result
  gauge matches its loaded container. At 430 px, with motion enabled, the
  focused exam list animates while the other mounted tab placeholders stay
  still. With reduced motion the placeholders remain visible and static.
- Also exercise a failed GET followed by retry on teacher analytics, live
  support, reports, progression and classes. A request failure should show
  an explanation and a usable retry, not a zero count. Test a valid empty
  response separately. Confirm the sample live monitor sends no POST.
- Before release, still check TalkBack and large text, interruption while a
  confirmation is open, foreground/background transitions and dropped frames
  on target Android hardware. Web viewport checks are not native latency data.
