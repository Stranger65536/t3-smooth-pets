# T3 Smooth Pets

T3 Smooth Pets provides animated window companions with saved homes. A single main pet roams near home and returns home to sleep. Enable an idle playmate to see greetings and high-fives. An active thread can show subagent pets and an overflow count. See [SPEC.md](SPEC.md) for the release requirements.

Open [prototype/index.html](prototype/index.html) locally to replay the shared sequence or the interruption sequence. Both use the same character design, placements, and event timing. Reduced-motion mode provides manual pose stepping. The current art and motion are for comparison.

Open [prototype/production.html](prototype/production.html) to replay the production renderer with Codex, Clawd, Moffy, and Dafeiyu side by side. Each lane can switch to any built-in mascot. The sequence includes heading changes, work, waiting, sleep, arrivals, completion, and recovery. The interruption sequence redirects the pet before its previous reaction has settled. Sustained acting holds idle, work, waiting, and sleep for a ten-minute review. **Next pose** also works with reduced motion.

**Task card and crumb hunt** previews the first two theatrical clips. In the extension, Codex plays the card sequence on verified delegation. A solo Clawd can investigate a crumb after a long idle stretch if there is room to take a step. Both sequences yield to higher-priority activity. Quiet mode and reduced motion suppress the illustrated effects.

Load this project as a local extension in **Settings → Extensions**. Stock T3EX displays the pet on the main chat route. The companion T3EX source change adds the window slot on T3 Code 0.1.17 and keeps pets available in no-thread views. Opening Settings hides and pauses the floating pets while library previews remain active. The pet follows work, wait, and error status when a main chat is active.

Drag the main pet by its body to set its home. Protected controls retain their pointer input. Press Escape to cancel the drag, or focus the pet with Tab and move it with the arrow keys. Shift increases the step size. The main pet keeps the same home across mascot changes and reloads, and remaps it when the window changes size.

Hover over a pet for the grab cursor. Left-click to say hi, or drag to move the main pet. Right-click opens the native Desk Pets-style menu beside the pet. Its Switch pet submenu previews mascots on hover or focus and applies the selection on click. Shift+F10 opens the menu from the keyboard. The main pet defaults to 100% size, starts returning home to sleep after 15 seconds of idle time, and can show up to five subagent pets by default. The idle playmate is opt-in. Smooth Pets suppresses the original Desk Pets overlay while it owns this window.

Extension Settings includes per-agent selection, reset, hide, pin, quiet mode, and controls for size, roaming radius, and sleep delay. It also accepts up to four legacy 1536 × 2288 PNG/WebP sheets under 2 MiB each. Visible library cards cycle through animation previews. Set the buddy mascot separately from the main pet. The pair alternates synchronized high-fives, bows, and hops.

**Main pet size** ranges from 65% to 1000% and also applies to the buddy. **Subagent size** ranges from 40% to 1000% and defaults to 80% of the base artwork size. For settings above 200%, the overlay scales pets down when space is limited and restores the selected size when it fits.

The library contains Clawd, Moffy, and Dafeiyu from Desk Pets, 40 mascots from the supplied pack, and two original companions. It includes 45 pets in total. Saved selections for the retired Desk Pets Codex mascot resolve to Codey. Icon mascots morph their outlines and gradients as they move. See [mascot attribution](MASCOT-SOURCES.txt) for the original asset links and usage notes.

Subagent arrivals, verified completion, failure, and cancellation have distinct staging. The parent acknowledges an observed arrival and signals delegation when the feed provides a matching parent. A child that disappears without a recorded outcome leaves neutrally. Quiet mode suppresses these ceremonies. Reduced motion keeps a stationary state cue. The default continues to show a single pet. Increase **Show at most** in **Subagents** to include child actors.

On Windows, run `./package-extension.ps1` to build the ZIP in `dist/`, then choose **Upload ZIP** in T3EX. Window-wide persistence targets the companion patch for T3 Code 0.1.17. Stock T3EX uses the main-chat overlay.

### Create and attach custom pets

Open **Pet library → Pet generation prompt**, or **Open pet creator** when you already have a draft. Enter a name and description, choose a style, then select **Copy refined prompt for pet generation**. Paste it into your model’s chat and attach your reference images there.

The prompt asks the model to analyze the reference anatomy and author a native layered pet with 21 required clips. A native `.t3pet` contains exactly the version 2 manifest, rig JSON, and a transparent layer atlas. The extension validates distinct motion, loop seams, sleep-to-wake continuity, document grips, visibility, and bounds before accepting it for review. Authoring code can produce those three files. Existing sprite packs remain available through **Import pet**.

For frame-by-frame animation, build a streamed version 3 pack from local WebM clips and select **Import pet pack** in the library.

```sh
python tools/pack-streamed-pet.py MyPet.t3pet --name "My Pet" --clip idle=idle.webm --clip work=work.webm
```

