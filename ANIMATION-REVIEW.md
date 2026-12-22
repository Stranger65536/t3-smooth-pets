# Windows animation review

The local T3 Smooth Pets 0.5.0 candidate targets T3 Code 0.1.17 with the T3EX window overlay. The production replay runs offline from [prototype/production.html](prototype/production.html).

## Art and motion

- The four heroes preserve the source sprites and have individually selected turn, sleep, and sustained-state expression cels. Codex has a quick, weighted pivot. Clawd keeps a low scuttle. Moffy lifts and banks. Dafeiyu uses slower turns and trailing silhouette motion.
- The 45 supplied mascots were rendered through 15 actions each. Contact sheets revealed seams between mesh bands and flipped lettering. The renderer overlaps the bands before blending and keeps emblem lettering facing forward. The two original companions continue to use the jointed renderer.
- The rendering check establishes that the atlas cells, poses, and transitions paint at normal pet size. The stance test measures the local foot model. Separate visual sign-off is still needed for every authored hero angle, native foot drift, and unlabelled state recognition across the catalog. The current revision reuses original angle drawings and shared form rigs.

Local review output is in `dist/production-review`. It includes the before/after hero poses, four hero videos, three full-catalog contact sheets, and the JSON clip matrix.

The local 0.5.1 art pass adds eight rear and rear-quarter paint-overs across Codex, Clawd, Moffy, and Dafeiyu. Upward travel blends toward these poses using the travel direction. Sideways travel preserves the existing gait. The other 344 hero atlas cels retain their visible pixels. The pose comparison and rendered rear views are in `dist/turnaround-review`. The 0.5.1 ZIP passed activation, lifecycle checks, and three renderer scale checks in disposable Windows T3EX. Native planted-foot measurements and independent state-recognition sign-off remain open.

The local 0.5.4 hero review replaces on-screen atlas rendering for Codex, Clawd, Moffy, and Dafeiyu with hand-drawn Canvas rigs in a shared rounded style. Each rig projects face and limb landmarks as the heading changes and draws its own coat, chassis, feathers, hair, or shell. It uses the same interruptible pose channels as Ember and Brook, with a distinct scuttle, planted walk, hover, or trailing hair. The former sheets remain source references. The current turntable and animation reel live in `dist/illustrated-review`. The artwork rendered in all 15 clip-matrix states, and the ZIP installed in disposable Windows T3EX. Approval of these four and the remaining catalog batches are still open.

The 0.5.5 review uses the original atlas geometry and palette as the starting point for the four heroes. Clawd keeps square corners, rectangular eyes, and the original leg gaps. Codex's helmet contours and terminal glyphs are treated separately. Moffy's blue horns, uneven fur and two eye colors come from the source cels. Dafeiyu retains the original hair, lace and costume details. The renderer continues to blend position and posture while showing one authored cel at a time. A reproducible offline trace tool is in `prototype/trace-hero-art.py`. The source comparison, replay reel and catalog matrix are in `dist/faithful-review`.

## Windows checks

The ZIP installed and upgraded from 0.4.2 in a disposable native profile. The overlay appeared in Settings at renderer scale factors of 1, 1.25, and 1.5. A pointer drag inside Settings saved a new home, and the home stayed in place when the selected provider changed to Claude. Right-click opened the pet menu without a greeting. A confirmation modal hid the overlay. All 47 native library previews painted and animated. All 47 could also be previewed in the active scene through the context picker. Escape restored the original pet.

Lifecycle fixtures exercised a confirmed delegation, child waiting, child failure and cleanup, child completion and cleanup, and parent completion. Unit coverage includes missing terminal snapshots, duplicate and late events, quiet-mode suppression, interrupted paired motion, reduced-motion clock behavior, and a protected-control detour home.

The authorized GPT-6-Luna run exercised the production ZIP with one real Codex subagent. The overlay showed startup, work with the child, and return to idle. The recorded child data contained a matching parent thread and run plus a parent node. That evidence supports the provider-native delegation signal. Read-only lifecycle traces retain status and field names without prompt or response contents.

Six-second native samples measured p95 frame callback intervals of 4.3–4.4 ms with one pet, a pet and buddy, and a 15-child feed. The full-size crowd reached the 11-actor cap and displayed `+5` for the remaining children. A smaller Settings layout placed seven actors and displayed `+9`. These samples ran on a display producing callbacks near 240 Hz.

The 30-second, single-actor replay at 60 Hz measured a p95 frame interval of 17 ms and a p95 JavaScript draw submission of 1.4 ms. The four-hero transition replay ran for 30 minutes and submitted 108,016 frames, with a 17 ms p95 interval and 3.7 ms p95 draw submission. These measurements describe renderer cadence and CPU submission. Native compositor presentation timing is a separate measurement.

A separate 30-minute soak cycled through sustained idle, work, waiting, and sleep while all four hero rigs animated. It submitted 108,019 frames with a 17 ms p95 interval and 5.5 ms p95 draw submission across the four actors. Four memory snapshots showed one document, one frame, 1,252 DOM nodes, and 0.89–1.04 MB of used JavaScript heap. The browser stayed visible for both soaks.
