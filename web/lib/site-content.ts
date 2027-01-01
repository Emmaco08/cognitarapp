/**
 * Single source of truth for CogniTara's editorial pages:
 * /roadmap, /changelogs, /guides, /faq, /blog, /blog/[slug], /about, and /support.
 */

export interface ChangelogRelease {
  version: string;
  date: string;
  title: string;
  summary: string;
  newItems?: string[];
  improvedItems?: string[];
  fixedItems?: string[];
}

export const CHANGELOG_RELEASES: ChangelogRelease[] = [
  {
    version: "v2.28.2",
    date: "January 1, 2027",
    title: "Full-stack stability, security, and platform-wide bug fixes",
    summary:
      "Comprehensive reliability and security sweep across CogniTara Studio Desktop, the Offline LAN Exam Engine, Cloud Portal, Campus web-mobile, and the native Android/iOS app.",
    improvedItems: [
      "Hardened Studio Desktop updater, downloader, backup, and cloud sync reliability including atomic patch staging, redirect-safe downloads, and proxy/TLS resilience.",
      "Improved Offline LAN Exam Engine session safety, class/specialisation eligibility checks, schema-safe migrations, and JAMB/regular exam stability.",
      "Aligned Campus web-mobile and native Android/iOS apps with all backend contracts, safe HTML printing, external-link validation, and native exam guards.",
    ],
    fixedItems: [
      "Fixed 22 verified issues across Desktop Studio renderer, main process, updater, and local server lifecycle.",
      "Fixed backend IDOR, self-registration enforcement, grading preset rules, bulk exam actions, multi-track teacher assignments, and image removal across Cloud API and Online Portal.",
      "Fixed mobile exam back-button/swipe-back guards, anti-cheat screenshot protection, StaffGuard picker lockouts, cold-start logout token revocation, and Reanimated frame-callback pausing.",
    ],
  },
  {
    version: "v2.28.1",
    date: "December 31, 2026",
    title: "Reliable Cloud sign-in and account creation on Windows",
    summary:
      "Studio now connects cleanly across restricted school networks, mobile hotspots, proxies, and antivirus HTTPS shields with automatic multi-host failover.",
    improvedItems: [
      "Added automatic failover across cognitara.net, Cloudflare-routed portal.cognitara.net, and cognitara-cloud.vercel.app for Cloud Auth, Backups, Online Portal sync, Update checks, and Licence activation.",
      "Added 3-layer Windows network resilience using Electron's Chromium network stack (respecting Windows proxies and Root CAs), direct fetch fallback for broken proxy or NLA states, and forced IPv4 HTTPS fallback for broken IPv6 routers.",
      "Replaced misleading cached-data offline messages during sign-in and sign-up with clear diagnostics for Wi-Fi login pages, PC clock/certificate issues, DNS failures, and timeouts.",
    ],
    fixedItems: [
      "Fixed desktop Cloud Sign-In and Create Account reporting false offline errors on Windows networks where vercel.app was blocked or Node.js ignored Windows system proxy and Root CA certificates.",
      "Fixed Import Exam and Copilot file/photo question extraction workflows.",
    ],
  },
  {
    version: "v2.28.0",
    date: "December 28, 2026",
    title: "Copilot across Studio and the school portal",
    summary: "Teachers and administrators can use the mobile Copilot workspace in their browser.",
    newItems: [
      "Open Copilot from a Studio dashboard without leaving your current page.",
      "Choose whether Copilot recalls preferences, learns from conversations or uses recent chats for suggestions.",
    ],
    improvedItems: [
      "Review question groups in one draft before saving them.",
      "Check for missing questions, duplicate wording and incomplete choices.",
      "Keep your current paper in context without repeating a previous action when you say hello.",
    ],
  },
  {
    version: "v2.27.0",
    date: "December 27, 2026",
    title: "Backups and exam results",
    summary: "Follow a backup from this PC to the cloud and check the verified copy.",
    newItems: ["Open a separate results page after submitting an exam."],
    improvedItems: [
      "Find Studio tools in the sidebar and search from the top bar.",
      "Retry interrupted parts of large cloud uploads.",
      "Jump to unanswered questions in a compact question map.",
    ],
  },
  {
    version: "v2.26.0",
    date: "December 26, 2026",
    title: "A clearer exam experience",
    summary: "Students can focus on one question and open the question map to check their work.",
    newItems: ["Use the same bottom controls in standard, Common Entrance and JAMB exams."],
    improvedItems: [
      "See setup progress and switch between tools from the new Studio navigation bar.",
      "Review exam details, confirm submission and check scores on smaller screens.",
      "Receive Cloud and backup notifications without shifting the page.",
    ],
  },
  {
    version: "v2.25.0",
    date: "December 26, 2026",
    title: "A simpler school workspace",
    summary: "Studio has a clearer setup, a new local homepage and refreshed workspaces for students, teachers and administrators.",
    newItems: [
      "Reset your Cloud password with a code sent to your school email.",
      "Jump to the next unanswered question in regular, Common Entrance and JAMB exams.",
      "Insert editable derivatives, integrals, sums, limits, matrices and quadratic formulas.",
    ],
    improvedItems: [
      "Keep the student preview in sight while editing a formula.",
      "Find update status, support and school sync actions more easily.",
    ],
  },
  {
    version: "v2.24.2",
    date: "December 26, 2026",
    title: "More reliable exam saves",
    summary: "Regular and Common Entrance exams now include the active session when saving on refresh and at time expiry.",
    improvedItems: ["Exam pages and the live monitor use the same 90-second threshold for a lost connection."],
    fixedItems: ["A page refresh can save progress without locking the exam. Studio still rejects saves from a computer after the attempt moves to another one."],
  },
  {
    version: "v2.24.1",
    date: "December 26, 2026",
    title: "Safer updates and clearer recovery",
    summary: "Studio checks for unfinished exams and verifies a local backup before it installs an update.",
    newItems: ["Search local backups by date, file name or type. See which copies passed verification.", "See recent network activity and scheduled backup failures on the server dashboard."],
    improvedItems: ["Studio checks backup files when you open Backups so a large archive no longer slows down startup.", "Review the exact backup and the effect of a restore before confirming."],
    fixedItems: ["Update checks and install requests cannot run twice at the same time. Studio tries to reconnect the exam server if installation fails before handoff.", "Changing unrelated preferences no longer resets the backup timer."],
  },
  {
    version: "v2.24.0",
    date: "December 17, 2026",
    title: "Simpler setup and local exam dashboards",
    summary: "Set up Studio one step at a time and see active exams at a glance.",
    newItems: ["Role-specific dashboards for students, teachers and administrators on the school network."],
    improvedItems: ["Approve generated questions together from the destination paper preview.", "Find school preferences, network options, updates and support in separate settings tabs."],
    fixedItems: ["Studio checks staged update files again before installation and rejects Windows downloads with missing checksums."],
  },
  {
    version: "v2.23.0",
    date: "December 6, 2026",
    title: "Fixed Small Delta Patch Updates, High-Speed Parallel Downloads, Polished Update UI & Connected Offline Copilot",
    summary:
      "CogniTara Studio v2.23.0 permanently fixes small delta patch updates on Windows by bypassing Electron ASAR path interception with original-fs, accelerates update downloads with parallel multi-connection HTTP Range chunking, polishes the floating update dock and portrait install cards, upgrades Copilot live web search for fresh date-aware results with zero script leakage, and connects Offline Desktop Studio Copilot seamlessly to CogniTara Cloud managed AI.",
    newItems: [
      "High-Speed Multi-Connection Parallel Update Downloader: Downloads delta patches, full updates, and setup installers using up to 8 concurrent HTTP Range connections with dynamic work stealing, TCP_NODELAY, stalled-segment recovery, signed URL refresh, and automatic single-stream fallback (achieving multi-megabyte-per-second throughput on GitHub Releases).",
      "Offline Desktop Studio Cloud AI Connection: Offline Flask Server Copilot now connects directly to the same CogniTara Cloud managed AI relay used by the Online Portal using either a signed paid license lease, an active 14-day trial lease, or a signed-in Desktop Cloud account session, with live token sync and multi-host failover.",
      "Date-Aware Freshness Filtering in Copilot Web Search: Added explicit freshness controls (day, week, month, year, any) and live UTC date anchoring across both Offline Studio and Online Cloud Portal search engines so current-events queries retrieve today's breaking news instead of stale archives.",
    ],
    improvedItems: [
      "Redesigned Floating Update Dock & Portrait Install Cards: Replaced the colliding progress ring and square badge with a clean monochrome brand tile and live status indicator, added a hairline horizontal progress bar, prevented metadata text truncation, and refined error and finish modal geometry in both Light and Dark themes.",
      "Cleaner Web Search Extraction & Exclusion Handling: Stripped minified page scripts and telemetry headers before ranking, blocked unscrapable redirect wrappers, enforced negative query exclusions, and gated recency boosts strictly on topic relevance.",
    ],
    fixedItems: [
      "Permanent Fix for Small Delta Patch Failures: Switched all delta staging, ZIP extraction, SHA-256 verification, and helper deployment I/O to Electron's original-fs so writing resources/app.asar never triggers 'Invalid package ...app.asar' errors. Verified on Windows CI with a poisoned ASAR filesystem test and live native cognitara-updater.exe swap.",
      "Fixed Offline Server Copilot 'AI is not connected' Errors: Resolved vault reader mismatches, normalized legacy www.cognitara.net URLs, added UUID validation guards for trial lease IDs on Cloud AI routes, and enabled automatic Cloud AI fallback when custom keys fail.",
      "Preserved Python runtime ABI (py311-v2) so existing installations on v2.20.0+ receive future updates as fast lightweight delta patches.",
    ],
  },
  {
    version: "v2.22.0",
    date: "December 6, 2026",
    title: "Authentic JAMB UTME CBT Suite & Extensible Standardized Exam Bank",
    summary:
      "CogniTara Studio v2.22.0 introduces a complete JAMB UTME Computer-Based Testing suite across both Offline Desktop Studio and the Online Cloud Portal, backed by a locally mirrored 33,444-question JAMB bank (15 subjects, 47 years from 1978 to 2025) with automatic silent background updates and an extensible exam-body architecture ready for WAEC, NECO, JUPEB, and BECE.",
    newItems: [
      "Authentic JAMB UTME CBT Examination Hall: Dedicated deep JAMB green and gold interface with the official JAMB crest, 4-subject top switching tabs, collapsible Comprehension and Cloze reading passages, KaTeX mathematics and diagram rendering, classic 8-key JAMB keyboard navigation (A-D, N, P, R, S, Y, Esc), built-in Basic 4-Function JAMB Calculator, and Submit Summary Modal. Regular school examinations remain completely unchanged.",
      "Four Teacher JAMB Assignment Modes: Teachers can assign Full JAMB Mocks (60 Use of English + 3 x 40 electives = 180 questions, 120 minutes, /400 official scale), Subject-by-Subject drills (60 questions / 60 minutes for Use of English honoring the 8-section JAMB blueprint; 40 questions / 40 minutes for other subjects), Topic-by-Topic syllabus drills, or fully Custom UTME papers (1 to 4 subjects, custom counts, duration, year selection, English novel, and per-student vs shared paper).",
      "Official 400-Point JAMB Result Notification Slip & Worked Explanations: Automatic per-subject normalization to /100 and official aggregate scaling to /400 with admission readiness remarks, printable slip, and filterable worked KaTeX explanations.",
      "Mirrored Own-Database Architecture & Silent Incremental Sync: All 33,444+ published questions and reading passages are mirrored into CogniTara's own cloud Postgres and offline SQLite bank (cognitara_bank.db) so live examinations never depend on external servers, while silently pulling newly added questions in the background.",
      "Secret Random-Year Backfill & Zero Student Leakage: When a specific past year or section has fewer questions than requested, CogniTara silently fills the exact gap with non-duplicate items and atomic reading passages from other years with zero year, backfill, or difficulty hints exposed to students.",
    ],
    improvedItems: [
      "Full Copilot & Telemetry Parity: Teachers can inspect mirrored JAMB bank coverage, browse syllabus topics, and create JAMB CBT papers directly through Copilot with 30-minute HMAC Undo (while Administrator create attempts remain strictly read-only), and Usage Intelligence now tracks JAMB CBT Builder and Exam Room adoption.",
      "Bidirectional v2.22 Cloud Sync: Standardized exam configs, frozen student JAMB papers, and official 400-point result slips sync seamlessly between Offline Desktop Studio and the Online Cloud Portal.",
    ],
    fixedItems: [
      "Preserved Python runtime ABI (py311-v2) so existing CogniTara Studio installations receive v2.22.0 as a fast lightweight native delta update.",
      "Hardened online-to-offline exam merge defaults for standardized exam configurations and removed stale timestamp inserts on portal exam sections.",
    ],
  },
  {
    version: "v2.21.0",
    date: "December 6, 2026",
    title: "School Governance Suite, Fair Difficulty Engine & Automatic Usage Intelligence",
    summary:
      "CogniTara Studio v2.21.0 ships six major school governance, assessment fairness, and operational intelligence upgrades across Offline Desktop Studio, the Online Cloud Portal, Bidirectional Sync, Developer HQ, and both Admin and Teacher Copilots: tiered Common Entrance teacher delegation, 3-mode teacher student enrollment policy, teacher-only balanced question difficulty delivery, exam ownership handover and co-teacher access, an official school course and subject catalog, and automatic privacy-safe feature usage insights.",
    newItems: [
      "Common Entrance Teacher Delegation & Tiered Permissions: Administrators can delegate individual or all Common Entrance exams to teachers with three permission tiers (Questions Only, Exam Manager, or Full Access), unlocking a dedicated Teacher Common Entrance workspace and tier-gated Copilot tools while keeping single-exam grants strictly isolated.",
      "Admin-Controlled 3-Mode Teacher Student Registration Policy: Administrators can configure whether teachers cannot register students (Admin Only), submit students into Pending Approvals for review, or directly enroll students into their assigned classes with full provenance badges and case-insensitive duplicate protection.",
      "Balanced Question Difficulty Engine (Teacher-Only): Tag regular and Common Entrance questions as Easy, Medium, or Hard and let CogniTara automatically deliver an equitable stratified difficulty mix to every student (preserving atomic comprehension passages and warm-up pacing) while keeping difficulty tags completely hidden from students.",
      "Exam Ownership Transfer & Co-Teacher Handover: Administrators can transfer a single exam or an entire departing teacher's portfolio to a successor in one click, or assign Co-Teachers and Question Editors with strict role boundaries.",
      "Admin-Managed Course & Subject Catalog Registry: Register official school subjects with short codes and departments (or seed 24 standard subjects in one click), enforce catalog picks during exam authoring, and propagate renames or duplicate merges cleanly across existing exams.",
      "Automatic Feature Usage Intelligence: Zero-survey, privacy-safe passive daily rollups across 34 canonical features show School Administrators and Developer HQ which capabilities are heavily adopted, which tools remain unused, peak usage hours, surface and device mix, and actionable recommendations.",
    ],
    improvedItems: [
      "Full Admin & Teacher Copilot Parity with 30-Minute HMAC Undo: Operate Common Entrance staff delegation (/ce-staff), Subject Catalog management (/subjects), Exam Handover (/handover), Usage Insights (/usage-insights), Teacher Student Registration, and Exam Difficulty Audits directly in Copilot.",
      "Bidirectional v2.21 Cloud Sync: Subjects catalog (with rename propagation), Common Entrance teacher grants, exam collaborators (with LWW revocation tombstones), school enrollment policy, pending teacher-submitted students, question difficulties, exam ownership transfers, and surface telemetry now sync cleanly between Desktop Studio and Cloud Portal.",
    ],
    fixedItems: [
      "Preserved Python runtime ABI (py311-v2) so existing CogniTara Studio installations receive v2.21.0 as a fast lightweight native delta update.",
      "Hardened unassigned legacy exams (teacher_id IS NULL) to Administrator-only access until explicitly transferred or shared, preventing unintended cross-teacher exposure.",
    ],
  },
  {
    version: "v2.20.0",
    date: "December 5, 2026",
    title: "Native Win32 In-App Updater & Self-Healing Setup Fallback",
    summary:
      "CogniTara Studio v2.20.0 replaces all PowerShell update scripts with an in-process Node zlib archive extractor and a compiled native Rust Win32 helper binary (cognitara-updater.exe), permanently eliminating PowerShell #< CLIXML errors, Windows Defender script-obfuscation blocks, and Group Policy execution restrictions across school and IT-managed PCs.",
    newItems: [
      "Compiled Native Win32 Update Engine (cognitara-updater.exe): handles UAC elevation via ShellExecuteExW, waits on the parent Electron process handle, sweeps lingering child processes inside the install folder, clears read-only file attributes, performs a 25-retry transactional swap with SHA-256 verification and automatic rollback, and relaunches Studio cleanly in the user's own Windows session.",
      "One-Click Install via Setup Recovery Button: if any locked-down machine ever blocks in-place file replacement, the update recovery card now offers a direct Install via Setup action that downloads CogniTara-Studio-Setup-x64.exe, verifies its SHA-256 checksum, stops the local exam server safely, and launches the Setup wizard.",
    ],
    improvedItems: [
      "In-Process Zero-Shell Delta Extraction: delta ZIP packages are now extracted directly inside Electron using Node zlib with strict Zip-Slip path validation and per-file SHA-256 checks before elevation is requested.",
      "Direct Setup Installer Policy URL & Stale Cache Cleanup: the cloud update policy endpoint now serves the resolved direct GitHub Release Setup .exe URL, superseded cached delta patches are cleared automatically when newer versions ship, and the bottom-right update ready dock fits cleanly without text truncation.",
    ],
    fixedItems: [
      "Fixed #< CLIXML update failures caused by Windows PowerShell 5.1 XML remoting stderr initialization when -EncodedCommand scripts were blocked by antivirus, Attack Surface Reduction rules, or Group Policy.",
      "Fixed cross-account UAC relaunch issues when an IT administrator enters separate credentials on a standard teacher or lab user session.",
    ],
  },
  {
    version: "v2.19.0",
    date: "December 5, 2026",
    title: "Executive Admin Copilot & Online Common Entrance Studio",
    summary:
      "CogniTara v2.19.0 introduces a dedicated Executive Admin Copilot engineered specifically for Principals and School Administrators across both Offline Desktop Studio and the Online Cloud Portal, alongside full Common Entrance and Admissions Studio parity in the Cloud Portal with bidirectional desktop sync.",
    newItems: [
      "Dedicated Executive Admin Copilot (/audit-school, /principal, /ce, /ce-questions, /cutoff, /new-term, /coverage, /broadsheet): purpose-built administrative starters, 15 slash commands, Smart Workflows, and 360 School Operations Readiness audits with zero teacher classroom bleed-through.",
      "Online Common Entrance & Admissions Studio (/admin/common-entrance): full 4-tab Cloud Portal management for Common Entrance exams, sections, questions, candidate registrations, cutoff simulation, live invigilation, entrance settings, and bidirectional SQLite-to-Cloud sync.",
      "Printable Executive Reports & Admissions Cutoff Simulator: 1-click A4 Principal & Board Operations Reports, Class Broadsheets, Common Entrance Merit Lists, and visual cutoff simulations with instant candidate approval into school classes.",
    ],
    improvedItems: [
      "Complete Administrative Action Coverage with 30-Minute HMAC Undo: manage teachers, co-administrators, class presets, bulk student CSV enrollment, teacher exam reassignments, bulk exam deactivation/reactivation, school calendar rollovers, and database health directly from Copilot.",
      "Strict Exam Authoring Governance: regular class exam authoring is cleanly reserved for Subject Teachers across both Offline Studio and the Online Cloud Portal, while Administrators author Common Entrance exams and retain full oversight over all school exams.",
    ],
    fixedItems: [
      "Eliminated teacher-only suggestions (such as report-card remarks, classroom reteach sheets, and regular class quiz prompts) from Administrator welcome screens, slash palettes, and follow-up cards.",
      "Preserved Python runtime ABI (py311-v2) so existing CogniTara Studio installations receive v2.19.0 as a fast lightweight delta update.",
    ],
  },
  {
    version: "v2.18.0",
    date: "December 5, 2026",
    title: "Free Live Web Browsing & Teacher Copilot Reliability Polish",
    summary:
      "CogniTara Copilot can now search the live internet and read public webpages completely free with zero external API keys and strict SSRF protection, displaying monochrome Web Sources citation cards and safe clickable links across both Offline Desktop Studio and the Online Cloud Portal. This release also resolves six real-world Teacher Copilot issues discovered during live mobile testing.",
    newItems: [
      "Free Live Web Browsing (/web, web_search, read_webpage): zero-API-key internet research blending live web search, Wikipedia encyclopedic extracts, current news feeds, and instant reference answers with strict SSRF validation on every redirect hop.",
      "Monochrome Web Sources Citation Cards & Safe External Links: Copilot now renders deduplicated clickable source cards (up to 5 sources with domains and snippets), supports /web in the slash palette, and adds Search the web to the + Smart Workflows menu.",
    ],
    improvedItems: [
      "Scaled Bloom's Taxonomy Balance bars relative to the highest category count (using Qs units) and aligned generated-question copy to say Add N questions matching the action button.",
      "Prioritized teacher-owned exams over internal technical prefixes (such as ce_exam) in welcome starters, synced active exam chips cleanly when switching exams, and shipped as a fast delta update preserving Python runtime ABI (py311-v2).",
    ],
    fixedItems: [
      "Fixed Workspace Snapshot showing 0 Students on Teacher daily briefings by reading students_in_scope and skipping duplicate-call stubs.",
      "Fixed Postgres portal_exam_sections.updated_at errors during section renames and edits, and suppressed redundant closing questions whenever a confirmation card is pending.",
      "Fixed raw SVG XML leaking into Copilot Markdown replies and upgraded right-angled triangle diagrams to label custom side measurements (such as 6 cm, 8 cm, and 10 cm) from arrays, named keys, or titles.",
      "Fixed Form Teacher promotion truthfulness so subject teachers never see contradictory Class Teacher claims or promotion actions, and eliminated duplicate closing questions across replies.",
    ],
  },
  {
    version: "v2.17.0",
    date: "December 4, 2026",
    title: "Teacher & Admin Copilot Perfection, PlanCard Rollback, STEM Diagrams & Clean Topbar",
    summary:
      "A major leap in accuracy, teacher empowerment, and visual polish across CogniTara Offline Studio and the Online Cloud Portal: clutter-free Copilot replies with step-by-step How-To guidance and one-tap Yes follow-ups, redesigned Add-Question review cards with KaTeX comprehension passages and 1-tap answer-key switching, Form Teacher student promotion, multi-step PlanCards with automatic rollback and Undo All, monochrome STEM diagrams, Exam Integrity Forensics, tiered Class Remediation Reteach Sheets, School Style Playbooks, Saved Prompts, and a crisp single-row Teacher topbar.",
    newItems: [
      "Redesigned Add-Question Review Card: compact destination bar (Adding to: Exam · Section [Change]), linked comprehension passage banner with KaTeX math rendering, full A-D options with 1-tap answer-key switching independent of the inclusion checkbox, inline editor, diagram thumbnails, and sticky action footer.",
      "Form Teacher Empowerment & Multi-Step PlanCards: Form Teachers can promote, retain, or graduate students scoped strictly to their assigned form class (with Undo), and run 2-to-5 step PlanCards with automatic mid-plan rollback and composite Undo All.",
      "Monochrome STEM Diagram Engine & 5-Photo Batch Upload: deterministic SVG previews sanitized via strict DOMParser allowlists plus PNG attachment (up to 350 KB) for coordinate graphs, geometry, Venn diagrams, number lines, supply/demand, bar histograms, and series/parallel circuits, alongside 5-photo question extraction with cross-photo stem deduplication.",
      "Exam Integrity Forensics, Tiered Remediation & Principal Digest: collusion and rapid-guessing scan (/forensics), Class Remediation Reteach Sheets with printable tiered student groups (/remediate), student script inspection, Parent/Guardian progress briefs (/brief-parent), and Principal executive digests (/principal).",
      "School Style Playbooks & Personal Saved Prompts: school-wide Copilot style rules (Admin-editable, Teacher read-only, always overridden by personal Permanent Memory), personal Saved Prompts in the + popover, and bi-directional Cloud Sync with last-write-wins tombstones.",
    ],
    improvedItems: [
      "Removed redundant per-reply Copilot avatar headers and live-source trace pills for a cleaner reading flow; How-To questions now answer step-by-step first without launching unasked navigation cards, then offer a right-aligned Yes pill above the reply toolbar.",
      "Rebuilt the Teacher workspace topbar across Desktop 1440, Docked Copilot 1280, and Mobile 390 so every breakpoint shows a single navigation toggle, a non-wrapping profile trigger, and an untruncated breadcrumb. Ships as a fast delta update with unchanged Python runtime ABI (py311-v2).",
    ],
    fixedItems: [
      "Fixed target exam resolution so asking to generate or add questions for a short-named exam (such as Testing) always targets that exact exam instead of drifting to an unrelated subject exam.",
      "Fixed Quick-Form prompts leaking internal instruction lines or firing redundant follow-ups, and hardened comprehension passage fields, reteach sheet rendering, and multi-tenant Cloud Sync upsert isolation.",
    ],
  },
  {
    version: "v2.16.0",
    date: "December 4, 2026",
    title: "Copilot Perfection, 3-Tier Memory, Generative UI & Deep EdTech Suite",
    summary:
      "A flagship upgrade to CogniTara Global Copilot across Offline Studio and the Online Cloud Portal: 3-tier persistent memory with an in-drawer Memory Manager, inline Quick-Forms for missing fields, monochrome visual telemetry blocks, one-click printable exam papers and marking schemes, Psychometric Item & Distractor Doctor, Bloom blueprint authoring, explanations omitted by default, full section and bulk question-bank controls with Undo, and automatic drawer dismissal when opening pages on mobile.",
    newItems: [
      "3-Tier Memory Engine: account-scoped Permanent User Memory (manageable in the new Memory Manager drawer with instant Undo pills), Structured Working Chat Memory across multi-turn workflows, and 30-minute server-side Undo Snapshots for bulk question edits.",
      "Inline Quick-Form cards when key details such as an exam title or username are missing, paired with automatic suppression of conflicting follow-ups while a form or Confirm card is pending and tailored post-confirm next steps once executed.",
      "Monochrome Generative UI visual blocks (KPI metric strips, horizontal Bloom/difficulty bar charts, and SVG Exam Readiness Score rings) plus one-click Printable Exam Paper and Marking Scheme export with KaTeX math rendering.",
      "Psychometric Item & Distractor Doctor (accuracy, top/bottom quartile discrimination index, dead distractor detection with a 5-attempt low-sample guard), /blueprint Bloom taxonomy generation pills, and deep contextual welcome starters across 40+ routes.",
      "Dedicated section management actions (rename, update, delete with Undo), bulk question-bank maintenance (strip numbering, remove explanations, shuffle options with safe answer-key remapping, mark mandatory, remove duplicates), Admin student/teacher cleanup guards, and Offline Admin Common Entrance read/write tools.",
    ],
    improvedItems: [
      "Explanations are now omitted by default on generated and extracted questions and offered as a clean follow-up step, unless explicitly requested or saved in Permanent Memory.",
      "Rich Markdown rendering now supports h1-h6 headings, horizontal dividers, and clickable safe relative links while stripping internal staging labels, emojis, and raw route artifacts. Ships as a fast delta update with unchanged Python runtime ABI (py311-v2).",
    ],
    fixedItems: [
      "Fixed asking Copilot to rename a section (such as Section A) misrouting into question editing instead of renaming the section in place.",
      "Fixed mobile navigation links and Open buttons leaving the Copilot overlay open over the destination page; mobile now routes cleanly and closes Copilot automatically.",
    ],
  },
  {
    version: "v2.15.0",
    date: "December 4, 2026",
    title: "Copilot UX Polish, True Multi-Turn Memory, Dynamic AI Personalization & Developer HQ Feedback Loop",
    summary:
      "CogniTara Copilot is now sharper, more personal, and genuinely context-aware across Offline Studio and the Online Cloud Portal: exact two-pattern follow-ups placed above the reply toolbar, 10-turn action-annotated conversation memory that auto-targets recently created exams on upload, dynamic time-of-day and AI-personalized greetings and starters with matched icons, smart descriptive chat history titles, unmistakable active Like/Dislike pills with an optional inline reason prompt, and a dedicated Developer HQ feedback console.",
    newItems: [
      "Two-pattern AI follow-ups directly above the reply toolbar (maximum 2): side-by-side exploration cards under 'To explore this further:' or a direct closing question with a right-aligned Yes quick-reply pill, always tailored to the current conversation.",
      "True 10-turn action-annotated multi-turn memory: creating an exam in one turn and uploading a question photo or document in the next automatically targets that newly created exam and section instead of asking to create another exam.",
      "Dynamic time-of-day and AI-personalized empty-state greetings and live-state starters with matched monochrome icons, paired with a clean single-line 'Ask Copilot' composer and removal of static profile subtitle clutter.",
      "Smart descriptive 3 to 6 word AI chat history titles that automatically upgrade generic greeting-first chats while respecting manual renames.",
      "Unmistakable high-contrast active Like/Dislike feedback pills ('Helpful' and 'Disliked') with an optional inline 'What went wrong?' reason prompt and a dedicated Developer HQ (/hq) Copilot feedback triage console unifying Online Cloud Portal and Offline Studio reports.",
    ],
    improvedItems: [
      "Offline Studio feedback syncs non-blockingly to Developer HQ via a durable SQLite outbox authenticated with Ed25519 Cloud-Lease verification, with automatic email, token, and secret redaction before storage.",
      "Immediate accessible-exam profile refresh and synthetic target injection after exam creation so newly created exams appear immediately in question target selectors. Ships as a small delta update with unchanged Python runtime ABI (py311-v2).",
    ],
    fixedItems: [
      "Fixed Copilot forgetting an exam created moments earlier when a teacher immediately uploads a question image or document and asks to add it to that exam.",
      "Eliminated unrelated hardcoded follow-up prompts on general-knowledge or casual chat turns.",
    ],
  },
  {
    version: "v2.14.0",
    date: "December 4, 2026",
    title: "Copilot Harness v2 & Full-App Agentic Suite (Native Tool Calling, 21 Read Tools, 32 Confirmed Actions, Topic-to-MCQ Generation & Slash Commands)",
    summary:
      "CogniTara Copilot has been rebuilt from the ground up with Native Tool Calling across both Offline Studio and the Online Cloud Portal: 21 live read tools, 32 confirmed write actions with HMAC-signed Undo, Topic-to-MCQ question generation with KaTeX math, a role-scoped / Slash Command palette and + Smart Workflows, guaranteed 2-3 follow-up suggestions on every turn, and ironclad three-layer Teacher RBAC enforcement.",
    newItems: [
      "Full-App Agentic Suite (21 read tools + 32 confirmed write actions with unified signed Undo): run daily briefings, pre-exam readiness audits, at-risk student detection, teacher workload summaries, live invigilation checks, student progression, bulk exam activation/deactivation, bulk result releases, exam duplication, section creation, student promotion, and account management from one conversation.",
      "Topic-to-MCQ Question Generation: ask Copilot to draft exam-ready multiple-choice questions on any subject and difficulty (with KaTeX STEM formulas), review each item in the card with checkboxes, pick an existing exam and section or create a new exam inline, and save with 1-click Undo.",
      "Role-scoped / Slash Command Palette (/brief, /readiness, /at-risk, /generate, /invigilate, /compare, plus Admin-only /approvals and /promote) with keyboard navigation, ARIA listbox support, and matching + Smart Workflows.",
      "Deep CogniTara App Knowledge built into the system prompt covering Exam Control Center, Live Support, LAN recovery, Smart Document Importer, Common Entrance, and Teacher vs Administrator permissions.",
    ],
    improvedItems: [
      "Native Function Calling harness with automatic tool deduplication, accessible exam preloading, anti-narration retry, forced final synthesis, and grounded fallbacks.",
      "Three-layer Teacher RBAC protection (deterministic fast-path guard, role-filtered tool schemas, and post-execution refusal guard) ensures Teachers receive clear, immediate refusals with zero staged action cards when requesting Administrator-only operations.",
      "Guaranteed 2-3 context-aware, role-safe follow-up pills on every assistant reply, plus zero third-party AI vendor branding across UI and responses. Ships as a small delta update with unchanged Python runtime ABI (py311-v2).",
    ],
    fixedItems: [
      "Eliminated 'maximum tool lookup steps' dead ends on bulk tasks like 'turn on all exams' via atomic bulk actions and preloaded accessible exam context.",
      "Eliminated empty lookup promises ('Let me fetch that data for you') so Copilot always runs live tools immediately and answers with real school numbers.",
    ],
  },
  {
    version: "v2.13.0",
    date: "December 4, 2026",
    title: "Peak Gemini-Grade CogniTara Copilot (Chat History, Photo & File Question Import, Personalization & Security Hardening)",
    summary:
      "CogniTara Copilot reaches its peak across both Offline Studio and the Online Cloud Portal: living monochrome Gemini-style ambient background, server-persisted Chat History with search and pinning, photo and document uploads to add questions directly to any exam or create a new exam inline, deep teacher and admin personalization, Gemini-style follow-ups and reply toolbar, zero third-party vendor branding, and defense-in-depth security hardening.",
    newItems: [
      "Server-persisted Gemini-style Chat History sidebar with live search, pinned threads, date groups (Pinned, Today, Previous 7 days, Older), auto-generated titles, inline rename, delete, and read-only historical action cards.",
      "Multimodal photo and document uploads directly from the + composer menu, drag-and-drop, or clipboard paste (PNG, JPG, WEBP, PDF, DOCX, XLSX, CSV, TXT): extract questions straight into an existing exam section or create a new exam inline with atomic 1-click Undo, or ask Vision and document questions.",
      "Living monochrome Gemini-style drifting 3-lobe ambient background with reactive thinking swell and calm conversation state, plus progressive streaming text reveal, Gemini-style closing questions with right-aligned quick-reply pills, and a per-reply toolbar (thumbs up/down, regenerate, copy, export .md/.csv, Read Aloud).",
      "Deep server-side personalization (greeting by name/honorific, school, term/session, assigned classes, form class, subjects, exam counts, pending approvals) plus new compare_classes analytics and update_exam_settings with Undo.",
    ],
    improvedItems: [
      "Removed all third-party AI vendor badges and names from UI, responses, payloads, and error messages so Copilot stays 100% CogniTara-branded.",
      "Defense-in-depth security hardening: HMAC-signed expiring Undo tokens with strict teacher ownership checks, cryptographic nonce-fenced prompt-injection isolation for profile/context/tool/upload data, streamed ZIP decompression and XXE/polyglot/EXIF-stripping upload fortress, Same-Origin Origin+Referer enforcement, IP-keyed rate limits, and KaTeX trust: false.",
      "Ships as a small delta update with unchanged Python runtime ABI (py311-v2).",
    ],
    fixedItems: [
      "Eliminated the mobile horizontal gray scrollbar seam above the composer and tightened floating menu borders and contrast across Light and Dark themes.",
      "Fixed broken-JSON and trailing-brace leaks in AI replies with single-pass LaTeX-safe recovery and clean fallbacks.",
    ],
  },
  {
    version: "v2.12.1",
    date: "December 3, 2026",
    title: "Copilot Motion Refresh (New Spark Emblem, Animated Greeting, Mobile-Ready Tables)",
    summary:
      "CogniTara Copilot gets a richly animated, calmer interface on both Offline Studio and the Online Cloud Portal: a new Spark emblem, a breathing hero orb with word-by-word greeting, a live thinking ticker with shimmer skeleton, streaming-style answer reveals, and data tables that stay readable on phones.",
    newItems: [
      "New CogniTara Spark emblem (four-point star with orbiting satellites) that twinkles at rest, spins while thinking, and springs when an answer lands, plus a topbar Copilot button with a rotating sheen ring.",
      "Animated empty state: breathing hero orb with ripples, blur-rise greeting words, a soft name sheen, and staggered starters with sliding arrows.",
      "Live thinking ticker that checks off each tool step, shimmer skeleton lines, and block-by-block answer reveal with staggered table rows.",
    ],
    improvedItems: [
      "Copilot tables no longer crush columns on mobile: horizontal scroll with edge shadows, sticky first column, right-aligned numbers, and Yes or No pills in place of raw emoji.",
      "Composer capsule with an animated focus ring that speeds up while Copilot works, springy send button, rotating plus button, and a confirmation burst with drawn check mark on completed actions.",
      "Fluid bottom-sheet drawer on phones, GPU-composited motion throughout, and full reduced-motion support. Ships as a small delta patch with unchanged Python runtime ABI (py311-v2).",
    ],
  },
  {
    version: "v2.12.0",
    date: "December 3, 2026",
    title: "Global Agentic Copilot (All Pages, Live Analytics, Admin & Teacher Tasks, Gemini Monochrome UI)",
    summary:
      "CogniTara Copilot is now available on every Teacher and Admin page across both Offline Studio and the Online Cloud Portal from a single animated Prism Star button in the top bar (Ctrl+J / Cmd+J). Ask general questions, analyze live exam results and item difficulty ('What was the most difficult question?'), edit exam banks across pages, or confirm Admin and Teacher actions with 1-click Undo inside a calm, Gemini-inspired monochrome workspace.",
    newItems: [
      "Global Copilot topbar button with bespoke animated 4-state Prism Star emblem on all Teacher and Admin screens (strictly excluded from Student and Exam pages), with docked 420px and expandable 680px wide modes plus a full-screen mobile sheet.",
      "General AI chat and live school analytics with 13 read-only tools: ask about the hardest questions, top wrong distractors, exam score distributions, student profiles, class analytics, warning logs, pending approvals, and active attempts with formatted Markdown tables and KaTeX math.",
      "14 confirmed Agentic Admin and Teacher write actions (approve pending students, toggle exam activation, release results, create exams, pause or resume attempts, update school settings, add teachers, students, or classes, and cross-page question edits) with clear confirmation cards, strict Teacher RBAC, and atomic 1-click Undo.",
    ],
    improvedItems: [
      "Live NDJSON tool-progress streaming, persistent conversation threads across Admin PJAX and Online Cloud Portal route transitions, and honorific-aware personal greetings.",
      "Calm Gemini-inspired monochrome Light and Dark interface with max 3 context-aware starters, sculptural pill composer, and compact docked topbar layout.",
      "Ships as a tiny ~4.8 MB delta patch for existing v2.11.x Studio installations with unchanged Python runtime ABI (py311-v2).",
    ],
  },
  {
    version: "v2.11.3",
    date: "December 3, 2026",
    title: "Copilot Companion Pane (All-New AI Question Copilot Experience)",
    summary:
      "The AI Question Copilot has been rebuilt as a docked companion pane inspired by Microsoft 365 Copilot. It sits beside your questions instead of covering them, keeps a running conversation, and shows every proposed change as a clear before and after card that you tick, apply and undo without leaving the page.",
    newItems: [
      "Docked Copilot pane on Live Exam Sections, Smart Document Import and Bulk Import: your questions stay visible and update in place, with changed cards briefly highlighted after Apply.",
      "Chat-style conversation with starter cards, a prompt menu and follow-up suggestions, plus a Stop button while Copilot is thinking.",
      "Answer audit summary with Correct, Wrong and Unclear counts, flagged questions first and verified answers folded away.",
    ],
    improvedItems: [
      "Clear before and after previews for answers, options, wording and explanations with rendered KaTeX math.",
      "Esc closes the pane, focus stays in the message box, and the layout adapts to phones as a full-screen sheet in Light and Dark mode.",
    ],
  },
  {
    version: "v2.11.2",
    date: "December 3, 2026",
    title: "Hybrid AI Question Copilot (Prompt-to-Edit, Answer Auditing, Diff Review & 1-Click Undo)",
    summary:
      "Teachers can now instruct CogniTara in plain English across both Offline Studio and the Online Cloud Portal to audit answer keys, remove explanations, delete or reorder questions, format KaTeX math, improve distractors, or generate similar questions. Routine edits execute locally offline in under 5 ms at $0 API cost, while answer verification and generation use the free AI waterfall with diff review checkboxes, diagram preservation, and atomic 1-click Undo.",
    newItems: [
      "Hybrid AI Question Copilot in Smart Document Importer and Live Exam Sections: Prompt your question bank naturally (for example, 'Check if all answers are correct', 'Remove explanations', 'Remove question 10', 'Shuffle options', or 'Add 3 similar questions').",
      "Instant Zero-Quota Local Engine: Handles deterministic edits (remove explanations, delete Q10 or ranges like Q3-Q6, keep first N, remove duplicates, set answer letter, mark/unmark mandatory, shuffle options, swap options, strip numbering) in under 5 ms even 100% offline.",
      "Interactive Diff Review, Answer Verification Badges & Atomic 1-Click Undo: Review before/after diffs with rendered KaTeX math and per-change checkboxes before applying, preserve existing question diagrams untouched, and revert any batch with 1-click Undo.",
    ],
    improvedItems: [
      "Powered free semantic audits and generation with structured JSON patches (NVIDIA Nemotron 3.5 Lightning, Gemini, Groq, OpenRouter) so only modified questions are transmitted instead of rewriting the whole exam.",
      "Ships as a tiny ~4.6 MB delta patch for v2.11.1 Studio installations with unchanged Python runtime ABI.",
    ],
  },
  {
    version: "v2.11.1",
    date: "December 3, 2026",
    title: "Bulletproof Windows In-App Updater (UAC Handshake, Zero-Overflow Elevation & Automatic Relaunch)",
    summary:
      "Completely fixes the Windows in-app update engine so updates installed into C:\\Program Files\\CogniTara Studio apply reliably end-to-end instead of closing the app without updating. Eliminates Windows ShellExecuteExW parameter overflow, adds a live UAC and helper-ready handshake before Studio closes, sweeps locked Chromium helper processes with 20-retry atomic copies and post-copy SHA-256 verification, and relaunches Studio cleanly de-elevated.",
    improvedItems: [
      "Rebuilt the elevated delta and full-runtime apply pipeline to pass configuration via a compact JSON job manifest (keeping the elevated PowerShell command around 160 characters, far below Windows' 2,048-character ShellExecuteExW limit) with UTF-8 BOM encoding for Unicode path safety.",
      "Added a full process-lock sweep across lingering Electron GPU, renderer, crashpad, and engine child processes inside the install directory, 20-retry atomic file replacement, and post-copy SHA-256 integrity verification on app.asar and runtime-fingerprint.json.",
      "Switched post-update relaunch to de-elevated explorer.exe shell launch (with 5-second verification polling and automatic fallback) so CogniTara Studio always reopens visibly in your interactive desktop session and displays the Finish Celebration card.",
    ],
    fixedItems: [
      "Fixed in-app updates closing CogniTara Studio without applying the update on C:\\Program Files\\CogniTara Studio installs caused by premature app exit (420 ms) before Windows PowerShell booted or UAC approval completed.",
      "Fixed Tier 2 full-runtime NSIS updates on Program Files installs silently failing without elevation by running the verified NSIS installer via the same elevated helper with /allusers and /D=<installDir>.",
      "Fixed UAC cancellation or helper startup errors silently closing Studio: Studio now stays open, recovers cleanly, and shows the actionable error message with one-click Try again.",
    ],
  },
  {
    version: "v2.11.0",
    date: "December 3, 2026",
    title: "Zero-Cost Smart Document-to-Questions Importer (PDF, Word, Excel, Photos) & NVIDIA Nemotron 3.5 AI Rescue",
    summary:
      "Teachers can now upload typed Word (.docx), digital PDF, Excel (.xlsx), CSV, TXT, RTF, scanned PDFs, or phone photos of exam papers and load every question straight into the question bank with live KaTeX math preview. Local documents parse 100% offline for free, while scans and photos use multi-provider free AI Rescue powered by NVIDIA Nemotron 3.5 Lightning & Super VL 120B, Gemini, Groq, and OpenRouter.",
    newItems: [
      "Zero-Cost Offline Smart Document Importer: Upload Word (.docx with OMML math equations, bold answer detection, and embedded diagrams), digital PDF (via vendored offline pdf.js), Excel (.xlsx), CSV, TXT, or RTF directly into any exam section or the bulk Import Exam page.",
      "Multi-Provider Free AI Rescue for Scans & Photos: Automatically extracts questions, options, sections, and KaTeX formulas from scanned PDFs and phone photos using NVIDIA NIM (Nemotron 3.5 Lightning 30B + Super VL 120B Vision OCR), Google Gemini, Groq, or OpenRouter.",
      "Optional School BYOK AI Settings: School admins can connect their own free NVIDIA NIM, Gemini, Groq, or OpenRouter API key in School Settings (encrypted at rest) for higher rate limits and direct offline-to-cloud OCR.",
    ],
    improvedItems: [
      "Upgraded NVIDIA NIM defaults to live Nemotron 3.5 Lightning 30B (text) and Nemotron 3.5 Super VL 120B (vision OCR) with automatic failover to Nemotron 3 Nano Omni 30B and Bolt E4B, plus 3-5x faster extraction via non-thinking JSON mode and LaTeX-safe JSON repair.",
      "Cleaned up the CogniTara Studio Desktop server hero card by removing the redundant status pill for a calmer, more focused workspace.",
    ],
    fixedItems: [
      "Fixed NVIDIA NIM HTTP 404 errors caused by retired NVIDIA catalog endpoints by automatically remapping legacy model IDs to live Nemotron 3.5 models across web, cloud portal, and offline Studio.",
    ],
  },
  {
    version: "v2.10.3",
    date: "November 30, 2026",
    title: "True Single-Download Delta Updater, Redesigned Update UI, Portrait Installation Card & Reliable Window Controls",
    summary:
      "Eliminates the double-download bug where Studio re-downloaded the full installer after a small delta patch, ships a completely redesigned monochrome Update UI (unified Update Pop-up Sheet, floating bottom-right Auto-Update Dock, titlebar circular progress ring, and Settings Software Updates card), brings back the beloved Portrait Installation Card UI with live circular progress ring and Finish celebration screen during in-app updates, and fixes Minimise and Maximise titlebar buttons across Windows 10 and Windows 11.",
    newItems: [
      "Portrait Installation Card UI for In-App Updates: Clicking Install & restart now launches the centered circular progress ring card with live SHA-256 verification milestones, rotating While-You-Wait tips, and the Finish celebration summary screen when Studio relaunches.",
      "Floating Bottom-Right Auto-Update Dock & Unified Update Sheet: Non-intrusive bottom-right progress dock with 38px circular ring, Cancel, Hide to titlebar, and inline download progress directly inside the Update Pop-up Sheet without pulling you away to Settings.",
    ],
    improvedItems: [
      "Upgraded the titlebar Update Pill with an inline circular download progress ring and high-contrast Ready checkmark badge, plus smart view deduplication so the floating dock automatically hides while viewing Settings or the Update Sheet.",
      "Added single-flight download locking, SHA-256 local delta cache reuse, and live Cancel support so interrupted or repeated checks never waste bandwidth.",
    ],
    fixedItems: [
      "Fixed double-downloading where completing a small ~4.3 MB delta patch still triggered electron-updater to download the full ~113 MB installer.",
      "Fixed Minimise and Maximise titlebar buttons not responding on Windows 10 and Windows 11 by removing conflicting Mica frameless DWM attributes, fixing CSS contain/drag-region hit-testing, clamping workArea bounds on scaled laptops, and eliminating double-click maximize collisions.",
    ],
  },
  {
    version: "v2.10.2",
    date: "November 30, 2026",
    title: "Windows Startup & Updater Reliability, Clean Cloud Import Acknowledgement, Mobile Exam UI & AI Section CSV Import",
    summary:
      "Eliminates the Windows File Name Warning (C:\\Program) and PyInstaller console-less wsgi Errno 22 popup, ensures Cloud-to-PC imports clear pending update counts cleanly to zero, upgrades per-section CSV import to full AI-ready parity with Import Exam, and ships the polished mobile exam experience plus KaTeX import previews across both offline and online servers.",
    newItems: [
      "AI-Ready Section CSV Import: Upgraded the section question bank CSV importer (both offline and online) with Copy AI Prompt for Gemini and ChatGPT, Download Sample CSV, Upload/Paste mode tabs, drag-and-drop dropzone, fenced code-block stripping, mandatory flag support, and 2x2 live KaTeX preview cards.",
      "Direct GitHub Release Discovery in Desktop Updater: Studio now reconciles HQ update policy, electron-updater feeds, and GitHub Releases directly so new versions appear immediately when checking for updates.",
    ],
    improvedItems: [
      "Upgraded the mobile student exam room across both the offline LAN server and portal.cognitara.net with a compact sticky header, generous question-card spacing, bottom-sheet Question Navigator, and pinned Previous/Next navigation bar.",
      "Hardened elevated Program Files delta patching with UTF-16LE Base64 -EncodedCommand invocation so paths with spaces never truncate, plus automatic self-healing cleanup of legacy stray C:\\Program delta artifacts.",
    ],
    fixedItems: [
      "Fixed Windows File Name Warning caused by PowerShell Start-Process splitting C:\\Program Files\\CogniTara Studio into C:\\Program during elevated delta updates.",
      "Fixed PyInstaller unhandled exception popup (wsgi.py OSError [Errno 22] Invalid argument) by guarding console-less stdout/stderr streams, disabling windowed traceback popups, and actively draining engine pipes in Electron.",
      "Fixed Cloud-to-PC Import leaving pending exam, question, and account counts stuck after importing by acknowledging all imported delta entities and advancing the school's online sync watermark with Postgres server time.",
      "Fixed raw LaTeX/KaTeX code appearing in teacher Import Exam previews by normalizing double-escaped formulas and running KaTeX + mhchem auto-render cleanly.",
    ],
  },
  {
    version: "v2.10.0",
    date: "November 28, 2026",
    title: "Small Differential Desktop Updates (~5 MB) & Exact Offline-to-Online Teacher Exam Authoring Parity",
    summary:
      "CogniTara Studio desktop updates now download only a small ~4 to 7 MB SHA-256 verified delta patch instead of re-downloading the full ~116 MB installer, applying silently in-place on restart with rollback protection. Meanwhile, portal.cognitara.net now matches the offline LAN server teacher exam creation, settings, sections accordion, question bank, fast formula composer, reading passage groups, and student exam diagram rendering identically.",
    newItems: [
      "Small Differential Delta Updates (~4 to 7 MB): CogniTara Studio now patches only changed app bundles (app.asar, compiled cognitara_app.zip, templates, and static assets) silently in-place with automatic rollback and relaunch instead of re-downloading the full ~116 MB installer.",
      "Exact Offline-to-Online Teacher Authoring on portal.cognitara.net: Rebuilt Create Exam, Exam Settings, Expandable Sections Accordion, Section Question Bank, Fast Composer Modal (Visual Formula Builder + live KaTeX preview, Math/Greek/Chemistry symbol tray, 2x2 Option A-D Mark Correct cards, Question Diagram upload, inline Section CSV import), and Reading Passage Groups.",
      "Online Question & Passage Diagrams: Teachers can attach diagrams to both questions and reading passages online, students see them in the online exam room and full passage modal, and Desktop Cloud Pull syncs those diagrams cleanly into local SQLite uploads.",
    ],
    improvedItems: [
      "Upgraded Desktop Updater fallback to silent blockmap differential install (zero installer wizard popup) whenever native Electron or Python runtime ABIs change.",
      "Replaced browser confirm() popups across teacher dashboard, exam control center, exam settings, question bank, passage groups, and live support with pure monochrome confirmation modals and instant zero-reload updates.",
    ],
    fixedItems: [
      "Fixed online-to-offline sync preserving per-class teacher specialisations, auto-provisioned default sections, and diagram images across Cloud Pull.",
      "Aligned desktop updater policy parsing with both tag/type release highlight keys so What's New cards always render cleanly.",
    ],
  },
  {
    version: "v2.9.1",
    date: "November 28, 2026",
    title: "Streamlined School-Only Onboarding, Auto-Filled School Profile & Clean Redeem/Discount Codes",
    summary:
      "Refined CogniTara Studio onboarding and Cloud sign-up so every form belongs cleanly to the school instead of an individual person, eliminated repeated school name prompts across onboarding steps via automatic carry-over, and removed school referral codes everywhere in favor of redeem codes and discount codes only.",
    improvedItems: [
      "Removed personal full name fields from Desktop Onboarding (Cloud sign-up and Admin login), Desktop Cloud sign-up, and cognitara.net/signup so schools only enter their school name once.",
      "Eliminated school name repetition in Onboarding Step 3 by auto-filling the school name from Step 2 into a compact verified strip with an optional inline Edit button.",
      "Removed school referral code inputs, referral copy buttons, and the school Referrals tab across Desktop Studio, cognitara.net/signup, and portal.cognitara.net so schools only use Redeem Codes and Discount Codes.",
    ],
  },
  {
    version: "v2.9.0",
    date: "November 28, 2026",
    title: "Responsive Exam Room, CSV AI Exam Import, Auto-Update & HQ Force-Update Controls, Single-Use HQ Trials & Onboarding Merge",
    summary:
      "Pre-launch quality, licensing, and classroom reliability release across CogniTara Studio Desktop, the offline LAN exam server, portal.cognitara.net, and CogniTara HQ: dynamic responsive student exam layout, CSV-first exam import with ready-made Gemini/ChatGPT prompts, Desktop Auto-Update toggle with HQ Force Update & What's New release cards, in-app Error Reporting to HQ, admin-controlled single-use trials, custom precision licence/redeem durations down to exact seconds, and legacy exam.db merge directly inside onboarding.",
    newItems: [
      "Desktop Auto-Update switch (On/Off in Settings), live Auto-Updating progress banner, Update Reminder modal when auto-update is off, and non-dismissible HQ Force Update lock screen.",
      "What's New & Bug Fixes release highlights displayed across Settings, Update Reminder, Auto-Updating banner, and Force Update gate, plus a built-in Report an Error form routed directly to CogniTara HQ.",
      "CSV-first Import Exam workflow on both the offline LAN server and portal.cognitara.net with downloadable sample CSV, copyable AI prompt for Gemini and ChatGPT, and instant file upload or paste-in import.",
      "Admin-controlled single-use Free Trial bound permanently to both computer hardware ID and Cloud account (preventing trial reset via reinstall or duplicate copies), plus HQ custom precision duration controls (Years, Months, Days, Hours, Minutes, Seconds) for both school licences and redeem codes.",
      "Desktop Onboarding upgraded with Redeem Code activation right beside Licence Key and a Returning School Merge exam.db step.",
    ],
    improvedItems: [
      "Student Exam Room dynamically scales question tiles and spacing across every desktop screen size so Previous/Next, Question Navigator, and Submit Exam remain 100% visible simultaneously, and removed the answered indicator dot from palette tiles.",
      "Redesigned Teacher Exam Settings (Smart Override card removed, clean monochrome layout), Question Editor (Option D aligned cleanly inline with Option A), Delete Confirmation modal, and Teacher Live Technical Support console.",
      "Removed the personal Super Admin initials badge next to the notification bell in CogniTara Studio Desktop.",
    ],
    fixedItems: [
      "Fixed deleted sections and questions remaining on screen until page reload across Teacher Settings, Question Editor, and Common Entrance editors.",
      "Fixed black-on-black and unreadable hover/active/correct-answer button contrast globally across Light and Dark themes.",
    ],
  },
  {
    version: "v2.8.0",
    date: "November 28, 2026",
    title: "Redesigned Cloud Session Workspace, Cloud-to-PC Exam Import, Clean Backups Separation & Smart Post-Session Feedback",
    summary:
      "Clean architectural separation across CogniTara Studio Desktop: Backups is now dedicated to local snapshots and sending data up to CogniTara Cloud, while the redesigned Cloud screen focuses entirely on your live online exam session and pulling teacher-authored exams, questions, reading passages, and student results down into your local PC. Static in-page rating has been replaced with a quiet post-session check-in.",
    newItems: [
      "Redesigned Cloud screen in CogniTara Studio focused on portal.cognitara.net session controls (School ID, Master/Teachers/Students switches) and importing cloud changes down into this PC.",
      "Enhanced Cloud-to-PC delta import now pulls new and updated exams, questions added to existing offline exams, exam sections, reading passages, new teachers/students, and online student results while automatically saving a local safety backup first.",
      "Random post-session rating popup after stopping the exam server; once a school submits a rating, it never asks for a rating again and instead occasionally asks what CogniTara should improve, routing suggestions directly to HQ.",
    ],
    improvedItems: [
      "Backups screen streamlined to focus purely on local snapshots and sending encrypted database backups up to Cloud, removing all online portal toggles and inbound restore clutter.",
      "Cloud snapshot restore moved into the Cloud screen so the directional model stays clear: Backups sends data up to Cloud, and Cloud receives data down to this PC.",
    ],
    fixedItems: [
      "Fixed SQLite column mapping (specialisation_tag) when importing brand-new exams authored on portal.cognitara.net into local exam.db.",
    ],
  },
  {
    version: "v2.7.0",
    date: "November 28, 2026",
    title: "Multi-Device LAN & Hotspot Auto-Heal, Windows Firewall Setup, Exam Palette Auto-Scroll & Dedicated Admin People Pages",
    summary:
      "Major networking, exam room, and administration upgrade for CogniTara Studio Desktop and Online Portal: automatic detection away from virtual adapters like VirtualBox (192.168.56.1), automatic Windows Defender Firewall setup, auto-scrolling exam question palette, centered reading passage modal, dedicated Teachers and Students admin pages, and pure black-and-white monochrome desktop icon & installer.",
    newItems: [
      "Automatic LAN & Mobile Hotspot adapter ranking with live auto-heal away from VirtualBox/WSL/Docker/VPN virtual interfaces, plus a network adapter picker and one-click Windows Firewall Allow button right on the Studio Home card.",
      "Dedicated Admin Teachers (/admin/teachers) and Students (/admin/students) directory pages on both the offline LAN server and portal.cognitara.net with full details, KPI strips, class/track filters, attempt resets, and Add Teacher / Add Student workflows.",
      "Pure black-and-white monochrome CogniTara Studio desktop application icon and monochrome custom Windows setup wizard (both Dark and Light themes).",
    ],
    improvedItems: [
      "Live Exam Room Question Navigator palette now automatically scrolls smoothly to keep the active question (such as Q29, Q30, Q31) centered in view with a cleaner monochrome legend and scrollbar.",
      "Full Reading Passage (Read More) modal redesigned with a pixel-centered close icon, comfortable editorial reading typography, and a centered Close Passage button.",
      "Windows installer now automatically registers Windows Defender Firewall inbound rules for the CogniTara exam engine across Private, Domain, and Public hotspot profiles.",
    ],
    fixedItems: [
      "Fixed other devices on the same Wi-Fi or mobile hotspot being unable to reach CogniTara Studio when VirtualBox (192.168.56.1) was saved as the LAN IP or Windows Firewall blocked TCP port 5000.",
      "Fixed Start/Stop action button hover text contrast in light and dark modes across Admin and Teacher tables.",
    ],
  },
  {
    version: "v2.6.0",
    date: "November 28, 2026",
    title: "CogniTara Studio 2.6.0, Offline-Exact Online Exam Portal & Custom Branded Error Screens",
    summary:
      "Full desktop & local exam engine release bringing the pure monochrome interface, minimalist exam & score cards, licence-key-only Studio, School ID Online Portal sync, and custom branded 403/404/500 error templates to every school.",
    newItems: [
      "Online Exam Portal on portal.cognitara.net matching the offline LAN server UI 1:1 across Student, Teacher, and Admin workspaces, complete with Admin Online Portal On/Off switch and Super Admin School ID email lookup.",
      "Custom branded monochrome 403, 404, 413, and 500 error screens in both the local Flask server and CogniTara web portals.",
      "Interactive mobile navigation drawer with centered controls and responsive KPI cards across Student, Teacher, and Admin screens.",
    ],
    improvedItems: [
      "Pure monochrome design across Desktop Studio, Admin Control Center, Teacher Studio, Student Dashboard, and the Live Exam Room with minimalist score cards.",
      "Removed in-app Plans & Billing tabs from Desktop Studio in favor of clean inline Ed25519 licence key activation.",
      "School logo and crisp monochrome typography on payment receipts and Brevo email notifications.",
    ],
    fixedItems: [
      "Fixed mobile navigation menu button on portal.cognitara.net Admin and Teacher workspaces.",
      "Fixed asset/avatar 404 handling to return clean JSON instead of HTML error pages.",
    ],
  },
  {
    version: "v2.4.0",
    date: "November 27, 2026",
    title: "Dedicated web-only checkout, signed PDF receipts & licence-key-only Desktop",
    summary:
      "All school licence purchases and renewals now happen exclusively on cognitara.net with hardened receipt security, downloadable PDF certificates, an upgraded discount & free voucher engine, and a cleaner distraction-free CogniTara Studio Desktop.",
    newItems: [
      "Dedicated /pay/checkout flow collecting only School Name and School Email, with a unified Discount Code & 100% Free Redeem Voucher input.",
      "Choreographed post-payment confirmation with an Obsidian Ed25519 Licence Card, one-click .cgnlic download, and server-generated downloadable PDF payment receipts.",
      "Upgraded HQ Redeem & Discount Code engine with plan eligibility, minimum order thresholds, start/expiry windows, per-email limits, CSV batch export, and a full Redemption Audit Log.",
    ],
    improvedItems: [
      "Removed in-app Plans & Billing menus from CogniTara Studio Desktop. Schools now activate or renew cleanly by pasting their Ed25519 licence key under Licence or directly on the Lock Screen.",
      "Hardened payment & receipt security with 128-bit references, HMAC-SHA256 receipt tokens, HttpOnly grant cookies, CSRF origin validation, and brute-force lockouts.",
    ],
  },
  {
    version: "v2.3.5",
    date: "November 26, 2026",
    title: "Pure monochrome interface, HQ physical reviews & editorial resource hub",
    summary:
      "Unified CogniTara Studio Desktop, every local CBT portal, and CogniTara Cloud under one calm pure black & warm cream-white palette, plus HQ-authored school testimonials.",
    newItems: [
      "Add physical & word-of-mouth school reviews directly from CogniTara HQ with 1 to 5 star ratings and instant landing page publishing.",
      "Dedicated Story, Roadmap, Updates, How-to Guides, FAQ, Blog, and Support pages built for school principals and ICT coordinators.",
      "Email-OTP self-service password reset and environment-variable super-admin recovery for CogniTara HQ.",
    ],
    improvedItems: [
      "Removed all chromatic status tints across Desktop Studio, Admin Control Center, Teacher Studio, Student Dashboard, and the Live Exam Room for distraction-free focus.",
      "Stepped editorial monochrome Chart.js analytics palettes and non-clipping grade distribution legends.",
      "Grayscale architectural photography on the local school sign-in portal.",
    ],
    fixedItems: [
      "Fixed school city/region metadata rendering on live landing page testimonials.",
      "Updated the E2E desktop exam suite to validate mandatory teacher full names during onboarding.",
    ],
  },
  {
    version: "v2.2.8",
    date: "November 26, 2026",
    title: "Strict Admin read-only exam oversight & spring-animated confirmation modals",
    summary:
      "Clearer separation between teacher exam authoring and administrator supervision, paired with tactile confirmation modals and slide-over drawers.",
    newItems: [
      "Hold-to-confirm destructive action guards for deleting exams, resetting warning logs, and clearing attempts.",
      "Slide-over Exam Details drawer inside the Admin Exam Control Center for fast paper preview without leaving the table.",
      "Full teacher and student name onboarding fields with instant duplicate-username detection.",
    ],
    improvedItems: [
      "Admin accounts now supervise, preview, activate, pause, and audit exams while teachers retain exclusive authoring ownership.",
      "Faster SQLite query performance on schools with 400+ completed examination attempts.",
    ],
    fixedItems: [
      "Fixed bank-transfer modal scroll overflow on compact 1024px lab monitors.",
      "Fixed CSRF validation edge cases when switching between Admin and Teacher portals in the same browser.",
    ],
  },
  {
    version: "v2.2.7",
    date: "November 25, 2026",
    title: "Native bundled Paystack checkout inside CogniTara Studio",
    summary:
      "Schools can now purchase or renew licences via instant bank transfer, card, USSD, or OPay without leaving the desktop app.",
    newItems: [
      "Dedicated Paystack-Titan virtual transfer account generation directly inside Studio Plans & Billing.",
      "Live payment verification polling with animated verified receipt slips and automatic Ed25519 licence activation.",
    ],
    improvedItems: [
      "Zero external browser popups required for bank transfers. Complete transfer details and copy buttons live right inside Studio.",
      "Clearer renewal countdown rings showing remaining licence days and offline lease windows.",
    ],
  },
  {
    version: "v2.2.6",
    date: "November 25, 2026",
    title: "Custom Windows setup installer, resilient exam sessions & database indexing",
    summary:
      "A brand-new native Windows installer with automatic in-place updates and hardened session persistence for unstable power environments.",
    newItems: [
      "Custom native Windows installer (.exe) with smart upgrade detection that preserves your existing school exam.db and uploads.",
      "Built-in in-app updater in Studio Settings → Updates with version verification.",
    ],
    improvedItems: [
      "Resilient HMAC session cookie handling that tolerates minor Windows CMOS clock drift without logging students out mid-exam.",
      "Composite SQLite indexes across attempts, answers, and scores for instant 300-device concurrent saves.",
    ],
    fixedItems: [
      "Eliminated Set-Cookie header spam on static assets during peak exam start bursts.",
    ],
  },
  {
    version: "v2.2.5",
    date: "November 25, 2026",
    title: "Legacy school database migration & vault-safe restores",
    summary:
      "Upgrade smoothly from earlier CogniTara exam.db files with automatic schema inspection, dry-run previews, and pre-import safety snapshots.",
    newItems: [
      "One-click Legacy exam.db Migration inside Desktop Settings and Admin School Settings.",
      "Automatic pre-migration backup snapshot saved before importing historical students, teachers, exams, and scores.",
    ],
    improvedItems: [
      "Automatic schema reconciliation for missing specialisation, grading scale, and section columns from older school databases.",
    ],
  },
  {
    version: "v2.2.4",
    date: "November 25, 2026",
    title: "Offline KaTeX + mhchem Formula Studio & in-app Cloud Reviews",
    summary:
      "Visual formula authoring for Math, Physics, and Chemistry teachers without memorizing raw LaTeX, plus direct school feedback from Studio.",
    newItems: [
      "Visual Formula Builder modal with fraction, root, exponent, subscript, and chemistry templates plus live student preview.",
      "Cloud & Rate view inside CogniTara Studio Desktop for encrypted cloud backup sync and verified school reviews.",
    ],
    improvedItems: [
      "Floating scientific calculator inside the student exam room with draggable positioning and instant degree/radian evaluation.",
    ],
  },
];

