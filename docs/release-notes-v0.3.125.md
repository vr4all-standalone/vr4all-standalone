## Three new Quest ports

- **[Need for Speed: Porsche Unleashed VR](https://github.com/zobnin/nfs5-vr/releases)** by zobnin. Select your installed PC game folder or a single-track PC ISO or BIN. VR4ALL checks the folder against the launcher's required files. For disc images, choose **Import** in NFS5 VR on first launch. Back up your saves if switching from a development build signed with another key.
- **[Stunt Race FX VR](https://pixelacos-vr.itch.io/stunt-race-fx-vr)** by Pixelacos VR. Add your own USA Rev 1 SNES dump. VR4ALL verifies the ROM with or without a 512-byte copier header, downloads the verified Quest APK and transfers the ROM.
- **[No Man's Sky VR](https://github.com/OBEYPALANTIR/nms-standalone-vr)** by OBEYPALANTIR. This is an **experimental Quest 3 build**. Use a Windows Steam or GOG installation and allow around 30 GB on the headset. The creator reports testing Steam build 183877. Other versions may behave differently.

### Before building No Man's Sky

Use the WinlatorXR button on the game card for dawn-42. VR4ALL leaves other versions in place. Prepare Container 1 once in the headset using the settings shown on the card. The build needs Python 3, Git, Bash, a JDK and MinGW-w64 (also 32-bit for Steam). On Windows, use WSL 2 with those tools installed in Linux.

VR4ALL builds and signs the launcher locally and copies the game. It backs up WinlatorXR's shared configuration before changing eye size, tracking and pose priority. Keep your PC build folder for future updates. Steam copies need your login name and SteamID64 in the local build. Only enter your password in Steam itself on the headset.

### VR4ALL Quest

[Quest v0.1.14](https://github.com/vr4all-standalone/vr4all-quest/releases/tag/v0.1.14) supports NFS5 APK updates after the desktop install. Stunt Race FX and No Man's Sky appear under **Needs PC**.

The official downloads and package identities were checked. The new install routes have automated tests. Full game builds and play on a physical headset remain unverified. No commercial game data is included.
