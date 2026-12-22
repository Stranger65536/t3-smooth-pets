# T3 Smooth Pets

The first implementation slice provides a passive window companion and a side-by-side comparison of the rigged and authored-frame animation pipelines. See [SPEC.md](SPEC.md) for the release requirements.

Open [prototype/index.html](prototype/index.html) locally to replay the shared sequence or the interruption sequence. Both use the same character design, placements, and event timing. Reduced-motion mode provides manual pose stepping. The current art and motion are for comparison.

For the in-app prototype, load this project as a local extension in **Settings → Extensions**. Stock T3EX displays the pet on the main chat route. The companion T3EX source change adds the window slot on T3 Code 0.1.17 and lets the pet persist in Settings and no-thread views. Use a disposable Windows profile when testing that host build. The pet follows work, wait, and error status when a main chat is active. Extension Settings switches between the two renderers. The overlay is passive in this slice and leaves pointer input to T3.

Run the dependency-free tests with `node --test` from the project directory.
