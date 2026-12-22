# T3 Smooth Pets

T3 Smooth Pets provides animated window companions with saved homes. Ember and Brook roam near home, greet each other, high-five, and return home to sleep. An active thread can show up to three subagents and an overflow count. See [SPEC.md](SPEC.md) for the release requirements.

Open [prototype/index.html](prototype/index.html) locally to replay the shared sequence or the interruption sequence. Both use the same character design, placements, and event timing. Reduced-motion mode provides manual pose stepping. The current art and motion are for comparison.

Load this project as a local extension in **Settings → Extensions**. Stock T3EX displays the pet on the main chat route. The companion T3EX source change adds the window slot on T3 Code 0.1.17 and lets the pet persist in Settings and no-thread views. Use a disposable Windows profile when testing that host build. The pet follows work, wait, and error status when a main chat is active.

Drag the main pet by its body to set its home. Protected controls retain their pointer input. Press Escape to cancel the drag, or focus the pet with Tab and move it with the arrow keys. Shift increases the step size, and Enter gets its attention. The extension remembers the home across reloads and remaps it when the window changes size.

Extension Settings includes per-agent selection, reset, hide, pin, quiet mode, and controls for size, roaming radius, and sleep delay. It also accepts up to four legacy 1536 × 2288 PNG/WebP sheets under 2 MiB each. The built-in pair uses the rig, and imported pets play their own sprite frames.

On Windows, run `./package-extension.ps1` to build the ZIP in `dist/`, then choose **Upload ZIP** in T3EX. Window-wide persistence targets the companion patch for T3 Code 0.1.17. Stock T3EX uses the main-chat overlay.

The [window overlay host patch](patches/t3ex-window-overlay.patch) is bundled as source. It applies to T3EX 0.14.1 (`f213d9b`) and was checked on the Orchestrator-enabled host source at `6c010c1`. Apply it in a separate T3EX checkout and use that checkout's Windows installer to prepare a disposable profile against the official 0.1.17 archive. The patch carries the [T3EX license](patches/T3EX-LICENSE).

## Renderer selection

The extension uses the rig. In Windows Chromium, the two fixture sequences sampled at 60 Hz gave 904 consecutive frame pairs per renderer. The rig held an identical silhouette for 11 pairs versus 647 for the authored frames, and its p95 silhouette change was 1.91% of the canvas versus 2.96%. These results repeated at emulated device scale factors of 1, 1.25, and 1.5. Both use a 2× backing canvas at those factors. Draw submission p95 was about 0.1 ms for the rig and 0.2–0.3 ms for authored frames. This measures one companion’s silhouette continuity and CPU submission, with shared scene positions controlled. Native display presentation and production-art authoring time remain follow-up checks. The authored-frame implementation remains available in the fixture.

Run the dependency-free tests with `node --test` from the project directory.
