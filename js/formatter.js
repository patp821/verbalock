/**
 * 100% local, zero-cloud text cleanup, custom jargon dictionary,
 * and structured output formatting modes.
 */

export const DEFAULT_DICTIONARY = [
  { from: 'steady voice', to: 'SteadyVoice' },
  { from: 'steadyvoice', to: 'SteadyVoice' },
  { from: 'whisper', to: 'Whisper' },
  { from: 'github', to: 'GitHub' },
  { from: 'api key', to: 'API key' }
];

export const FORMAT_MODES = [
  { id: 'raw', label: 'Raw', hint: 'Minimal cleanup, exact words.' },
  { id: 'email', label: 'Clean Email', hint: 'Greeting, crisp paragraphs, sign-off.' },
  { id: 'bullets', label: 'Bullet Notes', hint: 'One idea per bullet for fast scanning.' },
  { id: 'prompt', label: 'AI Prompt', hint: 'Structured goal, context, and output block.' }
];

const FILLER_PATTERN = /\b(um+|uh+|er+|ah+|hmm+)\b[,\s]*/gi;

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function applyDictionary(text, dictionary = []) {
  let result = text;
  for (const entry of dictionary) {
    const source = (entry.from || '').trim();
    const target = (entry.to || '').trim();
    if (!source || !target) continue;
    const regex = new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRegExp(source)}(?![\\p{L}\\p{N}_])`, 'giu');
    result = result.replace(regex, target);
  }
  return result;
}

export function normalizeSpacing(text) {
  return text
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/([,.;:!?])([^\s\d.,;:!?)\]}])/g, '$1 $2')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function capitalizeSentences(text) {
  if (!text) return '';
  return text.replace(/(^|[.!?]\s+|\n+)([\p{Ll}])/gu, (_, prefix, letter) => {
    return `${prefix}${letter.toUpperCase()}`;
  });
}

function splitSentences(text) {
  const cleaned = normalizeSpacing(text);
  if (!cleaned) return [];
  const rawParts = cleaned
    .split(/(?<=[.!?])\s+|\n+/u)
    .map((part) => part.trim())
    .filter(Boolean);

  if (rawParts.length === 1 && rawParts[0].split(/\s+/).length > 18) {
    return rawParts[0]
      .split(/,\s+(?=(?:and|but|also|then|so|however|a|ale|potom|takže|und|aber|et|mais|y|pero)\b)/iu)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return rawParts;
}

export function ensureEndingPunctuation(text) {
  const trimmed = text.trim();
  if (!trimmed) return '';
  if (/[.!?…:;]$/u.test(trimmed)) return trimmed;
  return `${trimmed}.`;
}

/**
 * Formats transcript text strictly locally with no remote LLM call.
 */
export function formatTranscript(text, mode = 'raw', dictionary = [], options = {}) {
  const { stripFillers = true, langCode = 'en-US' } = options;
  let working = (text || '').trim();
  if (!working) return '';

  if (stripFillers) {
    working = working.replace(FILLER_PATTERN, '');
  }

  working = applyDictionary(working, dictionary);
  working = normalizeSpacing(working);

  if (mode === 'raw') {
    return capitalizeSentences(working);
  }

  const sentences = splitSentences(working).map((s) => ensureEndingPunctuation(capitalizeSentences(s)));

  if (mode === 'bullets') {
    return sentences
      .map((s) => s.replace(/^[•\-*]\s*/, ''))
      .map((s) => `- ${s}`)
      .join('\n');
  }

  if (mode === 'email') {
    const isSlovak = langCode.startsWith('sk');
    const isCzech = langCode.startsWith('cs');
    const isGerman = langCode.startsWith('de');
    const isSpanish = langCode.startsWith('es');
    const isFrench = langCode.startsWith('fr');

    const greeting = isSlovak
      ? 'Dobrý deň,'
      : isCzech
        ? 'Dobrý den,'
        : isGerman
          ? 'Hallo,'
          : isSpanish
            ? 'Hola,'
            : isFrench
              ? 'Bonjour,'
              : 'Hi,';

    const signoff = isSlovak
      ? 'S pozdravom,'
      : isCzech
        ? 'S pozdravem,'
        : isGerman
          ? 'Viele Grüße,'
          : isSpanish
            ? 'Saludos,'
            : isFrench
              ? 'Cordialement,'
              : 'Best,';

    // Strip redundant leading greeting if already spoken (Unicode-safe for accented greetings)
    const bodySentences = [...sentences];
    const greetingRegex = /^(hi|hello|hey|dobrý deň|dobrý den|ahoj|hallo|hola|bonjour)(?=$|[,!. \s])[,!. ]*/iu;
    if (bodySentences.length > 0 && greetingRegex.test(bodySentences[0])) {
      bodySentences[0] = bodySentences[0]
        .replace(greetingRegex, '')
        .trim();
      if (!bodySentences[0]) bodySentences.shift();
      else bodySentences[0] = capitalizeSentences(bodySentences[0]);
    }

    const paragraphs = [];
    for (let i = 0; i < bodySentences.length; i += 2) {
      paragraphs.push(bodySentences.slice(i, i + 2).join(' '));
    }
    return `${greeting}\n\n${paragraphs.join('\n\n')}\n\n${signoff}`;
  }

  if (mode === 'prompt') {
    const task = sentences[0] || working;
    const details = sentences.slice(1);
    const contextBlock = details.length
      ? `\n\nContext & constraints:\n${details.map((line) => `- ${line}`).join('\n')}`
      : '';
    return `Goal:\n${task}${contextBlock}\n\nOutput:\nRespond clearly and concisely.`;
  }

  return capitalizeSentences(working);
}

export function countWords(text) {
  const trimmed = (text || '').trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/u).length;
}
