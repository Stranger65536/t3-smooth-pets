# Crisp, directional pet animation

**Status** · Confirmed. Preserve individual character styles and design distinct characters for logo-only mascots. Ship the Settings and clarity fixes first, review Codex, Clawd, Moffy and Dafeiyu, then release the remaining redraws in batches.

## Goal

Keep Settings clear of floating pets. Make each built-in mascot move with the continuous joints, weight shifts, and follow-through of Ember and Brook, with drawn angles that make turns feel dimensional. Maintain the Windows T3EX target, existing assignments and saved homes, and offline 2D rendering. Imported flat packs retain their existing compatibility path.

## Experience

- Opening native Settings hides the entire floating scene, including buddies, subagents, status badges and pet menus. Library previews inside Settings continue to animate. While Settings is open, suspend the floating scene clock and reconcile the latest agent status silently. Closing Settings shows the current state at the pre-Settings resting location, clamped only if the usable window has changed. Preserve the saved home and discard stale ceremonies. Cancel an in-progress drag safely.
- Roaming follows a heading, starts with a weight shift, maintains contact through forward travel, and settles through a brake and recovery. An interrupted gesture continues from the current pose and motion. Quiet and reduced-motion modes preserve state legibility and stationary alternatives.
- Every built-in character gets a reference sheet of defining features, proportions, and colors. Redraw visible parts with clear pivots and near/far draw order. Author front, front three-quarter, side, rear three-quarter and rear landmarks. Mirror only where handedness, asymmetric features, and lettering allow it. Add in-between drawings where the silhouette or occlusion changes abruptly. Turnaround assets also cover starting, planting, stepping or hovering, and settling. Ember and Brook provide the movement reference and get the same directional coverage check.

## Renderer

The current atlas path blends a frozen image of the outgoing pose over the incoming one and mixes neighboring cells. Separated eyes, limbs and ears can therefore be visible simultaneously. Multiple sampling passes can also soften their edges. Inspect these two effects separately at actual overlay size before assigning relative cause.

Interpolate joint transforms and trajectory continuously, then draw one coherent silhouette. Select discrete angle artwork at authored pose markers and keep contact landmarks registered across views. Use a dedicated in-between when the silhouette changes sharply. In the compatibility renderer, try shorter or eliminated whole-image blends and a single final raster sampling pass at the actual backing resolution. Evaluate crisp pixel-art sampling independently from smooth illustrated edges. Preserve directional artist choices rather than imposing a fixed frame count.

An expanded full-frame sheet is quick to prototype and works for a few accent poses. Full-frame blending also reproduces the current ghosting and multiplies the content burden for every action and angle. The recommended production path is layered redraws with selected angle cels, shared motion grammar per form, and individual silhouettes. A true runtime 3D renderer adds a different art pipeline and is outside this pass.

## Acceptance

- On Windows at 100%, 125%, and 150% renderer scaling, opening Settings immediately clears floating pets and their hit targets. No floating-scene frames run while hidden. Closing preserves the saved home and does not replay hidden activity.
- Review 90° and 180° turns in both directions, stop-and-reverse, work-to-wait, sleep and wake, and a paired interaction at default size. A frozen transition frame has one readable face and limb silhouette. A marked planted foot stays within the previous 2 CSS-pixel drift limit during its contact window.
- Validate every built-in continually through the same replay matrix. Confirm the original identity is recognizable and each form has an appropriate gait, hover, or lift. Compare before/after clips against Ember and Brook with labels hidden. Keep the existing 60 Hz p95 targets of 20 ms for frame intervals and 2 ms for default-scene draw submission.
- Review Codex, Clawd, Moffy, and Dafeiyu at overlay size after the Settings and clarity patch. Then complete and release the rest in body-form batches. Keep an art and attribution record for each mascot. Logo-only entries get original character silhouettes and recognizable color or emblem cues.
