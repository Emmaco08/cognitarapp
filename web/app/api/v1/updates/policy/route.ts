import { NextResponse } from "next/server";
import { getPlatformSettings, type DesktopReleaseNoteItem } from "@/lib/platform";
import { CHANGELOG_RELEASES } from "@/lib/site-content";
import { LATEST_WINDOWS_RELEASE, resolveLatestWindowsInstaller } from "@/lib/releases";

export const dynamic = "force-dynamic";

function buildFallbackNotes(targetVersion: string): { title: string; notes: DesktopReleaseNoteItem[] } {
  const cleanTarget = targetVersion.replace(/^v/i, "");
  const matched =
    CHANGELOG_RELEASES.find((r) => r.version.replace(/^v/i, "") === cleanTarget);
  if (!matched) {
    return {
      title: `CogniTara Studio ${cleanTarget}`,
      notes: [
        { type: "improved", text: "Stability, speed, and security improvements across CogniTara Studio." },
      ],
    };
  }
  const notes: DesktopReleaseNoteItem[] = [];
  for (const text of matched.newItems || []) notes.push({ type: "new", text });
  for (const text of matched.improvedItems || []) notes.push({ type: "improved", text });
  for (const text of matched.fixedItems || []) notes.push({ type: "fixed", text });
  return { title: matched.title, notes };
}

/**
 * Public Desktop Update & Onboarding Policy endpoint.
 * Used by CogniTara Studio Desktop on launch, periodic checks, and onboarding to know:
 * - Latest version + release changelog highlights (new features, improvements, bug fixes)
 * - Whether HQ Admin has activated Force Update or raised min_desktop_version
 * - Whether HQ Admin currently permits Free Trial activation and for how many days
 */
function pickNewerSemver(a: string, b: string): string {
  const pa = a.replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return a.replace(/^v/i, "");
    if (db > da) return b.replace(/^v/i, "");
  }
  return a.replace(/^v/i, "");
}

export async function GET() {
  try {
    const [s, ghRelease] = await Promise.all([
      getPlatformSettings(),
      resolveLatestWindowsInstaller().catch(() => ({ url: "", version: LATEST_WINDOWS_RELEASE.version })),
    ]);
    const latestFromConfig = pickNewerSemver(
      (s.latest_desktop_version || LATEST_WINDOWS_RELEASE.version).replace(/^v/i, ""),
      (LATEST_WINDOWS_RELEASE.version || "2.22.0").replace(/^v/i, "")
    );
    const latestVersion = pickNewerSemver(
      latestFromConfig,
      (ghRelease?.version || LATEST_WINDOWS_RELEASE.version).replace(/^v/i, "")
    );
    const fallback = buildFallbackNotes(latestVersion);
    const releaseNotes = s.latest_desktop_version?.replace(/^v/i, "") === latestVersion && s.desktop_release_notes.length > 0 ? s.desktop_release_notes : fallback.notes;

    const directInstallerUrl =
      (ghRelease?.url && ghRelease.version.replace(/^v/i, "") === latestVersion && /\.exe(\?|$)/i.test(ghRelease.url) ? ghRelease.url : "") ||
      `https://github.com/Emmaco08/cognitarapp/releases/download/v${latestVersion}/CogniTara-Studio-Setup-${latestVersion}-x64.exe`;

    return NextResponse.json({
      ok: true,
      latest_version: latestVersion,
      min_desktop_version: (s.min_desktop_version || "2.0.0").replace(/^v/i, ""),
      force_update: Boolean(s.force_desktop_update),
      force_message:
        s.desktop_update_message ||
        "A required CogniTara Studio update is available. Update now to continue running exams.",
      release_title: fallback.title,
      release_notes: releaseNotes,
      allow_trial_activation: Boolean(s.allow_trial_activation),
      free_trial_days: Math.max(1, Number(s.free_trial_days || 7)),
      download_url: directInstallerUrl,
      release_url: `https://github.com/Emmaco08/cognitarapp/releases/tag/v${latestVersion}`,
      checked_at: new Date().toISOString(),
    });
  } catch (err) {
    console.error("Updates policy GET error:", err);
    const fallback = buildFallbackNotes(LATEST_WINDOWS_RELEASE.version);
    const fallbackVer = LATEST_WINDOWS_RELEASE.version.replace(/^v/i, "");
    return NextResponse.json({
      ok: true,
      latest_version: LATEST_WINDOWS_RELEASE.version,
      min_desktop_version: "2.0.0",
      force_update: false,
      force_message: "",
      release_title: fallback.title,
      release_notes: fallback.notes,
      allow_trial_activation: true,
      free_trial_days: 7,
      download_url: `https://github.com/Emmaco08/cognitarapp/releases/download/v${fallbackVer}/CogniTara-Studio-Setup-${fallbackVer}-x64.exe`,
      release_url: LATEST_WINDOWS_RELEASE.releaseUrl,
      checked_at: new Date().toISOString(),
    });
  }
}
