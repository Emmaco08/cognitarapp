# CogniTara Mobile Implementation Plan

## Objective

Deliver the complete, production-ready **CogniTara Mobile (V11)** application for Android (installable preview APK + production AAB) with a single React Native + Expo TypeScript codebase ready for future iOS builds (Xcode / EAS / TestFlight).

## Architecture Overview

- **Framework:** Expo SDK 52 + React Native 0.76 + Expo Router v4 (strict TypeScript)
- **State:** TanStack Query v5 (server state, caching, retries, idempotency) + Zustand v5 (session, theme, tour state, active sitting draft, Copilot local personalisation) + `expo-secure-store` (session token, school binding)
- **Motion & Graphics:** `react-native-reanimated`, `react-native-gesture-handler`, `react-native-svg` (85 exact sprite icons, parametric `SignatureMotif`, `ScoreDial`, `radioWave`, `GateArt`, `Compass`, `WaveIcon`), deterministic procedural particle & orbit renderers (`ParticleUniverse` 6-chapter morph, `CopilotParticles`, `AdminOrbit`)
- **Typography:** Self-hosted `Plus Jakarta Sans` and `Geist Mono` from `design-reference/assets/fonts/ui/` (both variable TTF and instantiated static weights 400-800 for rock-solid Android + iOS weight fidelity) plus platform serif italic (`Georgia` / `serif`) for editorial italic accents
- **API Boundary:** Existing CogniTara Cloud Portal REST endpoints (`/api/v1/portal/*`, `/api/v1/ai/*`) with backwards-compatible Bearer token auth alongside web cookies. Zero direct Postgres/Neon credentials or AI keys in client.

## Directory Layout (`mobile/`)

```
mobile/
  app/                      # Expo Router routes
    _layout.tsx             # Root providers (Query, Theme, SafeArea, GestureHandler, OfflineGate, TourOverlay, NoticeToast)
    index.tsx               # Launch morph + entry gate (intro -> school -> login -> role home)
    (auth)/                 # intro, school, login, register, pending
    (student)/              # (tabs): home, exams, results, profile + brief, sit, finished, score, summary, edit-me, password, system
    (teacher)/              # (tabs): home, papers, copilot, classes, profile + create, jamb, import, paper, paper-settings, organise, bank, compose, preview, live, add-person, person, progression, analytics, reports, report, entrance, entry-desk, copilot sub-screens, edit-me, password, system
    (admin)/                # (tabs): home, papers, copilot, people, profile + cloud, import-status, paper, preview, test-run, sharing, rules, entrance suite (15 screens), member, member-form, pending-list, progression, live, reports, report, releases, attempts, analytics, class-stats, logs, warnings, usage, settings suite, copilot sub-screens, edit-me, password, system
  src/
    theme/                  # V11 light/dark semantic tokens, typography scale, motion constants
    api/                    # Typed HTTP client, error normalisation, all 30 portal + 13 AI modules, offline queue
    stores/                 # authStore, themeStore, sittingStore, copilotStore, tourStore, uiStore
    components/
      ui/                   # Icon (85 exact SVGs), ScreenFrame, TopBar, BottomNav, BottomSheet, Button, Field, SegmentedTabs, ToggleRow, Cell, StatRow, BarChart, ProgressBar, ScoreDial, Note, Tag, ToastNotice, EmptyState
      art/                  # ParticleUniverse, CopilotParticles, SignatureMotif, GateArt, AdminOrbit, SignalWave, CompassIcon, WaveIcon
      math/                 # InlineMathView (KaTeX/mhchem native renderer + interactive formula composer bar)
      exam/                 # ExamRoom (Ordinary + JAMB), ExamDock, QuestionMapSheet, CalculatorSheet, PauseOverlay, SubmitReviewSheet
      copilot/              # CopilotWorkspace (greetings, rotating headlines, 4 suggestions, streaming, tools, plans, confirmation cards, library, memory, favorites)
      tour/                 # AppTourOverlay (7/8/9 steps, spotlight measurement, swipe, inert background, focus/tab/scroll restore)
      system/               # OfflineGate, LaunchCurtain, NotificationSheet
  assets/                   # Bundled fonts + OFL licences + monochrome artwork + app icon/splash
  docs/                     # Architecture, parity, permissions, API contracts, sync, design rules, tests, iOS guide
  __tests__/                # Unit, RBAC, component, Copilot personalisation, sitting recovery, and E2E sync tests
```

## Execution Order

1. **Phase A:** Complete investigation, backend auth audit, and `mobile/docs/` artifacts.
2. **Phase B:** Scaffold Expo project, bundle fonts/icons/art, add backwards-compatible Bearer + auto-role login server support, build shared primitives, launch, 6-chapter onboarding, School ID, Sign-in (with exact error/shake/focus/recovery), Registration, Offline Gate, and all 3 role tours.
3. **Phase C:** Complete Student experience (Home, Exams, Briefing, Ordinary + JAMB Sitting, Calculator, Map, Passage/Figure/Math, Pause/Resume/Timeout/Receipt, Results, Score Review, Summary, Profile).
4. **Phase D:** Complete Teacher experience (Home, Papers, Create, JAMB Builder, Import, Paper Desk, Organise Sections/Groups, Bank, Compose + Inline Math/Chem, Preview, Live Support, Classes, Progression, Analytics, Reports, Delegated Common Entrance, Profile).
5. **Phase E:** Complete Teacher & Admin Copilot experience (Greeting/Headline rotation, 18-topic local + server personalisation, particle morphing, streaming/staged tool progress, Toolbox, Library, Memory, Favorites, Workspace, confirmation cards, strict role guards).
6. **Phase F:** Complete Administrator experience (Home + live orbit, Cloud Access & Desktop Imports, Papers with strict CE-only authoring restriction, full Common Entrance Admissions Suite, People Directory, Live Support, Results & Releases, Analytics, Logs/Warnings/Usage, Settings/Subjects/Grading/Billing/Backups, Profile).
7. **Phase G:** Automated tests (Jest + backend E2E), Playwright/web + Pillow `compare.py` visual verification against V11 reference captures across light/dark and 320/390/430 viewports, Android preview APK + production AAB build, and iOS/TestFlight delivery guide.
