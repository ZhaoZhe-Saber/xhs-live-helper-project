# Security and privacy

- Never report passwords, OTP codes, personal access tokens, browser cookies, live-room URLs, or raw account identifiers in issues.
- This project deliberately does not read credentials or upload audio. The local assistant is fail-closed and remains dry-run-only until explicit acceptance gates are changed by a separately reviewed release.
- Do not use test/staging packages to submit real product operations or lottery entries.
- For a suspected vulnerability, do not publish exploit details or live account data in a public issue; contact the repository owner through GitHub's private reporting options if enabled.