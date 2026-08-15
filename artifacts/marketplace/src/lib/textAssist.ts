// Shared text-input assistance presets + sentence capitalization helper.
//
// Spread one of the three prop presets onto <input>/<textarea>/<Input>/<Textarea>
// to get sensible spell-check + auto-capitalize + auto-correct behaviour:
//   proseProps  — free-text prose (descriptions, reviews, messages, bodies, titles…)
//   nameProps   — person/business/city/brand names
//   plainProps  — emails, phones, URLs, VIN/license, codes, prices, slugs, hex colors, search-by-code

export const proseProps = { spellCheck: true, autoCapitalize: 'sentences', autoCorrect: 'on' } as const;
export const nameProps  = { spellCheck: false, autoCapitalize: 'words', autoCorrect: 'off' } as const;
export const plainProps = { spellCheck: false, autoCapitalize: 'none', autoCorrect: 'off' } as const;

/**
 * Uppercases the first alphabetic character of the string, plus the first
 * alphabetic character following sentence-ending punctuation (. ! ?) that is
 * followed by whitespace, and the first alphabetic character after a newline.
 *
 * Only letters positioned at a sentence start are touched, so URLs/emails that
 * appear mid-sentence are left untouched. Handles accented letters via
 * toLocaleUpperCase.
 *
 * Examples (informal unit-style assertions):
 *   capSentences('hello world. how are you?') === 'Hello world. How are you?'
 *   capSentences('éa. été') === 'Éa. Été'
 *   capSentences('visit https://a.com now') === 'Visit https://a.com now'
 *   capSentences('line one\nline two') === 'Line one\nLine two'
 *   capSentences('https://a.com est bien') === 'https://a.com est bien'   (URL at start untouched)
 *   capSentences('user@mail.com a écrit') === 'user@mail.com a écrit'     (email untouched)
 *   capSentences('ok. www.site.ci marche') === 'Ok. www.site.ci marche'
 */

/** True when a whitespace-delimited token is structured data (URL, email,
 *  domain-like) whose casing must never be altered. */
function isProtectedToken(token: string): boolean {
  // strip common trailing punctuation before testing
  const core = token.replace(/[.,;:!?)"'\]»]+$/u, '');
  if (!core) return false;
  if (core.includes('@')) return true;                       // emails, handles
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(core)) return true;    // any scheme://
  if (/^www\./i.test(core)) return true;                     // www.…
  if (/^\S+\.[a-z]{2,}(\/|$)/i.test(core) && core.includes('.')) return true; // domain.tld or domain.tld/path
  return false;
}

export function capSentences(s: string): string {
  if (!s) return s;
  const chars = Array.from(s);
  // A sentence starts at index 0, or after we've seen sentence-ending
  // punctuation (. ! ?) followed by one or more whitespace chars, or after a
  // newline. We track whether the next alphabetic char begins a new sentence.
  let atSentenceStart = true;
  let sawTerminator = false;
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (atSentenceStart) {
      if (/\s/.test(c)) {
        // leading whitespace before the first letter — stay armed
        continue;
      }
      if (/[\p{L}]/u.test(c)) {
        // Look ahead at the whole whitespace-delimited token; never touch
        // URLs, emails, or domain-like tokens even at a sentence start.
        let j = i;
        while (j < chars.length && !/\s/.test(chars[j])) j++;
        const token = chars.slice(i, j).join('');
        if (!isProtectedToken(token)) {
          chars[i] = c.toLocaleUpperCase();
        }
        atSentenceStart = false;
      } else {
        // non-letter (digit, quote, emoji…) at sentence start — disarm; the
        // sentence has begun with a non-letter so we don't uppercase later.
        atSentenceStart = false;
      }
      sawTerminator = false;
      continue;
    }
    if (c === '\n' || c === '\r') {
      atSentenceStart = true;
      sawTerminator = false;
      continue;
    }
    if (c === '.' || c === '!' || c === '?') {
      sawTerminator = true;
      continue;
    }
    if (sawTerminator && /\s/.test(c)) {
      atSentenceStart = true;
      sawTerminator = false;
      continue;
    }
    // Any other char breaks a pending terminator (e.g. "3.5" or "a.b").
    sawTerminator = false;
  }
  return chars.join('');
}
