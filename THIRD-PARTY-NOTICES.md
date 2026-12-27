# Third-party notices

This repository contains source/adaptation code only; it does not commit Sherpa runtime binaries or model weights. `npm run prepare:sherpa` downloads and validates the pinned package and licenses by SHA-256, then generates local files under git-ignored `extension/vendor/`.

## sherpa-onnx v2.0.3 — Apache-2.0
Upstream: https://github.com/k2-fsa/sherpa-onnx
Official package archive: https://registry.npmjs.org/sherpa-onnx/-/sherpa-onnx-2.0.3.tgz
Pinned archive SHA-256: `9937fb87a9c18f62bc9f1d2916ce652bdc90dfe25bbe9425e1147e88de0b5eb3`.
The script embeds PATH helpers adapted from the v1.13.7 browser runtime and verifies the Apache license retrieved from the v1.13.7 tag. The generated runtime is adapted for browser MEMFS and initial WASM memory is reduced from 512 MiB to 128 MiB. Memory growth remains enabled. These generated files are modified third-party artifacts and are not committed here. Review local generated notices before redistributing binaries.

## bzip2.js — MIT
Copyright 2011 antimatter15, based on micro-bunzip by Rob Landley. The preparation script downloads the upstream source and checks its SHA-256 before writing it to ignored `extension/vendor/`.

## pinyin-match 1.2.5 — MIT
Upstream: https://github.com/xmflswood/pinyin-match
`extension/pinyin-data.js` is a compact syllable table extracted from the published package. The matching code in `extension/pinyin.js` is local and does not copy the upstream matcher. MIT license: Copyright (c) 2020 All contributors to pinyin-match.

## On-demand acoustic model
Model: `sherpa-onnx-streaming-zipformer-small-ctc-zh-int8-2025-04-01`.
Official archive: https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-small-ctc-zh-int8-2025-04-01.tar.bz2
Archive SHA-256: `b3b309f7ce4a737195fcc6963ea19b0653a7d3401580af5ae0d3e284cbb71f0b`.
The extension downloads the archive only after the user requests model preparation, verifies the archive and extracted model/token digests, and stores them locally. Model/training-data licensing is separate from the software license and must be confirmed before distributing weights. This repository contains no weights.

No Electron/Chromium, credentials, live-room identifiers, private screenshots, user logs, model audio samples or WASM binaries are included.

## ccl_chromium_reader / ccl_leveldb + ccl_simplesnappy — MIT
Upstream: https://github.com/cclgroupltd/ccl_chromium_reader (commit ba41fda2cb9332bf4d94fd96294b3e4b34f2d9ec)
Vendored for the optional read-only live-state helper (`scripts/live_data.py` → `scripts/vendor/`). `scripts/vendor/CCL-CHROMIUM-READER-LICENSE.txt` contains the MIT license. Only reads a copied snapshot of Chrome's Local Extension Settings LevelDB; never writes the live profile.
