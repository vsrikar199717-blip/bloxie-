# V4 build — what we did with the Phase 2 feedback

*Source: Phase 2 evaluation — Amy (Jake's session), Harriet (Henry's session),
Ahmed (supervisor). Branch: `v4/commercial`.*

Every item from the spec is filed below as **built**, **built differently**,
**deferred** or **not buildable**, with the reasoning kept against it. The
reasoning is the point: rejected items come back next round phrased
differently, and without this they get re-argued from scratch.

---

## The frozen artifact

`dissertation-v3` tags commit `b8cb23e` — the build Amy and Harriet evaluated.
Rebecca must test that same commit, or the "three parents evaluated the same
artifact" claim fails.

"Keep it separate" is not a mechanism; branches move. The tag is the mechanism.
Every change below is on `v4/commercial`, cut from that tag.

---

## Built as asked

### Harriet 1 — "needed help" → "had help"
Henry (6) told his mum "needed" was embarrassing. "Had help" is his school's
own wording. *"Needed"* says something was lacking in the child; *"had"* says
something was available to them.

Changed in one place — the labels are a single source of truth, so the marking
pills, the recap and the practice round all moved together. Same stigma thread
as the coloured-overlay finding in Phase 1.

### Harriet 2 — Skip control
Reported as "not very obvious under the words". **It did not exist.** The only
Skip button in the codebase lives in `WordDisplay.tsx`, which nothing imports;
the live panel took an `onSkip` prop and never rendered a control for it. So
there was no way to pass on a word at all.

Added under the word, deliberately quieter than "Sound it out" — passing is the
second thing to reach for, after trying the sounds. Uses the shared label, so a
skipped word appears in the recap under the same heading. Added to the
first-run walkthrough.

**Open question for Harriet:** if she genuinely saw a Skip button, she tested a
different build than the one tagged. Worth confirming, because it bears on the
frozen-artifact claim.

### Harriet 3 — Phoneme mark alignment
Real, and systematic. CSS `letter-spacing` inserts its gap after *every*
character including the last, so each sound's box was 2.5px wider than the
glyphs inside it. Marks are centred on that box and underlines are `width:100%`
of it — so every dot sat half a gap right of its grapheme and every underline
ran a full gap long.

Cancelled with a negative inline-end margin taken from the same constant the
surrounding text uses, so the two cannot drift apart.

Also corrected `SplitCurve`, which positioned the arch by counting
sub-segments rather than characters. **Checked against the content first: all
101 split-digraph words have single-character sub-segments, so this changes
nothing today** and is *not* what Harriet saw. It only prevents the arch
mispointing if a digraph ever appears inside a split.

### Harriet 4 — Save and resume the build
Wanted "like in Minecraft": log back in, same creation.

A build now belongs to the **child**, not the session. Session snapshots expire
after a day and are destroyed on finishing — correct for "were you interrupted
mid-read?", wrong for a creation. Builds have no expiry and survive finishing.

Found while building it: **part rotation, scale and flip were never persisted
by anything**, not even the existing mid-session snapshot. A restored build
would have come back with every part straightened and resized — not the thing
the child made. Now saved with the rest.

