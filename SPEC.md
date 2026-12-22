# T3 Smooth Pets

Status: finalized implementation plan. The launch scope reflects the requirements review. Prototype and runtime gates below determine the implementation choices that remain open.

## Product specification

Make T3EX pets feel alive while keeping the underlying workspace usable. A pet can be picked up and placed anywhere it fits within the window’s content area, react to the currently selected agent, roam on its own, settle down to sleep, and interact with other pets. The experience should work offline with original bundled art.

**Launch scope.** Windows first on T3 Code 0.1.17 with a supported T3EX build. Keep the main pet visible across the main window, including Settings and views without an active thread. Use the drop point as the pet’s home. Roaming stays near home and can be disabled globally or per pet. Launch with agent and subagent status, per-agent selection, existing sprite-sheet imports, sleep/wake, greeting, and one paired interaction. Compare a rig and authored frames before selecting the lead pet’s production pipeline. macOS and Linux validation, pop-out windows, in-app AI generation, and richer social behavior follow v1.

**Planning defaults.** Use one original lead companion with an original second skin for paired-interaction testing and distinct agent assignments. Offer three visible subagent places initially, plus a compact overflow indicator. Use paired high-five as the launch interaction. Show approval/input, work, idle, and error states from the host wherever available. Celebration, pointer tracking, context compaction effects and direct subagent-thread navigation can follow as separate enhancements. Keep pets silent and their library, settings and saved homes local to the profile. Start with one saved home per persistent companion and a default home for a newly selected companion. Subagent positions last for that appearance. Treat these defaults as reversible implementation decisions.

**User flow.** Install and enable from Extensions. The selected agent or a default companion appears at a safe home. Drag from the pet’s visible body, release to save a home, or use keyboard placement in Settings. Pin, hide, reset, and adjust size and activity from Settings. A visible affordance and Settings can recover a hidden pet. The pet yields to dialogs, stays still in reduced motion, and returns to its home to sleep. Agent state still appears when motion is suppressed.

**Completion.** With normal motion enabled, live switches among idle, working, waiting, sleeping, and movement preserve position and avoid a visible jump between unrelated poses. Rapid updates converge on the newest host state. A dragged pet remains reachable after resize, zoom and relaunch. Blank overlay pixels preserve native input. One busy thread with many subagents does not create unbounded animation, memory or event queues. Disabling the extension releases its renderer, listeners and timers. Test these behaviors through the installed extension and the normal T3EX settings, chat, and installation entry points.

## Implementation design

### T3EX integration

- The verified local host source at `6c010c1` exposes `chat.overlay`, Settings, persistent extension storage and packaged assets. The installed Windows metadata targets T3 Code 0.1.17. The reference extension at `01a06d1` uses the chat overlay, skips embedded chat, and saves one horizontal composer coordinate. The published slot excludes popped-out threads. A viewport-level layer solves layout independently of the scene’s lifetime.
- First prove the chat-only adapter with a detachable layer, slot-provided status, no duplicate scene in side chats, and cleanup across reload/disable. Probe native stacking, focus, CSS zoom, and lifecycle in the installed target build. Use a minimal capability check before enabling features that require a host change.
- Prototype an additive host-owned main-window slot with its own lifecycle and a nullable active-chat snapshot. Mount once above the route outlet, with protected native UI above the pet layer. Clear the active snapshot on route exit. A companion selected while in chat can remain as the ambient pet outside chat, with agent status and subagents removed until an active snapshot returns. Use a default pet on a cold no-thread start. Apply project/environment enablement only to the active, matching context and the global setting outside chat. Avoid briefly showing the previous thread’s data during a route transition by associating snapshots with a route owner and clearing only the current owner. Keep the existing chat and effort slots compatible. T3’s pop-outs use portals. Future pop-out support needs scene identity and context scoped to the destination document.
- Find and hash the actual Windows route-root module in `resources/server.asar` before specifying a patch anchor. The Windows client and backend live in that archive, while the main process and preload live in `resources/app.asar`. The existing chat hook is present in the installed T3EX server archive and its source patch matches the pristine official asset. Verify the patched root is reached on a cold Settings/no-thread start, including when no chat chunk has mounted. Load host state from a shared, stable bootstrap module if necessary, with one registry and one scene lifecycle.
- Implement required host changes in the T3EX source, with narrow versioned patch points and guards against unknown archives. Validate independently from, and alongside, the existing Orchestrator patches. Include install, restart, update and rollback tests on a disposable profile before touching a daily-use install. Keep a stock-host fallback with chat-only behavior if the new slot is absent. Avoid native or backend changes unless a confirmed requirement needs them.
- The checked host reads declared assets as data URLs. The manifest declares at most 64 files and the installer caps ordinary files at 5 MiB and the package at 20 MiB. Include packaged build output for local-folder, ZIP and GitHub installs. Reserve headroom and count decoded memory independently. Use Settings/storage for local import and inventory; scope agent and output permissions to separately enabled features that actually need them.

