// Rule-based check of a visitor's description. No AI, no outside calls.
// Returns null when there is no description, otherwise
// { verdict: 'plausible' | 'unclear' | 'implausible' | 'abusive', reason }.
// The forecast page counts 'plausible' a little more, 'implausible' much less,
// and 'abusive' not at all, and only shows the text of 'plausible' reports.

// Swearing and slurs. Matched at the start of a word so place names and
// ordinary words that merely contain these letters aren't caught.
const PROFANITY = new RegExp(
  '\\b(' + [
    'f+u+c+k', 'f+[u*@#]+c+k', 'f+[*@#]{2,}', 'f+k+n', 'fck', 'phuck', 'motherf',
    'sh[i1!]+t', 'bullsh', 'b[i1!]+tch', 'c+u+n+t', 'cock', 'd[i1!]ck(?!ens|ey|inson)', 'pr[i1]ck',
    'a[s$]{2}hole', 'arsehole', 'bastard', 'wh[o0]re', 'slut', 'tw[a@]t', 'wank', 'jerk ?off',
    'piss ?off', 'stfu', 'gtfo', 'kys', 'kill yo', 'n[i1!]gg', 'f[a@]g', 'retard', 'spic\\b', 'chink',
  ].join('|') + ')',
  'i'
);
const LINK = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|ca|net|org|io|ly|me|co|xyz|info|biz|app)\b)/i;
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
const PHONE = /(\+?\d[\s().-]*){7,}/;
const HANDLE = /(^|\s)@[a-z0-9_]{3,}/i;

// Jokes and things plankton glow can't do.
const JOKE = /\b(lol+|lmao+|rofl|jk|haha+|hehe+|kidding|j\/k|fake|test(ing)?|asdf|qwerty)\b|😂|🤣|😜/i;
const FANTASY = /\b(avatar|alien|ufo|unicorn|mermaid|godzilla|kraken|radioactive|nuclear|toxic waste|rainbow|disco|neon (pink|purple|red|orange)|(red|purple|pink|orange|yellow|white|rainbow)[ -](glow|light|sparks?|flashes))\b/i;
const CREATURE_GLOW = /\b(whales?|orcas?|sharks?|dragons?|ghosts?)\b.{0,40}\b(glow|glowing|lit|light(ing)? up)|\b(glow|glowing|lit|light(ing)? up)\b.{0,40}\b(whales?|orcas?|sharks?|dragons?|ghosts?)\b/i;

// Words people use when describing real bioluminescence.
const ON_TOPIC = /\b(spark\w*|glow\w*|flash\w*|twinkl\w*|shimmer\w*|sparkl\w*|lit|light\w*|bright\w*|faint\w*|dim\w*|blue\w*|green\w*|teal|paddl\w*|kayak\w*|canoe\w*|oars?|row\w*|hands?|stirr?\w*|splash\w*|swim\w*|wake|ripples?|waves?|boat\w*|dock\w*|float\w*|marina|launch|ramp|rock\w*|fish|jellies|jellyfish|seals?|plankton|dinoflagellat\w*|noctiluca|water|dark\w*|moon\w*|clouds?|rain\w*|nothing|none|no glow|didn'?t see|couldn'?t see|not much|a few|lots|tons|some|tiny|little|specks?|dots?)\b/i;

const NEGATIVE = /\b(nothing|none|no (glow|sparks?|light|flash\w*|bio\w*)|didn'?t see|did not see|couldn'?t see|could not see|not a (thing|spark)|zero|nada|dead|dark water)\b/i;
const STRONG_POSITIVE = /\b(amazing|incredible|spectacular|insane|unreal|brilliant|bright\w*|lots|tons|everywhere|best|so much|loads|stunning)\b/i;

const letters = (s) => s.replace(/[^A-Za-z]/g, '');

export function screen(text, score) {
  const t = String(text || '').trim();
  if (!t) return null;

  if (PROFANITY.test(t)) return { verdict: 'abusive', reason: 'language' };
  if (LINK.test(t) || EMAIL.test(t) || HANDLE.test(t)) return { verdict: 'abusive', reason: 'link or contact details' };
  if (PHONE.test(t)) return { verdict: 'abusive', reason: 'phone number or long number' };

  // A "saw nothing" report (score 0) is real data and can only lower the odds, so it is never marked
  // implausible for its wording: people mention the bright moon, marina lights or a test paddle.
  if (score === 0) return { verdict: ON_TOPIC.test(t) ? 'plausible' : 'unclear', reason: ON_TOPIC.test(t) ? 'describes the water' : 'not clearly about the water' };

  const L = letters(t);
  if (L.length >= 16 && L.replace(/[^A-Z]/g, '').length / L.length > 0.8) return { verdict: 'implausible', reason: 'all capitals' };
  if (JOKE.test(t)) return { verdict: 'implausible', reason: 'reads as a joke or test' };
  if (FANTASY.test(t) || CREATURE_GLOW.test(t)) return { verdict: 'implausible', reason: 'not how plankton glow looks' };
  if (/(.)\1{5,}/.test(t)) return { verdict: 'implausible', reason: 'repeated characters' };

  const neg = NEGATIVE.test(t), pos = STRONG_POSITIVE.test(t);
  if (score >= 4 && neg && !pos) return { verdict: 'implausible', reason: 'says little or nothing seen but rated high' };

  if (ON_TOPIC.test(t)) return { verdict: 'plausible', reason: 'describes the water' };
  return { verdict: 'unclear', reason: 'not clearly about the water' };
}
