# Mascot-specific handoffs

## Release contract

When a linked subagent appears in the current thread, the sender visibly passes a task and the receiving mascot emerges or enters using motion suited to its body. Give every shipped mascot its own send and receive direction. The real subagent status stays available from the first snapshot, including when its opening animation starts later. Keep the existing status, seat assignment, pet home, selection, and overflow rules. Use the Windows T3EX Canvas renderer and its existing animation clock.

The pet library opens a preview when any part of a card is activated. The explicit **Assign pet** action still controls assignment. Its **Handoff** preview uses the same choreography as the overlay, with an optional receiver selector that defaults to a compatible catalog mascot. Sleep, success, failure, and cancellation retain their existing status cues.

## Shared timing and placement

1. **Recognize.** Keep a stable pair for each provider-linked new child event, keyed by thread scope and event identity. First snapshots, history, and children with unverified linkage appear normally in their seats. When a linked child has a safe seat, choose the sender's authored beat and the receiver's entrance. Capture the sender's facing and emission point once so the effect stays coherent.
2. **Anticipate and transfer.** The sender leads with its own pose or prop. Start with roughly 120–240 ms of anticipation, 80–160 ms for unmistakable release, and 280–500 ms of receiver travel. Author exact timing per mascot. Use shared easing primitives with an impact frame, a readable silhouette, and a brief follow-through.
3. **Reveal or enter.** An emergence needs a plausible aperture or foreground cover, a clear swept path, and space for the full receiver silhouette at reveal completion. Use back art, a small receiver reveal, and a foreground occluder driven by one normalized timeline. In the adjacent version, the prop reaches a clear mark near the child seat, and the receiver takes a short form-specific entrance. If both paths are constrained, show the receiver directly at its safe seat with a brief stationary acknowledgment.
4. **Settle and release.** Finish at the computed child seat and hand over to the latest actual queued, working, or waiting action. Use the landing behavior of the receiver. Keep the sender's home and pin state stable. The full beat should usually complete within 0.8–1.2 seconds, with a ceiling of 1.38 seconds.

Ship one authored sender profile and one receiver profile per mascot. Pair them at runtime through a release point, timing window, and compatible reveal type. This covers 1,980 ordered distinct pairs and 45 same-mascot pairs without writing a separate timeline for each pair. Nearby-only staging was considered for placement simplicity. Fully authored emergence was considered for silhouette variety. The hybrid reserves drawn keys for openings and covers that materially change the silhouette.

## Per-mascot direction

**Reveal** is a candidate for emergence. **Nearby** uses the sender's prop or motion to mark the new agent's entrance. Both use the receiving mascot's row for the travel and landing.