export type RoadmapStatus = "shipped" | "in_progress" | "planned" | "exploring";

export interface RoadmapItem {
  id: string;
  title: string;
  description: string;
  status: RoadmapStatus;
  category: string;
  target: string;
}

export const ROADMAP_ITEMS: RoadmapItem[] = [
  {
    id: "rm-cross-device",
    title: "Cross-Device Exam Continuity & 90s Power-Cut Grace",
    description:
      "When a student's PC shuts down, battery dies, or browser freezes mid-exam, they sign in on another lab computer and pick up on the exact question with every saved answer and remaining second intact.",
    status: "shipped",
    category: "Exam Reliability",
    target: "Live in v2.2+",
  },
  {
    id: "rm-monochrome",
    title: "Pure Monochrome Editorial Interface (Desktop, Portals & Cloud)",
    description:
      "Calm, high-contrast black and warm cream-white workspace designed to reduce eye fatigue during 2-hour terminal exams and full-day marking sessions.",
    status: "shipped",
    category: "Design Craft",
    target: "Live in v2.3.5",
  },
  {
    id: "rm-hq-reviews",
    title: "HQ Physical School Reviews & Lead-Capture Downloads",
    description:
      "Record verified word-of-mouth reviews from school visits directly in HQ, email latest Windows installer links to principals, and control seasonal promo banners & trial days live.",
    status: "shipped",
    category: "Cloud & HQ",
    target: "Live in v2.3.5",
  },
  {
    id: "rm-katex-calc",
    title: "Offline KaTeX + mhchem Formula Studio & Scientific Calculator",
    description:
      "Visual equation builder for Mathematics, Physics, and Chemistry teachers paired with a floating scientific calculator right inside the exam room.",
    status: "shipped",
    category: "STEM Authoring",
    target: "Live in v2.2.4",
  },
  {
    id: "rm-theory-grading",
    title: "Hybrid Objective + Structured Theory Grading Workspace",
    description:
      "Side-by-side rubric marking queue for teachers to grade typed short-answer and essay questions alongside auto-graded objective sections on a single broadsheet.",
    status: "in_progress",
    category: "Assessment",
    target: "v2.4",
  },
  {
    id: "rm-seating-audit",
    title: "Live Classroom Seat Map & Signal Telemetry",
    description:
      "Real-time visual grid in Admin Live Support showing each active student's progress bar, heartbeat latency, warning count, and one-click +5m extension.",
    status: "in_progress",
    category: "Invigilation",
    target: "v2.4",
  },
  {
    id: "rm-word-import",
    title: "Direct .DOCX Word Question Paper Importer",
    description:
      "Upload an existing Microsoft Word exam paper with numbered questions, bolded answer keys, and embedded diagrams, automatically parsed into sections.",
    status: "planned",
    category: "Authoring",
    target: "v2.5",
  },
  {
    id: "rm-parent-sms",
    title: "Offline Result Slip Batch PDF & Parent Export Pack",
    description:
      "Generate a single merged print-ready PDF of official termly CBT score slips per class with school crest, principal signature line, and subject breakdown.",
    status: "planned",
    category: "Reporting",
    target: "v2.5",
  },
  {
    id: "rm-audio-listening",
    title: "Local LAN Audio Listening Comprehension Clips",
    description:
      "Attach compressed audio prompts for French, English Oral, and language exams served cleanly over school Wi-Fi with configurable replay limits.",
    status: "planned",
    category: "Exam Formats",
    target: "v2.6",
  },
  {
    id: "rm-multi-lab-sync",
    title: "Multi-Building Campus Sync Bridge",
    description:
      "Merge completed examination scripts from two separate offline exam halls onto one master school server at the end of exam day.",
    status: "exploring",
    category: "Large Campuses",
    target: "Future",
  },
  {
    id: "rm-offline-kiosk",
    title: "Optional Locked Exam Browser Wrapper for Windows Labs",
    description:
      "Lightweight kiosk launcher for school-owned lab PCs that locks taskbar shortcuts and Alt+Tab cleanly during high-stakes mock exams.",
    status: "exploring",
    category: "Integrity",
    target: "Future",
  },
];

