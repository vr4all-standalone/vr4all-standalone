# VR4ALL

### Standalone VR Mod Installer for Meta Quest

[☕ Donate to VR4ALL](https://ko-fi.com/vr4all)

**One hub for ALL standalone Quest VR ports. One-click installs. Auto update installed mods.**

![VR4ALL showing its standalone Quest mod library and a game setup panel](docs/images/vr4all-library.png)

## VR4ALL on Quest

**[Download VR4ALL Quest](https://github.com/vr4all-standalone/vr4all-quest/releases)** or connect your headset and choose **Install VR4ALL on headset** in the desktop app. Open it from **Unknown Sources**. It checks for its own updates on launch. Use **Install games** for games that need no extra files or **Update all** to update compatible installed ports. Some games need a PC for initial setup. This first headset beta needs Quest 3 testers.

## 🎮 Current catalog: 216 game projects and 8 emulator tools

**Grand Theft Auto IV** runs on Quest 3 and 3S. Use the original Xbox 360 USA disc image and Title Update 8 (0.0.8.5). Based on GTA IV VR for Quest by Yevhen Dubrovskyi - https://github.com/dubrovskiy-yevhen-stakelogic/gta4-quest

**Vampire Survivors VR** uses Laffer’s standalone Windows setup with your Android phone. **R.E.P.O.**, **PEAK** and **Lethal Company** use Dobutsu’s builders with Steam and a Unity account. Start each builder in VR4ALL, complete its prompts and close it for headset verification. R.E.P.O. and PEAK also support Apple Silicon Macs.

**Star Wars Episode I: Racer (N64)** uses Game Or Die’s Quest package and a first-release USA cartridge dump. For the PC version, choose the separate RacerQuest card.

[Star Wars Episode I: Racer (RacerQuest)](https://github.com/benneh/RacerQuest) needs the installed GOG PC game folder or an archive of it. VR4ALL verifies and transfers the files. Open RacerQuest and choose **Set up game from Downloads** to finish the import.

The catalog has **216 game project cards, 8 emulator and runtime cards, and 239 port choices**, including alternate mods for Time Crisis, Pokémon, Halo, Max Payne, Virtua Cop, and The House of the Dead. Each card explains its setup requirements; Quest model support varies by port. Silent Hill VR, Silent Hill 3 Quest VR, Skate 3 AR, WarioWare: Twisted! VR, Futurama Quest, WolfSharp, and Birdman64VR have direct Quest APKs. Ace Combat Zero and Virtua Tennis 3 build personal Quest APKs from your own game files inside VR4ALL. BioShock Infinite runs its creator's stable Windows installer inside VR4ALL using your own Steam game folder. GTA III: Liberty City VR builds and installs from your complete PC game or original US Xbox ISO. Quest 3S and Quest 2 installs are experimental. Wario Land 4, Paper Mario Online, CoD 4 XR and The Simpsons Hit & Run MR now download their Quest apps and transfer your own files from VR4ALL. Lunacid can build and install on Windows and macOS with Steam and Unity sign-in. Alien: Isolation VR uses AMP GameDev’s Beta 2 Windows setup with your installed Steam copy and a USB-connected Quest 3.

Game Or Die’s Forsaken, Unreal Gold and Unreal Tournament 99 Quest ports are available as alternate developer choices. Their official setup can download and prepare the required data; optional local folders and each creator’s app remain separate.

Project Honeydew can be installed from its checksum-verified creator APK with your own Pikmin disc.

## What VR4ALL does

- 🧭 **One hub for ALL standalone Quest VR ports.** Browse 216 game projects and 8 emulator tools in VR4ALL, search by game, console, or genre, and find each mod creator's project in one place.
- ⚡ **Simple, one-click installation.** Bring the game files or creator APK requested on the card, then click **Install**. VR4ALL handles the build, patch, and headset transfer steps in the app, so players do not need to follow a separate build guide.
- 📋 **Know which game files you need.** Each file requirement has a copy button. Arcade cards show the known ROM set and revision, and VR4ALL checks documented chip identities where the creator provides them.
- 🔄 **Auto update installed mods.** Scan your connected Quest to find new creator releases, then approve the updates you want VR4ALL to install on the headset.
- 🖥️ **Update VR4ALL itself.** The desktop app checks for its own release when it opens and after **Check updates**. Approve a newer release to download, restart, and reopen the portable app with your settings intact.
- 📦 **Bulk install and bulk update.** Choose or drop game files on their individual cards; VR4ALL remembers the original paths. Select saved, ready games in Bulk install, or update eligible installed mods together without supplying files already on the headset.

### Updates on a connected Quest

VR4ALL finds newer creator APKs for installed mods and marks the games that can be updated. Choose **Update all installed games** to install the available updates in sequence.

![Eight installed Quest mods with updates available and the bulk update button](docs/images/vr4all-bulk-updates.png)

Installed standalone ports run on your Quest without PC streaming. VR4ALL does not include commercial game files or port APKs that creators distribute only through manual downloads.

> **Early beta:** Ports have different requirements, and some workflows have not been tested end to end on every Quest model. Read the notes on each game card and report problems you find.

## Get started

1. Download the installer for your computer from [Releases](https://github.com/vr4all-standalone/vr4all-standalone/releases). Windows uses `VR4ALL-win-x64.exe` and Linux uses `VR4ALL-linux-x64.AppImage`. Mac testers can choose `VR4ALL-mac-arm64.dmg` for Apple Silicon or `VR4ALL-mac-x64.dmg` for Intel. See the [Mac setup and testing guide](docs/user-guide.md#mac-beta) or [Linux instructions](docs/user-guide.md#run-on-linux).
2. Enable Developer Mode on your Quest, connect it with a USB data cable, and approve **USB debugging** inside the headset.
3. Open VR4ALL and select your headset above the library.
4. Choose a game and add the files requested on its card from a copy you own. VR4ALL shows whether it accepts the input and any extra preparation needed.
5. Choose the supported creator APK source, or provide an APK downloaded from the creator, then click **Install**. Launch the port from your headset's app library.

For build requirements, archive formats, bulk installation, update behavior, and individual port notes, see the [user guide](docs/user-guide.md).

RDR requires a complete Android game export and an engine supported by the mod's builder. Its phone-export window checks available game-data entries before copying when Android supports inspection. Either Google Play or Netflix may need separate matching world/audio packs if the phone keeps them private. VR4ALL explains missing data and accepts your existing files; it does not include or download those packs. Keep the Quest online for first launch and any Netflix sign-in.

## Requirements

- Windows x64 PC.
- Linux x64 with `adb`, `7z` (p7zip), `chdman` (mame-tools) and `zenity` or `kdialog` installed; most Windows-tool ports run through Linux artifacts or Wine and are marked experimental; BioShock VR is unavailable (see `docs/user-guide.md`).
- The Mac beta requires macOS 13 or later and Android Platform Tools. The installer includes 7-Zip. Check each port’s card for additional requirements.
- A Meta Quest supported by the chosen port, a USB data cable, Developer Mode, and USB debugging.
- Your own legally obtained game files for any port that requires them.

VR4ALL does not include ROMs, paid games, disc images, or commercial game data. A successful transfer confirms files reached the headset; test the port in the headset to confirm it plays correctly.

## Help improve VR4ALL

[Report a problem](https://github.com/vr4all-standalone/vr4all-standalone/issues/new/choose) if a port fails to install, reports the wrong status, or links to an outdated creator release. Include the port name, headset model, VR4ALL version, and a redacted log. [Suggest a standalone port](https://github.com/vr4all-standalone/vr4all-standalone/issues/new/choose) if the library is missing one.

Please do not attach copyrighted game files, headset serial numbers, or personal file paths to public issues.

VR4ALL is an independent community frontend. It is not affiliated with Meta, game publishers, or the port creators. The ports belong to their creators; each game card links to the creator's project or download page.

Catalog image sources are listed in [artwork sources](docs/art-sources.md). These images identify the games and community ports; VR4ALL does not claim ownership of third-party artwork.
