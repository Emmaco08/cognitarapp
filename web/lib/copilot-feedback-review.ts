/** For authenticated Developer HQ clients. The route enforces HQ access on every page. */
export async function* listCopilotFeedbackForReview(
  filters: {
    feedback?: "up" | "down";
    status?: "new" | "reviewed" | "fixed" | "dismissed";
    reason?: string;
    surface?: "mobile" | "all";
    q?: string;
  } = {},
  signal?: AbortSignal,
) {
  const params = new URLSearchParams({ surface: "mobile", ...filters });
  const seen = new Set<string>();
  let offset = 0;
  while (true) {
    params.set("offset", String(offset));
    const response = await fetch("/api/v1/hq/copilot-feedback?" + params, {
      credentials: "same-origin", cache: "no-store", signal,
    });
    if (!response.ok) throw new Error("Cannot read HQ feedback (" + response.status + ")");
    const page = await response.json();
    if (!page.ok || !Array.isArray(page.reports)) throw new Error("Invalid HQ feedback page");
    for (const report of page.reports) {
      if (seen.has(report.id)) continue;
      seen.add(report.id);
      yield report as {
        id: string; feedback: "up" | "down"; prompt_text: string; reply_markdown: string;
        reasons_json: string[]; comment: string; tool_trace_json: {tool: string; ok: boolean}[];
        message_revision: number; status: string; created_at: string;
      };
    }
    if (page.next_offset == null) return;
    if (!Number.isSafeInteger(page.next_offset) || page.next_offset <= offset) {
      throw new Error("Invalid HQ feedback offset");
    }
    offset = page.next_offset;
  }
}
