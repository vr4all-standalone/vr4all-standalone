# Building and testing VR4ALL Quest

The Quest app lives alongside the desktop catalog so both use the same port definitions. The separate GitHub release target is `vr4all-standalone/vr4all-quest`. Only the signed APK, checksums and public documentation belong in that download repository.

## Local build

Use Node 22 or later, JDK 17 and the Android SDK. Set `JAVA_HOME` and `ANDROID_HOME`. The build defaults to build tools 36.0.0 and platform android-36.1. Set `BUILD_TOOLS` or `ANDROID_PLATFORM` to override them.

Run from the desktop repository root.

```
node --test tests/quest-catalog.test.js
node quest/build.js --desktop
```

The build runs host policy tests, assembles the APK without Gradle, signs it, verifies the signature and writes `dist/quest/VR4ALL-Quest.apk` and `SHA256SUMS.txt`. The first local build created a dedicated identity in the ignored `.questdesk/quest-signing/` folder. Back up this folder privately. Never publish it. A new signing identity cannot update the old package. Only use `--create-key` for a brand-new identity.

`--desktop` writes the pinned version and SHA-256 to `src/quest-app.json` and places an ignored copy of the signed APK in `src/quest-app.apk` for local testing. Package public desktop builds from a clean checkout without the development APK, after publishing and verifying the exact binary at the pinned GitHub URL. Users then download the APK only on explicit install. This release asset URL is versioned and must remain immutable. Increment Android versionCode and versionName for the next version. MainActivity reads the installed version.

## Catalog checks

`catalog-lock.json` contains the approved APK package IDs and public release metadata. Check each identity against the creator’s actual Android manifest before adding it. Store the outer SHA-256 for every route and the inner digest and length for ZIP entries. No device receipts or local game files belong in this file. The runtime checks the actual live release. Unknown routes fall back to Needs PC. A changed release needs an official checksum and must still match the expected package, version policy and signer.

`quest/test/ReleaseSmoke.java` is an opt-in live test. Compile it alongside Policy and Releases with a desktop org.json jar and run `app.vr4all.quest.ReleaseSmoke` with the generated assets/catalog.json as the first argument. Optional remaining arguments are route IDs. This reads public metadata and verifies one small Star Wars Arcade download in a temporary file. It never installs a game.

Run `quest/test/SelfUpdateSmoke.java` on the same classpath. Its offline checks exercise tag selection and reject a missing digest. After publication, add `--live` to fetch and verify the actual Quest release with the app’s own updater. The version in the release tag must be exactly `vMAJOR.MINOR.PATCH`. Mark betas with GitHub’s prerelease flag.

## Headset acceptance checks

1. Plug in a Quest without VR4ALL. Decline, reconnect, and check the offer returns. Check **Don’t ask again** and reconnect. Verify the manual button remains available.
2. Install from the manual button. Confirm the button disappears and VR4ALL launches from Unknown Sources.
3. Confirm both install tabs, try a small self-contained game, and check Android’s install permission flow.
4. Use an older installed port with a matching signer. Check Update all waits for scan completion, updates one package at a time, and leaves existing data intact. Verify cancellation, low space and offline behavior.
5. Inspect aggregate GitHub downloads with `gh api repos/vr4all-standalone/vr4all-quest/releases --paginate --jq '.[] | .tag_name as $tag | .assets[] | select(.name=="VR4ALL-Quest.apk") | [$tag,.download_count] | @tsv'`. These include retries and manual downloads.
