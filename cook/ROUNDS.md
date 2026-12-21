# Cook ledger: DocDrop

Copy this to `cook/ROUNDS.md` at the start of a run. Keep the header current. Add one round entry per round, newest at the bottom. Label every number as measured or eyeballed.

Started: 2026-12-21 03:31 local
Time: floor 8h | cap none
Bar: composition 9 | light 9 | color 9 | materials 9 | detail 9 | motion 9 (of 10) | smoothness 60 fps measured
Calibration offset: none yet
Usage: 5h window, about 20% per hour, never 100%
Gate: stills approved no | final deploy not started
Best so far: none yet

## User feedback, mid-run
- 2026-12-21 "change the colour palate to something richer looking" | open (round 7)

## Decisions

Made without asking, one line each.
- 2026-12-21 03:31 Took intake defaults, because the user did not answer and invoked /taste-skill next (read as: go, use taste).
- 2026-12-21 03:31 Opening: taste "manifest" with Public Sans; story sequence adapted to file in, outcome out, because the taste tool drew afterimage/manifest for this offer.
- 2026-12-21 04:31 Clock check: rounds 2-8 had guessed times in this ledger; they were wrong and now read 'time not measured'. Elapsed at 04:31: 1h.
- 2026-12-21 03:31 Build a fresh app in src/v2 and keep old code untouched, so earlier versions stay recoverable.

## User feedback inbox

Exact words. Close an item only when a still or clip proves it.
- "modern gui with realistic illustrations and animations ... one of a experience" | open
- "Dark and premium" | open
- "use logos wisely" | open
- "animation should be smooth like butter" | open
- "i dont like this, so do something new from scratch" (the evening desk) | open


## Round 01  (2026-12-21 03:41)

Focus: first full build of the v2 site (opening with the glass slab, live reading, upload rules, catalogue, closing, footer).
Changed: new `src/v2` app; Intake3D glass slab over a solid lime light wall the glass refracts; pdf.js reading; rules parser; harness `cook/shoot.mjs`, `cook/perf.mjs`, `cook/sbs.py` (no ffmpeg on this machine, so a Python side-by-side replaces the skill script).
Critics: 3 fresh-context (2 Opus, 1 Sonnet). Median per shot (eyeballed, 0 to 10), comp / light / color / materials / detail:
- S01 6 / 5 / 6 / 5 / 5
- S02 6 / 5 / 6 / 5 / 5
- S03 6 / 4 / 6 / 5 / 5
- S04 6 / 3 / 5 / 5 / 6
- S05 6 / 5 / 5 / 5 / 4
- S06 5 / 5 / 6 / 5 / 5
Motion: not scored this round.
Measured: 60 fps median, p95 16.8 ms on desktop 1x, desktop at 4x CPU and phone at 4x CPU (hero idle, sample drop, full-page scroll). Long frames over 25 ms: 2 to 3 at 1x, 0 at 4x. Console errors: none.
All three critics agree: the page inside the glass reads as a grey wireframe; the lime light is a boxed blob clipped by the canvas; the chrome wordmark reads as WordArt; the catalogue has no light; file tags are candy colours; "Ready to upload" lime slab is too loud; phone opening pushes the action below the fold.
Rejected critic ideas (slop bans in the brief): eyebrow labels, badges, glow rings, announcement pills.
Next focus: materials and light of the hero object (real paper, contained rim light, glass bevel, contact shadow), then the closing mark, the catalogue light and the phone opening.

## Round 02  (time not measured)

Focus: hero materials and light (all three round 1 critics named them weakest).
Changed: `src/v2/doc.ts` draws real typeset pages (lease, offer letter, notes, ID page, bill, transcript, slide, receipt photo, spreadsheet) with a scanner pass for scans; page drawn sharp over the glass with one diagonal sheen; asymmetric studio light; lime light wall pulled behind the slab and the canvas edges faded so the light never meets a hard edge; real poster for no-WebGL; neutral file tags with a colour dot; upload-rules panel with before and after values; catalogue counts; CSS-chrome wordmark; real footer; phone opening fits above the fold.
Critics: 3 fresh-context (2 Opus, 1 Sonnet). Median, comp / light / color / materials / detail (eyeballed):
- S01 7 / 6 / 6 / 5 / 5
- S02 7 / 4 / 6 / 6 / 6
- S03 6 / 4 / 5 / 5 / 5
- S04 7 / 3 / 5 / 4 / 6
- S05 6 / 4 / 5 / 4 / 4
- S06 6 / 5 / 6 / 4 / 4
Measured: 60 fps median, p95 16.8 ms, 0 long frames on desktop 1x, desktop 4x CPU, phone 4x CPU. Console errors: none.
Weakest: light below the hero (no object, faint green washes read as stains), CSS chrome still reads as WordArt.