export interface GuideSpec {
  label: string;
  value: string;
  kbd?: string;
}

export interface GuideMedia {
  type: "video" | "image";
  src: string;
  poster?: string;
  alt: string;
  caption?: string;
}

export interface GuideTabVariant {
  label: string;
  intro?: string;
  steps?: string[];
  bullets?: { lead?: string; text: string }[];
  note?: string;
}

export interface GuideSection {
  heading: string;
  intro?: string;
  steps?: string[];
  bullets?: { lead?: string; text: string }[];
  tabs?: GuideTabVariant[];
  note?: string;
  media?: GuideMedia;
}

export interface GuideFaq {
  q: string;
  a: string;
}

export interface GuideItem {
  id: string;
  category: string;
  title: string;
  readTime: string;
  summary: string;
  updatedAt?: string;
  specs?: GuideSpec[];
  sections?: GuideSection[];
  faqs?: GuideFaq[];
  steps: string[];
  tip?: string;
}

export const GUIDE_CATEGORIES = [
  { name: "Get started", description: "Install on one Windows PC and launch your first local exam server." },
  { name: "Exam day & recovery", description: "Cross-device handoff, NEPA power cuts, and live hall pause controls." },
  { name: "Authoring & STEM", description: "KaTeX formulas, CSV question import, and randomized sections." },
  { name: "Networking & Wi-Fi", description: "Connect up to 300 laptops, Chromebooks, and tablets without internet." },
  { name: "Data & backups", description: "30-minute auto-backups, encrypted cloud vault, and legacy DB migration." },
  { name: "Licensing", description: "Free trial activation, Paystack checkout, and offline Ed25519 keys." },
];

