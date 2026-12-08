# Public-source validation snapshot

This is a source-only V1.0 acceptance-candidate snapshot, not a production acceptance claim.

- Core/audio unit tests: 40 passed on Windows.
- Simulated Chrome integration: 24 passed, including tab switching, reopening the popup, restoring unsaved form fields and previewing an unsaved alias without applying it.
- Installed Sherpa runtime: local synthetic audio passed full tab capture, ASR, switching back to the control tab, dry-run recognition and stopping. Browser audio was routed to a simulated output; this does not replace an actual live headphone test. The source preparation script's generated runtime still needs independent decoding validation.
- Sherpa WASM in Chrome MV3 worker: official sample transcript matched; CTC INT8 and 128 MiB initial WASM memory passed. Nine generated command samples matched 6/9; three valid commands were rejected after ASR substitution errors. False triggers were 0/9, too small a sample for a safety guarantee.
- One active Chrome minute-boundary dry-run was observed at +789 ms with duplicate rules; not a 30-minute/background/sleep guarantee.
- User-verified live tab capture, background sampling, automatic stop and cleanup passed on one Windows Chrome session. User confirmed headphone playback sounded normal. This is not macOS acceptance.
- Product click causal behavior: one normal, user-supervised action showed explain caused a card; the extension now must wait for both `结束讲解` and `弹卡中` and must not second-click. Real automation remains locked.
- Qianfan screenshots confirmed the final lottery label `确定发起` and persisted configuration on reopening. Real submission and all lottery-blocking/result states remain untested; real lottery write remains locked.

Not passed: human ASR accuracy, actual lottery submission, long background timing, minimized/sleep behavior, macOS, broad live-session identity semantics. Never describe this snapshot as fully production-accepted.