## Round 03  (time not measured)

Focus: light and materials below the hero, then the motion pass the user asked for ("use them": Emil's skills).
Changed: offline three.js renders in `cook/render/` (glass file tiles for the catalogue, `public/tiles.jpg`; metal wordmark with a studio horizon, `public/docdrop-metal.webp`); green washes removed; reading framed as one surface; glass pulled toward the headline; closing button under its line; phone button full width, "drop it anywhere" hidden on touch.
Motion review (review-animations, choreograph, interrupt-ui): one entrance per container (panel fades 200 ms, page leads, top pick next, rest together); popLayout instead of wait; uneven offsets instead of uniform stagger; hero button no longer waits 0.62 s; progress bar linear; Fix-all timers cancel on edit; auto-scroll waits for the page to land and never steals a scroll; pointer tilt off under reduced motion; falling page clipped at the slab's top edge so it slides in like a slot.
Measured (cook/motion.mjs): quick switching leaves 1 reading mounted, last click wins; editing rules mid-fix leaves only truly passing rules green; wheel during drop keeps the user's scroll (y 120). Frame rate 60 fps, p95 16.8 ms, 0 long frames on all three profiles.
Critics: 3 fresh-context (2 Opus, 1 Sonnet), run as a 3-agent workflow. Median, comp / light / color / materials / detail (eyeballed):
- S01 7 / 6 / 6 / 5 / 5
- S02 7 / 5 / 6 / 6 / 7
- S03 6 / 4 / 5 / 5 / 5
- S04 7 / 5 / 5 / 5 / 6
- S05 5 / 4 / 5 / 3 / 4
- S06 7 / 5 / 6 / 5 / 5
Weakest (all three): the metal wordmark reads as grey clay or WordArt; the lime light sits lopsided on the right bezel.
Decision: drop the 3D wordmark; close with type and one diagonal light instead.

## Round 04  (time not measured)

Focus: S05 closing (materials 3) and S03 light, from round 3 critics.
Changed: metal wordmark dropped; closing is a type headline "Drop the next one." under one soft diagonal light, with the button and "Try a sample" under its line. Upload rules: numbered tags show each rule read from your text, the same numbers sit on each check, the ready state is a dark surface with a crisp lime edge. Hero light centred behind the slab and dimmed, lime kicker lowered. Poster regenerated.
Measured: 60 fps, p95 16.8 ms, 0 long frames on all three profiles; interruption checks unchanged (1 mounted, last click wins, edits cancel fixes, user scroll kept). Console errors: none.
Critics: 3 fresh-context (2 Opus, 1 Sonnet). Median, comp / light / color / materials / detail (eyeballed):
- S01 7 / 6 / 6 / 6 / 6
- S02 7 / 4 / 6 / 6 / 7
- S03 6 / 4 / 5 / 5 / 5
- S04 6 / 5 / 6 / 5 / 6
- S05 6 / 4 / 5 / 5 / 4
- S06 6 / 4 / 6 / 5 / 5
Weakest (all three): light. One saturated lime glow is the only lighting move, lopsided on the slab, a blob behind the tiles, with visible banding rings; mid-page panels have no surface depth.

## Round 05  (time not measured)

Focus: light, from round 4 critics (one lopsided lime glow with banding was the only lighting move).
Changed: hero light is a per-pixel gaussian, dithered (no 8-bit rings), paler, centred behind the slab. Catalogue art is now an offline three.js render of a real pile of printed pages (spreadsheet, slide, photo print, offer letter) under one soft key light with VSM soft shadows, no glow (`cook/render/pile.ts`, `public/pile.jpg`). Closing headline two-tone and lighter, with the glass echoed on the right. Reading panel lit from the top, featured pick raised, repeated "why" lines removed, plainer subtitle. Rules: presets as "Try" links, parsed tags tinted, ready state is a status line. Tool rows: description under the name, output as "→ PDF". Phone: nav action becomes secondary. Footer: bottom line with year and "Runs in your browser".
Measured: 60 fps, p95 16.8 ms, 0 long frames on all three profiles; interruption checks unchanged. Console errors: none.
Critics: 3 fresh-context (2 Opus, 1 Sonnet). Median, comp / light / color / materials / detail (eyeballed):
- S01 7 / 6 / 7 / 6 / 5
- S02 7 / 5 / 6 / 6 / 7
- S03 6 / 4 / 5 / 5 / 5
- S04 6 / 6 / 6 / 6 / 6
- S05 7 / 6 / 6 / 6 / 5
- S06 6 / 6 / 6 / 5 / 5
Weakest (2 of 3): S03, the rules checker: flat form panels, no light, nothing showing rules turn into checks. Next: the hero slab still reads as a flat rounded rectangle with a pasted page.
Next focus: S03 in depth.

## Round 06  (time not measured)

Focus: S03 in depth (weakest three rounds running).
Changed: the upload-rules checker is one lit diagram: numbered rule from your text → check → your file's value, joined by lines that turn to the accent when fixed; old values struck through, new ones lit; a before → after file card with a real page thumbnail; a dot field and top light on the panel; textarea one line; phone layout stacks the after-file under the before.
Measured: 60 fps, p95 16.8 ms, 0 long frames on all three profiles; interruption checks unchanged. Console errors: none.
Critics: 3 fresh-context (2 Opus, 1 Sonnet). Median, comp / light / color / materials / detail (eyeballed):
- S01 7 / 6 / 6 / 5 / 5
- S02 7 / 6 / 7 / 7 / 7
- S03 7 / 5 / 7 / 6 / 6
- S04 7 / 6 / 6 / 6 / 6
- S05 6 / 5 / 6 / 5 / 5
- S06 6 / 5 / 6 / 5 / 5
Weakest (all three): the hero glass slab: doubled outline strokes, a thick bezel, a flat white page that glares, and the same object reused at the close.

## Round 07  (time not measured)

Focus: user feedback "change the colour palate to something richer looking" (beats critic priorities), plus the slab notes.
Decision: ink and amber. Base #0b0d12 with lighter ink layers (#12151d, #1a1e29) instead of flat grey on black; warm ivory text #f4f0e8; amber-gold light #f2b66d replaces lime everywhere (glass light, success states, rendered pages). Lime removed.
Also: user feedback "dont you think the text looks aislop" (screenshot of the upload-rules box). Rewrote all copy with taste-copywriting and unslop: headline says what it is, rows read as sentences (rule · verdict · value), the fix button names the actions ("Compress and resize"), the ready state uses the portal's own name, no placeholders, headings 630 → ~550 weight. Page re-rendered in the new light; slab thinner; closing glass echo dropped.
Measured: 60 fps, p95 16.8 ms, 0 long frames on all three profiles; interruption checks pass (check script updated to the new rows). Console errors: none.
Critics: 3 fresh-context (2 Opus, 1 Sonnet). Median, comp / light / color / materials / detail (eyeballed):
- S01 6 / 6 / 6 / 5 / 5
- S02 7 / 5 / 6 / 6 / 6
- S03 6 / 4 / 6 / 5 / 6
- S04 6 / 5 / 6 / 6 / 6
- S05 5 / 5 / 5 / 4 / 4
- S06 6 / 5 / 6 / 5 / 5
All three: cool navy base fights the warm amber and turns it muddy; glows read as smears, not light; the white-then-grey two-tone headline, "sorted by your file", "No account, nothing to install" and "101" repeated read as generated. Concrete tool descriptions praised as the tone to keep.

## Round 08  (time not measured)

Focus: one temperature (warm black, cream paper, saturated amber used rarely), sourced light instead of glow blobs, the last generated-sounding copy, and a real drop zone to close.
Changed: warm black #0d0c0b, cream text and paper, saturated amber #f5a33c; glow blobs removed (body wash, catalogue wash, closing beam); slab rim from a hard top-left softbox, smaller backlight; one-colour headlines; copy rewritten again (hero "Drop a file. Get the right tool first.", reading header describes the file, footer "never leave it", families renamed, rows are the buttons); a dashed drop zone at the close (the whole page takes drops); pass vs change marks differ; phone header button removed, secondary button added.
Measured: 60 fps, p95 16.8 ms on all three profiles (2 long frames on desktop 1x during the drop, 0 elsewhere); interruption checks pass. Console errors: none.
Critics: 3 fresh-context (2 Opus, 1 Sonnet). Median, comp / light / color / materials / detail (eyeballed):
- S01 7 / 6 / 6 / 6 / 5
- S02 7 / 6 / 6 / 7 / 6
- S03 6 / 5 / 6 / 6 / 6
- S04 6 / 6 / 6 / 6 / 6
- S05 5 / 4 / 5 / 4 / 4
- S06 6 / 6 / 6 / 6 / 5
All three: closing has no light and the dashed box is a stock upload pattern; brown plus saturated orange reads muddy, orange overused on status; hero glow reads as a lens hotspot; copy tics left: two-beat tagline, staccato three-sentence lines, "the tools it needs" said three times, vague "it".

## Round 09  (2026-12-21, finished 04:40 by the clock)

Focus: palette to black and brass (neutral graphite base, brass used once per screen, quiet success), closing gets a real object (the page mid-drop into the glass), last copy tics.
Changed: black and brass (graphite base #0b0b0c, ivory text, brass #d8a85c once per screen), neutral file-type dots, quiet success (outlined, brass check), wider dimmer backlight with a cool rim instead of the hotspot; closing is a headline beside a still of the live hero mid-drop (`public/drop-still.jpg`); copy: "Drop a file to see what you can do with it", one-line sample note, "Check your file against the upload rules", "Another file? Drop it anywhere on this page / Nothing is uploaded. Close the tab and it's gone."; example chips; brass focus ring; headline measure fixed to 3 lines.
Measured: interruption checks pass; console errors none. Frame rate not re-measured this round.
Critics: not run (paused while the user decides how long to keep cooking).
Also: Impeccable design hook installed on the user's go-ahead.

## Ship  (2026-12-21)

User approved round 9 ("Approve and update"). Gate: stills approved yes.
- Private artifact "DocDrop: realistic draft" updated (replace) to version 1797808128-3451, built from `src/v2` with `vite build`; unused leftovers (desk posters, chrome and metal wordmarks, tiles) left out. Earlier versions stay in the artifact's history.
- Checked on the built files served locally: a real 3-page A4 PDF went through the file picker, pdf.js read it (3 pages, A4, text layer, real thumbnail), ranked tools appeared, the WebGL hero rendered, no console errors. Not checked inside claude.ai itself (the artifact link cannot be opened from this machine).
- Figma: board "Round 9 · Black and brass (approved)" (node 10:8) with the six stills, file wh4Bxga5MrMnOlP82zBqUn.
- Bar not reached: last critic medians 5 to 7 of 10 against a bar of 9. Run stopped at the user's call about 1h10m in, below the 8h floor.

## v3 Round 01, professional light site  (2026-12-21)

Decision: /cook was run again for the light site (`src/v3`). The v2 ledger above stays as the record of that shipped run. v3 rounds are logged here with the user's own notes as the brief, and no fresh intake.
User feedback addressed: "illustrations… you can do better" (3D spots replaced by twelve live HTML previews); "remove all the tacky lines" (hero grid removed); upload-rules section "of no use" (removed); "Works with" icons "working and clickable" (six format buttons, each opens a picker for that type); "remove try sample" (removed); "give a dropbox first… suggestions follow… most relevant" (drop box is the first thing on screen, and the top pick now shows its reason, with new rules for big photos, iPhone photos and long PDFs); "remove this 101 and how it works" (both removed); "animations… smooth… interactive and attractive" (see below).
Motion: a spring-smoothed light follows the pointer in the drop box; its dashed border flows on hover and faster when a file is dragged in; the format icons fan up in a wave on drag; a reading sweep while a file is read; results land in order (facts, then a spring on the top tool, then the rest); each tool card acts out its tool on hover (bars shrink, files merge, pages split, signature draws itself, text highlights, lock turns, image scales), or plays once in view on touch screens. Transform/opacity only, one ease-out curve, hover gated, reduced motion respected.
Measured: board-test passes (search, pickers with the right accept lists, real PDF read, HEIC top pick "HEIC to JPG" with its reason, no phone overflow, no console errors). Frame rate not measured this round.
Critics: not run.
Shipped: private artifact "DocDrop: professional light draft" updated to version 1797811333-d148.

## v3 Round 02  (2026-12-21)

User feedback addressed: "give option here for all tools" (See all 101 tools opens a grouped list with family tabs and a filter); "filters like pdf related, image related" (tabs All tools, PDF tools, Office tools, Image tools, Summarise and translate); "also look for spacing" (file-type buttons in equal 96px columns; every hero, grid and card gap on the 4px grid; sections 40px top and bottom, 32px on phones); "do something for that all white background" and "make it look like rich" (tinted page with a slow tonal shift, deeper teal #0b5f54, a deeper mint hero, Popular tools on its own edge-to-edge band, layered teal-tinted shadows, the privacy panel as the one deep band). Paper grain was considered and left out (trend look, adds weight).
Fixed from the design hook: side-tab accent on the top pick replaced by a full border; unused hero-preview styles removed.
Measured: board-test passes; every tab filters correctly (101 / 46 / 34 / 18 / 3); interrupt checks pass (5 fast clicks end open, closing mid-open reverses from where it is, fast tab switches end on the last); with 4x CPU slowdown the drop box pointer light, drag-over and card hovers hold p50 16.7 ms and p95 16.8 ms with no long frames. Taste check: no contrast issues; left as is: depth under 8 sections (user asked to remove two), weight 4.6 MB (dev server, unminified), scattered labels (they are the format buttons), phone headline 3 lines.
Critics: not run.
