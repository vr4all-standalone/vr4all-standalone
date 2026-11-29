# macOS Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Produce private Intel and Apple Silicon Mac test builds of VR4ALL that honestly expose the existing cross-platform installs, while recording every port still requiring a Mac builder.

**Architecture:** Keep the shared Electron UI and local Node server. Add explicit macOS support decisions and a Mac package job. Do not enable Windows-tool ports by renaming Linux runners; audit and port those in subsequent plans. This milestone is a private test artifact, not a public parity release.

**Tech Stack:** Node.js 22, Electron 45, electron-builder 26, GitHub Actions macOS runners, Node test runner.

**Spec:** [macos-parity-design.md](macos-parity-design.md)

## Global Constraints

- Preserve Windows and Linux install behavior and release assets.
- Target both macOS x64 and arm64. The user need not identify their Mac chip in advance.
- Mac UI must not label a port installable when its selected route calls unavailable Windows or Linux-only tools.
- Do not publish the Mac artifact as Windows-equivalent before the later port-specific plans and physical tests pass.
- All port sources remain the original creators' sources; users supply their own commercial game data.

## Review Focus

- A Mac user selecting a Windows-only builder sees a Mac-specific explanation rather than a misleading Linux message. Test this in Task 2.
- A direct APK route that invokes archive handling finds a Mac binary or gives an actionable missing-tool error. Test this in Task 2.
- Intel and Apple Silicon artifacts must contain their own architecture and no Windows executable as the app entry point. Check this in Task 3.
- A failed Mac package must not be uploaded as a successful artifact. Check the workflow's `if-no-files-found` and verification commands in Task 3.
- Existing Windows and Linux catalog statuses must remain identical. Test this in Task 2.

---

### Task 1: Inventory Mac build routes

**Files:**
- Create: `docs/macos-port-matrix.md`
- Test: `tests/macos-port-matrix.test.js`

**Interfaces:**
- Consumes: `getCatalog()`, `platformSupport()`.
- Produces: a source-pinned table of every Windows-installable catalog route, with host tool type and Mac status. Later plans use this inventory as their acceptance list.

- [ ] **Step 1: Write the failing test.** Parse the matrix and assert that every current catalog ID appears once; assert the source baseline and the 25 known Mac-gated IDs are present.
- [ ] **Step 2: Run `node --test tests/macos-port-matrix.test.js`.** Expected: FAIL because the matrix does not exist.
- [ ] **Step 3: Create `docs/macos-port-matrix.md`.** Group direct APK/data routes, the sixteen Linux-route candidates, and the nine Windows-only routes. Record what tool or script actually runs for each gated route and what evidence is still missing.
- [ ] **Step 4: Run the test again.** Expected: PASS. Commit the inventory and test.

### Task 2: Honest macOS capabilities and tool lookup

**Files:**
- Modify: `src/platform-support.js`
- Modify: `src/archive-conversion.js` only if an actual Mac-specific tool lookup issue is found
- Test: `tests/platform-support.test.js`, `tests/archive-conversion.test.js`

**Interfaces:**
- Consumes: `platformSupport(game, platform, host)`, `sevenZipPath()`.
- Produces: Mac-specific support reason and validated non-Windows archive tool discovery without changing Windows or Linux decisions.

- [ ] **Step 1: Add a failing Mac support test.** For `gta-sa-vr` on `darwin`, assert `supported === false` and reason mentions macOS, not Linux. For a direct APK card, assert `supported === true`. Assert previous Windows and Linux cases remain unchanged.
- [ ] **Step 2: Run `node --test tests/platform-support.test.js`.** Expected: FAIL on the Mac-specific reason.
- [ ] **Step 3: Implement the smallest Mac-specific status change.** Keep the 25 gated routes disabled until a real Mac runner is implemented.
- [ ] **Step 4: Run the focused test, then `node --test`.** Expected: focused test PASS and full suite with no new failures. If archive lookup is wrong, add a separate failing Mac test before changing it. Commit only the verified code and tests.

### Task 3: Package both Mac architectures

**Files:**
- Modify: `package.json`
- Modify: `.github/workflows/package.yml`
- Modify: `.github/workflows/test.yml`
- Create: `tests/macos-package-config.test.js`

**Interfaces:**
- Consumes: existing Electron entry point and `desktop/icon.png`.
- Produces: `VR4ALL-mac-arm64.dmg` and `VR4ALL-mac-x64.dmg` as separate private CI artifacts.

- [ ] **Step 1: Write a failing package config test.** Assert explicit `dist:mac` commands, Mac targets for both architectures, Mac CI test/package jobs, and distinct output names.
- [ ] **Step 2: Run `node --test tests/macos-package-config.test.js`.** Expected: FAIL because Mac packaging is not configured.
- [ ] **Step 3: Add electron-builder Mac configuration and CI jobs.** Disable automatic signing/notarization only for private test artifacts; label them unsigned. Check the DMG, mounted app, architecture, and basic server startup on each runner. Do not alter Windows/Linux package commands or publication workflow yet.
- [ ] **Step 4: Run the focused test and full Node suite.** Expected: no new failures. Commit packaging and tests.

### Task 4: Verify private Mac builds and plan blocked routes

**Files:**
- Update: `docs/macos-port-matrix.md`
- Create: `docs/macos-build-results.md`

**Interfaces:**
- Consumes: Task 3 CI artifacts and Task 1 matrix.
- Produces: exact Mac CI run, artifact names/hashes, launch results, and remaining per-port tasks for the next plan.

- [ ] **Step 1: Run Mac x64 and arm64 CI on the feature branch.** Expected: both Node test jobs and both package jobs succeed; if either fails, diagnose and fix it with a reproducing test before recording success.
- [ ] **Step 2: Inspect artifacts and smoke results.** Record what was run on a Mac runner versus what still needs the user's physical Mac and Quest.
- [ ] **Step 3: Update the port matrix with specific follow-up tasks for every gated route.** Ensure each ID is still present and commit the verified report.
