// ---------------------------------------------------------
// Text-to-Speech (Read Aloud) Module
// Supports English, Urdu Script, AND Roman Urdu auto-accent detection.
// Uses authentic South Asian / Urdu voice accents for Roman Urdu text
// so it doesn't sound awkward with an American accent!
// ---------------------------------------------------------

let currentUtterance = null;
let currentActiveTtsBtn = null;

/**
 * Clean markdown text so TTS reads naturally without spelling out
 * symbols like asterisks, hashes, backticks, code blocks, or URLs.
 * Keeps punctuation (. , ? !) so speech synthesis pauses naturally.
 */
function cleanTextForSpeech(text) {
  if (!text) return "";

  let cleaned = text;

  // 1. Remove <think>...</think> reasoning blocks completely
  cleaned = cleaned.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "");

  // 2. Remove memory tags completely
  cleaned = cleaned.replace(/<(auto_memory|save_memory|delete_memory|clear_memory)[\s\S]*?(?:<\/\1>|$)/gi, "");

  // 3. Remove code blocks ```...``` (optionally replace with brief notice)
  cleaned = cleaned.replace(/```[\s\S]*?```/g, " [code block omitted] ");

  // 4. Remove inline code backticks `code`
  cleaned = cleaned.replace(/`([^`]+)`/g, "$1");

  // 5. Remove URLs
  cleaned = cleaned.replace(/https?:\/\/\S+/gi, "");

  // 6. Convert Markdown links [text](url) -> text
  cleaned = cleaned.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");

  // 7. Strip Markdown bold, italic (*, _), headings (#), blockquotes (>)
  cleaned = cleaned.replace(/#{1,6}\s+/g, "");
  cleaned = cleaned.replace(/(\*\*|__)(.*?)\1/g, "$2");
  cleaned = cleaned.replace(/(\*|_)(.*?)\1/g, "$2");
  cleaned = cleaned.replace(/^\s*>\s+/gm, "");
  cleaned = cleaned.replace(/^\s*[-*+]\s+/gm, "");
  cleaned = cleaned.replace(/^\s*\d+\.\s+/gm, "");

  // 8. Remove any remaining HTML tags
  cleaned = cleaned.replace(/<[^>]*>/g, "");

  // 9. Clean up extra newlines while preserving sentence punctuation for natural pauses
  cleaned = cleaned.replace(/\n+/g, ". ").replace(/\s+/g, " ").trim();

  return cleaned;
}

/**
 * Detect language of text:
 * Supports Urdu script (\u0600-\u06FF) AND Roman Urdu word detection.
 * Returns 'ur-PK' for both Urdu script and Roman Urdu so voice synthesis uses an Urdu/South Asian accent!
 */
function detectLanguage(text) {
  if (!text) return 'en-US';

  // 1. Check for Urdu / Arabic script characters
  const urduScriptRegex = /[\u0600-\u06FF]/;
  if (urduScriptRegex.test(text)) {
    return 'ur-PK';
  }

  // 2. Check for common Roman Urdu words
  const romanUrduWords = /\b(aur|bhi|hain|hai|hy|mein|me|se|ko|ka|ki|ke|kya|kia|kue|kisi|kuch|tum|aap|mera|meri|meray|mujhe|mujhy|ye|yeh|wo|woh|raha|rahi|rahe|karo|batao|shuru|baat|khana|bohot|bohat|achha|acha|theek|thik|phir|kal|pata|nhi|nahi|hn|han|karna|hmaray|apne|apni|par|per)\b/i;
  if (romanUrduWords.test(text)) {
    return 'ur-PK';
  }

  return 'en-US';
}

/**
 * Select best matching voice from available Web Speech API voices.
 * For Urdu ('ur-PK' or 'ur'), tries:
 * 1. Native Urdu voice ('ur-PK', 'ur-IN', 'ur')
 * 2. South Asian / Hindi / Indian English voice ('hi-IN', 'hi', 'en-IN') which reads Roman Urdu with authentic South Asian / Urdu accent!
 * 3. Default fallback
 */
function getBestVoice(langCode) {
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;

  if (langCode.startsWith('ur')) {
    // 1. Look for Urdu voice
    let urduVoice = voices.find(v => v.lang.startsWith('ur'));
    if (urduVoice) return urduVoice;

    // 2. Look for Hindi or Indian English voice (reads Roman Urdu with authentic South Asian / Urdu accent!)
    let southAsianVoice = voices.find(v => v.lang.startsWith('hi') || v.lang === 'en-IN' || v.lang === 'en_IN');
    if (southAsianVoice) return southAsianVoice;
  }

  // Exact match e.g. 'en-US'
  let matched = voices.find(v => v.lang === langCode || v.lang.replace('_', '-') === langCode);
  if (matched) return matched;

  // Prefix match e.g. 'en'
  const prefix = langCode.split('-')[0];
  matched = voices.find(v => v.lang.startsWith(prefix));
  if (matched) return matched;

  // Fallback to default voice
  return voices.find(v => v.default) || voices[0];
}

/**
 * Toggle Read Aloud for a message.
 * Stops current playback if active, or starts playing new text.
 */
function toggleReadAloud(rawText, btnElement) {
  if (!('speechSynthesis' in window)) {
    alert("Sorry, your browser does not support text-to-speech.");
    return;
  }

  // If already speaking the same message button -> stop it
  if (window.speechSynthesis.speaking && currentActiveTtsBtn === btnElement) {
    stopReadAloud();
    return;
  }

  // Stop any ongoing speech first
  stopReadAloud();

  const speechText = cleanTextForSpeech(rawText);
  if (!speechText) return;

  const langCode = detectLanguage(speechText);
  const utterance = new SpeechSynthesisUtterance(speechText);
  utterance.lang = langCode;
  utterance.rate = 0.95; // Slightly natural pace for human-like feeling
  utterance.pitch = 1.0;

  const bestVoice = getBestVoice(langCode);
  if (bestVoice) {
    utterance.voice = bestVoice;
  }

  // UI state: update button icon to stop
  currentUtterance = utterance;
  currentActiveTtsBtn = btnElement;
  setTtsBtnIcon(btnElement, 'volume_off', 'Stop reading');

  utterance.onend = () => {
    resetTtsBtnState();
  };

  utterance.onerror = (e) => {
    console.error("Speech synthesis error:", e);
    resetTtsBtnState();
  };

  window.speechSynthesis.speak(utterance);
}

/**
 * Stop currently active speech playback and reset UI buttons.
 */
function stopReadAloud() {
  if ('speechSynthesis' in window && window.speechSynthesis.speaking) {
    window.speechSynthesis.cancel();
  }
  resetTtsBtnState();
}

function resetTtsBtnState() {
  if (currentActiveTtsBtn) {
    setTtsBtnIcon(currentActiveTtsBtn, 'volume_up', 'Read aloud');
    currentActiveTtsBtn = null;
  }
  currentUtterance = null;
}

function setTtsBtnIcon(btn, iconName, titleText) {
  if (!btn) return;
  btn.title = titleText;
  const iconSpan = btn.querySelector('.material-symbols-outlined');
  if (iconSpan) {
    iconSpan.textContent = iconName;
  }
  if (iconName === 'volume_off') {
    btn.classList.add('text-primary');
  } else {
    btn.classList.remove('text-primary');
  }
}

// Pre-load voices (chrome requires voice list initialization)
if ('speechSynthesis' in window) {
  window.speechSynthesis.onvoiceschanged = () => {
    window.speechSynthesis.getVoices();
  };
}
