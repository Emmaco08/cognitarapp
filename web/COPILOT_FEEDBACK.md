# Reviewing Copilot ratings

Start in the Developer HQ Copilot feedback inbox. Only HQ admins may read these reports. Treat the text as sensitive school data even after filtering. Never paste real records into public issues, fixtures or logs.

For an authenticated HQ web client, import `listCopilotFeedbackForReview` from `@/lib/copilot-feedback-review`. The async iterator defaults to mobile and both votes. Pass `{feedback:"down",status:"new"}` to investigate open dislikes, or `{surface:"all"}` for all platforms. Narrow by `reason` or `q` as needed.

The underlying GET endpoint is `/api/v1/hq/copilot-feedback?surface=mobile&feedback=down&status=new&offset=0`. Use the returned `next_offset` until null. Pages contain up to 250 reports, newest first. The summary describes the entire inbox. Avoid changing statuses during pagination.

1. Compare the rated prompt, reply, revision, reasons, optional comment and compact tool outcomes. Review positive examples of the same task as well.
2. Reproduce the issue with invented data and add a regression case in `scripts/test-copilot-turn.ts` or the matching Copilot evaluation suite. Run `npx tsx scripts/test-copilot-turn.ts` and the other Copilot scripts from web.
3. Record the verified fix and update the status in HQ. Ratings support human review. They do not automatically retrain a model.

The portal feedback POST resolves the message for the authenticated actor. `lib/copilot-feedback-hq.ts` mirrors ratings to `copilot_feedback_reports` keyed by `online:<message-id>:r<revision>`. Changing the vote updates that revision and clearing it removes the report. Mobile uses page_type mobile. Private unsaved chats have no rating entry. Sanitized mobile excerpts are limited to 1,500 prompt characters and 32,000 reply characters. The trace contains at most 12 tool names and outcomes, excluding arguments. A sync failure returns 503 so the client can retry.
