# VR4ALL for Quest

Install games and update standalone Quest ports from a headset window. This early build targets Quest 3. Please report the headset model, port, release tag and exact message if an install fails.

**[Midnight Club 3: DUB Edition Remix VR](https://github.com/HavelisCZ/midnight-club-3-remix-vr)** now supports the v1.2.6 Quest launcher update for compatible installations. For a first install or an upgrade from v1.1.0 or earlier, use your original Xbox Remix ISO in VR4ALL on Windows. Keep the game installed to preserve your saves.

**Left 4 Dead 2 VR** appears under **Needs PC**. Build and install it with VR4ALL on Windows using your own Steam game folder. For **Medal of Honor: Allied Assault**, use desktop VR4ALL to install the matching OpenMoHAA configuration with your game files. Headset-only updates change the APK alone.

**Grand Theft Auto IV** requires an initial desktop install with your original Xbox 360 USA disc image and Title Update 8. You can update the APK on the headset afterwards. Based on GTA IV VR for Quest by Yevhen Dubrovskyi - https://github.com/dubrovskiy-yevhen-stakelogic/gta4-quest

## Getting started

Use **Install VR4ALL on headset** in the VR4ALL desktop app or sideload the signed `VR4ALL-Quest.apk`. Open **VR4ALL** in **Unknown Sources**. Keep the app open during downloads and approve installation prompts from Quest.

**VR4ALL Quest updates itself when opened.** It checks this repository, downloads a newer release and verifies the checksum, version and signing key before installation. Approve any Quest prompt. If Quest closes VR4ALL during the update, reopen it from Unknown Sources. Games update separately when you choose **Update all**.

- **Install games → Ready to install** lists 27 games and seven emulator or runtime tools. No extra files are required to install them. Some entries are launchers or demos. Games may ask you to sign in or download content on first launch. Emulators require your own games.
- **Install games → Install from phone · Experimental** connects to an Android phone over USB. Compatibility varies by phone and game edition.
- **Install games → Needs PC** lists the desktop setup routes. A few of these also have a phone option.
- **Update all** becomes available after the startup scan. You can also update a single game. VR4ALL processes one APK at a time, including installed companion apps. A shared package is checked once. You may be asked to allow installs from VR4ALL in the headset settings.

Install [Star Wars Episode I: Racer](https://github.com/benneh/RacerQuest) from VR4ALL desktop with your GOG game files first. VR4ALL Quest can then update the RacerQuest APK directly on your headset.

**Star Wars Episode I: Racer (N64)** supports headset APK updates after you install it on desktop with your USA cartridge. The GOG version stays separate. **Vampire Survivors VR, R.E.P.O., PEAK and Lethal Company** require computer builds and appear under **Needs PC**.

The catalog has 186 cards with a Quest update route, 46 that need a PC for updates and one purchase link. **Luigi's Mansion (LMQuest)** supports Quest updates after the initial desktop install with your USA disc. **Virtua Racing** requires the desktop app and a USA 32X ROM. **Outlast VR** opens the creator's Patreon page under **Needs PC**. Purchase required. Need for Speed: Porsche Unleashed supports headset APK updates after the first desktop install. Stunt Race FX VR requires your USA Rev 1 SNES ROM on desktop. No Man's Sky VR requires a PC build and WinlatorXR on Quest 3. Both are listed under **Needs PC**. Fighting Mania VR and its optional sequel Punch Mania 2 share one app. Install your MAME files from desktop, then update the APK directly from your headset. Fallout 3 (F3Quest) needs the desktop app for the first data transfer and supports APK updates on Quest afterwards. Dead Space (2008) uses desktop installation and updates so the shaders and settings match the APK. The Amazing Spider-Man 2 installs directly on Quest. Slime Rancher needs the desktop app for its initial game files and supports Quest updates afterwards. Screamer 2 needs the desktop app for installs and updates. Alien: Isolation VR appears under **Needs PC**. Its initial build requires Windows, the Steam game and a USB-connected Quest 3. The installer checks installed apps against the creators’ public releases. It checks download hashes and package identity and leaves game data alone. If an update requires new game files, a rebuilt APK or a different signing key, use VR4ALL on desktop.

## Install from phone · Experimental

Use a USB-C data cable, unlock your Android phone and turn on USB debugging. Connect the phone directly to Quest. Choose **Install games → Install from phone → Scan phone**, allow USB access on the headset and approve debugging on the phone. If neither prompt appears, check the cable and set USB control on the phone to **Connected device** so the Quest acts as host. Keep both devices awake. Turn USB debugging off when finished.

| Port | What works in this test build |
| --- | --- |
| Max Payne · Nightmare Edition | Install Max Payne Mobile 1.7 (64-bit, code 14) and download its OBB on the phone first. VR4ALL copies both to Quest Download and installs MP:N. Open MP:N and choose **Install selected**. |
| Crazy Taxi | Put the [creator’s specified 6.0-80 APKM](https://github.com/Baywilly/Crazy-Taxi-VR-Standalone) in phone Download with its original filename, or use the patched `Crazy-Taxi-VR.apk`. Installed mobile splits alone are insufficient. |
| Red Dead Redemption VR | To restore your own previously built VR version, place the complete signed `out` folder from the creator’s builder in `Download/VR4ALL/RDR/` on your phone. Only use builds you trust. Existing installs are left alone. |
| Red Dead Redemption · Google Play or Netflix | Fresh builds need a computer. Export version 1.58.63226194. If world or audio files are private, supply your own `Download/VR4ALL/RDR/asset-packs/` on the phone. Incomplete sets are rejected. |
| GTA San Andreas VR and Diorama MR | Export the Google Play 2.11.311 split set once for both. Both still need the separate audio pack and a desktop builder. |
| Max Payne · mpvr | Export the 1.7 APK and OBB. Use desktop to transfer them to mpvr’s own app folder. |

**Export** saves a verified folder in `Download/VR4ALL/` on Quest. Copy it to your computer and select those files in VR4ALL desktop. Phone-to-headset installs have not been tested end to end on a live phone. Do not share personal builds or game data.

## Privacy

Phone scans check specific games and designated backup files after you approve debugging. The connection is read-only. Only selected files are copied to the headset. Game files stay local, and exports in Download remain until you remove them.

VR4ALL checks for catalog package names locally. It requests release information and downloads from the hosting services for the relevant ports. Those services can see normal download requests. VR4ALL sends no device serial, app inventory or installation-success events to the project. GitHub reports aggregate release asset downloads.

[VR4ALL desktop](https://github.com/vr4all-standalone/vr4all-standalone) · [Community Discord](https://discord.gg/TMs5HD7ZYT)