### Animation, simulation and placement

- Keep agent semantics, autonomous intent, animation pose, and position separate. One scene reconciles host snapshots with a stable pet ID scoped to the appropriate environment and thread. A drag owns position immediately. Waiting/error indicators retain semantic priority while a drag or social clip is ending. The most recent applicable state determines the next pose. Sequence one-shots with run identity where available, deduplicate them, and expire or summarize missed events.
- Use a monotonic frame clock, clamp resumed frame deltas, and schedule autonomous decisions less often than visual frames. A renderer consumes pose and world position through separate transforms. React owns settings and lifecycle. Per-frame transforms stay off the React render path. Pause hidden windows and release timelines and cached assets when the scene is removed.
- For a rig, animate an original character with a documented pivot, foot and hand contacts, idle variation, movement, turn, sleep, wake, work, reaction and a paired action. On interruption, sample the current blended pose and velocity. Match foot contact and gait phase when changing compatible loops. Use authored transitions for pose changes that would visibly distort a character, such as standing to curled asleep. Smooth acceleration and arrival, align facing before contact, and preserve a planted foot through stops. For authored frames, share registration points across clips and author the high-value transitions. Check both at actual pet size and use capture to inspect foot sliding, pose snaps and recovery after rapid interruption. Transparent video adds decoder, alpha, seek and branching constraints. Consider it for optional short clips if it proves worthwhile.
- Give supported asset packs a versioned manifest, scale, contact points, supported actions and fallbacks. Legacy 8×11 sheets map to their existing states and use shared movement and simple sleep/social fallbacks when art is absent. Validate dimensions and decoded pixel count before committing imports, and keep imports as data. Preserve author and license information. The reference’s code and several bundled sheets have different terms, so ship original assets. A separate extension ID needs explicit import/export for cross-extension migration because storage is per extension.
- Save normalized home coordinates against the usable content rect only on a committed drop or explicit settings change. Clamp the displayed position without overwriting the saved home during transient resize. Keep pets reachable across DPI, zoom, fullscreen and narrow windows. Keep a top-level overlay transparent to input, with bounded pet hit regions, pointer capture during an intentional drag, and cancel handling for Escape, lost capture and teardown. Protect permission prompts, dialogs, composer controls and window chrome; use host-defined regions where possible. Keyboard placement uses the same coordinates and collision checks.
- Autonomous motion chooses reachable destinations within the configured roam radius, reserves contact points for paired actions, and gives up when no safe route exists. Model walkable segments and transitions directly. Use a supported movement style to reach an arbitrary placement over open content. A pair must agree on position, facing, and interaction timing before playback. On drag, resize, disappearance, or higher-priority state change, release both reservations and return each pet to a safe action. Keep persistent companions and ephemeral subagents separate so a disappearing subagent cannot corrupt a saved home.

### Behavior rules

| Trigger | Visible response |
| --- | --- |
| Pointer or keyboard picks up a pet | Take control immediately and suspend roaming or paired play. Commit on a valid drop. Escape, focus loss or cancellation restores the previous home. |
| Drop over protected UI | Move to the nearest valid spot and preview it before commit. If there is no valid spot, cancel the drop. Keep the previous home available when a transient protected region clears. |
| Quiet, pinned or reduced motion | Pinning locks autonomous position. Quiet suppresses optional reactions and roaming. Reduced motion uses stationary poses and status cues. Allow deliberate placement in each mode. |
| Host reports pending approval/input, failure or active work | Update the status cue immediately. Cancel incompatible sleep or play, blend to the new pose and keep the saved home. |
| Idle for a configurable interval | Make a bounded roam decision, greet an eligible companion or return home to sleep. A user interaction or active host status wakes the pet. |
| Eligible pair meets | Reserve space for both, approach reachable positions, face each other, perform one high-five at a shared contact marker, then separate. If either pet cannot safely approach, fall back to a stationary greeting. |
| Minimize, hide or suspend | Stop visual updates and ambient scheduling. On return, sample current host state, recompute bounds, and resume from a safe pose. |