Reset semantics were made to match what people mean:
- Declining to resume a session → **build survives** (you're restarting today's
  words, not binning a week's creation)
- "Start again" → **build cleared** (that is what it says)
- Switching character world → **build cleared** (parts are world-specific)

### Amy 10 — Sentence-level marking
Jake reads individual words fine but "finds it hard when they're in a
sentence". She asked for a button to say how he got on with the words in
context.

This exposed a measurement blind spot, not just a missing feature: the app
assessed isolated words and then merely *displayed* the story. It was
collecting data on the skill Jake already had and nothing on the one he was
struggling with.

The story screen now carries a marking strip — one row per sentence, the same
three marks as words. Stories run one to four sentences (avg 2.2), so it stays
a strip rather than becoming a screen. Icons only; repeating the full wording
three times per sentence would bury the story above it.

Sentence marks are stored in **their own history**, not folded into
`wordHistory` — a sentence is not a word, and mixing them would corrupt every
count the recap makes ("4 of 4 words read alone") the moment sentences started
arriving. The recap reports them in their own quiet block, hidden when nothing
was marked.

### Ahmed 12 — Parent as more than assessor
The cheapest good idea in the round. Per-word advice for grown-ups already
existed — buried two taps inside Bloxie's menu, where nobody looks mid-read.

Surfaced beside the marking pills, which is the grown-up's corner of the
screen. Deliberately *not* next to the word: parent-facing text there is the
clutter that lost an ADHD reader in Phase 1.

---

## Built differently

### Ahmed 11 — Differentiated reward by support level
**Asked for:** unaided reads earn more than assisted ones, so there's a reason
to push for the harder read.
**Built:** a word that needed help earlier and is read alone later pays bonus
parts.

The premise is right — if every outcome pays the same, there is no incentive
to reach. The proposed instrument was rejected for three reasons:

1. **It corrupts the only data the app has.** The *parent* does the marking. If
   that tap decides the child's reward, some parents will mark "did it alone"
   when it wasn't, rather than disappoint their child. Every reading record
   here is parent-reported.
2. **It contradicts Harriet, in the same feedback round.** Henry already finds
   needing help embarrassing. Tiering makes that materially true instead of
   merely worded badly — fixing the word while deepening what the word pointed
   at.
3. **It contradicts Ahmed's own literature note.** ZPD holds that assisted
   performance *is* the productive zone. Penalising the assisted read argues
   against the theory he asked us to cite.

Rewarding the **comeback** achieves his goal without any of that: it rewards
exactly the behaviour he wants, no child is ever paid less for having been
helped, and no parent has a reason to misreport. The child is told why the
bonus arrived — an unexplained reward is noise.

*Dissertation note: this tension is stronger written up than built. §7 can
show a conflict identified between two participants' feedback and resolved on
data-integrity and stigma grounds, citing Vygotsky.*

#### Revisited — tiering adopted at 3 / 2 / 1

**Superseded in part.** Tiering was reconsidered and is now built, on
`experiment/help-mode`. What changed was not the argument but the thing the
argument rested on.

The objection above was that the reward would hang on a **free judgement**: the
grown-up could tap any of three pills at any moment, so tying parts to the tap
gave them a reason to over-report. That objection dies once the mark is
*earned by the route taken* rather than chosen from a menu. The panel now asks
before it marks — **Read it!** or **Wants a hand** — and taking the hand is what
unlocks the two helped outcomes. A parent cannot quietly claim "did it alone"
after asking for help; the app watched it happen.

With the marks trustworthy, the tiers follow: **3 / 2 / 1**.

What did *not* change is the refusal of the zero. Paying nothing for a helped
read is a failure state wearing a different hat, and this app has none by
design. Harriet's finding is the sharp end of it — Henry already finds needing
help embarrassing, and paying him less would make that materially true rather
than merely worded badly. Ahmed's actual goal is *a reason to reach*, and a gap
supplies that without anyone ever coming away empty-handed.

The comeback bonus stays on top, unchanged. It rewards growth; the tiers reward
reaching. They are not the same incentive and the app can carry both.

**Origin:** proposed by the product owner while testing this round, not by a
participant. Worth flagging in the write-up as a decision that came from
re-examining a rejection rather than from new evidence — and therefore one that
still needs a child in front of it before it merges.

---

## Deferred

### Harriet 5, 6, 7 — Character, background and part-set pickers
Not yet built, and **not as specified when they are**.

Three choosers in front of every session would eat the ~5-minute session Amy
called "perfect" — three menus before a single word is read. They belong in a
first-run flow or a settings screen: a choice made once, not a toll paid daily.

### Harriet 8 — 2D/3D toggle
Largely already exists. The sticker-studio experiment on
`experiment/sticker-3d` is this infrastructure — a three.js scene with real
materials, lighting and drag-and-drop placement. This is a merge-and-connect
job, not new work, and should not be re-specced as greenfield.

### Ahmed 13 — Link the build to the words read
Appealing, weakest evidence ("standing comment"), and the execution trap is
real: semantic mapping needs art per word, and phase-2 words are `sat`, `tap`,
`pat`. What part is "sat"? Arbitrary pairings would *feel* arbitrary, which is
the problem it was meant to solve.

The achievable version keeps the spirit without the content burden: make the
part visibly **emerge from the word** when it's marked, so the reading produces
the block rather than paying for it. Same message, no semantic mapping, no new
assets.

---

## Not buildable in code

### Harriet 9 — More realistic building parts
Not a judgement, a dependency. This is artwork. The parts system takes new
assets the day they exist.

### Ahmed — ZPD and Cognitive Load / Worked Examples
Correctly flagged as literature, not features. Worth noting: **cognitive load
theory also gives you the language for the ADHD reader who got lost in the busy
layout** — that Phase 1 finding currently sits in the results with no theory
attached, and extraneous load explains it.

---

## Do-not-regress — verified untouched

Amy's endorsements, none of which were touched by any change above:
- ~5-minute session length ("perfect")
- Build-then-return rhythm ("nice to have a break from reading and then go back
  to it")
- "Sound it out" on a stuck word ("most of the time he gets it then")

Plus Harriet's: Bloxie speaking to the child, the coloured background choice,
and the no-failure principle — nothing added introduces a red "WRONG" state.

---

## Round 3 questions

1. **Which build did Harriet see a Skip button in?** It doesn't exist in the
   tagged one.
2. Does the sentence strip get used, or do parents read the story and move on?
   If it's ignored, the marking is in the wrong place.
3. Does the comeback bonus read as encouraging, or does a child start gaming it
   by asking for help deliberately?
4. Do parents notice the in-context guidance, or is beside-the-pills still too
   far from where they look?
5. Test the build-persistence promise properly: build, close the tab, return
   tomorrow.