export const GUIDES_LIST: GuideItem[] = [
  {
    id: "install-first-server",
    category: "Get started",
    title: "Install and first run",
    readTime: "3 min",
    updatedAt: "November 28, 2026",
    summary: "Install CogniTara Studio on one Windows PC, complete the short school setup, and start your offline LAN exam server in five minutes.",
    specs: [
      { label: "Host PC", value: "Windows 10 or 11 (64-bit)" },
      { label: "Student devices", value: "Any browser on Wi-Fi or LAN" },
      { label: "On", value: "Offline LAN, Online Portal" },
    ],
    steps: [
      "Visit cognitara.net/download, enter your school email, and click the instant Windows installer link delivered to your inbox.",
      "Run CogniTara Studio Setup on one Windows 10 or 11 (64-bit) lab computer, with no Python, XAMPP, or database installation required.",
      "Complete the quick school onboarding: set your school name, optional Cloud account sync, and create your local Admin login.",
      "Click Start Server on the Server home screen. CogniTara automatically detects your school router LAN address (for example http://192.168.10.24:5000) and generates a scannable QR code.",
    ],
    tip: "Connect the host PC to your school Wi-Fi router via an Ethernet cable when hosting 100+ students for rock-solid local throughput.",
    sections: [
      {
        heading: "Install",
        intro:
          "Download the Windows installer from cognitara.net/download. Run it on the single lab desktop or laptop that will act as your school exam server. Student laptops, Chromebooks, tablets, and phones never need anything installed.",
        media: {
          type: "video",
          src: "/guides/guide-onboarding-setup.mp4",
          poster: "/guides/guide-onboarding-setup.webp",
          alt: "CogniTara Studio first-run school onboarding walkthrough",
          caption: "Walkthrough: completing school-only onboarding, auto-filled school profile, and launching your local server.",
        },
      },
      {
        heading: "First-run setup",
        intro: "Setup opens automatically the first time you launch CogniTara Studio. Connecting a Cloud account is optional and can be done later.",
        tabs: [
          {
            label: "New school",
            steps: [
              "Open CogniTara Studio. On the welcome screen, click Get Started to begin your school setup.",
              "Create or sign in to a CogniTara Cloud school account using your school name and email, or choose Continue Offline Only.",
              "Verify your auto-filled school profile and set your local Administrator username and password for the exam hall.",
              "Activate a licence key, enter a redeem voucher, or start your free school trial, then click Start Server to go live on local Wi-Fi.",
            ],
            note: "If you close Studio part way through onboarding, setup resumes cleanly from your last completed step the next time you open the app.",
          },
          {
            label: "Returning school",
            steps: [
              "Open CogniTara Studio and choose Returning School (Import exam.db) during onboarding.",
              "Pick your previous exam.db file from a backup folder or flash drive to inspect student, teacher, and exam counts in read-only preview.",
              "Click Merge & Continue. CogniTara automatically archives a safety copy and brings across every historical student, exam, and score.",
              "Confirm your licence key and click Start Server to resume serving your school immediately.",
            ],
            note: "Your existing question banks, reading passages, and historical WAEC/NECO scores stay 100% intact across upgrades.",
          },
        ],
      },
      {
        heading: "Firewall & LAN network check",
        intro: "When you click Start Server for the first time, CogniTara checks two things automatically:",
        bullets: [
          {
            lead: "Real Wi-Fi / Ethernet adapter",
            text: "CogniTara ranks your active network interfaces and skips virtual adapters like VirtualBox (192.168.56.1) or WSL so students always get a reachable school LAN IP.",
          },
          {
            lead: "Windows Defender Firewall",
            text: "The Windows installer registers inbound port 5000 automatically. If Windows ever blocks a new hotspot, click Allow Firewall right on the Studio Home card.",
          },
        ],
        media: {
          type: "video",
          src: "/tour/cognitara-studio-demo.mp4",
          poster: "/tour/01-studio-server.webp",
          alt: "Starting CogniTara Studio local exam server and viewing live LAN URL and QR code",
          caption: "Starting the local LAN exam engine in CogniTara Studio Desktop.",
        },
      },
    ],
    faqs: [
      {
        q: "Do we need internet to install and run exams?",
        a: "You only need internet briefly to download the Windows installer and activate your licence key or trial. Once activated, every examination runs 100% offline over your local school Wi-Fi or Ethernet switch.",
      },
      {
        q: "Do we need to install CogniTara on student laptops or tablets?",
        a: "No. Students simply open Chrome, Edge, Safari, or Firefox and enter your host PC's LAN address or scan the QR code.",
      },
      {
        q: "Can we switch the host PC later?",
        a: "Yes. Copy your latest automatic backup from C:\\CogniTara\\Backups (or restore from Cloud Vault) onto the new Windows computer and contact support@cognitara.net to move your licence slot.",
      },
    ],
  },
  {
    id: "onboard-teachers-students",
    category: "Get started",
    title: "Add teachers, students, and classes",
    readTime: "3 min",
    updatedAt: "November 28, 2026",
    summary: "Prepare your academic classes, teacher accounts, student rosters, and Common Entrance PIN slips ahead of exam week.",
    specs: [
      { label: "Where", value: "Admin Control Center" },
      { label: "Shortcuts", value: "Command Palette", kbd: "Ctrl+K" },
      { label: "On", value: "Offline LAN, Online Portal" },
    ],
    steps: [
      "Sign in to the Admin Control Center from your host PC browser and open School Settings to verify classes (JSS 1 to SS 3) and grading scales.",
      "Create teacher accounts with full names and assigned subjects in Admin → Teachers, or import your entire student roster via CSV.",
      "Enable self-registration during onboarding week so students create accounts on lab PCs, then bulk-approve them in Pending Approvals.",
      "For external admission tests, open Common Entrance to generate standalone candidate PIN slips without mixing applicants into regular classes.",
    ],
    sections: [
      {
        heading: "Admin workspace overview",
        intro:
          "Click Open Admin Portal inside CogniTara Studio (or sign in at portal.cognitara.net) using the Administrator account created during setup.",
        media: {
          type: "video",
          src: "/tour/cognitara-admin-demo.mp4",
          poster: "/tour/02-admin-dashboard.webp",
          alt: "CogniTara Admin Control Center walkthrough showing classes, teachers, and students",
          caption: "Navigating Admin Control Center, People directories, and Exam Control.",
        },
      },
      {
        heading: "Adding teachers and students",
        tabs: [
          {
            label: "Admin directory",
            steps: [
              "Open Teachers from the Admin navigation bar and click Add Teacher. Enter their full name, username, password, classes, and subject specialisations.",
              "Open Students and click Add Student for individual accounts, or upload a class CSV roster to register an entire arm in seconds.",
              "Use Pending Approvals to bulk-approve students who self-registered from lab PCs before exam week.",
            ],
          },
          {
            label: "Common Entrance",
            steps: [
              "Open Common Entrance from the Admin sidebar to manage external admission applicants separately from enrolled classes.",
              "Generate batch candidate PIN cards with automatic applicant IDs and printable login slips.",
              "Activate your entrance paper once candidates are seated; results export cleanly as a ranked admissions sheet.",
            ],
          },
        ],
        note: "Admins supervise, preview, activate, pause, and audit exams while teachers retain exclusive question authoring ownership.",
      },
    ],
    faqs: [
      {
        q: "Can one teacher handle multiple classes and arms?",
        a: "Yes. When creating or editing a teacher, tick every class they teach (such as SS 1, SS 2, SS 3) and set their subject specialisation so they can author exams across all assigned arms.",
      },
      {
        q: "Will Common Entrance applicants clutter our regular JSS/SS class lists?",
        a: "No. Common Entrance uses an isolated candidate table, standalone PIN login screen, and dedicated admissions result export.",
      },
      {
        q: "Can we sync teachers and students between offline PC and portal.cognitara.net?",
        a: "Yes. Push your school roster up from Studio → Backups, or pull newly added online teachers and students down via Studio → Cloud.",
      },
    ],
  },
  {
    id: "cross-device-recovery",
    category: "Exam day & recovery",
    title: "Continue an exam on another computer",
    readTime: "2 min",
    updatedAt: "November 28, 2026",
    summary: "When a student's desktop dies, freezes, or loses power mid-test, CogniTara lets them walk to a spare device and pick up on the exact question and second.",
    specs: [
      { label: "Write speed", value: "< 30 ms SQLite WAL per click" },
      { label: "Clock grace", value: "90-second disconnect protection" },
      { label: "On", value: "Offline LAN, Online Portal" },
    ],
    steps: [
      "Every time a student selects option A, B, C, or D, the answer writes immediately to the host PC's SQLite WAL database. Nothing important lives only in browser memory.",
      "If a student's desktop loses power, freezes, or runs out of battery, the server's heartbeat monitor detects the drop and protects their remaining exam clock cleanly.",
      "Seat the student at any spare laptop, desktop, Chromebook, or tablet connected to the same school Wi-Fi and open the server LAN URL.",
      "Have the student sign in with their exact username and password. Their Student Dashboard displays a prominent Resume Exam button, and clicking it returns them to their saved answers and remaining seconds.",
    ],
    tip: "If the previous PC is still awake on the network, CogniTara's Single-Session Fence automatically blocks duplicate active logins so only one machine writes to the script.",
    sections: [
      {
        heading: "How live answer persistence works",
        intro:
          "In CogniTara, the student browser never holds the only copy of an exam script. Every option click commits straight to your host server's SQLite WAL database immediately, while the authoritative server clock tracks remaining time via heartbeats.",
        media: {
          type: "video",
          src: "/guides/guide-student-exam-recovery.mp4",
          poster: "/guides/guide-student-exam-recovery.webp",
          alt: "Student answering questions, using the calculator, and resuming an active exam with every answer preserved",
          caption: "Walkthrough: answering KaTeX questions, using the scientific calculator, and resuming seamlessly with all saved answers intact.",
        },
      },
      {
        heading: "Moving a student to a spare computer",
        steps: [
          "Seat the student at any spare desktop, laptop, Chromebook, or tablet connected to the same school Wi-Fi.",
          "Open the local exam URL in Chrome, Edge, or Safari and have the student sign in with their exact username and password.",
          "On the Student Dashboard, click Resume Exam beside the in-progress subject.",
          "If the old PC is still running in the background, CogniTara's Single-Session Fence prompts for quick invigilator handoff or cleanly supersedes the dead browser so only the new seat writes answers.",
        ],
        note: "Every previously selected option, active section, and remaining second comes back immediately. Zero manual admin repair is needed for normal power-off handoffs.",
      },
    ],
    faqs: [
      {
        q: "Will the student's timer keep running down while they walk to another PC?",
        a: "CogniTara protects disconnected sessions with a 90-second heartbeat grace window. For longer hardware swaps, an invigilator can also add +5 or +10 minutes directly in Admin → Live Support.",
      },
      {
        q: "Can a student log in on two laptops at once to cheat?",
        a: "No. CogniTara enforces a strict Single-Session Fence: only one authenticated browser token can hold an active attempt at any moment.",
      },
      {
        q: "Does cross-device resume also work if we lose internet?",
        a: "Yes. Over local LAN, everything happens between the student browser and your Windows host PC with zero internet required.",
      },
    ],
  },
  {
    id: "live-hall-pause",
    category: "Exam day & recovery",
    title: "Pause the entire hall or add extra time",
    readTime: "2 min",
    updatedAt: "November 28, 2026",
    summary: "Use Admin Live Support & Pause to freeze countdowns across 300 active students during a NEPA generator switchover, or extend time for individual seats.",
    specs: [
      { label: "Where", value: "Admin → Live Support & Pause" },
      { label: "Quick jump", value: "Command Palette", kbd: "Ctrl+K" },
      { label: "Controls", value: "Pause All, +5m / +10m, Reset Warnings" },
    ],
    steps: [
      "Open Admin → Live Support & Pause (or press Ctrl+K and type Live Support).",
      "To freeze every active countdown across the examination hall during an announcement or generator switchover, click Pause All Exams.",
      "When power or order is restored, click Resume All so every student's countdown resumes smoothly from the exact second it paused.",
      "For an individual student who arrived late or experienced a workstation swap, click +5 min / +10 min or Reset Warnings right beside their name.",
    ],
    sections: [
      {
        heading: "Hall-wide pause during generator switchovers",
        intro:
          "When NEPA cuts power and your host laptop stays on battery (or your desktop host sits on a small UPS), you can freeze every student clock in one click while the generator starts.",
        steps: [
          "Open Admin → Live Support & Pause from the host PC or an invigilator tablet.",
          "Click Pause All Exams. Every connected student screen immediately displays a calm Paused overlay with their clock frozen.",
          "Once power and seating settle, click Resume All. Every student continues from the exact second they stopped.",
        ],
        media: {
          type: "image",
          src: "/tour/03-exam-control.webp",
          alt: "CogniTara Admin Exam Control Center with live status and pause switches",
          caption: "Admin Exam Control Center and live exam status management.",
        },
      },
      {
        heading: "Individual seat accommodations",
        bullets: [
          {
            lead: "Add extra minutes",
            text: "Click +5 min or +10 min beside any active student to compensate for a late arrival or hardware swap without disturbing the rest of the hall.",
          },
          {
            lead: "Reset integrity warnings",
            text: "If an accidental OS notification triggered a focus-loss warning on a student's screen, click Reset Warnings to clear their counter cleanly.",
          },
          {
            lead: "Force submit finished seats",
            text: "If a student walks out forgetting to click Submit, invigilators can finalize and grade their saved script straight from Live Support.",
          },
        ],
        note: "Pair your Windows host desktop with a compact 650VA UPS (or host on a charged school laptop) so the server stays online effortlessly across brief power changeovers.",
      },
    ],
    faqs: [
      {
        q: "Does pausing an exam reveal questions while students wait?",
        a: "No. Clicking Pause All displays a full-screen calm monochrome lock overlay hiding the active question until you click Resume All.",
      },
      {
        q: "Can a teacher pause their own exam without Admin access?",
        a: "Yes. Teachers have their own Live Technical Support screen scoped strictly to their assigned classes and active exams.",
      },
      {
        q: "Are all pause and time-extension actions audited?",
        a: "Yes. Every hall pause, time adjustment, warning reset, and force-submit logs timestamp and actor inside Admin → Audit Logs.",
      },
    ],
  },
  {
    id: "katex-formulas-csv",
    category: "Authoring & STEM",
    title: "Author STEM formulas and import CSV papers",
    readTime: "3 min",
    updatedAt: "November 28, 2026",
    summary: "Build crisp fractions, integrals, chemical equations, reading passages, and diagrams offline or online, or upload 100 questions at once via CSV.",
    specs: [
      { label: "Math & Chem", value: "Bundled offline KaTeX + mhchem" },
      { label: "Bulk import", value: "CSV upload, paste-in & AI prompt" },
      { label: "On", value: "Offline LAN, portal.cognitara.net" },
    ],
    steps: [
      "Sign in to the Teacher Studio (offline or on portal.cognitara.net), open an exam's Question Manager, and click Add Question.",
      "Click Formula Builder above the editor, pick a template tab (Fraction, Root, Power, Subscript, Chem H₂O, or Custom TeX), and verify the instant Live Preview.",
      "Attach optional question diagrams or link questions to a shared Reading Passage Group for English Comprehension and Data Interpretation.",
      "To upload 50+ questions at once, click Import CSV, download the sample template or copy the built-in ChatGPT/Gemini formatting prompt, and import the entire paper in one click.",
    ],
    sections: [
      {
        heading: "Visual Formula Builder & Fast Composer",
        intro:
          "Teachers do not need to memorize raw LaTeX syntax. Both the offline LAN server and portal.cognitara.net share the exact same Fast Composer with live KaTeX preview, Greek/Math/Chemistry symbol tray, 2x2 Option A-D cards, and diagram upload.",
        media: {
          type: "video",
          src: "/guides/guide-teacher-authoring.mp4",
          poster: "/guides/guide-teacher-authoring.webp",
          alt: "Teacher Studio exam settings, section question bank, and Visual Formula Builder walkthrough",
          caption: "Walkthrough: configuring exam sections, opening Fast Composer, and inserting offline KaTeX equations.",
        },
      },
      {
        heading: "Two fast ways to add questions",
        tabs: [
          {
            label: "Formula Composer",
            steps: [
              "Open any exam section and click Add Question to launch the Fast Composer modal.",
              "Click Formula Builder to insert fractions, square roots, exponents, or chemical reactions like H₂SO₄ with instant live preview.",
              "Upload an optional diagram image (graphs, circuits, biology specimens), fill Options A to D, click Mark Correct, and save.",
            ],
          },
          {
            label: "CSV & AI Import",
            steps: [
              "Inside Create Exam or any Section Question Bank, click Import CSV.",
              "Click Copy AI Formatting Prompt and paste your existing raw exam text into Gemini or ChatGPT to generate a clean CogniTara CSV instantly.",
              "Upload the .csv file (or paste CSV rows directly) and click Import to populate 50 to 200 questions with sections and correct answers in seconds.",
            ],
            note: "Teachers authoring papers from home on portal.cognitara.net can pull all exams, KaTeX equations, reading passages, and uploaded diagrams directly into the school PC via Studio → Cloud Pull.",
          },
        ],
      },
    ],
    faqs: [
      {
        q: "Do Math and Chemistry formulas work with zero internet?",
        a: "Yes. KaTeX, mhchem, and every math font ship bundled inside CogniTara Studio so equations render identically offline on every student screen.",
      },
      {
        q: "Can we share one comprehension passage across 5 or 10 questions?",
        a: "Yes. Open Reading Passages / Groups inside any exam section, create the passage (with optional diagram), and assign questions to that group. Students get a clean split view plus a Read More modal.",
      },
      {
        q: "Do diagrams uploaded on portal.cognitara.net work offline in the exam hall?",
        a: "Yes. Since v2.10.0, Desktop Cloud Pull automatically downloads question and passage diagrams into your local uploads folder so everything renders offline.",
      },
    ],
  },
  {
    id: "shuffled-anti-cheat",
    category: "Authoring & STEM",
    title: "Randomize questions, shuffle options, and set integrity limits",
    readTime: "2 min",
    updatedAt: "November 28, 2026",
    summary: "Prevent side-by-side copying by giving every desk a unique question sequence, shuffled A-D options, tab-switch warning thresholds, and an on-screen calculator.",
    specs: [
      { label: "Where", value: "Teacher Studio → Exam Settings" },
      { label: "Default limit", value: "5 tab-switch warnings" },
      { label: "Calculators", value: "None, Basic, or Scientific" },
    ],
    steps: [
      "Open Exam Settings for any paper in Teacher Studio and enable Randomize Questions and Shuffle Answer Options.",
      "Add 80 questions to a section and set 'Questions to Show = 50' so each student draws a unique 50-question paper from the pool.",
      "Configure the warning limit (default: 5 tab-switch or focus-loss warnings before automatic submission) and toggle the built-in Basic or Scientific Calculator.",
    ],
    sections: [
      {
        heading: "Three-layer exam integrity",
        bullets: [
          {
            lead: "Randomized section pools",
            text: "Upload 80 questions into Section A and set Questions to Show = 50. Every student receives a unique randomized draw while keeping total score weighting identical.",
          },
          {
            lead: "Shuffled A-D options",
            text: "Option order shuffles per seat while grading tracks the exact underlying answer text, eliminating '1B, 2C, 3A' whispering across desks.",
          },
          {
            lead: "Tab-switch & focus warnings",
            text: "Leaving full-screen or switching browser tabs triggers an audible warning toast and logs to Admin Live Support. Reaching your configured warning cap submits the attempt automatically.",
          },
        ],
        media: {
          type: "image",
          src: "/tour/08-live-exam-room.webp",
          alt: "CogniTara distraction-free Live Exam Room with auto-scrolling question palette",
          caption: "The monochrome Live Exam Room with numbered palette, live clock, and built-in scientific calculator.",
        },
        note: "Set Result Release Policy to Withheld until Manual Release if morning and afternoon exam shifts are writing the same subject paper.",
      },
    ],
    faqs: [
      {
        q: "Does shuffling options break questions like 'All of the above'?",
        a: "You can disable Shuffle Options on specific sections or avoid position-dependent phrasing like 'Both A and B' when option shuffling is enabled.",
      },
      {
        q: "Can students use the calculator during Mathematics without leaving the exam tab?",
        a: "Yes. Enable Basic or Scientific Calculator in Exam Settings so a draggable monochrome calculator opens directly inside the exam room.",
      },
      {
        q: "Can we hide scores immediately after submission?",
        a: "Yes. Choose Withhold Results in Exam Settings; students see a clean confirmation card instead of their score until Admin or Teacher clicks Release Results.",
      },
    ],
  },
  {
    id: "wifi-300-devices",
    category: "Networking & Wi-Fi",
    title: "Connect up to 300 student devices over school Wi-Fi",
    readTime: "4 min",
    updatedAt: "November 28, 2026",
    summary: "Run a rock-solid zero-internet exam hall using a standard dual-band router or wired access points with zero student app installs.",
    specs: [
      { label: "Host link", value: "Gigabit Ethernet cable (recommended)" },
      { label: "Internet needed", value: "Zero during exams" },
      { label: "Scale", value: "Up to 300 concurrent browsers" },
    ],
    steps: [
      "Plug your Windows host PC into your school router or switch using a standard LAN (Ethernet) cable. No SIM card or active ISP subscription is needed.",
      "Have student laptops, Chromebooks, iPads, or tablets join the school Wi-Fi SSID (even if the device says 'Connected, no internet', which is expected and ideal).",
      "Display the server QR code or write the LAN address (e.g. http://192.168.1.50:5000) on the whiteboard.",
      "Students open Chrome, Edge, or Safari and enter that address directly in the address bar, with no student app install needed.",
    ],
    tip: "For 100+ simultaneous students, use two or three access points wired to the same LAN switch on different Wi-Fi channels (1, 6, 11) so wireless airtime stays fast.",
    sections: [
      {
        heading: "Recommended lab hardware layout",
        tabs: [
          {
            label: "Up to 60 seats",
            steps: [
              "Connect your Windows 10/11 host PC to one dual-band Wi-Fi router via Ethernet cable (or use Windows Mobile Hotspot for small 15-device tests).",
              "Connect all student laptops or tablets to that router's 5 GHz SSID.",
              "Start CogniTara Studio and share the displayed LAN URL or QR code.",
            ],
          },
          {
            label: "100 to 300 seats",
            steps: [
              "Plug your Windows host PC (8+ GB RAM, SSD) into a gigabit Ethernet switch connected to your main DHCP router.",
              "Wire 2 to 4 ceiling/wall access points (or dedicated routers in Access Point mode) to the same switch on non-overlapping channels (1, 6, 11 for 2.4 GHz or separate 5 GHz channels).",
              "Disable AP/Client Isolation on your router settings so student Wi-Fi clients can reach the wired host PC cleanly.",
            ],
            note: "A 'Connected, no internet' banner on student Chromebooks, tablets, or Windows laptops is completely normal and actually guarantees zero background updates steal Wi-Fi airtime.",
          },
        ],
      },
    ],
    faqs: [
      {
        q: "Why does Chrome say 'Not secure' next to http://192.168.x.x:5000?",
        a: "Private local IP addresses do not use public internet SSL certificates. Traffic stays 100% inside your school building's private Wi-Fi/LAN router and never crosses the public internet.",
      },
      {
        q: "My router has no SIM card or fiber line plugged in. Will CogniTara still work?",
        a: "Yes. Any standard Wi-Fi router still assigns local 192.168.x.x LAN addresses and routes traffic between your host PC and student devices with zero internet service.",
      },
      {
        q: "What if student devices connect to Wi-Fi but cannot open the server URL?",
        a: "Check two quick items: (1) On Studio Home, confirm the selected Network Adapter matches your router subnet (not VirtualBox 192.168.56.1); (2) Click Allow Firewall on Studio Home so Windows Defender permits TCP port 5000.",
      },
    ],
  },
  {
    id: "static-ip-firewall",
    category: "Networking & Wi-Fi",
    title: "Keep one permanent LAN URL and configure Windows Firewall",
    readTime: "2 min",
    updatedAt: "November 28, 2026",
    summary: "Reserve your host PC's local IP address on your school router so lab bookmarks never break across morning reboots.",
    specs: [
      { label: "Default port", value: "TCP 5000" },
      { label: "Firewall", value: "Auto-configured by Studio installer" },
      { label: "Adapter", value: "One-click picker on Studio Home" },
    ],
    steps: [
      "Open your school router admin panel (usually 192.168.0.1 or 192.168.1.1) and open DHCP Address Reservation.",
      "Bind your Windows host PC's MAC address to a fixed local IP such as 192.168.1.50 so the exam URL never changes across reboots.",
      "When Windows Firewall prompts on first launch of CogniTara Studio, allow Private Networks access on port 5000 (or click Allow Firewall inside Studio).",
      "Bookmark http://192.168.1.50:5000 on every lab desktop so students open the exam portal in one click.",
    ],
    sections: [
      {
        heading: "Switching adapters & healing VirtualBox IPs",
        intro:
          "Since CogniTara Studio v2.7.0, the desktop app automatically detects and ignores virtual interfaces like VirtualBox Host-Only (192.168.56.1), Docker, WSL, and VPN tunnels.",
        steps: [
          "On the Studio Home screen, inspect the active Network Adapter pill directly under the LAN address.",
          "If your PC is connected to both wired Ethernet and a phone hotspot, click the adapter switcher to pick the exact interface students are connected to.",
          "Click Allow Firewall if Windows switched your school Wi-Fi profile to Public Network.",
        ],
        note: "Once you reserve a static DHCP IP on your router, pin http://192.168.1.50:5000 to the desktop taskbar or browser bookmarks bar on every lab PC.",
      },
    ],
    faqs: [
      {
        q: "Can we run CogniTara on a different port if port 5000 is busy?",
        a: "Yes. Open CogniTara Studio → Settings to change the local HTTP port cleanly, then restart the server.",
      },
      {
        q: "Does CogniTara work over a Windows 10/11 Mobile Hotspot?",
        a: "Yes. Turn on Windows Mobile Hotspot, select the Local Area Connection* hotspot adapter on Studio Home, and ensure Firewall is allowed for Public profiles.",
      },
    ],
  },
  {
    id: "backups-and-migration",
    category: "Data & backups",
    title: "Automatic backups, Cloud Vault, and legacy migration",
    readTime: "3 min",
    updatedAt: "November 28, 2026",
    summary: "Keep years of student transcripts, question banks, and diagrams safe against disk failure with 30-minute snapshots and encrypted Cloud backups.",
    specs: [
      { label: "Auto-backup", value: "Every 30 minutes (SQLite WAL safe)" },
      { label: "Location", value: "C:\\CogniTara\\Backups" },
      { label: "Sync flow", value: "Backups sends UP, Cloud pulls DOWN" },
    ],
    steps: [
      "CogniTara Studio automatically creates dated SQLite WAL backups every 30 minutes in your configured local backup folder (default: C:\\CogniTara\\Backups).",
      "Open Studio → Backups to create a manual instant snapshot or upload an encrypted backup archive up to CogniTara Cloud whenever internet is available.",
      "To pull teacher-authored online exams, diagrams, or restore a cloud snapshot down onto this PC, open Studio → Cloud.",
      "Upgrading from an older CogniTara version? Open Studio Settings → Legacy Database Migration, pick your old exam.db, preview counts, and import safely.",
    ],
    sections: [
      {
        heading: "Clear directional data flow",
        intro: "CogniTara separates outbound backups from inbound online sync so ICT coordinators never overwrite exam results by mistake:",
        bullets: [
          {
            lead: "Backups screen (PC → Cloud / Disk)",
            text: "Create instant local snapshots, inspect your 30-minute automatic backups, and send encrypted school archives up to CogniTara Cloud.",
          },
          {
            lead: "Cloud screen (Cloud → PC)",
            text: "Control your portal.cognitara.net online session toggles (Master, Teachers, Students), pull newly authored online exams and diagrams down into exam.db, or restore a cloud snapshot onto a replacement PC.",
          },
          {
            lead: "Pre-sync safety snapshots",
            text: "Before any Cloud Pull or Legacy Migration writes a single row, Studio automatically saves a timestamped local safety backup first.",
          },
        ],
        note: "Copy your C:\\CogniTara\\Backups folder to an external USB flash drive at the end of every exam week for a zero-cost off-machine safety copy.",
      },
    ],
    faqs: [
      {
        q: "Where does our live school database live?",
        a: "Everything lives on your own Windows computer inside a standard SQLite file (exam.db) paired with your local uploads directory. You own your data completely.",
      },
      {
        q: "Will pulling online exams overwrite offline student results already recorded today?",
        a: "No. Studio Cloud Pull merges new and updated exams, sections, questions, reading passages, diagrams, and new online results non-destructively while keeping your local attempts intact.",
      },
      {
        q: "How small are CogniTara Studio software updates?",
        a: "Since v2.10.0, CogniTara downloads only a small ~4 to 7 MB SHA-256 verified differential delta patch instead of re-downloading the full ~112 MB installer.",
      },
    ],
  },
  {
    id: "export-score-broadsheets",
    category: "Data & backups",
    title: "Export WAEC/NECO broadsheets and printable score slips",
    readTime: "2 min",
    updatedAt: "November 28, 2026",
    summary: "Download class CSV broadsheets, question-by-question difficulty analytics, and clean printable score slips the second exams finish.",
    specs: [
      { label: "Grading", value: "WAEC / NECO A1 to F9 + custom scales" },
      { label: "Exports", value: "CSV Broadsheets, Printable PDF Slips" },
      { label: "Where", value: "Admin → Results, School Analytics" },
    ],
    steps: [
      "Open Admin → Results & Exports or Teacher → Results for any completed examination.",
      "Filter by class, term, or subject to review individual answers, accuracy breakdowns, and A1-F9 letter grades.",
      "Click Export CSV Broadsheet for Excel/report-card import, or open any candidate row to print a clean official result slip.",
    ],
    sections: [
      {
        heading: "Instant grading & class analytics",
        intro:
          "The moment a student clicks Submit Exam, CogniTara computes exact raw marks, percentages, letter grades, and per-question accuracy across the entire class.",
        media: {
          type: "image",
          src: "/tour/04-school-analytics.webp",
          alt: "CogniTara monochrome School Analytics and grade distribution breakdown",
          caption: "School-wide analytics, pass rates, and subject performance breakdown.",
        },
        note: "You can customize your school's grade boundaries (for example A1 = 75%+, B2 = 70%+, C4 = 60%+) under Admin → School Settings → Grading Scale.",
      },
    ],
    faqs: [
      {
        q: "Can teachers export results only for their own subjects?",
        a: "Yes. Teachers can review analytics and export CSV broadsheets for exams they created or classes assigned to them, while Admins see school-wide results.",
      },
      {
        q: "Can we inspect which exact questions most students got wrong?",
        a: "Yes. Open Exam Analytics on any finished paper to view item-by-item accuracy percentages and identify curriculum gaps immediately.",
      },
    ],
  },
  {
    id: "activate-offline-license",
    category: "Licensing",
    title: "Buy a school licence and activate offline keys",
    readTime: "2 min",
    updatedAt: "November 28, 2026",
    summary: "One flat institutional licence covers unlimited students, teachers, and exam sittings with instant Paystack checkout and signed Ed25519 keys.",
    specs: [
      { label: "Pricing", value: "Flat per school (zero per-student fees)" },
      { label: "Checkout", value: "Paystack (Transfer, Card, USSD, OPay)" },
      { label: "Offline lease", value: "7 to 90 days between check-ins" },
    ],
    steps: [
      "Visit cognitara.net/license and pick Monthly, Termly, Annual, or Lifetime to open our dedicated secure checkout page.",
      "Enter your school name and email address (plus any discount code or 100% free redeem voucher) and complete payment via Paystack.",
      "As soon as payment confirms, your cryptographically signed Ed25519 licence key and downloadable PDF payment receipt appear immediately on screen and arrive in your school email.",
      "Open CogniTara Studio Desktop → Licence, paste your licence key (or import the .cgnlic file), and click Activate.",
    ],
    sections: [
      {
        heading: "Activating your key in CogniTara Studio",
        intro:
          "All purchases and renewals happen cleanly on cognitara.net/license so your bursar gets an official downloadable PDF payment receipt immediately.",
        media: {
          type: "image",
          src: "/tour/10-licence-activation.webp",
          alt: "CogniTara Studio Desktop inline Ed25519 licence key activation screen",
          caption: "Pasting an Ed25519 school licence key or redeem code inside CogniTara Studio.",
        },
        steps: [
          "Copy your CGN-... licence key from the post-payment confirmation card or your school email.",
          "Open CogniTara Studio Desktop → Licence (or the Lock Screen if your trial has ended).",
          "Paste your key or load the .cgnlic file and click Activate Licence. Studio verifies the cryptographic signature and activates immediately.",
        ],
        note: "Once activated, your server runs completely offline for your plan's full offline lease window (7 to 90 days) without needing internet on exam morning.",
      },
    ],
    faqs: [
      {
        q: "Do we pay extra if our enrollment grows from 200 to 1,000 students?",
        a: "Never. Every CogniTara plan is licensed flat per school server with unlimited students, unlimited teachers, and unlimited exam sittings.",
      },
      {
        q: "Where can we apply a discount code or free redeem code?",
        a: "Enter your discount code or 100% free redeem voucher directly on cognitara.net/pay/checkout, or enter a redeem code inside CogniTara Studio onboarding and Licence settings.",
      },
      {
        q: "Can our school bursar download an official receipt?",
        a: "Yes. Every verified Paystack payment generates a signed downloadable PDF payment receipt right on the confirmation page and sends a copy to your school email.",
      },
    ],
  },
  {
    id: "transfer-host-pc-license",
    category: "Licensing",
    title: "Start a free school trial or move your licence to a new PC",
    readTime: "2 min",
    updatedAt: "November 28, 2026",
    summary: "How single-use school free trials work, and how to transfer your hardware-bound Ed25519 licence cleanly if your school replaces its server computer.",
    specs: [
      { label: "Free trial", value: "Full-featured evaluation on one PC" },
      { label: "Binding", value: "Hardware-bound Ed25519 offline vault" },
      { label: "Transfer help", value: "support@cognitara.net" },
    ],
    steps: [
      "New schools can activate a free trial directly on cognitara.net/license or inside CogniTara Studio onboarding whenever trial activation is enabled.",
      "Each licence binds securely to your host Windows PC hardware fingerprint so offline leases stay tamper-resistant.",
      "If your school upgrades or replaces its main server computer, email support@cognitara.net with your school email and licence key (or open your Cloud Dashboard) to reset the hardware slot and reactivate on the new PC in minutes.",
    ],
    sections: [
      {
        heading: "Moving to a replacement server computer",
        steps: [
          "Copy your most recent exam.db backup from C:\\CogniTara\\Backups (or confirm your latest Cloud Vault snapshot is uploaded).",
          "Install CogniTara Studio on the new Windows 10/11 host computer and choose Returning School during onboarding to restore your database.",
          "Email support@cognitara.net from your registered school email with your licence key to release the old PC slot, then paste your key on the new machine.",
        ],
        note: "Reinstalling Windows on the same computer does not erase your subscription; your licence key remains valid in your school email and Cloud Dashboard.",
      },
    ],
    faqs: [
      {
        q: "What happens to our school's exam data if a trial or licence expires?",
        a: "Your exam.db and backups on disk are never deleted. Renewing your licence immediately unlocks full exam hosting with every historical record intact.",
      },
      {
        q: "I lost my licence key email. How do I recover it?",
        a: "Sign in at cognitara.net/signin with your school email to view your active key in the School Cloud Dashboard, or email support@cognitara.net.",
      },
    ],
  },
];

