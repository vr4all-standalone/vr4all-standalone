# VR4ALL for Quest

Install games and update standalone Quest ports from a headset window. This early build targets Quest 3. Please report the headset model, port, release tag and exact message if an install fails.

## Getting started

Use **Install VR4ALL on headset** in the VR4ALL desktop app or sideload the signed `VR4ALL-Quest.apk`. Open **VR4ALL** in **Unknown Sources**. Keep the app open during downloads and approve installation prompts from Quest.

**VR4ALL Quest updates itself when opened.** It checks this repository, downloads a newer release and verifies the checksum, version and signing key before installation. Approve any Quest prompt. If Quest closes VR4ALL during the update, reopen it from Unknown Sources. Games update separately when you choose **Update all**.

- **Install games → Ready to install** lists 26 games and seven emulator or runtime tools. No extra files are required to install them. Some entries are launchers or demos. Games may ask you to sign in or download content on first launch. Emulators require your own games.
- **Install games → Needs PC** lists 177 other cards. Use the desktop installer to provide game files, build a port or finish setup.
- **Update all** becomes available after the startup scan. You can also update a single game. VR4ALL processes one APK at a time, including installed companion apps. A shared package is checked once. You may be asked to allow installs from VR4ALL in the headset settings.

The first catalog has 176 cards with a Quest update route and 34 that need a PC for updates. The installer checks installed apps against the creators’ public releases. It checks download hashes and package identity and leaves game data alone. If an update requires new game files, a rebuilt APK or a different signing key, use VR4ALL on desktop.

## Privacy

VR4ALL checks for catalog package names locally. It requests release information and downloads from the hosting services for the relevant ports. Those services can see normal download requests. VR4ALL sends no device serial, app inventory or installation-success events to the project. GitHub reports aggregate release asset downloads.

[VR4ALL desktop](https://github.com/vr4all-standalone/vr4all-standalone) · [Community Discord](https://discord.gg/TMs5HD7ZYT)
