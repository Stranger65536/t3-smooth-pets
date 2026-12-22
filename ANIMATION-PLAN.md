# Production animation for T3 Smooth Pets

**Status**: Direction confirmed. Codex, Clawd, Moffy, and Dafeiyu get four distinct hero rigs first. Every catalog pet then gets a form-specific rig and individual quality review. Use layered 2D art, hand-drawn angles, silhouette changes, perspective, and occlusion while preserving the existing visual identities. Stage agent events theatrically by default and offer Quiet mode.

## Product spec

**Goal.** Make each mascot feel like a small character with weight, intent, and a recognizable personality. Preserve its silhouette and art direction while adding directional poses, convincing depth, responsive movement, and expressive reactions to actual agent activity. Keep the current home, picker, buddy, and assignment workflows.

**Experience.** A pet anticipates a turn, shifts its weight, takes a few steps, notices something, and settles. While an agent works, the character can concentrate, inspect, adjust posture, and recover its focus. When a subagent joins, the main pet acknowledges it and makes room. A confirmed completion can lead to a handoff or a quick shared celebration. A confirmed failure, cancellation, or interruption gets its own response. A new agent state can redirect a pet partway through a gesture. Opening a menu preserves placement and suspends unsolicited interactions during selection.

**Delivery boundaries.** Start with the Windows T3EX window scene. Preserve sprite import and reduced motion. Support offline 2D rendering. Runtime 3D, live animation generation, new agent actions, and narration of private task contents are outside this phase. Ambient interactions can be playful. Task handoffs and outcomes require matching host evidence.

**Release bar.**

- Every promoted mascot passes the same state and motion review at normal overlay size. Its gait, hover or bounce follows its form. Each state has a readable entry, sustaining behavior, interruption path, and exit.
- Across a ten-minute seeded replay of idle, work, wait, and rest, avoid repeating the same ambient beat back-to-back when another eligible beat exists. Use finite authored clips with varied timing, gaze, holds, and combinations. Repetition of natural cycles such as footfalls and breathing remains appropriate.
- At 60 Hz, aim for p95 frame interval ≤20 ms and p95 animation update ≤2 ms in the default scene. Verify main pet, buddy, and a crowd at the configured cap. Hidden scenes have no animation loop. Quiet mode suppresses ceremonies and background play while retaining status information. Reduced motion presents the same outcomes through stationary poses and brief fades.

## 1. Build depth into the art

Author front or near-front, three-quarter, side, and applicable rear silhouettes for the hero mascots. Give eyes, head, torso, limbs, tail, and accessories their own pivots and depth order where the design supports them. At a turn, change visible silhouettes and occlusion order as the body rotates. Use simple mesh or piecewise deformation for foreshortening and weight shifts, then use replacement drawings where a flat part would visibly distort. Drive contact shadows from actual foot, belly, or hover height.

Use pose-to-pose animation with anticipation, a readable beat, follow-through, and a settle. Offset secondary motion by a few frames so ears, tail, and props react to the body. Give each family a movement grammar such as a biped or quadruped walk, crab scuttle, floating bob, creature hop, or icon lift and settle. Codex can pivot and plant, Clawd can sidestep and lead with its claws, Moffy can bob and bank, and Dafeiyu can turn and settle with trailing hair or fabric.

Use a shared pose player with individual art and rig profiles. Keep authored sprite sequences for expressions, unusual angles, and moments where they look better at pet scale. Plain logos can use dimensional treatments that preserve their marks. Low-detail artwork may need original redraws before promotion. Track source terms and attribution per mascot before commissioning or distributing derivative art.

## 2. Separate intent from animation

Keep placement and pathfinding independent of the pose timeline. The renderer receives speed, heading, destination, contact surfaces, and action markers. Footfalls should follow traveled distance. Support takeoff, landing, turns, braking, obstacle hesitation, and short reversals with the existing protected regions. Use a reachable transition or a form-specific hovering action when a user places a pet over free space.

1. **Intent and priority.** User drag and menus take precedence. Agent attention and errors outrank ordinary work. Explicit interactions and justified lifecycle ceremonies can interrupt ambient behavior. Idle, roaming, sleep, and optional play run when space and the attention budget allow.
2. **Pose and contacts.** Blend from the current sampled pose and velocity when interrupted. Match gait or phase when compatible, lock planted feet when possible, and use authored transitions for extreme changes like curling into sleep. Paired clips use shared approach, contact, response, and release markers. Each participant reserves room. If either cannot reach the meeting point, use a distant acknowledgment.
3. **Variation.** Choose eligible beats using context, personality, recency, proximity, and cooldowns. Seed the selector for deterministic replay. Share broad motion grammar across rigs and give each character distinct poses, combinations, and timings. Discard optional beats during rapid state changes.

The first content pass should include several distinct ambient beats per major sustained state, plus natural short cycles that can overlap without synchronized resets. Track coverage in a clip matrix by mascot and action family. Add variations when visual review finds obvious repetition or a state is hard to recognize. Record authoring time and package size for each hero before estimating the remaining catalog.

## 3. Turn actual T3EX events into choreography

