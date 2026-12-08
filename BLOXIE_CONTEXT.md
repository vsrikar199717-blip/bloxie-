# BLOXIE_CONTEXT.md

Context for anyone (human or AI) working on the next version of Bloxie. Read this before changing the app.

## What Bloxie is

A web-based phonics game for children who find reading hard, including children with dyslexia (roughly ages 5–10, DfE phonics Phases 2–5). A parent plays alongside them:

1. A word appears.
2. The child reads it aloud.
3. The parent marks how it went.
4. The child earns a building part.
5. The part goes onto a creature they're making.

Reading is the work, building is the reward, and they happen side by side. Live v1: https://vsrikar199717-blip.github.io/bloxie-/welcome

## Why we're improving it

v1 was built for an MSc HCI dissertation (distinction). That version covered **parent and child only**, and was designed to answer research questions.

**Bloxie is now a venture we're building and selling.** Parents alone won't pay for another reading app, so the product has to work for **schools as well**.

**Model: schools pay, families play.**

```
School sets the work  →  Family plays it at home  →  Child brings their creation back  →  Teacher sees how home reading went
```

- **Teacher / SENCo:** picks the phonics phase or word set to match what the class is doing, and gets an honest record of home reading back. This replaces the paper reading diary.
- **Parent:** has a real role in the session (the judge), and gets coaching so they can help without knowing phonics.
- **Child:** plays a game they want to come back to. Their creature becomes a **collectible card or artifact** they can show off at school. The game follows them back into the classroom.

## How we're different (especially from Nessy)

Nessy (3,500+ schools, roughly £8–22 per pupil per year) and similar apps are built for **the child alone**. Answers are clicks and typing, the app auto-marks, and the parent only sees reports afterwards. They can't judge a child reading aloud, and nobody in the room explains a mistake.

Bloxie **designs the parent in**. We are **not a Nessy replacement**. We are the home-reading piece that sits alongside whatever the school already uses.

## Design principles (don't break these)

1. **Reward the route, not the report.** The parent's mark must never set the size of the reward. If it did, parents would be nudged to say "they got it" and the data would stop being honest. Every honest attempt earns a part, and only an explicit skip earns nothing. Any tiered reward must come from the observed route the reading took (e.g. help was given), never a freely chosen mark. A helped read never earns zero.
2. **The parent is the judge.** The app doesn't listen to the child, record audio or auto-grade reading. Speech features may only ever *help* the parent, never replace them.
3. **Privacy first.** Data stays on the device, with no child accounts and nothing sent over the network by default. Any teacher-facing feature must keep this spirit: start with something the parent chooses to share (a code, export or summary), not a cloud profile of a child.
4. **No failure state.** Never use a red "wrong". Errors lead to a supported retry ("sound it out"). Use affirming language: "had help", never "needed help"; "Come back to it later" for skip.
5. **Non-stigmatising support.** Warm comfort colours are chosen by the family as a mood, not applied to the child. Use dyslexia-friendly type (OpenDyslexic), plus a ruler, lightbox and sound marks as one-tap aids.
6. **Short sessions.** About 5 minutes, with a build-then-return rhythm. Parents confirmed both work, so keep them.
7. **Low cognitive load.** One word at a time and low clutter. The game supports the reading and must never compete with it.
8. **Curriculum aligned.** Follow DfE Letters and Sounds Phases 2–5, with a path to mapping onto school schemes (Read Write Inc, Little Wandle).
9. **No overclaiming.** We have evidence for engagement, usability and parent experience, **not** for learning outcomes. Never write "children learn faster" in the app or its copy.

## What families already asked for (evidence-backed)

- A build that **persists** and can be continued later ("like in Minecraft").
- Choice of Bloxie character, background and parts set (put this in one-time setup).
- **Sentence and story reading**, not just single words.
- Less cartoonish parts, with the option of 2D or 3D.
- An error-recovery screen, pause and resume, and a fuller parent recap.

## Priorities for this version

1. **Teacher set-up path:** a simple way for a school to choose the phase or word set a family plays (e.g. a class code or shareable link).
2. **Home → school report:** a plain-language summary the parent can share with the teacher (read alone / with help / practise again / skipped, plus sentence marks).
3. **Collectible creature card:** turn the finished creature into a card or artifact the child can download, print or show at school.
4. **Persistent world + sentence reading:** the clearest asks from families.
5. **Pilot-ready polish:** a stable, simple onboarding that a SENCo pilot can run without hand-holding.

Out of scope for now: speech recognition, full 3D worlds, child accounts, and anything that sends child data to a server without a clear decision first.

## Why now

We're applying to **Techsun Build** (Sunderland Software City): a 12-week pre-accelerator with applications closing 31 Dec 2026 and a cohort starting Feb 2027. The first SENCo has already signed up. Over the 12 weeks we need to show what schools and families **actually do** with Bloxie: usage, pilots, and whether schools will pay. Build for a pilot that produces that evidence, not for feature count.
