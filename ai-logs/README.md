# AI session logs

These are the transcripts of the Claude Code sessions in which Homely was built, one JSON Lines file per session
(`.jsonl`, one JSON object per line). They record the prompts, Claude's replies, the tools it ran and their output,
and screenshots taken while testing the app.

## Cleaned before publication

The logs were cleaned before they were made public. Each removed value was replaced with a short placeholder in
square brackets that names what was there, for example `[REDACTED: Unsplash access key]` or `[home folder]`.
Every line is still valid JSON.

Removed:

- API keys (Gemini, Unsplash)
- Passwords, including the local test account's password
- Access tokens, including course hook and lesson tokens
- The computer's home folder path and username in file paths
- Personal email addresses
- The names of the two people who tested the app, replaced with `[TESTER 1]` and `[TESTER 2]` (their feedback is kept)
- A contact line from a pasted planning document

Placeholder example addresses (such as `@example.com` and `@homely.test`) were left in, because they are not real.
No phone numbers or street addresses were found in the text.

Images embedded in the logs (screenshots of the app and design references) were not edited.