Today the overlay reads snapshots with work, attention, errors, current run status, and a subagent list. The visible roster currently keeps active children and can lose terminal information. Build an adapter that retains lifecycle transitions independently of rendering, using stable environment, thread, run, and child identities where available. Inspect provider-native and Orchestrator-routed payloads in disposable T3EX before assuming the same fields exist in both. If parent links, terminal outcomes, or event ordering are missing, add the narrowest read-only host signal proven necessary or use neutral motion.

| Evidence | Animation opportunity |
| --- | --- |
| Agent starts, works, or pauses for input or approval | Prepare, concentrate, reorient to the user, hold a readable waiting pose, and resume from the current pose |
| Confirmed delegation and child startup | Parent signals toward a planned entry point, child arrives with form-appropriate momentum, and both acknowledge before splitting into work |
| Child is observed active with no confirmed delegation edge | Child arrives and the main pet acknowledges it from a distance |
| Child asks for input or approval | Child looks toward the user and holds its attention cue while others continue |
| Confirmed completion | Child returns, transfers a result symbol or shares a compact celebration, then exits |
| Confirmed failure, cancellation, or interruption | Child shows a distinct recovery or departure beat. Parent notices briefly. Preserve the meaningful status cue |
| Child disappears, context changes, or a feed becomes stale | Release reservations and clear the child with a neutral exit or reconcile quietly |

### Default ceremony direction

Give verified events a readable beginning, peak, and settle. For delegation, the parent anticipates, signals to a known entry point, and yields space as the child enters with its own gait. Their eye lines meet before the child starts work. For completion, the finishing pet brings a visual result marker to a shared contact point. Vary the response among a handoff, high-five, bow, or brief celebration. For failure, let momentum fall away and give the child a recovery or exit beat. Cancellation gets a shorter acknowledgment and clean exit. Keep general work and idle motion beneath these peaks so the larger scenes retain their impact.

Prototype ordinary ceremonies in the 1–2 second range and allow up to 3 seconds for a clear group moment. These are presentation targets, independent of real agent state. Show status immediately and let interaction, errors, or new requests interrupt the scene. For simultaneous events, reserve the main pet for one ceremony at a time. Coalesce bursts into one group acknowledgment rather than replaying every event. Skip backlogs after restoring a hidden window. Keep the buddy’s ambient companionship independent of agent status.

## 4. Delivery and quality gates

1. **Proof of feel.** Produce one dimensional hero and one contrasting body type. Capture a turn, locomotion, work-to-wait interruption, deep sleep, delegation, and failure in native T3EX. Compare with the existing release at actual overlay size. Approve direction, art cost, and runtime budget together.
2. **Hero set and lifecycle.** Finish the four core mascots, event adapter, and shared choreography. Verify live runs and seeded replays for duplicate, missing, late, interrupted, and crowded events. Include drag, resize, quiet, reduced motion, switching threads, restoring a hidden window, and menu cancellation.
3. **Catalog production.** Batch the remaining mascots by body family. Build or adapt their profiles, review every mascot in the live preview and actual scene, and promote each once it clears the core state matrix. Keep imported sprite packs usable with a compatible motion tier.
4. **Polish and release.** Compare native captures at 100%, 125%, and 150% Windows scaling. Check stable contacts, readable silhouettes, theatrical default ceremonies, the quieter alternative, interruptible transitions, bounded memory and queue size, and no animation when hidden. Repeat the 30-minute soak and verify package size, install, and upgrade in a disposable profile.

**Review artifacts.** A reference reel per hero, an automated seeded playback harness with before/after captures, a per-mascot motion matrix, and native performance and lifecycle traces. Judge physical coherence separately from personality so an expressive clip cannot mask skating feet, a popping turn, or a false success cue.

| Review case | Pass condition |
| --- | --- |
| Stop, reverse, and interrupt a turn | No pose pop or unrequested movement of the saved home. During a marked planted contact, a visible foot drifts by no more than 2 CSS pixels in the nominal-size fixture. |
| Observe each major state without labels | Reviewers identify work, wait, and sleep from the pose and movement. Brief outcome actions remain distinguishable when played back-to-back. |
| Watch a seeded ten-minute activity sequence | No immediate duplicate eligible beat and no obvious loop restart across three reviewed seeds. The recorded intent and clip choice explain each visible reaction. |
| Arrival burst, duplicate completion, and missed terminal event | Cards and overflow reflect the latest roster, confirmed ceremonies play once, and an unconfirmed exit stays neutral. |
| Drag or hide either member during a paired action | Contact is abandoned cleanly, movement stays within protected geometry, and the other pet settles without a stale handoff or celebration. |
| Switch mascot while turning or interacting | The new character takes the same location and does not inherit joints or contacts that do not fit its body. Closing the picker restores the original mascot. |

**Trade-offs.** A sprite library preserves existing imagery but gets expensive to extend across every angle and interruption. A pure rig is flexible but can distort distinctive characters. Layered rigs with selective authored replacement frames use each technique where it produces the clearest result. Evaluate offline 3D reference for difficult turns if it improves the artwork.

**Production gate.** The rollout order, art direction, and default ceremony intensity are confirmed. Use the first native proof to establish concrete art cost, minimum clip coverage, and whether host changes are justified before scaling production across the catalog.
