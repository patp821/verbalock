/**
 * SteadyVoice supported languages with explicit BCP-47 lock codes
 * and Whisper language identifiers so auto-detect never hijacks output.
 */
export const LANGUAGES = [
  { bcp47: 'sk-SK', whisper: 'slovak', label: 'Slovak', native: 'Slovenčina', short: 'SK' },
  { bcp47: 'en-US', whisper: 'english', label: 'English (US)', native: 'English', short: 'EN-US' },
  { bcp47: 'en-GB', whisper: 'english', label: 'English (UK)', native: 'English', short: 'EN-GB' },
  { bcp47: 'cs-CZ', whisper: 'czech', label: 'Czech', native: 'Čeština', short: 'CS' },
  { bcp47: 'pl-PL', whisper: 'polish', label: 'Polish', native: 'Polski', short: 'PL' },
  { bcp47: 'de-DE', whisper: 'german', label: 'German', native: 'Deutsch', short: 'DE' },
  { bcp47: 'fr-FR', whisper: 'french', label: 'French', native: 'Français', short: 'FR' },
  { bcp47: 'es-ES', whisper: 'spanish', label: 'Spanish (Spain)', native: 'Español', short: 'ES' },
  { bcp47: 'es-MX', whisper: 'spanish', label: 'Spanish (LatAm)', native: 'Español', short: 'ES-MX' },
  { bcp47: 'it-IT', whisper: 'italian', label: 'Italian', native: 'Italiano', short: 'IT' },
  { bcp47: 'pt-BR', whisper: 'portuguese', label: 'Portuguese (BR)', native: 'Português', short: 'PT-BR' },
  { bcp47: 'pt-PT', whisper: 'portuguese', label: 'Portuguese (PT)', native: 'Português', short: 'PT' },
  { bcp47: 'nl-NL', whisper: 'dutch', label: 'Dutch', native: 'Nederlands', short: 'NL' },
  { bcp47: 'uk-UA', whisper: 'ukrainian', label: 'Ukrainian', native: 'Українська', short: 'UK' },
  { bcp47: 'hu-HU', whisper: 'hungarian', label: 'Hungarian', native: 'Magyar', short: 'HU' },
  { bcp47: 'ro-RO', whisper: 'romanian', label: 'Romanian', native: 'Română', short: 'RO' },
  { bcp47: 'sv-SE', whisper: 'swedish', label: 'Swedish', native: 'Svenska', short: 'SV' },
  { bcp47: 'da-DK', whisper: 'danish', label: 'Danish', native: 'Dansk', short: 'DA' },
  { bcp47: 'no-NO', whisper: 'norwegian', label: 'Norwegian', native: 'Norsk', short: 'NO' },
  { bcp47: 'fi-FI', whisper: 'finnish', label: 'Finnish', native: 'Suomi', short: 'FI' },
  { bcp47: 'tr-TR', whisper: 'turkish', label: 'Turkish', native: 'Türkçe', short: 'TR' },
  { bcp47: 'ar-SA', whisper: 'arabic', label: 'Arabic', native: 'العربية', short: 'AR' },
  { bcp47: 'hi-IN', whisper: 'hindi', label: 'Hindi', native: 'हिन्दी', short: 'HI' },
  { bcp47: 'ja-JP', whisper: 'japanese', label: 'Japanese', native: '日本語', short: 'JA' },
  { bcp47: 'ko-KR', whisper: 'korean', label: 'Korean', native: '한국어', short: 'KO' },
  { bcp47: 'zh-CN', whisper: 'chinese', label: 'Chinese (Simplified)', native: '简体中文', short: 'ZH' },
  { bcp47: 'zh-TW', whisper: 'chinese', label: 'Chinese (Traditional)', native: '繁體中文', short: 'ZH-TW' }
];

export function getLanguageByCode(code) {
  return LANGUAGES.find((lang) => lang.bcp47 === code) || LANGUAGES[1];
}
