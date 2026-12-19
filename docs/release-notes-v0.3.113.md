# VR4ALL v0.3.113 beta

## VR4ALL on Quest

**[VR4ALL Quest v0.1.1 beta](https://github.com/vr4all-standalone/vr4all-quest/releases/tag/v0.1.1)** is our first standalone headset release. It checks for its own updates when opened. Quest may ask you to approve an update or reopen the app. We’re looking for Quest 3 testers, especially for first installs and bulk updates.

- Install the new VR4ALL Quest companion from the connected headset panel. Choose **Don’t ask again** to hide the automatic offer for that headset. The manual install button stays available.
- Open VR4ALL from Unknown Sources to scan installed ports. Review available updates and apply one or queue them all. Quest may ask you to confirm installations.
- Browse **Ready to install** for games and tools requiring no extra files upfront, or **Needs PC** for games requiring desktop setup. First-run downloads, account sign-in and optional content vary by game.
- Removed the unreleased Deus Ex preview and fixed detection of the current Quake III package name.

## Headset storage and download fixes

- **Headset storage** now recognizes the Quest 3 storage layout and uses a second reading if needed.
- **Install estimates** show the selected files and free space under the install button. For straightforward new installs, VR4ALL estimates the space left afterward. Updates, conversions and builds can use more or less than the download size.

- **Call of Duty 4: Modern Warfare VR** and **Paper Mario 64 Online VR** now download when MediaFire redirects straight to the creator’s ZIP. VR4ALL still checks the file ID, filename, size, SHA-256 and APK package.
- **CoD 4** now names the data it found in your Steam folder. VR4ALL checks for a non-empty `main/iw_00.iwd` and a populated `zone` folder before marking it available to install.
- MediaFire connection errors now show the service and failure reason.

If you saw **fetch failed**, update VR4ALL and retry the install with your existing game files. For CoD 4, select the **Call of Duty 4** folder containing both **main** and **zone**.

Both creator downloads were verified. Physical Quest installation and gameplay remain untested for this fix.
