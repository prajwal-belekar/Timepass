/**
 * Exactly 60 ways to say "I love you".
 * Phrases use widely-understood, respectful wording. A few major
 * languages have grammatically gendered forms (Hindi avoids them
 * with तुमसे प्यार है); the common citation form is used elsewhere.
 *
 * `dir` matters: right-to-left phrases are drawn right-aligned
 * inside their cell so Arabic-script shaping stays correct.
 * Never split Arabic/Indic words letter-by-letter — that breaks
 * joining and conjuncts. Colour is therefore applied per phrase
 * or per word, never per letter, for those scripts.
 */

export type TextDir = "ltr" | "rtl";

export interface LoveLanguage {
  /** BCP-47-ish code */
  code: string;
  name: string;
  text: string;
  /** CSS font-family used to draw this phrase (a Noto family). */
  family: string;
  dir: TextDir;
}

const SANS = "Noto Sans";
const DEVANAGARI = "Noto Sans Devanagari";
const NASKH = "Noto Naskh Arabic";

export const LOVE_LANGUAGES: LoveLanguage[] = [
  { code: "en", name: "English", text: "I love you", family: SANS, dir: "ltr" },
  { code: "hi", name: "Hindi", text: "तुमसे प्यार है", family: DEVANAGARI, dir: "ltr" },
  { code: "mr", name: "Marathi", text: "माझं तुझ्यावर प्रेम आहे", family: DEVANAGARI, dir: "ltr" },
  { code: "ta", name: "Tamil", text: "நான் உன்னை நேசிக்கிறேன்", family: "Noto Sans Tamil", dir: "ltr" },
  { code: "te", name: "Telugu", text: "నేను నిన్ను ప్రేమిస్తున్నాను", family: "Noto Sans Telugu", dir: "ltr" },
  { code: "bn", name: "Bengali", text: "আমি তোমাকে ভালোবাসি", family: "Noto Sans Bengali", dir: "ltr" },
  { code: "ml", name: "Malayalam", text: "ഞാൻ നിന്നെ സ്നേഹിക്കുന്നു", family: "Noto Sans Malayalam", dir: "ltr" },
  { code: "kn", name: "Kannada", text: "ನಾನು ನಿನ್ನನ್ನು ಪ್ರೀತಿಸುತ್ತೇನೆ", family: "Noto Sans Kannada", dir: "ltr" },
  { code: "gu", name: "Gujarati", text: "હું તમને પ્રેમ કરું છું", family: "Noto Sans Gujarati", dir: "ltr" },
  { code: "pa", name: "Punjabi", text: "ਮੈਂ ਤੁਹਾਨੂੰ ਪਿਆਰ ਕਰਦਾ ਹਾਂ", family: "Noto Sans Gurmukhi", dir: "ltr" },
  { code: "ur", name: "Urdu", text: "محبت ہے تم سے", family: "Noto Nastaliq Urdu", dir: "rtl" },
  { code: "as", name: "Assamese", text: "মই তোমাক ভাল পাওঁ", family: "Noto Sans Bengali", dir: "ltr" },
  { code: "or", name: "Odia", text: "ମୁଁ ତୁମକୁ ଭଲପାଏ", family: "Noto Sans Oriya", dir: "ltr" },
  { code: "ne", name: "Nepali", text: "म तिमीलाई माया गर्छु", family: DEVANAGARI, dir: "ltr" },
  { code: "si", name: "Sinhala", text: "මම ඔයාට ආදරෙයි", family: "Noto Sans Sinhala", dir: "ltr" },
  { code: "sa", name: "Sanskrit", text: "अहं त्वां प्रेमामि", family: DEVANAGARI, dir: "ltr" },
  { code: "sd", name: "Sindhi", text: "مان توکي پيار ڪريان ٿو", family: NASKH, dir: "rtl" },
  { code: "zh", name: "Chinese", text: "我爱你", family: "Noto Sans SC", dir: "ltr" },
  { code: "ja", name: "Japanese", text: "愛してる", family: "Noto Sans JP", dir: "ltr" },
  { code: "ko", name: "Korean", text: "사랑해요", family: "Noto Sans KR", dir: "ltr" },
  { code: "ar", name: "Arabic", text: "أحبك", family: NASKH, dir: "rtl" },
  { code: "fa", name: "Persian", text: "دوستت دارم", family: NASKH, dir: "rtl" },
  { code: "ps", name: "Pashto", text: "زه تا سره مینه لرم", family: NASKH, dir: "rtl" },
  { code: "ckb", name: "Kurdish", text: "من خۆشم دەوێیت", family: NASKH, dir: "rtl" },
  { code: "he", name: "Hebrew", text: "אני אוהב אותך", family: "Noto Sans Hebrew", dir: "rtl" },
  { code: "tr", name: "Turkish", text: "Seni seviyorum", family: SANS, dir: "ltr" },
  { code: "es", name: "Spanish", text: "Te quiero", family: SANS, dir: "ltr" },
  { code: "fr", name: "French", text: "Je t'aime", family: SANS, dir: "ltr" },
  { code: "de", name: "German", text: "Ich liebe dich", family: SANS, dir: "ltr" },
  { code: "it", name: "Italian", text: "Ti amo", family: SANS, dir: "ltr" },
  { code: "pt", name: "Portuguese", text: "Eu te amo", family: SANS, dir: "ltr" },
  { code: "ru", name: "Russian", text: "Я люблю тебя", family: SANS, dir: "ltr" },
  { code: "uk", name: "Ukrainian", text: "Я тебе кохаю", family: SANS, dir: "ltr" },
  { code: "pl", name: "Polish", text: "Kocham cię", family: SANS, dir: "ltr" },
  { code: "nl", name: "Dutch", text: "Ik hou van je", family: SANS, dir: "ltr" },
  { code: "sv", name: "Swedish", text: "Jag älskar dig", family: SANS, dir: "ltr" },
  { code: "no", name: "Norwegian", text: "Jeg elsker deg", family: SANS, dir: "ltr" },
  { code: "da", name: "Danish", text: "Jeg elsker dig", family: SANS, dir: "ltr" },
  { code: "fi", name: "Finnish", text: "Rakastan sinua", family: SANS, dir: "ltr" },
  { code: "cs", name: "Czech", text: "Miluju tě", family: SANS, dir: "ltr" },
  { code: "hu", name: "Hungarian", text: "Szeretlek", family: SANS, dir: "ltr" },
  { code: "el", name: "Greek", text: "Σ' αγαπώ", family: SANS, dir: "ltr" },
  { code: "th", name: "Thai", text: "ฉันรักเธอ", family: "Noto Sans Thai", dir: "ltr" },
  { code: "vi", name: "Vietnamese", text: "Tôi yêu bạn", family: SANS, dir: "ltr" },
  { code: "id", name: "Indonesian", text: "Aku cinta kamu", family: SANS, dir: "ltr" },
  { code: "ms", name: "Malay", text: "Aku sayang kamu", family: SANS, dir: "ltr" },
  { code: "tl", name: "Filipino", text: "Mahal kita", family: SANS, dir: "ltr" },
  { code: "sw", name: "Swahili", text: "Nakupenda", family: SANS, dir: "ltr" },
  { code: "ha", name: "Hausa", text: "Ina son ku", family: SANS, dir: "ltr" },
  { code: "yo", name: "Yoruba", text: "Mo nífẹ̀ẹ́ rẹ", family: SANS, dir: "ltr" },
  { code: "ig", name: "Igbo", text: "Ahụrụ m gị n'anya", family: SANS, dir: "ltr" },
  { code: "am", name: "Amharic", text: "እወድሃለሁ", family: "Noto Sans Ethiopic", dir: "ltr" },
  { code: "zu", name: "Zulu", text: "Ngiyakuthanda", family: SANS, dir: "ltr" },
  { code: "xh", name: "Xhosa", text: "Ndiyakuthanda", family: SANS, dir: "ltr" },
  { code: "so", name: "Somali", text: "Waan ku jeclahay", family: SANS, dir: "ltr" },
  { code: "az", name: "Azerbaijani", text: "Səni sevirəm", family: SANS, dir: "ltr" },
  { code: "kk", name: "Kazakh", text: "Мен сені жақсы көремін", family: SANS, dir: "ltr" },
  { code: "uz", name: "Uzbek", text: "Seni sevaman", family: SANS, dir: "ltr" },
  { code: "ka", name: "Georgian", text: "მიყვარხარ", family: "Noto Sans Georgian", dir: "ltr" },
  { code: "hy", name: "Armenian", text: "Ես քեզ սիրում եմ", family: "Noto Sans Armenian", dir: "ltr" },
];

/** Unique Noto families used above, each with a sample string for font loading. */
export function uniqueFontFamilies(): { family: string; sample: string }[] {
  const map = new Map<string, string>();
  for (const lang of LOVE_LANGUAGES) {
    if (!map.has(lang.family)) map.set(lang.family, lang.text);
  }
  return [...map.entries()].map(([family, sample]) => ({ family, sample }));
}