export interface FaqCategory {
  category: string;
  items: { q: string; a: string }[];
}

export const FAQ_GROUPS: FaqCategory[] = [
  {
    category: "Offline & Exam Reliability",
    items: [
      {
        q: "What is the best offline CBT exam software for schools without reliable internet?",
        a: "CogniTara Studio is built specifically for schools that cannot risk internet failure on exam day. You install CogniTara Studio on one Windows 10 or 11 computer, connect it to your school Wi-Fi router or Ethernet switch, and serve timed computer-based exams to up to 300 laptops, Chromebooks, tablets, or phones over local LAN with zero internet required. Every answer saves immediately to SQLite WAL on your host PC, and teachers can optionally author questions online at portal.cognitara.net and pull them down before exam morning.",
      },
      {
        q: "Does CogniTara require internet access during exams?",
        a: "No. Once CogniTara Studio is installed and activated on one Windows PC, every exam runs 100% over your local school Wi-Fi or Ethernet LAN. Even if your school has zero internet connection for weeks, students can log in, write exams, use the scientific calculator, and receive graded score slips.",
      },
      {
        q: "What happens if a student's computer dies, freezes, or loses power mid-exam?",
        a: "Nothing is lost. Every single answer click saves immediately to the host PC's SQLite WAL database. The student simply moves to another computer, laptop, or tablet on the school network, signs back in with their username and password, and clicks Resume Exam to continue on the exact question and remaining second.",
      },
      {
        q: "What if NEPA cuts power across the entire exam hall?",
        a: "If your host laptop is on battery (or your desktop host has a small UPS), CogniTara stays online and automatically protects disconnected student timers with a 90-second grace pause. Administrators can also click Pause All Exams in one click during a generator switchover and resume everyone cleanly together.",
      },
      {
        q: "How many students can write an exam at the same time on one PC?",
        a: "A standard modern Windows 10/11 PC (8 GB RAM, SSD, connected via Ethernet to your router) comfortably serves 150 to 300 concurrent students over local LAN with sub-50ms answer saves.",
      },
    ],
  },
  {
    category: "Student Devices, STEM & Hybrid Cloud",
    items: [
      {
        q: "Do we need to install software on every student computer or tablet?",
        a: "No. Students only need a normal web browser (Chrome, Edge, Safari, or Firefox). They open your host PC's local LAN address or scan the QR code, and it works seamlessly on Windows desktops, Chromebooks, MacBooks, iPads, and Android tablets.",
      },
      {
        q: "How does CogniTara prevent cheating and students copying neighbors?",
        a: "Three layers work together: (1) Per-student randomized question subsets and shuffled A/B/C/D options so adjacent seats never share the same paper order; (2) Real-time tab-switch & focus-loss warning tracking with automatic submission at your chosen threshold; (3) Single-Session Fence that prevents two devices from logging into the same student account simultaneously.",
      },
      {
        q: "Does it support WAEC/NECO Math, Physics, Chemistry equations, and Common Entrance?",
        a: "Yes. CogniTara ships with an offline KaTeX + mhchem Formula Builder for teachers, question and reading-passage diagram uploads, CSV AI exam import, and a built-in draggable Basic or Scientific Calculator. It supports regular JSS/SS classes, WAEC, NECO, BECE, and JAMB-style practice exams, plus a dedicated Common Entrance admissions portal with standalone candidate PINs.",
      },
      {
        q: "Can teachers set exam questions from home online and run the exam offline in school?",
        a: "Yes. CogniTara includes a hybrid online portal at portal.cognitara.net that mirrors the offline teacher authoring workspace identically. Teachers can create exams, write KaTeX equations, attach diagrams, and upload CSV papers from home, and your ICT coordinator pulls everything straight into the local Windows PC via Studio Cloud Pull before exam day.",
      },
      {
        q: "How does CogniTara compare to Google Forms or Moodle for school exams?",
        a: "Google Forms requires constant internet on every student device, cannot lock down tab switching, lacks a real server-enforced exam clock with power-cut pause, and does not generate WAEC/NECO class broadsheets. Moodle requires configuring PHP, Linux/Apache, and a separate database server. CogniTara installs on one Windows PC in 5 minutes, runs 100% offline over local Wi-Fi, handles mid-exam crashes automatically, and grades exams instantaneously.",
      },
    ],
  },
  {
    category: "Data Ownership, Updates & Backups",
    items: [
      {
        q: "Where do our school's student records, questions, and results live?",
        a: "On your own school PC inside a standard SQLite database (C:\\CogniTara\\exam.db). Your question banks and student grades never depend on a third-party cloud to run. You own your data completely.",
      },
      {
        q: "What if our host Windows PC breaks or gets formatted?",
        a: "CogniTara automatically saves timestamped local backups every 30 minutes (which you can also copy to a flash drive) and lets you upload encrypted snapshots to CogniTara Cloud whenever internet is connected. Restoring onto a new PC takes under two minutes.",
      },
      {
        q: "How do desktop updates work without wasting school mobile data?",
        a: "Starting in v2.10.0, CogniTara Studio downloads only a small ~4 to 7 MB SHA-256 verified differential delta patch instead of re-downloading the full ~112 MB installer. Updates apply silently in-place on restart with automatic rollback protection.",
      },
      {
        q: "Can we migrate our old CogniTara database without losing previous results?",
        a: "Yes. Studio Settings and Admin School Settings both include a guided Legacy exam.db Migration tool that previews your historical records, saves a safety snapshot first, and upgrades the schema cleanly.",
      },
    ],
  },
  {
    category: "Pricing, Trials & Licensing",
    items: [
      {
        q: "Do you charge per student or per exam sitting?",
        a: "Never. One institutional licence covers your entire school: unlimited students, unlimited teachers, unlimited question banks, and unlimited exam sittings across regular classes and Common Entrance.",
      },
      {
        q: "How do offline Ed25519 licence leases work?",
        a: "When you activate your key, CogniTara stores a cryptographically signed hardware-bound licence token in a 5-layer local vault. Depending on your plan, your server runs completely offline for 7 to 90 days between brief online check-ins.",
      },
      {
        q: "What payment methods are supported?",
        a: "All licence purchases and renewals happen securely on cognitara.net/license via Paystack using Bank Transfer, Debit/Credit Card, USSD, or OPay in NGN (₦) or USD ($). Discount codes and 100% free school redeem vouchers are also supported directly at checkout, with an instant downloadable PDF receipt.",
      },
    ],
  },
];

