# macOS private build status

Source branch: `codex/macos-parity`, commit `a31f7da`. These are test artifacts from the [GitHub Actions package run](https://github.com/vr4all-standalone/vr4all-standalone/actions/runs/46229461063), not a public VR4ALL release.

| Mac | Actions artifact | ZIP artifact size | ZIP artifact SHA-256 |
| --- | --- | ---: | --- |
| Apple Silicon (arm64) | `vr4all-macos-arm64-unsigned` | 220,671,252 bytes | `56bd413013225b9efa517da7a03579e5467ab8336f886771bfc83ca7c40bee5a` |
| Intel (x64) | `vr4all-macos-x64-unsigned` | 224,995,174 bytes | `d9797c247a69759cde76d5e1bffc3357c14a32e6f65269491ff068f39da3ba40` |

The SHA-256 values above are GitHub's **artifact ZIP** digests, not the contained DMG digests. Both Mac jobs verified the DMG format and checksums, mounted the image, checked the Electron and bundled 7-Zip architecture, launched a copied packaged app, and observed its `window-loaded` trace. The [four-platform test run](https://github.com/vr4all-standalone/vr4all-standalone/actions/runs/46229396045) passed on Windows, Linux, Intel Mac, and Apple Silicon Mac. No physical Mac or Quest install has been tested.

The DMGs are unsigned and unnotarized; they are for the owner's private test. The Mac app does not yet have a self-update path. ADB is discovered from Android Studio's SDK, Homebrew, or an explicitly configured path; it is not bundled in the DMG. The Android SDK license restricts redistribution, so adding it to the package requires separate licensing review or an in-app installation flow that presents Google's terms. The bundled Mac 7-Zip binary is from the official 7-Zip 26.06 release and pinned by architecture-specific SHA-256 in the package workflow.

The [port matrix](macos-port-matrix.md) has 189 cards. Generic direct APK and data paths are eligible but need device tests. Twenty creator-specific build routes are still gated on Mac. Mario 64 MR, Animal Crossing, Descent 1 & 2, Gothic II, and Road Rash have experimental Mac routes with mocked build or transfer tests; they also need real Mac and Quest runs. The Windows and Linux release behavior is unchanged. Gothic II and Road Rash were enabled after the linked package run, so their inclusion needs a newer DMG test.
