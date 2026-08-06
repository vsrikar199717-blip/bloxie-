/**
 * Turning graphemes into sounds the speech engine will actually say.
 *
 * The problem this solves: hand a text-to-speech engine the string "s" and it
 * reads it as a LETTER NAME - "ess". Same for "a" ("ay"), "t" ("tee"), "m"
 * ("em"). For a phonics app that is precisely backwards: "sound it out" was
 * teaching letter names, the exact habit synthetic phonics exists to replace.
 *
 * There is no way to ask the Web Speech API for a phoneme directly. SSML's
 * <phoneme> tag would do it, but no browser that ships this app supports SSML.
 * So the only lever is spelling: we hand the engine a respelling it will
 * pronounce as the sound we want. "sss" instead of "s", "mmm" instead of "m".
 *
 * Two rules shaped the choices below:
 *
 * 1. Stretchy consonants get repeated letters (sss, mmm, fff). Repetition stops
 *    the engine reaching for the letter name and gives a sustained sound a
 *    child can hear and copy.
 *
 * 2. Bouncy consonants - the stops, b/d/k/p/t - cannot be said without SOME
 *    vowel after them. We use a short "uh" and accept it. Adding as little as
 *    possible matters: "b-uh a-uh t-uh" does not blend into "bat", so the
 *    schwa is kept minimal rather than eliminated, which is also how these are
 *    taught in a classroom.
 *
 * These respellings are TUNED BY EAR, not derived. Different voices on
 * different devices render them differently, so the set has been checked
 * against en-GB voices and any that sound wrong should be changed here - this
 * map is the single place that decides how every sound in the app is spoken.
 */

/**
 * Grapheme -> respelling the engine should be given instead.
 *
 * Keys are lowercase; lookup lowercases first, so sentence-initial capitals
 * ("S" in "Sam") resolve to the same sound as their lowercase form.
 *
 * Split digraphs are keyed the way the word data writes them - "a-e" for the
 * a_e in "cake" - and map to the long vowel they make.
 */
export const GRAPHEME_SOUNDS: Record<string, string> = {
  // ----- Single consonants -----
  // Stretchy ones are repeated; stops take a minimal "uh".
  b: 'buh',
  c: 'kuh',
  d: 'duh',
  f: 'fff',
  g: 'guh',
  h: 'huh',
  j: 'juh',
  k: 'kuh',
  l: 'lll',
  m: 'mmm',
  n: 'nnn',
  p: 'puh',
  r: 'rrr',
  s: 'sss',
  t: 'tuh',
  v: 'vvv',
  w: 'wuh',
  x: 'ks',
  y: 'yuh',
  z: 'zzz',

  // ----- Doubled consonants -----
  // Two letters, one sound: "ff" in "puff" says the same as "f" in "fan".
  ff: 'fff',
  ll: 'lll',
  ss: 'sss',
  zz: 'zzz',
  tt: 'tuh',
  ck: 'kuh',

  // ----- Consonant digraphs -----
  ch: 'chuh',
  sh: 'shhh',
  th: 'thuh',
  ng: 'nng',
  ph: 'fff',
  wh: 'wuh',
  qu: 'kwuh',

  // ----- Short vowels -----
  a: 'ah',
  e: 'eh',
  i: 'ih',
  o: 'oh',
  u: 'uh',

  // ----- Long vowels: the split digraphs and their vowel-team twins -----
  // Each group makes one sound however it happens to be spelled, which is the
  // whole point of teaching them together.
  'a-e': 'ay',
  ai: 'ay',
  ay: 'ay',

  'e-e': 'ee',
  ea: 'ee',
  ee: 'ee',
  ey: 'ee',

  'i-e': 'eye',
  ie: 'eye',
  igh: 'eye',

  'o-e': 'oh',
  oa: 'oh',
  oe: 'oh',

  'u-e': 'yoo',
  ue: 'yoo',
  ew: 'yoo',

  // ----- Other vowel teams -----
  oo: 'ooh',
  ou: 'ow',
  ow: 'ow',
  oi: 'oy',
  oy: 'oy',
  au: 'or',
  aw: 'or',

  // ----- R-controlled vowels -----
  ar: 'ar',
  or: 'or',
  er: 'er',
  ir: 'er',
  ur: 'er',
  air: 'air',
  ear: 'ear',
  ere: 'air',
  ure: 'yoor',
};

/**
 * The respelling to speak for a grapheme.
 *
 * Falls back to the grapheme itself when it is not in the map. That fallback
 * will say a letter name for anything unlisted, which is the old broken
 * behaviour - so the map is meant to stay exhaustive over the word data, and
 * anything reaching the fallback is a gap worth filling rather than a
 * legitimate case.
 */
export function soundForGrapheme(grapheme: string): string {
  const key = grapheme.toLowerCase().trim();
  return GRAPHEME_SOUNDS[key] ?? grapheme;
}

/**
 * The best available British voice, or null to let the engine pick.
 *
 * These respellings are aimed at en-GB. Setting `lang` alone does not choose a
 * voice - the engine keeps whatever default the device has, often a US one,
 * which says several of these differently. So the voice is chosen explicitly
 * wherever sounds are spoken.
 *
 * Read at call time rather than cached: getVoices() is famously empty on first
 * call in Chrome and fills in asynchronously, and by the time a child presses
 * "sound it out" it has long since populated.
 */
export function getBritishVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis?.getVoices() ?? [];
  return (
    voices.find((v) => v.lang === 'en-GB' && v.name.includes('Female')) ||
    voices.find((v) => v.lang === 'en-GB') ||
    voices.find((v) => v.lang.startsWith('en-GB')) ||
    null
  );
}