`idle` is required and supplies the animation for actions without a matching clip. `idle`, `idle-alt`, `walk`, `work`, and `wait` loop, and `idle-alt` is mixed into idle. A one-shot clip finishes before the pet returns to idle, `wake` and `recover` play when it leaves sleep or error, and greetings alternate with `greet-alt`. The pet keeps the old picture until the next clip is ready, then blends for 120 ms. Handoff clips are sped up to fit the handoff. Walks move at 16 px/s at 100% size (`--walk-speed`) and last a whole number of steps, so draw the walk with both feet down at its start and midpoint. `--loop-from sleep=4000` repeats only the part of a clip after that time, such as a breathing loop at the end of sleep or the middle of work after its setup. Add `--loop-to work=2800` to keep the rest of the clip as a closing movement that plays before idle. Reduced motion shows the first frame of a looping clip, the last frame of sleep and error, and the middle of other clips; `--still present=900` overrides that. Videos play muted, preserve their aspect ratio, and can use a transparent background when the host decoder supports it. Use tightly cropped WebM videos up to 3840 × 2160. Streamed packs use local browser storage and have no app-level duration or pack-size limit. The host’s disk quota and video decoder still apply. Export a reviewed draft to make a portable copy.

The version 3 container starts with the eight bytes `T3PET3\r\n` followed by a four-byte little-endian header length. The UTF-8 JSON header contains `schemaVersion`, `format`, `name`, `facing`, `behavior`, and a `clips` object that maps action names to byte lengths. The WebM files follow in the header’s clip order. Keeping each video as a contiguous byte range lets the player open one clip without decompressing the whole pack. This format is available through local file import.

When a local agent can write files, the prompt directs it to place a completed `.t3pet` archive and update `inbox/index.json` under the extension’s T3 output directory. The extension checks on startup and periodically while T3EX is visible. You can also select **Check pet inbox**. Review a result before adding it to your library. For a hosted model or an agent without write access, download the archive and use **Import pet**. The default build uses the existing desktop output and clipboard APIs, with system permission for copying the prompt.

The optional agent-enabled build (`./package-extension.ps1 -Edition Agent`) also supports direct dispatch on a host with the [local generation host patch](patches/t3ex-local-agent.patch). The prompt and inbox workflow works in the default build.

Open a local thread or draft, then choose a configured provider, model and project. **Supervised** is the default. Use the thread's approval flow if it asks to write to the job folder. **Auto** allows workspace writes on providers that support it. If the host's sandbox cannot write to the output folder, copy the brief and import the returned files. Each generation or revision uses the selected provider's quota.

Importing while the agent works is supported. Use **Review generated result** to move its output into your draft. **Stop watching** pauses output checks and keeps the generation thread available. To switch editions in the same profile, install the other ZIP over the current extension through T3EX. Replacement keeps the library, assignments and drafts. Uninstall removes data managed by T3EX. Streamed video files use separate browser storage and may remain until that site storage is cleared.

Review the result before **Add to library**. A layered pack can supply walk, sleep, and both document-handoff poses, with sprite-sheet playback for other actions. Invalid rig data can be dropped by choosing **Use sprite sheet instead**. **Replace artwork** preserves the selected pet's name, ID and assignments. **Export pet pack** writes a portable file containing the art and playback data. See [the custom pet contract](CUSTOM-PET-DESIGN.md) for pack structure and compatibility boundaries.

The [window overlay host patch](patches/t3ex-window-overlay.patch) is bundled as source. It applies to T3EX 0.14.1 (`f213d9b`) and was checked on the Orchestrator-enabled host source at `6c010c1`. Apply it in a separate T3EX checkout and use that checkout's Windows installer to prepare a disposable profile against the official 0.1.17 archive. The patch carries the [T3EX license](patches/T3EX-LICENSE).

## Renderer selection

The extension uses the rig. In Windows Chromium, the two fixture sequences sampled at 60 Hz gave 904 consecutive frame pairs per renderer. The rig held an identical silhouette for 11 pairs versus 647 for the authored frames, and its p95 silhouette change was 1.91% of the canvas versus 2.96%. These results repeated at emulated device scale factors of 1, 1.25, and 1.5. Both use a 2× backing canvas at those factors. Draw submission p95 was about 0.1 ms for the rig and 0.2–0.3 ms for authored frames. This measures one companion’s silhouette continuity and CPU submission, with shared scene positions controlled. Native display presentation and production-art authoring time remain follow-up checks. The authored-frame implementation remains available in the fixture.

Run the dependency-free tests with `node --test` from the project directory.

## License and release builds

Original Smooth Pets code and documentation are available under the [MIT License](LICENSE). Third-party mascot artwork follows its source terms in [MASCOT-SOURCES.txt](MASCOT-SOURCES.txt). The companion T3EX patches carry their upstream [license notice](patches/T3EX-LICENSE).

GitHub Actions runs the Node tests on Linux, macOS, and Windows, then builds and verifies both ZIP editions on `windows-latest`. Linux and macOS use the `smooth-pets-oracle` and `smooth-pets-mac` runners for pushes to `main` and pull requests from branches in this private repository. Fork pull requests, tag builds, and manual runs use GitHub-hosted workers. The workflow uploads ZIPs as build artifacts.

When a pull request merges into `main` in the private repository, CI builds both ZIPs with the next patch version. After all three platform jobs pass, the Oracle runner commits the version in `plugin.json`, pushes the matching tag, and publishes a GitHub Release with generated changelog notes and both ZIPs. Direct pushes and manual CI runs only test and build. The publishing job skips a build if a newer commit has already reached `main`. To retry an interrupted upload, rerun the failed publishing job.
