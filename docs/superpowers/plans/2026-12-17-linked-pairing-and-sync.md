# Linked stage, pieces 1 and 2: auto-pair and sync check

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When FreeShow opens on the stage laptop it connects by itself to a computer it was paired with before, says so clearly when it cannot, and the songs and projects sync is proven by tests.

**Architecture:** Pure decision logic in `linkSaved.ts` (tested without the app), a small TCP reachability probe in the Electron process reached through one new IPC call, and an `autoPair` loop in `link.ts` that uses the existing `switchComputer`. The "not paired" state reuses the existing `linkAlert` popup.

**Tech Stack:** TypeScript, Svelte 4, Electron IPC (`Main` enum), vitest (`npx vitest run --config config/testing/vitest.config.ts`).

**Spec:** `docs/superpowers/specs/2026-12-17-linked-stage-design.md` (goals 1 and 2). Pieces 3 to 5 (stage view, takeover, numpad) get their own plans after these are done.

## Global Constraints

- Generic wording: no "upstairs/downstairs" anywhere in code or text. The occasional second main computer is just another saved computer.
- Auto-pair only runs on a computer whose link role is `client` and whose link is switched on (`enabled === true`). It never turns a link on that the operator turned off, and never touches a `host`.
- Last used computer wins when more than one answers; Switch (existing `switchComputer`) still changes it in one press.
- Saved address stays the fallback. No network discovery in this plan (spec marks it unconfirmed).
- Local network only; no new dependencies. Same FreeShow version on all computers.
- No commits or pushes unless the user asks: each task ends by staging only.

## Review Focus

- No saved computers (or only one): auto-pair does nothing and never shows "not paired" for a link that was never set up.
- The active computer answers: never switch away from it, even if another one also answers.
- The active computer does not answer but a saved one does: switch to it once, not in a loop.
- A probe that hangs on a slow network must time out and not block opening the app.
- Link switched off on purpose, or a host computer: nothing happens.

---

## File structure

- `src/frontend/link/linkSaved.ts` (modify): `getPairingOrder`, `choosePairing`.
- `src/frontend/link/linkSaved.test.ts` (modify): tests for them.
- `src/electron/link/linkProbe.ts` (create) + `linkProbe.test.ts`: `probeComputers`.
- `src/types/IPC/Main.ts`, `src/electron/IPC/responsesMain.ts` (modify): `Main.LINK_PROBE`.
- `src/frontend/link/linkStore.ts`, `link.ts`, `LinkAlert.svelte`, `public/lang/en.json` (modify): the loop and the "not paired" notice.
- `src/frontend/link/linkMerge.test.ts` (modify): sync scenarios.

### Task 1: Which saved computer to try first

**Files:**
- Modify: `src/frontend/link/linkSaved.ts`
- Test: `src/frontend/link/linkSaved.test.ts`

**Interfaces:**
- Consumes: `LinkConnections`, `SavedComputer` (same file).
- Produces: `getPairingOrder(link: LinkConnections): SavedComputer[]` (active first, then the others in saved order); `choosePairing(link: LinkConnections, reachable: string[]): string | null` (id of the computer to use; `null` means none answered; returns the active id when it answers).

- [ ] **Step 1: Write the failing tests** in the `linkSaved` describe: `getPairingOrder puts the active computer first`; `choosePairing keeps the active computer when it answers` (saved a,b, active a, reachable [b,a] → "a"); `choosePairing uses the first other computer when the active one does not answer` (active a, reachable [b] → "b"); `choosePairing returns null when nothing answers` ([] → null); `choosePairing returns null with no saved computers`.
- [ ] **Step 2: Run** `npx vitest run --config config/testing/vitest.config.ts src/frontend/link/linkSaved.test.ts`. Expected: FAIL, functions not exported.
- [ ] **Step 3: Implement both functions in `linkSaved.ts`.** `choosePairing` walks `getPairingOrder` and returns the first id contained in `reachable`.
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Stage** `git add src/frontend/link/linkSaved.ts src/frontend/link/linkSaved.test.ts`.

### Task 2: Probe which computers answer

**Files:**
- Create: `src/electron/link/linkProbe.ts`, `src/electron/link/linkProbe.test.ts`
- Modify: `src/types/IPC/Main.ts` (enum at line 169 and the return map near line 430), `src/electron/IPC/responsesMain.ts` (next to `Main.LINK_BACKUP`, line 211)

**Interfaces:**
- Produces: `probeComputers(targets: { id: string; ip: string; port: number }[], timeoutMs = 1500): Promise<string[]>` returns the ids whose TCP port accepted a connection, all targets tried at once. `Main.LINK_PROBE` takes `{ id: string; ip: string; port: number }[]` and returns `Promise<string[]>`.

