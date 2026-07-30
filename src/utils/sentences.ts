/**
 * Split a story into the sentences a child actually reads aloud.
 *
 * Stories in this app are one to four short sentences, written for phase 2–5
 * readers, so there is no abbreviation or decimal to trip the split on. A
 * simple break after terminal punctuation is right for this content and stays
 * readable; a general-purpose sentence tokeniser would be far more machinery
 * than "The cat sat on a hat." requires.
 */
export function splitSentences(story: string): string[] {
  return story
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}