export interface ComparisonRow {
  criterion: string;
  cognitara: string;
  cloudCbt: string;
  googleForms: string;
  moodle: string;
}

export const COMPARISON_ROWS: ComparisonRow[] = [
  {
    criterion: "Works 100% offline during exam day",
    cognitara: "Yes. Runs on one Windows PC over local school Wi-Fi or LAN with zero internet.",
    cloudCbt: "No. Every student requires continuous broadband internet.",
    googleForms: "No. Drops responses if internet disconnects.",
    moodle: "Only with custom Linux/LAMP/WAMP local server administration.",
  },
  {
    criterion: "Concurrent students from one standard PC",
    cognitara: "Up to 300 simultaneous devices via SQLite WAL + local static assets.",
    cloudCbt: "Limited by school ISP bandwidth and shared 4G router bottlenecks.",
    googleForms: "Limited by school internet uplink and Google rate limits.",
    moodle: "Requires dedicated server hardware and PHP/MySQL tuning.",
  },
  {
    criterion: "Mid-exam PC crash or NEPA power-cut recovery",
    cognitara: "Instant write-through answer saves, 90s grace pause, one-click Pause All, and cross-device Resume Exam.",
    cloudCbt: "Timer often continues draining; reconnect errors common.",
    googleForms: "No authoritative exam timer; browser reload often clears progress.",
    moodle: "Requires manual quiz attempt overrides by an IT admin.",
  },
  {
    criterion: "Pricing model for a 500-student school",
    cognitara: "Flat institutional licence (from ₦25,000/month or ₦220,000/year). Zero per-student fees.",
    cloudCbt: "Often charges per student per term or per exam sitting.",
    googleForms: "Free basic form tool, but lacks exam security and grading broadsheets.",
    moodle: "Open-source software, high ongoing hosting and IT maintenance cost.",
  },
  {
    criterion: "Math, Physics & Chemistry equations (offline)",
    cognitara: "Built-in offline KaTeX + mhchem Visual Formula Builder, diagrams, and scientific calculator.",
    cloudCbt: "Often depends on external CDNs or screenshot workarounds.",
    googleForms: "Requires uploading manual images for fractions and chemistry formulas.",
    moodle: "Requires installing and configuring MathJax/LaTeX plugins.",
  },
  {
    criterion: "Hybrid online authoring + offline exam hall",
    cognitara: "Yes. Teachers author from home on portal.cognitara.net and pull straight into local PC.",
    cloudCbt: "Online-only; cannot run offline when internet fails.",
    googleForms: "Online-only.",
    moodle: "Separate cloud and local installs do not sync natively.",
  },
  {
    criterion: "Setup time for a non-technical school",
    cognitara: "5 minutes. Single Windows installer with automatic LAN IP & Firewall setup.",
    cloudCbt: "Account setup fast, but requires stable school-wide internet infrastructure.",
    googleForms: "Fast for surveys, manual spreadsheet work for every exam.",
    moodle: "Days to weeks of server, database, and course configuration.",
  },
  {
    criterion: "Anti-cheat & exam integrity controls",
    cognitara: "Per-student question pools, shuffled A-D options, tab-switch warning limits, Single-Session Fence.",
    cloudCbt: "Varies by vendor; often requires extra proctoring add-on fees.",
    googleForms: "Minimal; easy to copy answers or open new tabs.",
    moodle: "Requires Safe Exam Browser setup on every individual student machine.",
  },
];