- [ ] **Step 1: Write the failing tests** with a real `net.createServer` on port 0: `returns the ids that accept a connection` (one open port, one closed port → only the open id); `gives up after the timeout` (target `10.255.255.1`, timeout 200 ms, resolves `[]` in under 1 s); `returns an empty list for no targets`.
- [ ] **Step 2: Run** `npx vitest run --config config/testing/vitest.config.ts src/electron/link/linkProbe.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `probeComputers`** with `net.connect` per target, destroying the socket on connect, error or timeout. Never throw.
- [ ] **Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Add `LINK_PROBE`** to the `Main` enum, the return-type map and `responsesMain.ts` (`[Main.LINK_PROBE]: (data) => probeComputers(data)`), following the `LINK_BACKUP` entries.
- [ ] **Step 6: Run** `npx tsc --noEmit -p src/electron/tsconfig.json` (use the electron tsconfig the project builds with). Expected: no new errors.
- [ ] **Step 7: Stage** the five files.

### Task 3: Pair on opening, and keep trying

**Files:**
- Modify: `src/frontend/link/linkStore.ts`, `src/frontend/link/link.ts`
- Test: `src/frontend/link/linkSaved.test.ts` (the deciding part is pure, see Task 1)

**Interfaces:**
- Consumes: `choosePairing`, `getPairingOrder` (Task 1), `Main.LINK_PROBE` (Task 2), `switchComputer(id)` (existing in `link.ts`).
- Produces: `linkUnpaired: Writable<{ names: string[]; time: number } | null>` in `linkStore.ts`; `autoPair(): Promise<void>` in `link.ts`, called from `initLink` after the `shows` library has loaded and then every 10 seconds while the link is not connected.

- [ ] **Step 1: Add the `linkUnpaired` store.**
- [ ] **Step 2: Implement `autoPair`.** It returns at once unless the link is a switched-on client with at least two saved computers, or one saved computer that did not answer. It probes every saved computer through `requestMain(Main.LINK_PROBE, targets)`; `ip` and `port` come from the saved entry (`port || LINK_PORT`). If `choosePairing` returns the active id it does nothing and clears `linkUnpaired`; if it returns another id it calls `switchComputer(id)` and clears `linkUnpaired`; if it returns null it sets `linkUnpaired` to the names tried.
- [ ] **Step 3: Start the loop** in `initLink`: wait for `loadedState` to include `"shows"` (as `start` does), run `autoPair`, then repeat every 10000 ms only while `get(linkStatus).state !== "connected"`. Clear `linkUnpaired` whenever the status becomes connected.
- [ ] **Step 4: Build** `npm run build`. Expected: succeeds. Run `npx vitest run --config config/testing/vitest.config.ts`. Expected: all pass.
- [ ] **Step 5: Verify in the app** with two saved computers where the active one is not running and the other is: opening FreeShow connects to the other one without a click. Use the test-app run command from the session notes with a profile that has both saved.
- [ ] **Step 6: Stage** `linkStore.ts`, `link.ts`.

### Task 4: The "not paired" notice

**Files:**
- Modify: `src/frontend/link/LinkAlert.svelte`, `public/lang/en.json` (new `link_alert.unpaired` and `link_alert.unpaired_tip`)

**Interfaces:**
- Consumes: `linkUnpaired` (Task 3), `switchComputer`, the existing list of saved computers already used in `LinkAlert.svelte`.

- [ ] **Step 1: Add the two translation strings.** Title: "Not connected to a main computer". Tip: "Tried: $1. The stage monitor stays as it is. Click the stanzas here, or pick a computer below. It connects by itself when one is found."
- [ ] **Step 2: Show the popup** when `$linkUnpaired` is set and the link is not connected, listing the names tried and the existing buttons to switch to a saved computer. Escape closes it without clearing the screens, as the other alerts do.
- [ ] **Step 3: Build and verify in the app** with every saved computer stopped: the notice shows within about 15 seconds of opening, lists the names, and disappears by itself when a main computer is started.
- [ ] **Step 4: Stage** the two files.

### Task 5: Sync check for songs and projects

**Files:**
- Modify: `src/frontend/link/linkMerge.test.ts` (and `linkMerge.ts` only if a scenario fails)

**Interfaces:**
- Consumes: `planShows`, `planItems` (existing, signatures in `linkMerge.ts`).

- [ ] **Step 1: Write these scenarios as tests** (stamp helper `s(modified)` already exists): `a song edited on one computer while the other was off is pulled when it is back`; `a song deleted while the other was off is deleted there, unless it was edited after the delete`; `a song created on both computers at the same time is kept once` (same id, equal stamps → no pull, no push); `a project is planned like a song` (`planItems` with `modified` and with only `created`); `deleting then re-adding the same id after the delete keeps it`.
- [ ] **Step 2: Run** `npx vitest run --config config/testing/vitest.config.ts src/frontend/link/linkMerge.test.ts`. Expected: all pass, or a failing scenario that shows a real gap.
- [ ] **Step 3: If one fails,** fix `planShows`/`planItems` for that case only and re-run until PASS. If all pass, say so in the notes: the existing logic already covers them.
- [ ] **Step 4: Run the whole suite.** Expected: all pass.
- [ ] **Step 5: Stage** the changed files.

---

## Self-review

- **Spec coverage:** goal 1 (auto-pair, not-paired notice, last-used-wins, Switch unchanged) is Tasks 1 to 4; goal 2 (sync proven) is Task 5. Goals 3 to 6 are the next plans.
- **Type consistency:** `choosePairing` and `getPairingOrder` (Task 1) are used in Task 3; `Main.LINK_PROBE` and `probeComputers` (Task 2) are used in Task 3; `linkUnpaired` (Task 3) is used in Task 4.
- **Not covered:** network discovery by name (spec: unconfirmed), and the Windows build has not been run.
