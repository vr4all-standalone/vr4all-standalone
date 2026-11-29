# VR4ALL macOS parity design

## Intent

Ship VR4ALL on Intel and Apple Silicon Macs with the same in-app install and update coverage as the Windows release at the same source revision. A Mac user supplies the same owned game files, selects a Quest, and uses the same game cards and buttons. A catalog entry is not considered supported merely because its card renders or its APK can be downloaded.

## Approaches

1. **Adapt each install route to macOS (chosen).** Reuse the shared catalog, UI, ADB transfers, and portable Node code. Adapt Linux shell routes to macOS where their tools have Mac versions, and replace remaining Windows-only operations per creator kit. This preserves the one-click product behavior but takes the most engineering and per-port validation.
2. **Run Windows helper tools through Wine or another compatibility layer.** This might shorten some individual ports, but introduces architecture, licensing, dependency, and support problems, especially on Apple Silicon. A compatibility layer is permitted as a fallback only for a route that cannot reasonably be made native and only after an end-to-end Quest test. Its prerequisite setup must stay inside VR4ALL's flow; it cannot silently turn a one-click install into an external build guide.
3. **Package the existing app for Mac and support only direct APK installs.** This would be a useful early beta, but it does not meet the requested Windows build coverage.

## Current state and constraints

- Baseline: VR4ALL 0.3.95, source commit `53d8baeddd736d3ac4e8ca5ca1c65cbac6cbc53e`. Electron already hosts the shared UI and local server. Generic ADB lookup accepts a non-Windows `adb`, and the desktop process already has a native file and folder dialog for non-Windows hosts.
- The package scripts and release workflows currently produce Windows x64 and Linux x64 artifacts only. The self-updater accepts a Windows portable EXE only.
- `platformSupport(game, 'darwin')` currently blocks 25 catalog entries. Sixteen have a Linux path to assess for adaptation: Road Rash, Vice City, Crazy Taxi, GTA San Andreas, RDR, F-Zero X, Harry Potter, Descent 1 & 2, Magic Carpet, Gothic II, GalaxyQuest, Animal Crossing, GT2, Balatro, Victory Heat Rally, and Super Mario 64 MR. Several of those Linux routes download Linux-specific binaries or use Wine; they cannot simply be relabeled Mac-compatible.
- Nine routes currently have no non-Windows path: Forsaken, Unreal Gold, Unreal Tournament 99, BioShock, Jurassic Park Arcade, GTA III: Liberty City, Virtua Tennis 3, Ace Combat Zero, and BioShock Infinite. Their creator packages or VR4ALL runners must be inspected individually. An opaque Windows-only creator installer may require upstream help; parity cannot be promised for it in advance.
- A Mac build must never show **Install available** for a route whose actual host tools are missing or incompatible. Existing Windows and Linux routes remain unchanged unless a shared fix requires a guarded refactor.
- Official port sources and users' own game files remain the only inputs. VR4ALL does not distribute commercial game data.

## Intended Mac behavior

- Provide distinct Intel x64 and Apple Silicon arm64 downloads with the same catalog, filters, headset selection, scan, file choice, install queue, bulk install, bulk update, and uninstall behavior as Windows.
- Inspect host tool availability before declaring a game installable. For a port that needs a Mac tool, explain the exact missing prerequisite and provide an in-app setup path where redistribution and licensing permit it.
- Keep saved game choices and headset state in the user's Mac app-data directory. Never write build output inside a selected game export. Preserve the existing per-game safety checks and transfer verification.
- Check for VR4ALL releases on startup and through **Check updates**. A Mac app update verifies the selected architecture's release asset digest, stops active installs, replaces the application safely, and reopens it. The Windows updater remains independent.
- Use Mac-native paths and binaries; do not call Linux ELF tools or Windows PowerShell/EXE files on a Mac without an explicitly tested compatibility route.

## Delivery and verification

1. Create a per-port capability matrix covering every Windows-installable card, required Mac tools, architecture limits, expected input, output, and headset verification. Pin the matrix to a source revision so new catalog additions do not silently change the parity claim.
2. Add macOS tests and package jobs for x64 and arm64. Verify the packaged app starts and serves its UI, native picker and ADB are found, and missing dependencies produce accurate statuses.
3. Port generic direct APK and game-data transfer routes, then adapt the sixteen Linux-route candidates, then resolve the nine Windows-only routes. Review each creator's current distribution before choosing a Mac implementation.
4. Test representative installs on the user's Mac and Quest, then test each remaining build route with the required owned files before claiming full parity. CI, successful packaging, an ADB transfer, and launching the resulting Quest app are distinct checks.
5. Add Mac self-update and release packaging. The first public Mac build must open normally through macOS Gatekeeper, so require a Developer ID signature and notarization. Obtain credentials only when preparing that release, through a secure secret store. Unsigned local test artifacts are acceptable for private testing and labeled as such.

## Release gate and risks

Do not advertise Windows-equivalent Mac coverage until every Windows-enabled install route at the pinned revision has a working Mac implementation or the user has explicitly accepted a documented exception. The largest unknowns are opaque creator Windows installers, x64-only conversion tools on Apple Silicon, Mac-compatible Android build dependencies, and whether the user has the game inputs needed for physical tests. If one route cannot be ported, report the blocker and revise the scope with the user before publishing a parity release.