export const COMPARISON_FAQS: FaqCategory[] = [
  {
    category: "Choosing School Exam Software",
    items: [
      {
        q: "What makes CogniTara different from cloud-only CBT exam software?",
        a: "Cloud-only CBT platforms fail when 200+ students press Start simultaneously on a shared school internet connection. CogniTara runs locally on one Windows PC over your school Wi-Fi so exam traffic stays inside the building at LAN speed, while still giving teachers optional online exam authoring at portal.cognitara.net and encrypted cloud backups when internet is available.",
      },
      {
        q: "Is CogniTara cheaper than per-student exam software for growing schools?",
        a: "Yes. Per-student CBT platforms often charge ₦500 to ₦2,000 per student per term, costing a 500-student school ₦750,000 to ₦3,000,000 every year. CogniTara charges one flat institutional licence (₦75,000 per term or ₦220,000 per year) covering unlimited students, unlimited teachers, and unlimited exam sittings.",
      },
      {
        q: "Can schools switch from Google Forms or paper exams to CogniTara quickly?",
        a: "Yes. Teachers can download CogniTara's sample CSV template, paste existing papers into ChatGPT or Gemini using the built-in formatting prompt, and import an entire 60-question exam with answers and sections in seconds.",
      },
    ],
  },
];

export interface BlogPost {
  slug: string;
  title: string;
  excerpt: string;
  date: string;
  category: string;
  author: string;
  authorInitials: string;
  readTime: string;
  heroImage?: string;
  heroCaption?: string;
  sections: { heading?: string; paragraphs: string[] }[];
}

