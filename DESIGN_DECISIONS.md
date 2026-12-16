# Mobile design decisions

**Staff Copilot V12** — Start with [copilot.md](copilot.md) for the existing mobile app and online agent. It supersedes V11 for staff Copilot and its navigation emblem only. [Open the screen atlas](copilot/SCREENS.md).

[Return to the implementation guide](appdesign.md)

The reference branch is `mobile-design` in `Emmaco08/cognitarapp`. Later approved entries below supersede earlier guidance only for the stated scope. Preserve the V11 evidence for unaffected screens.

## When Antigravity needs a design decision

1. Identify the exact screen ID, variant, state, trigger, role, device dimensions and affected control. Inspect the corresponding files in `design-reference/handoff`, source handlers, prototype and decisions below.
2. If the answer is still ambiguous, give the owner **one short, ready-to-copy prompt for GPT 6.3 Astra** using the template below. Replace all placeholders yourself. Group related questions. Include GitHub paths with the branch and reference SHA. Use synthetic examples. Exclude personal data, private URLs, secrets and credentials.
3. Pause only the disputed detail. Continue independent work. Do not choose a new look or change the reference on your own.

### Copyable prompt to prepare for the owner

```text
GPT 6.3 Astra, please clarify CogniTara Mobile in https://github.com/Emmaco08/cognitarapp on branch mobile-design. Read appdesign.md and DESIGN_DECISIONS.md. Antigravity used reference commit [SHA].
Screen [ID], role [role], viewport [size], theme [theme], state [trigger and steps], control [name or action].
I checked [specific file paths, layers or source lines]. For motion differences, the origin, destination, event and expected vs observed timestamps are [details]. The unresolved issue is [precise conflict or missing detail]. It affects [observable result]. Should the app [option A] or [option B]?
Please resolve this from the approved design or ask me for the missing product choice. Amend the relevant GitHub guidance and references on mobile-design, record the decision and acceptance check in DESIGN_DECISIONS.md, verify the change, then return the commit SHA and a short instruction I can give Antigravity to resume. Keep production and the implementation branch unchanged.
```

## Applying an amendment

The maintainer should update affected machine-readable files as well as human guidance when appropriate. For a changed screen, keep PNG, measurements, index, inspector and source consistent. Run `python3 design-reference/check_reference.py` and affected interactive checks before publishing. Add a scoped decision below with date, affected states, expected behaviour and verification steps.

Antigravity should fetch `origin/mobile-design`, verify the supplied commit is present and compare with its recorded SHA. From the reference checkout, use `git fetch origin mobile-design` and `git diff --stat OLD_SHA FETCH_HEAD`. For a clean detached reference worktree, use `git switch --detach FETCH_HEAD`. For a clean reference branch, use `git merge --ff-only FETCH_HEAD`. If there are local edits, preserve them and use a fresh detached worktree. Never run these reference update commands on the implementation branch. Read the affected files, rerun the reference check, update the implementation, test the affected states and record the new SHA in progress.

## Decision log

**V11 baseline** · All roles · Source snapshot `5a408bf`

Follow the [V11 contract](design-reference/STRICT_DESIGN.md) and [role rules](design-reference/handoff/product.json). Verify against the role-specific reference files and the [review checklist](design-reference/handoff/review.csv). The reference prototype demonstrates visual behaviour with fictional data. The shipping client uses authenticated school services.

**V11 motion reference** · All roles · [Motion guide](appmotion.md)

Use the [interaction traces](motion/transitions.md) for the triggered event and the [screen guides](motion/index.md) for its destination. The timing guide clarifies the V11 design. Existing role permissions and server behaviour continue to apply.