| Mascot | Sender beat | Receiver entrance |
|---|---|---|
| Codey | **Reveal.** Catch the existing task card, then offer it edge-first. Its flip creates a brief cover at the seat marker. | A terminal blink precedes a mechanical step-out. A short shoulder settle closes the beat. |
| Archive Clawd | **Nearby.** Plant the original short legs and twist a rectangular side block to flick a paper tab along the floor. | Two short sideways scuttles and a rectangular weight shift. |
| Copilot Robot | **Reveal.** Visor lights sweep out to a shallow projected doorway. | Projected scan resolves into the visor silhouette, then the chassis settles with a measured dip. |
| Kiro Ghost | **Reveal.** Pull one edge of its sheet into a curtain that parts with a soft wisp. | Drift through hem-first, then recover the rounded ghost silhouette. |
| Cline Robot | **Nearby.** A deliberate head tilt sends a compact antenna pulse to the seat. | A rigid boot-up bounce with an antenna overshoot. |
| Roo Kangaroo | **Reveal.** Brace on the tail, open the pouch edge, and toss a folded task slip. Small compatible receivers can emerge from the opening. | Hind legs extend in one low spring. Tail counterbalances as the feet plant. |
| Flying Goose | **Nearby.** One downstroke releases a feather that arcs to the seat. | Short bank, wings fan to brake, feet extend and touch down. |
| Cursor Calico | **Nearby.** One forepaw bats a folded slip. Follow it with the eyes and then the tail. | Crouch into a pounce, forepaws land before hind paws, tail catches the balance. |
| Cloudling | **Reveal.** Split a cloud puff into a soft gap, then draw the edges back together. | A puff condenses into the familiar outline and floats into place. |
| Waddly Duck | **Nearby.** Nudge a round task bubble with the bill and fan one attached wing at release. | Two alternating webbed steps with a bill-first balance check. |
| Running Whale | **Reveal.** Breach and leave a low splash curtain at the surface. | Dive through the crest of a wake, then settle as the ripples flatten. |
| Pixel Lobster | **Nearby.** Stamp a rectangular task tile with a short side block and slide it to the landing mark. | Two short sideways steps led by the original rectangular shape. |
| TRAE Robot | **Reveal.** The pixel face draws a green doorway one segment at a time. | Draw its frame from the bottom up, then snap the screen to attention. |
| CodeBuddy | **Reveal.** Cup a small light near the chest and let it open into a narrow comet ring. | Unfurl out of the ring with a tilt and a soft rebound. |
| Hermes | **Nearby.** Take a planted courier step and pass a sealed note with a single arm arc. | Land one foot, follow with the other, and let the trailing silhouette settle. |
| Pi Panda | **Nearby.** Roll a bamboo task tube between its forepaws and give it a push. | A low rolling step into two planted paws, then a small head check. |
| Azure Dragon | **Reveal.** Coil around a pearl and open a ring of mist with the head leading. | Head exits first, body follows in a diminishing S-curve. |
| Kimi | **Nearby.** Plant the lower strokes of the K as feet and tap out a small blue beacon. | Step onto the diagonal stroke, transfer weight, then come upright. |
| Qwen | **Reveal.** Separate the three original blue pieces evenly around their center. Open and close the existing negative space. | Bring the three pieces into lockstep and settle the original mark without reshaping the lobes. |
| Windsurf | **Nearby.** Flex the continuous W into a short wave that carries a task glint. | Surf the crest into position with a single decreasing bend. |
| Desktop Whale | **Reveal.** Roll sideways and push a gentle, wide ripple curtain across the surface. | Surface slowly on a shallow arc and settle with a soft fluke beat. |
| Blue Whale | **Reveal.** A powerful fluke stroke sends a tall but brief splash off the shoulder. | Surface head-first with a deeper tail trailing behind and a compact splash at contact. |
| Pi (icon) | **Nearby.** Keep the pi mark connected as it dips and stamps a round task seal. | The two stems settle one after the other under the upper bar. |
| Antigravity Color (icon) | **Reveal.** Ease the connected colored arch open while its gradient follows the curve. | Drift through the arch and ease up to its emblem height, with an unbroken silhouette. |
| Openclaw Color (icon) | **Nearby.** Twist the little rectangular ends in place and pop out a two-tone tile. | Slide sideways into color alignment with the original compact silhouette. |
| Dewey | **Nearby.** Gather one bead and send it rolling along a curved wet track. | Drop into a squat, rebound once, and leave one fading puddle ring. |
| Fireball | **Reveal.** Curl the fire around a single ember. Its opening travels upward as the ember releases. | Draw a compact flame from a moving spark, then flick the tip back into silhouette. |
| Rocky | **Nearby.** Rock forward and knock a small task shard free at ground level. | Tumble a quarter turn, hit on a corner, then settle flat with short dust. |
| Seedy | **Reveal.** Tip a seed capsule open and let a sprout mark the release. | Lift from the capsule rim, unfold, and return the leaves to their normal pose. |
| Stacky | **Reveal.** Offset the upper block to make a slot, release the task, and restack. | Drop the lower block into alignment ahead of the upper ones. |
| Bsod | **Reveal.** A blue-screen strip rolls down to expose a working aperture. | Resolve in two clean scan passes and land with a short monitor tilt. |
| Null Signal | **Nearby.** Send three small interruptions along the rim that converge into one clear marker. | Resolve from a single edge trace plus a steady core. Keep a readable outline throughout. |
| Clawd Thinking | **Nearby.** Hold a compact thinking pose and turn a thought tile toward the receiver. | A short scuttle followed by a distinct still head beat. |
| Clawd Typing | **Nearby.** Use the existing typing gesture to output a small task slip. | Scuttle sideways to the slip and tap once, with short legs and rectangular ends. |
| Clawd Building | **Reveal.** Slot a pair of small blocks together into a task hatch. | Step through the low side after the last block seats. |
| Clawd Headphones Groove | **Nearby.** Do a visible two-beat head nod and flick a pulse out on the second beat. | Match the second beat with a short scuttle and a headphone follow-through. |
| Clawd Juggling | **Reveal.** Catch two balls and send the third on a low arc with a pocket of cover at its catch point. | Scuttle into the catch and stabilize with a short body counter-tilt. |
| Cursor (icon) | **Nearby.** Pivot at the tip and trace a small snap-line to the landing mark. | Draw in from the tip and rotate into the original angle. |
| Gemini Color (icon) | **Reveal.** Expand the star's existing center into a brief light opening, then draw it closed smoothly. | Resolve through four eased points with the gradient continuous. |
| Opencode (icon) | **Reveal.** Light the existing hollow center and ease the surrounding contour back after the transfer. | Rise through the hollow as one intact mark, then settle square. |
| Clawd | **Nearby.** Dip the body once, twist a short rectangular end and pass a task tile at body height. | Use the original leg count and short side-step cadence, then plant flat. |
| Moffy | **Reveal.** Gather a small tuft of starlight and push it toward the receiver, with a new foreground tuft pose for cover. | Bounce out in one soft arc with tuft follow-through. |
| Dafeiyu | **Reveal.** Lead with the eyes and one hand, then sweep a sleeve across a brief ink ribbon. | Step out with a clearly planted foot and natural sleeve and hair drag. |
| Ember | **Nearby.** Scrape a paw and roll a warm task spark forward, then perk the ears. | One low hop with a four-paw landing and a warm dust fleck. |
| Brook | **Reveal.** Brush a paw and send a blue dew arc that briefly covers the opening. | A softer hop with a blue dew splash and delayed ear tips. |