Placement is continuous within app content. Autonomous walking is constrained to supported surfaces. For a home in open space, use a short authored hop or remain at home if no reachable surface exists. The first shipped behavior set uses a configurable roam radius, inactivity threshold and cooldown. Starting values should be tuned from in-app capture and usability testing.

### Animation selection gate

Give both prototypes the same silhouette, size, state sequence, and time budget. Test at normal size and at 125% and 150% Windows scaling. Capture five uninterrupted runs and a seeded sequence with rapid interruptions and direction reversals. Require stable feet or intentional lift, no blank frames, no reset to a neutral pose on interruption, readable sleep/work/waiting poses, and synchronized contact with a second pet. Record package size, decoded peak memory, p95 update time, and the time to author one additional reaction through to in-app playback.

Eliminate any pipeline that fails the continuity or performance gates. If both pass, choose the one with the lower measured cost for an additional reaction and skin, using compositing quality as the tiebreaker. If both fail, fix the shared scene timing first when indicated by traces, then repeat the comparison before committing to production art. Use one native pipeline for launch and keep the legacy adapter independent of that choice.

## Delivery and stress tests

| Gate | Evidence required |
| --- | --- |
| Host lifecycle spike | One scene per supported window, correct active context after chat → Settings → chat, zero interception behind dialogs, and cleanup on reload or disable. Scope and fallback proven before host-patch work expands. |
| Motion spike | Compare the same character and behavior sequence through two candidate pipelines. Capture idle → move → turn → stop → work → sleep → wake and interrupt each important transition. Compare continuity, asset budget and time to author the next character. |
| Placement and settings | Drag to edges and corners, switch threads mid-drag, lose capture, zoom and resize during drag, and restart. Check keyboard placement, hidden-pet recovery, pinning, concurrent settings changes and invalid persisted data. |
| Behavior and integration | Burst of subagent starts/finishes, overlapping identities across environments, repeated or late state updates, quiet and reduced-motion toggles, interrupted social actions and rapid visibility changes. Bounded event history and correct final pose in all cases. |
| Performance | Compare extension disabled and enabled under the same scripted workload at Windows 60 Hz. Provisional targets are p95 extension update ≤2 ms under normal load and p95 frame interval ≤20 ms when animating, with no active frame loop while hidden. Measure idle CPU, retained memory and responsiveness after a 30-minute soak, and choose a supported pet cap using the trace. |
| Release | Check local-folder, ZIP and GitHub install; Settings scope, coexistence with Desk Pets and Orchestrator, supported host upgrades and rollback. Test malformed assets, unsupported versions, interrupted storage writes, and both light and dark themes. Record operating system and build versions alongside results. |

1. **Host feasibility and comparison harness.** Pin the Windows archive fixtures and define the input, context and lifecycle contract. Confirm that the route-root slot can be installed and rolled back. Build a small repeatable animation fixture with seeded status and movement events.
2. **Motion and placement vertical slice.** Compare the two pipelines on that fixture, choose a winner and bring it into the installed host. Prove input passthrough and drag behavior over real T3 panels including menus, dialogs and Settings.
3. **Persistence and Settings.** Wire the per-agent library, legacy import, normalized homes, keyboard controls, hide/reset, pin, quiet, and scale. Verify restart and settings errors. Begin production art after the motion selection.
4. **Status and autonomous behavior.** Complete agent and subagent mapping, overflow, sleep and wake, greeting, and the paired high-five. Validate against real agent and subagent events and deterministic race fixtures.
5. **Release candidate.** Complete the Windows smoke, soak, accessibility, package, installation, upgrade and rollback gates. Publish the exact supported host version and installation path once verified.

The animation comparison can run once the fixture exists while the host slot is being validated. If an additive host slot cannot ship on the pinned Windows build, main-window persistence remains a release blocker. The chat-only adapter is suitable for development and compatibility testing.

### Design stress-test results

