# Shared school client

The source here starts from the mobile 1.8.2 release (a3170cd87029a2f494a74fa10e4f1f09e4119a87, mobile/). Browser routes retain the role in the URL so refreshing a shared tab name restores the correct role. Browser sessions use the portal HttpOnly cookie. The original invitation and individual exam links stay available.

Run npm ci and bash export.sh here with Node 22 or newer. Check in the generated web/public/campus directory, including hashed fonts and assets under assets/node_modules. Both Next and the frozen Studio engine consume this same build. The Studio packager must put it under static/campus so incremental updates contain it. Never configure EXPO_PUBLIC_API_BASE_URL for this build.

Studio serves a staff-only HTML shell at /campus/assistant with a session CSRF token. Its requests stay on the local origin, using /api/copilot and the school database. The original editor is accessible through Classic tools. Local file handles live in memory for up to 15 minutes and are revalidated when sent. The cloud portal uses the online operations, protected handover and durable uploads API. These are separate backends, not a shared conversation database.

Before releasing, run the campus type check, scripts/test-copilot*.ts in web, and the Python tests. Verify that /campus/school, role-specific home screens and both Copilot hosts load on a fresh browser profile. Test against a disposable school. Never use a live exam for QA.
