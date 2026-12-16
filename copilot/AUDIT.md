# What exists and what needs to change

[Implementation brief](../copilot.md) · Audit baseline [49069ca](https://github.com/Emmaco08/cognitarapp/tree/49069ca6e9d51cf63c70406f1e73d5267bab10c5) on mobile/android-ios. Line anchors are from that revision. Look up the named symbols again on your working branch.

I rendered the current mobile source through Expo Web with fictional, intercepted responses. Compare [start](before/old.png), [attachment sheet](before/plus.png), [history](before/history.png) and [tools](before/tools.png). Backend findings below come from code review. No production school data, live model responses, private uploads or real credentials were used to evaluate quality. Measure native timings on Android.

## Mobile changes

Paths are relative to mobile/src. Copilot components are in components/copilot.

| Location | Finding | Implementation |
|---|---|---|
| components/ui/BottomNav.tsx near 138 | WaveIcon in the central medallion | Share one new six-petal SVG between all staff tabs. Keep tab indices, tour target, deep links and bottom inset. |
| components/art/particleMath.ts, CopilotParticles.tsx and its web sibling | COPILOT_SERIES revisits robot and knot inside seven slots | Shared seeded buffers, 13 idle forms and event-selected work glyphs. Mirror the reduced-motion branch. |
| CopilotWorkspace.tsx 537–642, 1448 | Welcome request, cache and skeleton can delay a greeting that is known locally | Render local time and first name on frame one. Fetch ranked suggestions independently. Cancel superseded requests. |
| CopilotWorkspace.tsx 763, 876–1025, 2192 | Picker keeps local files, submit drives statuses and plus actions | Implement attachment transfer state and a composer guard shared by touch, IME, tools, suggestions and retries. Support quote, selection, edit-as-new and save on long press. |
| CopilotWorkPlanner.ts | Predicts steps from request text | Use predicted text only as a neutral label before a real event. Let the service describe actual work. |
| CopilotSubScreens.tsx 82, 244, 406, 625, 683, 798 | Toolbox, playbook, history, numbered client pages of 12, memory and prompts | Preserve create, use, edit, pin, rename, delete and role actions. Open chat drawer in place, use keyset pagination, dedicated full-height managers and reversible edits. |
| stores/copilotStore.ts 49 and 140–175 | 34 tool entries and account topics | [Catalogue snapshot](app/catalogue.js) preserves all IDs and role lists. Bind to live metadata and intersect with school capability, subject and assignment. Keep a server allowlist. |
| CopilotCards.tsx 134, 517, 612, 717 | QuickFormCard, ProposedActionCard, PlanCardView, QuestionPatchCard | Distinguish missing fields, proposal, pending execution, partially applied and verified receipts. Preserve native field types, cancellation, patch editing, per-step approval and supported undo. |
| CopilotCards.tsx 1189, 1349, 1427, 1509, 1633 | Visual blocks, printable, memory, feedback and yes_no affordance with a single affirmative. Post-action suggestions can replace the previous set | Keep rich blocks, both ratings, printable/export and undo. Bind each choice to its turn and offer No and revise. |
| CopilotMarkdown.tsx 74, 83, 428 | Table parser and block reveal | Stream stable blocks. Preserve equations, diagrams and code. Add accessible table detail, horizontal scroll, numeric sort and lazy rows. |
| api/copilot.ts 279, 314, 411, 543, 611, 724, 852 | Normalisation, NDJSON, inline base64/text, execute fallback treats absent ok as true, thread and memory calls | Validate typed terminal events. Never infer completion from HTTP status or an absent flag. Migrate uploads, paging and private capabilities with the server. |

## Online service changes

Paths are relative to web. API routes live under app/api/v1/ai/*/route.ts.

| Path | Current behaviour and change |
|---|---|
| copilot-agent 63–123, 180–213 | 3,500,000 byte request guard, inline attachment validation, last 20 client entries, scoped server thread and working state, persistDone and NDJSON. Add reference resolution before model context, scrub before persistence and gate private runs. |
| lib/copilot-uploads.ts 45–48 | 5 attachments, 5 vision images, 2,400,000 bytes per image, 24,000 extracted characters. Preserve legacy guards. Advertise supported types and limits to new clients. |
| copilot-execute 84–110 | Result message and post_followups may be written back to history. Scrub at tool boundaries before this path, all model input, raw response capture and telemetry. |
| lib/copilot-tools-v2.ts near 252 and 3142–3304, lib/copilot-tools.ts 1828–1863 | The student proposal exposes name, username and class. The create path accepts an optional password or generates one, hashes it, then returns temp_password and repeats the value in message. Teacher registration can require approval. There is no universal default. Handle created, requested and denied separately. |
| lib/copilot-admin-v219.ts near 2950 and 3250 | Check the other temporary_password variants, including co-admin and entrance flows. Protect batch and undo payloads too. |
| lib/ai-agent-copilot.ts near 2051, 2389, 2617 and lib/copilot-agent-prompt.ts | Explicit save_user_memory and follow-up shaping exist. Introduce structured turn decisions, evidence-based preferences, grounded recommendations and scoped authoritative results. |
| copilot-threads and lib/copilot-history.ts 24, 180, 309, 366 | List defaults to 60, retention 100 threads and 80 messages, agent recent window 10. A client-only pager can miss older items. Fetch cursor pages, retain scroll anchors and use compact confirmed state for older context. |
| lib/copilot-memory.ts 119–221, 260–456, 532–647, 686 onward | Existing scrubbing, memory enablement and CRUD, working thread state, undo snapshots, playbooks and prompts. Extend these stores with provenance and permission flags. Keep 30 memories per actor, 15 rules per school and 12 saved prompts per actor unless explicitly migrated. |
| lib/copilot-welcome.ts, lib/copilot-web.ts, lib/copilot-schemas.ts, lib/copilot-diagrams.ts, lib/copilot-forensics.ts | Keep validated welcome, research, schemas, generated visuals and analysis services. Connect each to the work-state dispatcher and evidence UI. |

## Preserve these workflows

The 34 mobile tool entries are shortcuts, not the full set of executable server actions. Build a checked inventory from the live tool registry and corresponding execute handlers. For each record permitted roles, input schema, evidence, output renderer, compensating action, approval requirement and test fixture. Fail CI on an unclassified action.

* Teacher paper creation, blueprint, parallel forms and MCQ generation use **draft → details → made**. Require section totals, curriculum, duration, difficulty, language, groups, instructions, answer keys and destination. Review images, passages and formulas using the existing editor. Never silently publish.
* Teacher remediation, remarks, parent briefs and gap reports inherit **table → remediate → guide**. Use the actual learner scope. Require separate explicit permission for any delivery. Keep predictions out of permanent student records.
* Shared research, brief, readiness, forensics, invigilation, comparison, distractors and progression use **research**, **brief**, **support**, **ready**, **table** and **confirm**. Show action target count, warnings and evidence before any action. Lock controls for an expired sitting.
* Admin coverage, staffing, subjects, settings, classes, students, co-admins, handover, delegation, audit logs, reports, adoption and term rollover use **school → details → confirm → verified receipt**. Preserve risk summaries, scope diff, staged batches, export and server-supported undo. Protect personal fields in tables.
* Admin admissions use **ce** with an explicit entrance exam ID. Cutoff simulation must be visibly hypothetical. Applying a threshold is a separate proposal. The registration queue follows **approval → approve → created**. Revalidate assignment on every reveal.
* Shared patterns cover the long tail. The atlas shows representative workflows. Some catalogue entries only demonstrate configuration and a review request. Keep the real execution pipeline and extend the same patterns to every tool, including ones added since this audit.
