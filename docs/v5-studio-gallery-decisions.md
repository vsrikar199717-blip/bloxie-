# V5 - the studio, the gallery, and what the feedback did to both

*Continues `v4-build-decisions.md`. Source for the feedback cited throughout:
Phase 2 evaluation - Amy (Jake's session), Harriet (Henry's session), Ahmed
(supervisor) - plus the Phase 1 ADHD-reader finding. Branch:
`experiment/sticker-studio`, cut from `dissertation-v3` (`b8cb23e`) and merged
forward.*

Same filing as V4: every item is **built**, **built differently**, **reversed**,
**deferred** or **not attempted**, with the reasoning kept against it. Two
things this round need stating before anything else, because they bound every
claim below.

**1. The reward end of the app has still not been seen by a child.** The studio
commit says so in its own message (`93e58a6`: "Not yet seen by a child"), and
nothing since has changed that. Everything in this document is design reasoning
and defect-fixing, not evidence. Where a decision has participant evidence
behind it, the participant is named. Where it does not, that is stated.

**2. Two features here were not asked for by any participant.** The gallery and
the congratulations screen originate with the product owner, mid-build. V4 set
the precedent for flagging this (the 3/2/1 tiering, "proposed by the product
owner while testing this round, not by a participant"), and the same flag
applies with the same force. See *Origin and evidence status*.

---

## Where the studio came from

The sticker studio is not new work in this round. It was built across six
commits on `experiment/sticker-3d` (`116f164` through `93e58a6`) and merged onto
the current build in `9700547`. V5 fixes it, re-tunes it, and hangs a gallery
off the end of it.

It answers two Phase 2 items, one squarely and one obliquely.

### Harriet 8 - the 2D/3D toggle

V4 filed this as deferred with the note that the infrastructure already existed
and it was "a merge-and-connect job, not new work, and should not be re-specced
as greenfield". `9700547` is that merge. The branch had been cut from the frozen
artifact and had missed nine commits - the whole Phase 2 feedback round, the
palette work, and the help-mode experiment - so this was reconciliation, not
feature work. Three conflicts, all of them both sides appending to the same prop
list, all resolved by keeping both.

What Harriet asked for was a toggle between 2D and 3D. What exists is not a
toggle: the 2D building zone is where the child works, and the 3D studio is what
that work unlocks at the end. That is a substitution, and it should be written
up as one. The reasoning is Amy's, not ours - she endorsed the ~5-minute session
and the build-then-return rhythm, and a mode switch available throughout would
put a second place to play in front of a child who is meant to be reading. As an
*end state* it costs the session nothing, because the session is over.

### Ahmed 13 - link the build to the words read

V4 filed this as deferred with the sharpest objection in the document: semantic
mapping needs art per word, and Phase 2 words are `sat`, `tap`, `pat`. What part
is "sat"? Arbitrary pairings would feel arbitrary, which is the problem the
feature was meant to solve.

The studio delivers the spirit of it in the one place it is buildable. A robot
part cannot mean "sat"; a **word sticker** can, because it is the word. The
child's own creature, their name, and a word they cracked today all become
stickers they place on a character themselves. No art per word, no semantic
mapping, no new assets - the thread from reading to reward runs through the
child's hands instead of through a content pipeline.

### Harriet 4 - "like in Minecraft"

Not addressed by the studio, but the principle set in V4 is the one the gallery
later inherits. V4 established that a creation belongs to the **child**, not the
session: no expiry, survives finishing, cleared only by deliberate acts. The
gallery is that same rule applied to the photograph rather than the build. See
*Built without evidence*.

### What the studio actually is, and why it looks like that

Recorded here because the visual design decisions carry reasoning that is
otherwise only in commit messages.

- **Six characters, not objects.** It began as a mug, a ball and a box
  (`8d7efb8`), then became blob, alien, robot, mermaid, kid and pixel pal
  (`93e58a6`). Each is assembled from spheres, boxes and cylinders - no models
  to load, no rigs to author, so the sixth cost as little as the first. What
  sells them is proportion and eyes, not geometry.
- **Decals, not painted textures** (`116f164`). A box maps all six faces to the
  same UV range, so a painted sticker appeared on every side at once. Decal
  projection is indifferent to UV layout and wraps edges properly.
- **The camera orbits; the object never moves.** Decal geometry is baked in
  world space, so a decal does not follow a mesh that is later rotated. Orbiting
  welds every sticker exactly where the child put it.
- **Raycast targets are curated.** Eyes, antennae and fingers are deliberately
  not sticker surfaces: a child aiming at a chest should not have a word snap
  onto a pupil because the ray clipped an eyeball on the way past.
- **A greyscale clay matcap with per-material tint**, not baked coloured
  matcaps. It keeps the colour picker meaningful without turning a mermaid's
  face blue along with her tail.
- **Brightened well past physical accuracy** (ambient 0.22 to 0.56). A toy for a
  five-year-old that is half in shadow reads as gloomy rather than lit.
- **Ground shadow removed.** The characters hover in open sky, so a projected
  shadow read as a stain rather than contact, and was the darkest thing on a
  screen meant to feel bright. Behind a flag, not deleted.
- **three.js is lazily loaded** (~138KB gzipped, its own chunk). A reading
  session that never opens the studio never pays for it, which matters on the
  low-end family tablets this is most likely to run on.
- **Two gestures kept apart by where they start.** Dragging on the object spins
  it; dragging from the tray places a sticker; tapping the object does nothing.
  When tap-to-place and drag-to-rotate shared the canvas, every attempt to spin
  the object risked dropping a sticker on a finger-lift that had not travelled
  quite far enough.

---

## Built as asked (product owner, this round)

### 1. Two clipping defects, one cause

Reported from a screenshot: the robot sticker was "popping out" of its tray tile
and the colour palette was "getting cropped".

Both were the same bug. `overflow-x-auto` was set on two short rows to let them
scroll sideways, but CSS overflow cannot be axis-independent in the way that
implies: setting one axis to `auto` forces the other out of `visible`, so both
rows were clipping **vertically** too. The selected swatch's ring is drawn
outside the circle's box (`ring-offset-2`), so its top was being shaved off. The
tray tiles were cropped for the same reason.

Neither row is long enough to need scrolling, so the overflow came off entirely
and both rows now wrap. The selection indicator was additionally redrawn *inside*
the swatch - an inset light gap plus a thin dark edge - so it cannot be clipped
by any future container and does not nudge its neighbours along when it appears.

This is the same failure family as `CLAUDE.md` rule 5, which was itself written
after a P1 bug where an `overflow-hidden` wrapper ate an absolutely-positioned
popup. Rule 5 covers ancestors clipping descendants; this is a row clipping its
own children's decoration. Worth folding into the rule.

### 2. The chrome went quiet

Reported as "everything looks loud".

The panel below the stage was competing with the thing it was a control surface
for. Removed: the yellow-fill-plus-black-border-plus-drop-shadow selected state
on the object chips, the glow under the save button, the emoji on every chip, and
the mixed 2px/2.5px border weights. Everything is now one 1px hairline, one flat
dark selected state, one radius scale.

The stage itself was deliberately left bright. The picture the child is making
should be the loudest thing on the screen; it was the *chrome* that was
competing with it. Turning the panel down is what allowed the sky to stay up.

This connects to theory the supervisor already put on the table. Ahmed's
literature note flagged Cognitive Load Theory, and V4 observed that extraneous
load "gives you the language for the ADHD reader who got lost in the busy layout"
in Phase 1 - a finding that currently sits in the results with no theory attached.
The studio chrome was extraneous load in exactly that sense, arriving at the
moment a reading session ends and attention is at its lowest. The same argument
already drove the "one word, chosen" tray decision in `93e58a6`.

### 3. The gallery

Every photo saved out of the studio is kept per child, so the app can show a
child everything they have made. Reachable from the child's own card on "Who's
playing?", from Parent Mode via Edit Profile, and in place from the studio
immediately after saving.

Rationale, and its evidence status, in *Built without evidence* below.

### 4. The congratulations screen

On save, a card addressed to the child by name, showing the picture they just
made, with a way through to their gallery.

The previous behaviour was a file appearing in the device's download folder. That
is a reward for whoever is holding the tablet and is invisible to the person who
earned it - a five-year-old does not browse a downloads folder.

### 5. Photos follow the profile they belong to

Deleting a child's profile now deletes their photos; "delete all data" clears
every gallery. The delete confirmation states the count before it happens
("Their 3 pictures go too").

This is the only part of this round that is a compliance matter rather than a
design one. Photographs are the one thing this app stores that is recognisably
*of* a specific child, and the existing `deleteAllData` removed only the profile
key. Leaving images behind under a key nobody looks at again would have been the
wrong default for a privacy-first children's app whose privacy notice is the
first screen.

---

## Built differently, or reversed

### The clouds: removed, then restored

Removed as part of item 2 above, on the reasoning that they were the loudest
element on the screen *and* the only moving one, arriving exactly where a child
is trying to aim a sticker.

The product owner reversed it immediately and the sky went back. Recorded here
rather than quietly dropped, because the reversal is the interesting part: it is
a straight collision between an extraneous-load argument and a "this is a toy for
a five-year-old and it should feel like one" argument, and no participant
evidence exists on either side. Both positions are defensible; neither is
currently testable. It is a good candidate for a Round 3 question because it is
cheap to test and the two options are visibly different.

**The reversal paid for itself immediately.** Restoring the sky meant describing
it in one place so it could be drawn twice, which surfaced a latent defect nobody
had reported: the WebGL canvas is transparent (the sky is CSS, not geometry), so
`renderer.toDataURL()` was returning **the character on nothing**. Every photo
ever saved from the studio was a transparent PNG that most viewers render as a
white rectangle - not the picture the child was looking at when they pressed the
button. Photos are now composed onto a painted copy of the same sky before they
are stored or downloaded.

### Gallery entry point: moved twice

1. First a floating pill on the theme-selection screen.
2. Then onto each child's card on "Who's playing?", at the product owner's
   direction, on the reasoning that a child's own work belongs against their own
   name rather than against whichever profile happens to be active.
3. Then additionally into Edit Profile, in Parent Mode.

Move 2 has a consequence that was flagged before it was made and remains open:
**"Who's playing?" is skipped entirely for single-child households.**
`IndexRedirect` sends a one-profile family straight to theme selection, as do
"finish session" and "back from settings". For those families the child's route
to their own gallery is now only the congratulations card immediately after
saving. The fix is one condition - route single-child launches through "Who's
playing?" too - and is not applied, because it changes the app's opening flow for
most users and that is not a change to make silently.

### Photo fidelity traded for photo survival

The obvious implementation stores what the renderer produced: a full-resolution
PNG of a retina canvas, comfortably over a megabyte. Twelve of those would exceed
the browser's ~5MB origin quota and take the child's **profiles** down with them -
the reward feature breaking the reading app it is attached to.

Photos are therefore stored as width-capped JPEG at quality 0.85, roughly 60KB
each, capped at 12 per child. A full gallery is under a megabyte and leaves the
data the app cannot lose plenty of room. When the cap is reached the oldest photo
goes, on the reasoning that the newest picture is the one they just made.

---

## Built without evidence

**Origin: product owner, mid-build. No participant asked for either of these.**
Flagged with the same weight V4 gave the 3/2/1 tiering, and for the same reason:
a decision that comes from re-examining the product rather than from new evidence
still needs a child in front of it.

The **gallery** and the **congratulations screen** are extensions of a principle
that *does* have participant evidence behind it, which is the strongest thing
that can honestly be said for them. Harriet asked for a build that survives -
"like in Minecraft", log back in and your creation is still there - and V4
answered by making a build belong to the child rather than the session. A photo
that exists only in the device's download folder breaks that promise at the exact
moment the child has made the most finished thing they will make all session. The
gallery applies Harriet's rule to the artefact the studio produces.

That is an argument by extension, not a finding. Harriet asked about builds. She
was not asked about photographs, and the inference that the same expectation
transfers is ours.

Two further claims that are currently untested:

- That a child will return to old pictures at all. The gallery may be a
  write-only archive, which would make the congratulations screen the whole of
  the value and the gallery dead weight.
- That naming the child in the congratulations copy lands as warmth rather than
  as the app talking at them. Bloxie speaking to the child is on Harriet's
  do-not-regress list, so there is precedent for direct address working - but
  that was a character speaking, not a system message.

---

## The trade-off ledger

| Gave up | Got | Why, and what it costs |
|---|---|---|
| Emoji on object chips, yellow selected state, button glow | One flat visual language | Less immediate child-appeal in the chrome; the stage carries the appeal instead. Untested with a child. |
| Sideways-scrolling rows | Wrapping rows | Rows get taller on narrow screens rather than hiding overflow. Fixes both clipping defects at the source. |
| Full-resolution PNG photos | ~60KB JPEGs | Visible quality loss on close inspection. Buys a gallery that cannot break the profiles it sits beside. |
| Unlimited photo history | 12 per child, oldest evicted | A child loses their 13th-oldest picture. Buys a predictable storage ceiling. The UI says so and offers "save a copy". |
| Gallery visible from the moment it exists | Hidden until it has something in it | Lower discoverability, especially given the single-child routing gap. Avoids sending a child to an empty room. |
| Routing to the gallery from Edit Profile | Overlaying it in place | Slightly more state in the component. Prevents a half-edited profile form being destroyed to look at a photo. |
| Download-then-store | Store-then-download | None. A download can be silently swallowed by browser policy; the copy the child cares about should not depend on that succeeding. |
| Clouds removed (extraneous load) | Clouds restored (character) | Motion and contrast next to the aiming task. Reversal made on product-owner judgement, no participant evidence either way. |

---

## Added and removed, as an inventory

**Added**

- `src/components/Gallery/Gallery.tsx` - the grid, the single-picture view, save
  a copy, two-tap delete, empty state. One component serving both the route and
  the in-studio overlay.
- `src/utils/galleryPersistence.ts` - per-child storage, versioned, capped,
  quota-tolerant.
- `src/components/StickerStudio/stage.ts` - one description of the sky, read by
  both the CSS stage and the photo compositor.
- Congratulations card and in-place gallery inside the studio.
- Gallery entry points on the "Who's playing?" card and in Edit Profile.
- `/gallery` route.
- Gallery clearing on profile delete and delete-all-data.

**Removed**

- Emoji from the studio's object chips.
- The yellow-fill selected state, `2.5px` borders, and the save button's glow.
- The floating gallery pill on theme selection (superseded by the profile card).
- `overflow-x-auto` from the swatch and tray rows.

**Changed in place**

- Saved photos: transparent PNG of a floating character, to a composed JPEG of
  the character on its sky.
- Gallery storage format bumped to version 2 when `objectLabel` was added, per
  the file's own contract that a shape change drops old saves rather than
  misreading them. Captions were showing "Pixel" where the studio says "Pixel
  Pal".

---

## Not attempted

- **Sharing, upload, or any network path for photos.** Everything stays on the
  device; the only way an image leaves is a grown-up deliberately downloading
  one. This is a deliberate non-feature, consistent with the privacy notice being
  the first screen in the app.
- **The single-child routing fix.** Described above. Offered, not applied.
- **A secure-context fallback for `crypto.randomUUID`.** `useStorage` carries a
  hand-rolled `generateUUID`, which suggests this was hit once. Left alone: the
  gallery matches five existing call sites, and a session would already have
  crashed elsewhere long before reaching the studio. It is a repo-wide question,
  not a gallery one.
- **Any automated test.** The repository has no test script and no test files.
  Nothing in this round changes that, and it should be stated plainly in a
  methods section rather than implied away.

---

## Limits on everything above

- **No child has used the studio or the gallery.** Not one. Every justification
  here is design reasoning, defect analysis, or extension from evidence gathered
  about a different feature.
- **This round's changes are uncommitted** at the time of writing, on
  `experiment/sticker-studio` (`dissertation-v3-18-g93e58a6`). They are not part
  of any tagged artifact and must not be described as evaluated.
- **Verification was static.** TypeScript, ESLint and a production build all
  pass. The visual result was not verified in a browser by the author; the
  product owner confirmed it renders.
- **The frozen-artifact claim is unaffected but worth re-checking.** V4 tags
  `dissertation-v3` at `b8cb23e` as the build Amy and Harriet evaluated. All
  studio and gallery work postdates that tag, so none of it can be claimed as
  evaluated by them. Rebecca, if she is still to test the same artifact, must
  test the tag - not this branch.
- **All reading data in this app is parent-reported.** Unchanged by this round,
  but it bounds any claim built on session records.

---

## Round 3 questions

Studio and gallery only; the V4 questions still stand.

1. **Does a child ever go back to the gallery?** If pictures are made and never
   revisited, the congratulations moment is the feature and the gallery is
   scaffolding.
2. **Clouds or no clouds.** Two visibly different builds, cheap to swap. Does
   the quieter stage help a child aim, or does it read as the app having gone
   flat?
3. **Does the quiet chrome survive contact with a five-year-old**, or did
   removing the emoji and the yellow make the controls harder to tell apart at
   the end of a tiring session?
4. **Is "which word are you proudest of today?" answered, or skipped?** It is
   the load-bearing part of Ahmed 13 as delivered. If children skip it, the
   thread from reading to reward is decorative.
5. **Does a grown-up find the gallery in Parent Mode without being told?** It is
   the route intended for saving copies off the device.
6. **Does the child's name in the congratulations card land as warm or as
   automated?**
7. **Twelve photos: does anyone hit it, and does anyone mind?**