export const BLOG_POSTS: BlogPost[] = [
  {
    slug: "best-offline-cbt-exam-software-for-schools-2026",
    title: "Best Offline CBT Exam Software for Schools in 2026: What Actually Works on Exam Day",
    excerpt:
      "A practical buyer's guide comparing offline LAN exam servers, cloud CBT platforms, Google Forms, and Moodle across reliability, power-cut recovery, STEM formulas, and total annual school cost.",
    date: "Nov 28, 2026",
    category: "Comparisons",
    author: "Emmanuel",
    authorInitials: "EM",
    readTime: "6 min read",
    heroImage: "/tour/01-studio-server.webp",
    heroCaption: "CogniTara Studio running an offline school exam server over local Wi-Fi.",
    sections: [
      {
        paragraphs: [
          "When school principals and ICT coordinators search for computer-based test (CBT) exam software, most product pages look identical until 250 students sit down in a real examination hall at 9:00 AM. Under exam-day pressure, only five engineering criteria separate reliable school examination software from tools that cause hall-wide chaos.",
          "First: does it run 100% offline over local school Wi-Fi without depending on mobile data or an external ISP? Second: what happens when a student's desktop loses power or freezes twenty minutes into Mathematics? Third: can Science teachers create fractions, roots, chemical equations, and diagrams cleanly? Fourth: does the school pay a predictable flat fee or escalating per-student charges? Fifth: can teachers still prepare papers from home online without sacrificing offline exam-day reliability?",
        ],
      },
      {
        heading: "Why local-first LAN servers outperform cloud-only CBT websites",
        paragraphs: [
          "Cloud CBT websites work fine during a three-laptop sales demo, then buckle when hundreds of browsers simultaneously request images, equations, and timer ticks over one shared school router. Keeping the examination server inside the school building on one Windows 10 or 11 computer turns a fragile internet link into a fast gigabit local network with sub-50ms answer saves.",
          "With CogniTara Studio, one Windows PC serves up to 300 laptops, Chromebooks, tablets, and phones with zero software installed on student devices. Students open Chrome, Edge, or Safari, enter the local LAN address or scan the QR code, and write their paper with zero internet bandwidth required.",
        ],
      },
      {
        heading: "Mid-exam crash recovery and NEPA power-cut resilience",
        paragraphs: [
          "Hardware glitches and generator switchovers are normal realities in busy school labs. Any serious school exam platform must persist every answer click immediately on the server rather than buffering choices in browser memory.",
          "CogniTara writes every A/B/C/D answer directly into an ACID-safe SQLite WAL database on the host PC. If a student's workstation shuts down, they move to any spare computer on the same Wi-Fi, sign in, and click Resume Exam to continue on the exact question and remaining second. Administrators can also pause the entire exam hall in one click during a generator changeover.",
        ],
      },
      {
        heading: "Hybrid authoring without exam-day internet risk",
        paragraphs: [
          "Many schools want the convenience of letting teachers set questions from home on the weekend while still running Monday's examination 100% offline. CogniTara bridges both worlds: teachers author exams, KaTeX equations, reading passages, and diagrams on portal.cognitara.net using the exact same interface as the offline server, and the ICT coordinator pulls those updates into local exam.db with one click inside Studio Cloud Pull.",
        ],
      },
      {
        heading: "Flat school licensing vs per-student CBT pricing",
        paragraphs: [
          "For a 500-student secondary school running mid-term tests, terminal exams, mock WAEC/NECO sittings, and Common Entrance, per-student pricing quickly climbs past ₦1,000,000 per year. CogniTara uses flat institutional pricing starting at ₦25,000/month, ₦75,000/term, or ₦220,000/year covering unlimited students, unlimited teachers, and unlimited exam sittings.",
        ],
      },
    ],
  },
  {
    slug: "cognitara-vs-google-forms-for-school-exams",
    title: "CogniTara vs Google Forms for School Exams: Security, Offline Reliability & Automatic Grading",
    excerpt:
      "Google Forms is great for quick classroom surveys, but serious termly CBT examinations need offline LAN delivery, real timers, anti-cheat rules, and printable WAEC/NECO broadsheets.",
    date: "Nov 28, 2026",
    category: "Comparisons",
    author: "Emmanuel",
    authorInitials: "EM",
    readTime: "5 min read",
    sections: [
      {
        paragraphs: [
          "Many schools experiment with Google Forms as their first digital testing tool because it is free and familiar. Within one exam term, teachers quickly hit hard limitations that make form builders risky for graded secondary school examinations.",
        ],
      },
      {
        heading: "1. Internet dependency vs zero-internet school Wi-Fi",
        paragraphs: [
          "Google Forms requires every student computer to maintain live internet access to Google's servers for the entire sitting. If school data runs out or Wi-Fi uplink saturates, students lose unsaved submissions. CogniTara runs entirely inside your school's local Wi-Fi from one Windows PC, serving 300 devices with zero internet traffic.",
        ],
      },
      {
        heading: "2. Authoritative countdown timers and power-cut recovery",
        paragraphs: [
          "Google Forms has no native server-enforced examination countdown timer, no hall-wide pause button for generator switchovers, and no cross-device resume when a desktop shuts off. CogniTara tracks every second authoritatively on the host PC, auto-saves every option click in under 30 milliseconds, and lets students resume seamlessly on another desk if hardware fails.",
        ],
      },
      {
        heading: "3. Anti-cheat integrity and STEM authoring",
        paragraphs: [
          "In Google Forms, students easily open search tabs, see identical question pools, and teachers must screenshot mathematical fractions and chemical equations one by one. CogniTara draws unique per-student randomized question subsets, shuffles A-D options, logs tab-switch warnings with auto-submit thresholds, renders offline KaTeX + mhchem formulas natively, and provides a draggable scientific calculator right inside the exam room.",
        ],
      },
      {
        heading: "4. Instant WAEC/NECO broadsheets instead of spreadsheet cleanup",
        paragraphs: [
          "Instead of spending hours cleaning raw spreadsheet columns after every test, CogniTara calculates A1-F9 letter grades, class analytics, question difficulty breakdowns, CSV broadsheets, and printable student score slips the second a student submits.",
        ],
      },
    ],
  },
  {
    slug: "cognitara-vs-moodle-for-secondary-school-cbt",
    title: "CogniTara vs Moodle for Secondary School CBT Labs: 5-Minute Windows Setup vs Server Administration",
    excerpt:
      "Comparing full-stack LMS administration in Moodle against CogniTara Studio's single-installer offline Windows exam server for secondary schools and colleges.",
    date: "Nov 28, 2026",
    category: "Comparisons",
    author: "Emmanuel",
    authorInitials: "EM",
    readTime: "5 min read",
    sections: [
      {
        paragraphs: [
          "Moodle is a powerful university Learning Management System, which is also why many secondary schools struggle to maintain it purely for computer-based examinations. Running Moodle locally requires provisioning Linux or XAMPP, tuning PHP workers and MySQL/PostgreSQL, installing MathJax plugins, configuring Safe Exam Browser on every lab PC, and maintaining upgrades manually.",
        ],
      },
      {
        heading: "Single Windows installer vs full web server stack",
        paragraphs: [
          "CogniTara Studio ships as one signed Windows desktop application. You run the installer on a standard Windows 10 or 11 lab computer, enter your school name, and click Start Server. CogniTara automatically detects your real Wi-Fi/Ethernet LAN adapter, configures Windows Defender Firewall inbound rules, and displays a scannable QR code for student devices.",
        ],
      },
      {
        heading: "Built specifically for exam-hall invigilation",
        paragraphs: [
          "Unlike general-purpose LMS platforms where quiz controls are buried inside course menus, CogniTara gives administrators a dedicated Exam Control Center and Live Support & Pause screen: freeze the entire hall in one click, extend time by +5 or +10 minutes for a late candidate, inspect live student answers, or generate standalone Common Entrance admission PINs without polluting regular class lists.",
        ],
      },
      {
        heading: "4 MB silent delta updates and automated backups",
        paragraphs: [
          "Instead of risky manual PHP/database upgrades, CogniTara Studio updates itself via ~4 MB SHA-256 verified delta patches in seconds and takes automatic 30-minute SQLite backups plus encrypted cloud vault snapshots.",
        ],
      },
    ],
  },
  {
    slug: "how-schools-run-waec-neco-jamb-cbt-exams-offline",
    title: "How Schools Run WAEC, NECO & JAMB-Style CBT Practice Exams Offline on Local Wi-Fi",
    excerpt:
      "Step-by-step blueprint for preparing SS 1 to SS 3 students for national CBT examinations using one Windows server, CSV AI question import, reading passages, and instant grade analytics.",
    date: "Nov 28, 2026",
    category: "Exam Guides",
    author: "Emmanuel",
    authorInitials: "EM",
    readTime: "5 min read",
    sections: [
      {
        paragraphs: [
          "With WAEC, NECO, BECE, and JAMB accelerating computer-based testing across Nigeria and West Africa, schools that train students inside realistic CBT interfaces every term see dramatically lower exam-day anxiety and higher accuracy.",
        ],
      },
      {
        heading: "Mirroring real national CBT ergonomics",
        paragraphs: [
          "CogniTara's exam room trains students on the exact ergonomics of national CBT exams: a clean responsive question canvas, auto-scrolling numbered question navigator palette, previous/next keyboard navigation, full reading comprehension passage modals with diagrams, an on-screen basic or scientific calculator, and an authoritative live countdown timer.",
        ],
      },
      {
        heading: "Importing past questions in minutes with CSV + AI formatting",
        paragraphs: [
          "Teachers no longer need to type hundreds of past questions manually. Both the offline server and portal.cognitara.net include a CSV-first Import Exam flow with a downloadable template and a ready-made prompt for Gemini or ChatGPT. Teachers paste raw question text, receive a clean structured CSV, and upload 100 questions into randomized exam sections in seconds.",
        ],
      },
      {
        heading: "Pinpointing weak topics before final exams",
        paragraphs: [
          "As soon as a mock CBT sitting finishes, CogniTara's Teacher and School Analytics show exact class pass rates, per-question accuracy percentages, and individual student progression across terms so subject teachers can target revision where students actually lose marks.",
        ],
      },
    ],
  },
  {
    slug: "flat-school-cbt-pricing-vs-per-student-fees",
    title: "Flat School Licensing vs Per-Student CBT Pricing: True Annual Cost for 500-Student Schools",
    excerpt:
      "How per-student and per-sitting exam software charges quietly multiply school budgets, and why CogniTara uses one transparent flat institutional licence.",
    date: "Nov 28, 2026",
    category: "Comparisons",
    author: "Emmanuel",
    authorInitials: "EM",
    readTime: "4 min read",
    sections: [
      {
        paragraphs: [
          "Many CBT exam vendors advertise low headline rates like ₦500 per student per term. For a growing school with 500 students across three academic terms, plus weekly continuous assessment tests and Common Entrance candidates, that per-seat fee quietly reaches ₦750,000 to ₦1,500,000 every single year, penalizing schools for enrolling more students or practicing more often.",
        ],
      },
      {
        heading: "Predictable institutional budgeting",
        paragraphs: [
          "CogniTara is licensed per school server, never per student or per sitting. Whether your school runs exams for 120 students or 1,500 students across morning and afternoon shifts, one Monthly (₦25,000 / $19), Termly (₦75,000 / $59), Annual (₦220,000 / $179), or Lifetime (₦650,000 / $499) licence covers unlimited students, unlimited teachers, unlimited question banks, and unlimited mock and terminal exams.",
        ],
      },
      {
        heading: "Instant Paystack activation and signed PDF receipts",
        paragraphs: [
          "Bursars and principals can purchase or renew online at cognitara.net/license via Bank Transfer, Card, USSD, or OPay, immediately receiving a cryptographically signed Ed25519 licence key and an official downloadable PDF receipt for school accounting records.",
        ],
      },
    ],
  },
  {
    slug: "cross-device-exam-continuity-when-a-pc-dies",
    title: "What happens when a student's computer dies 20 minutes into a final exam?",
    excerpt:
      "Why browser-only CBT platforms fail real school labs, and how CogniTara's write-through SQLite WAL state lets any student walk to a spare PC and resume on the exact second.",
    date: "Nov 24, 2026",
    category: "Exam Reliability",
    author: "Emmanuel",
    authorInitials: "EM",
    readTime: "4 min read",
    heroImage: "/tour/08-live-exam-room.webp",
    heroCaption: "CogniTara's distraction-free Live Exam Room persists every answer directly to SQLite WAL on your host PC.",
    sections: [
      {
        paragraphs: [
          "Anyone who has invigilated a 200-student CBT exam in a real secondary school lab knows the moment. Twenty-two minutes into Mathematics, a desktop in Row 3 shuts off completely from a loose power cable, dead battery, or frozen browser tab.",
          "With typical cloud or client-cached CBT apps, that single hardware glitch turns into panic: lost answers, a ticking clock that keeps draining while the ICT teacher scrambles, or worse, a duplicate login lockout that blocks the student from signing in elsewhere.",
        ],
      },
      {
        heading: "Authoritative server state on every single click",
        paragraphs: [
          "In CogniTara, the browser is never the source of truth. Every time a student selects option A, B, C, or D, the client immediately persists that choice to the local host PC's SQLite WAL database over LAN in under 30 milliseconds.",
          "Meanwhile, the exam timer is computed authoritatively on the host server and synced via lightweight heartbeats. If a student's workstation suddenly disappears from the network, CogniTara detects the stale heartbeat and protects their remaining time rather than letting their clock run out silently.",
        ],
      },
      {
        heading: "Walk to another desk, sign in, keep writing",
        paragraphs: [
          "Recovery takes fifteen seconds. The invigilator directs the student to any spare laptop, desktop, or tablet on the same school Wi-Fi. When the student signs in, CogniTara's Single-Session Fence cleanly hands the active attempt over to the new browser and invalidates the dead session.",
          "The Student Dashboard immediately surfaces a Resume Exam card. One click brings back every previously selected option, section progress, and exact remaining seconds, turning a potential exam crisis into a calm non-event.",
        ],
      },
    ],
  },
  {
    slug: "why-offline-lan-beats-cloud-cbt-for-300-students",
    title: "Why one local Windows PC beats cloud CBT when 300 students click Start at 9:00 AM",
    excerpt:
      "School Wi-Fi bottlenecks aren't caused by hardware. They happen when 300 devices fight over a single mobile router to reach a remote internet server.",
    date: "Nov 18, 2026",
    category: "Engineering",
    author: "Emmanuel",
    authorInitials: "EM",
    readTime: "5 min read",
    sections: [
      {
        paragraphs: [
          "Many schools buy fast laptops and assume a cloud-hosted CBT website will work smoothly, right up until exam morning arrives. At 9:00 AM, 250 students press Start Examination within the same 10 seconds, all sharing one 4G router or modest school fiber line.",
          "Images stall, math formulas fail to load from external CDNs, answers time out, and students stare at spinning loaders while their countdown keeps burning.",
        ],
      },
      {
        heading: "Keep traffic inside the room",
        paragraphs: [
          "A standard local Wi-Fi router moves traffic inside your school building at hundreds of megabits per second, completely independent of your ISP, mobile data balance, or external CDN outages.",
          "CogniTara Studio turns one existing Windows 10 or 11 lab computer into a dedicated local examination server. Every asset (fonts, icons, KaTeX math renderer, scientific calculator, and question diagrams) is served directly from disk over local LAN.",
        ],
      },
      {
        heading: "Cloud only when you actually want it",
        paragraphs: [
          "Local-first does not mean isolated. Whenever the host PC has internet after exams finish, CogniTara Studio lets you upload encrypted SQLite backups to CogniTara Cloud, check for app updates, and renew licences via Paystack, without ever putting live exam day at the mercy of internet uptime.",
        ],
      },
    ],
  },
  {
    slug: "designing-a-calm-monochrome-examination-room",
    title: "Why we removed every distracting color from CogniTara's exam room and dashboards",
    excerpt:
      "Examinations are high-focus moments. Here is why pure obsidian ink on warm cream-white paper reduces cognitive fatigue for students, teachers, and administrators.",
    date: "Nov 26, 2026",
    category: "Releases",
    author: "Emmanuel",
    authorInitials: "EM",
    readTime: "3 min read",
    sections: [
      {
        paragraphs: [
          "Most school software looks loud: neon gradients, warning banners shouting in orange, bright green pills competing with blue action buttons. During a two-hour examination or a long evening of uploading 400 Physics questions, that visual noise quietly drains attention.",
          "With CogniTara v2.3.5, we rebuilt every surface (Desktop Studio, Admin Control Center, Teacher Studio, Student Dashboard, Live Exam Room, and Cloud HQ) around a restrained pure black and warm cream-white editorial palette.",
        ],
      },
      {
        heading: "Clarity through hierarchy, not rainbow badges",
        paragraphs: [
          "On a cream-white canvas (#F8F8F8), high-contrast obsidian ink (#171614) gives question text and mathematical notation the calm legibility of printed paper. Primary actions stand out effortlessly without neon glare, and Dark Mode remains one click away for dimly lit labs.",
        ],
      },
    ],
  },
  {
    slug: "migrating-legacy-school-exam-databases-safely",
    title: "How to upgrade older school exam databases without losing a single student transcript",
    excerpt:
      "Inside CogniTara's vault-safe migration pipeline: automatic pre-import backups, dry-run inspection, and zero-loss schema reconciliation.",
    date: "Nov 25, 2026",
    category: "Migration",
    author: "Emmanuel",
    authorInitials: "EM",
    readTime: "3 min read",
    sections: [
      {
        paragraphs: [
          "Schools accumulate years of valuable academic history: student admission numbers, carefully proofread WAEC-style question banks, and term-by-term score transcripts. Upgrading examination software should never force an ICT coordinator to start from a blank slate.",
        ],
      },
      {
        heading: "Preview first, snapshot automatically",
        paragraphs: [
          "When you select an older exam.db file inside CogniTara Studio Settings or Admin School Settings, CogniTara inspects the schema in read-only mode first and reports the exact counts of students, teachers, exams, questions, and scores found inside.",
          "Before writing a single byte, CogniTara archives your current database into a timestamped backup folder, reconciles missing modern columns automatically, and verifies SQLite integrity so your historical records stay intact.",
        ],
      },
    ],
  },
];

export interface AboutPageContent {
  badge: string;
  title: string;
  lead: string;
  paragraphs: string[];
  signatureName: string;
  signatureRole: string;
  contactNote: string;
}

export const ABOUT_PAGE_DEFAULT: AboutPageContent = {
  badge: "Story",
  title: "The idea behind CogniTara",
  lead: "Why we're building an examination tool that never makes you worry about exam day.",
  paragraphs: [
    "Every term, schools try to run computer-based exams on cloud websites designed for fiber-connected offices. Everything looks fine during a two-laptop test, until exam morning arrives and 200 students press Start at 9:00 AM over one shared router.",
    "Pages stall, math equations fail to load, and when a lab computer shuts off in row three, a student watches their progress disappear while their countdown keeps burning.",
    "That's why we started building CogniTara.",
    "CogniTara is a local-first examination server built for real school labs. You install CogniTara Studio on one Windows PC, connect it to your school Wi-Fi, and immediately serve up to 300 student laptops, Chromebooks, tablets, and phones with zero internet required.",
    "Every click writes straight to SQLite WAL on your own machine. If a computer dies mid-exam, the student walks to a spare desk, signs in, and continues on the exact question and remaining second. If NEPA cuts power during a generator switchover, an administrator pauses the entire hall in one click.",
    "Our vision with CogniTara is simple: give every school calm, institutional examination infrastructure, owned locally on your hardware, without per-student fees, ready whenever exam week arrives.",
  ],
  signatureName: "Emmanuel",
  signatureRole: "Founder & Lead Engineer",
  contactNote: "Want to chat? Email support@cognitara.net or explore our guides.",
};

export interface SupportPageContent {
  badge: string;
  title: string;
  lead: string;
  email: string;
  responseWindow: string;
  bugChecklist: string[];
}

export const SUPPORT_CHANNELS = {
  badge: "Get support",
  title: "Get in touch",
  lead: "CogniTara is built and supported directly by the team behind it. Every message gets a real reply.",
  email: "support@cognitara.net",
  whatsappLabel: "Direct Onboarding & Exam-Day Support",
  responseWindow: "We typically reply within 2 to 6 hours on school days (priority during exam weeks).",
  bugChecklist: [
    "CogniTara Studio version (Settings → About / Updates)",
    "Windows version (Windows 10 or Windows 11, 64-bit)",
    "Approximate number of student devices connected on your LAN",
    "What happened vs. what you expected (and any message on screen)",
  ],
};

