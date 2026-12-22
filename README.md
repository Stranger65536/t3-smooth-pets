# T3 Smooth Pets

T3 Smooth Pets provides an animated window companion with a saved home. See [SPEC.md](SPEC.md) for the release requirements.

Open [prototype/index.html](prototype/index.html) locally to replay the shared sequence or the interruption sequence. Both use the same character design, placements, and event timing. Reduced-motion mode provides manual pose stepping. The current art and motion are for comparison.

Load this project as a local extension in **Settings → Extensions**. Stock T3EX displays the pet on the main chat route. The companion T3EX source change adds the window slot on T3 Code 0.1.17 and lets the pet persist in Settings and no-thread views. Use a disposable Windows profile when testing that host build. The pet follows work, wait, and error status when a main chat is active.

Drag the pet by its body to set its home. Protected controls retain their pointer input. Press Escape to cancel the drag, or focus the pet with Tab and move it with the arrow keys. Shift increases the step size. The extension remembers the home across reloads and remaps it when the window changes size. **Reset pet home** is available in extension Settings.

## Renderer selection

The extension uses the rig. In Windows Chromium, the two fixture sequences sampled at 60 Hz gave 904 consecutive frame pairs per renderer. The rig held an identical silhouette for 11 pairs versus 647 for the authored frames, and its p95 silhouette change was 1.91% of the canvas versus 2.96%. These results repeated at emulated device scale factors of 1, 1.25, and 1.5. Both use a 2× backing canvas at those factors. Draw submission p95 was about 0.1 ms for the rig and 0.2–0.3 ms for authored frames. This measures one companion’s silhouette continuity and CPU submission, with shared scene positions controlled. Native display presentation and production-art authoring time remain follow-up checks. The authored-frame implementation remains available in the fixture.

Run the dependency-free tests with `node --test` from the project directory.