Imported mascots use an adjacent entrance and the local animation frames they provide. A generic paper slip provides a legible transfer with unfamiliar art. Label names, colors, frame geometry, body parts, and major silhouette choices remain grounded in the bundled artwork.

## Interruptions and acceptance

- **Safety.** Check the receiver's full scaled footprint and motion path against viewport bounds, protected controls, and occupied seats. Test narrow windows, zoom, both directions, and large sender or child sizes. A blocked rehearsal resolves to a safe seat or overflow. Resize, drag, or a changed fit cancels or settles the beat from its current position. Effects never intercept pointer input.
- **Timing.** With multiple children in one update, give one visible pair the full beat. Others use compact arrivals, and off-screen overflow consumes no effect work. Child completion, failure, or cancellation preempts the entry on the next update. Duplicate snapshots and thread switches do not replay stale beats.
- **Accessibility.** Reduced motion shows the child immediately at its seat with a static cue where appropriate. Quiet mode suppresses ceremony effects. Keep a single status announcement for the true lifecycle state and keep previews keyboard reachable. The card is one focus stop and an imported pet's Remove control is separate.
- **Visual checks.** Each of the 45 shipped pets has an explicit send and receive record. Verify each sender once, each receiver once, hero-to-hero and cross-form pairs, same-mascot pairs, both arrival placements, and still poses in Windows T3EX. Review anticipation, release alignment, visible silhouette at emergence, and grounded contact frame by frame.
- **Budget.** Use the existing shared clock, bounded particle effects and cached vector/bitmap art. Target 60 fps in representative Windows runs with one main pet and five visible children. If the full beat regularly exceeds the frame budget, simplify its layering or effects before increasing the limits.