| Scenario | Required outcome and design decision |
| --- | --- |
| Two views publish status during navigation | Ignore embedded sources. Tie subscriptions to route ownership and environment/thread identity. Test main chat → side chat → Settings → another environment with a seeded delayed update. |
| A scoped project is disabled but Settings opens while its thread was active | Re-evaluate from the current route and scope. Show only the globally enabled ambient companion outside chat and clear the old agent cues. |
| A native menu opens over the pet or the window becomes too small | Yield input and paint to the native surface. Resolve visible displacement without rewriting saved coordinates. Hide temporarily if every reachable position is blocked. Verify the pet can be recovered through Settings. |
| A subagent finishes during a high-five or multiple finish in the same update | Cancel or complete via the event’s validity rules, release reservations on both actors, prioritize the current status, and suppress repeated exit effects. Keep history bounded and never replay a backlog of social animations. |
| A save is pending when an import, second drag or disable occurs | Serialize committed writes, version the settings and inventory records, and ignore outdated completions. Make a failed import or save recoverable while retaining the last durable copy. |
| A pack is valid on disk but too expensive to decode repeatedly | Validate size and dimensions, share decoded assets, cap retained bytes, and fall back to a bundled companion on invalid or unavailable art. |
| T3EX upgrades with Orchestrator installed | Test clean and Orchestrator-enabled fixtures separately. Verify apply order, supported versions, rollback, and preservation of extension settings. Treat an unknown archive as a compatibility failure and leave it untouched. |

### Baseline evidence

Desk Pets’ reference suite passed all 16 tests. The neighboring T3EX suite initially stopped on registry fixture digests. A temporary LF checkout passed that check and continued until a Windows symlink privilege error. The ZIP helper was unavailable. The suite’s generic archive test looked in `app.asar` and could not find the Windows chat module. A read-only check of the correct `server.asar` archives confirmed the pristine chat asset hash and the installed T3EX chat hook. Release verification needs a Windows-aware archive fixture. Overlay behavior and motion quality require the implementation spikes above.

### Windows release candidate 0.3.0

- Disposable Windows T3EX 0.1.17 kept a single scene from a no-thread view into Settings. Drag, cancellation, keyboard placement, reload, resize, and native-dialog clearance passed.
- The native scene showed greeting, roaming, paired approach, synchronized high-five, and sleep using short test intervals. The fixture suite also covers interruption, blocked movement, bounded overflow, and 30 minutes of simulated state updates.
- A real GPT-6 Luna turn on the disposable profile with Orchestrator enabled showed the main pet working, a subagent pet appearing and then both status and subagent clearing on completion.
- T3EX accepted the local folder and the release ZIP. A deliberately invalid replacement restored the working extension. The stock Windows archive patcher rejected already patched archives before writing output. Native Settings accepted a valid legacy sheet, rejected invalid dimensions, applied pet selection, and recovered a hidden pet.
- Desk Pets, Orchestrator, and Smooth Pets all appeared enabled in the native Extensions list in both themes. The candidate also installed and displayed its main-chat pet in the stock host without the window patch.
- A short native foreground comparison measured 4.3 ms p95 frame intervals with the overlay enabled and 4.6 ms with it disabled. Separately, the 30-minute Windows Chromium fixture at 60 Hz recorded 108,018 frames, a 17 ms p95 frame interval, and a 0.2 ms p95 draw submission. GitHub distribution is deferred for this local candidate.

Sources: [Desk Pets reference](https://github.com/ZiHao256/t3x-desk-pets/tree/01a06d1), [T3EX extension API](https://github.com/ZiHao256/t3code-extensions/blob/main/docs/writing-extensions.en.md), [T3EX publishing guide](https://github.com/ZiHao256/t3code-extensions/blob/main/docs/publishing.en.md).

### Windows local update 0.4.0

- The idle playmate is opt-in. Existing profiles require an explicit toggle to show it. The native Settings page uses per-agent rows, a subagent limit, and a visual pet library, with placement controls in their own section.
- The library has 45 delivered mascot assets and two original rigs. All 45 decoded in Chromium and passed a work-transition check. The four Desk Pets atlases play their authored actions with timed frame blending. Static source artwork uses procedural motion and the same interruptible scene transitions.
- A disposable Windows T3EX profile installed the ZIP through Extensions and rendered one default actor and all 47 library cards. Source attribution travels with the local ZIP.

### Windows local update 0.4.2

- The main actor stores one normalized home across mascot assignments. The displayed mascot's legacy home is carried forward once. Menu opening and dismissal leave the current position and do not request a greeting.
- Library previews animate only in view. The context menu's Switch pet action opens a hover, scroll, and keyboard preview picker. Cancel restores the committed mascot. The buddy has its own saved assignment.
- Paired routines alternate a high-five, a bow, and a synchronized hop. Disposable T3EX tests verified visible library animation, a working right-click without a greeting, preview cancellation, and exact position retention after confirmation.
