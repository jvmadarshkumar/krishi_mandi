"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Mic, MicOff, Volume2, Square } from "lucide-react";
import cropDict from "@/locales/crops.json";
import { useTranslation } from "@/components/LanguageProvider";

const SPEECH_LOCALE_MAP = {
  en: "en-IN",
  hi: "hi-IN",
  pa: "pa-IN",
};

const GURMUKHI_TO_DEVANAGARI_SPECIAL = {
  "\u0A01": "\u0901", // adak bindi
  "\u0A02": "\u0902", // bindi -> anusvara
  "\u0A03": "\u0903", // visarga
  "\u0A59": "\u0959", // khha
  "\u0A5A": "\u095A", // ghha
  "\u0A5B": "\u095B", // za
  "\u0A5C": "\u095C", // rra
  "\u0A5E": "\u095E", // fa
  "\u0A70": "\u0902", // tippi -> anusvara
  "\u0A71": "",       // addak (handled below)
  "\u0A72": "\u0907", // iri
  "\u0A73": "\u0909", // ura
  "\u0A74": "ॐ",
};

/**
 * Convert Gurmukhi (U+0A00-U+0A7F) text into Devanagari (U+0900-U+097F) so Hindi TTS
 * voices can read Punjabi words aloud when no native pa-IN voice is installed.
 */
function gurmukhiToDevanagari(text) {
  let out = "";
  const chars = Array.from(String(text || ""));
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    // Addak (ੱ) doubles the following consonant in Gurmukhi
    if (ch === "\u0A71" && i + 1 < chars.length) {
      const next = chars[i + 1];
      const nextCode = next.charCodeAt(0);
      if (nextCode >= 0x0a15 && nextCode <= 0x0a39) {
        out += String.fromCharCode(nextCode - 0x0100) + "\u094D";
      }
      continue;
    }
    if (ch in GURMUKHI_TO_DEVANAGARI_SPECIAL) {
      out += GURMUKHI_TO_DEVANAGARI_SPECIAL[ch];
      continue;
    }
    const code = ch.charCodeAt(0);
    // Gurmukhi core block maps cleanly to Devanagari at -0x0100
    if (code >= 0x0a05 && code <= 0x0a4d) {
      out += String.fromCharCode(code - 0x0100);
    } else if (code >= 0x0a66 && code <= 0x0a6f) {
      out += String(code - 0x0a66);
    } else {
      out += ch;
    }
  }
  return out;
}

const INDIC_CONSONANTS = {
  // Devanagari consonants
  "\u0915": "k", "\u0916": "kh", "\u0917": "g", "\u0918": "gh", "\u0919": "ng",
  "\u091A": "ch", "\u091B": "chh", "\u091C": "j", "\u091D": "jh", "\u091E": "ny",
  "\u091F": "t", "\u0920": "th", "\u0921": "d", "\u0922": "dh", "\u0923": "n",
  "\u0924": "t", "\u0925": "th", "\u0926": "d", "\u0927": "dh", "\u0928": "n",
  "\u092A": "p", "\u092B": "ph", "\u092C": "b", "\u092D": "bh", "\u092E": "m",
  "\u092F": "y", "\u0930": "r", "\u0932": "l", "\u0933": "l", "\u0935": "v",
  "\u0936": "sh", "\u0937": "sh", "\u0938": "s", "\u0939": "h",
  "\u0958": "q", "\u0959": "kh", "\u095A": "gh", "\u095B": "z", "\u095C": "r", "\u095D": "rh", "\u095E": "f",
};

const INDIC_VOWELS = {
  "\u0905": "a", "\u0906": "aa", "\u0907": "i", "\u0908": "ee", "\u0909": "u", "\u090A": "oo",
  "\u090F": "e", "\u0910": "ai", "\u0913": "o", "\u0914": "au",
};

const INDIC_MATRAS = {
  "\u093E": "aa", "\u093F": "i", "\u0940": "ee", "\u0941": "u", "\u0942": "oo",
  "\u0947": "e", "\u0948": "ai", "\u094B": "o", "\u094C": "au",
  "\u094D": "", // virama/halant
};

/**
 * Fallback phonetic Latin transliteration when the browser only has English TTS voices.
 */
function indicToPhoneticLatin(text) {
  const dev = gurmukhiToDevanagari(text).replace(/।/g, ". ");
  const chars = Array.from(dev);
  let out = "";
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    if (ch in INDIC_CONSONANTS) {
      const next = chars[i + 1] || "";
      out += INDIC_CONSONANTS[ch];
      if (next in INDIC_MATRAS) {
        out += INDIC_MATRAS[next];
        i += 1;
      } else if (next !== "\u094D" && i + 1 < chars.length && /[\u0900-\u097F]/.test(next)) {
        out += "a";
      }
    } else if (ch in INDIC_VOWELS) {
      out += INDIC_VOWELS[ch];
    } else if (ch === "\u0902" || ch === "\u0901") {
      out += "n";
    } else if (ch === "\u093C") {
      // nukta ignored
    } else {
      out += ch;
    }
  }
  return out.replace(/\s+/g, " ").trim();
}

function normalizeSpokenNumbers(text, lang) {
  const unitWord = lang === "pa" ? "ਰੁਪਏ" : lang === "hi" ? "रुपये" : "rupees";
  return String(text || "")
    .replace(/₹\s*([\d,]+)/g, (_, num) => `${num.replace(/,/g, "")} ${unitWord}`)
    .replace(/(\d),(\d)/g, "$1$2")
    .replace(/\//g, " per ");
}

/**
 * Match spoken text (English, Hindi, or Punjabi) against known crops and states.
 */
function parseSpokenFarmTerms(transcript) {
  const clean = String(transcript || "").trim().toLowerCase();
  if (!clean) return { raw: "", crop: "", state: "" };

  let matchedCrop = "";
  for (const [cropKey, labels] of Object.entries(cropDict.crops || {})) {
    const candidates = [cropKey, labels.en, labels.hi, labels.pa].filter(Boolean);
    if (candidates.some((c) => clean.includes(String(c).toLowerCase()))) {
      matchedCrop = cropKey;
      break;
    }
  }

  let matchedState = "";
  for (const [stateKey, labels] of Object.entries(cropDict.states || {})) {
    const candidates = [stateKey, labels.en, labels.hi, labels.pa].filter(Boolean);
    if (candidates.some((s) => clean.includes(String(s).toLowerCase()))) {
      matchedState = stateKey;
      break;
    }
  }

  return { raw: transcript.trim(), crop: matchedCrop, state: matchedState };
}

const emptySubscribe = () => () => {};

/**
 * Browser Web Speech API microphone button (works in Chrome/Edge without extra API keys).
 */
export function VoiceSearchButton({ onResult, className = "", dark = false }) {
  const { lang, t } = useTranslation();
  const [listening, setListening] = useState(false);
  const supported = useSyncExternalStore(
    emptySubscribe,
    () =>
      typeof window !== "undefined" &&
      Boolean(window.SpeechRecognition || window.webkitSpeechRecognition),
    () => false
  );

  if (!supported) return null;

  const handleToggle = () => {
    if (listening) return;
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) return;

    const recognition = new SpeechRec();
    recognition.lang = SPEECH_LOCALE_MAP[lang] || "en-IN";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    setListening(true);
    recognition.onresult = (event) => {
      const transcript = event?.results?.[0]?.[0]?.transcript || "";
      if (transcript && onResult) {
        onResult(parseSpokenFarmTerms(transcript));
      }
    };
    recognition.onerror = () => {
      setListening(false);
    };
    recognition.onend = () => {
      setListening(false);
    };
    recognition.start();
  };

  const baseTone = dark
    ? "bg-forest-surface-glass/90 text-harvest-gold border-dark-outline-variant hover:border-harvest-gold"
    : "bg-light-surface-container-low text-forest-green border-light-outline-variant/70 hover:border-forest-green";

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={listening ? t("voice.listening") : t("voice.micAria")}
      title={listening ? t("voice.listening") : t("voice.micAria")}
      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-full border font-label text-label-sm transition-colors ${
        listening ? "bg-harvest-gold text-on-harvest-gold border-harvest-gold animate-pulse" : baseTone
      } ${className}`}
    >
      {listening ? (
        <MicOff className="w-4 h-4 shrink-0" aria-hidden="true" />
      ) : (
        <Mic className="w-4 h-4 shrink-0" aria-hidden="true" />
      )}
      <span>{listening ? t("voice.listening") : t("voice.speakBtn")}</span>
    </button>
  );
}

/**
 * Browser SpeechSynthesis read-aloud button in English, Hindi, or Punjabi.
 * Automatically picks matching pa/hi/en voices and transliterates Indic scripts
 * when a browser lacks a native Punjabi/Hindi voice so words are never skipped.
 */
export function SpeakButton({ text, className = "", dark = false }) {
  const { lang, t } = useTranslation();
  const [speaking, setSpeaking] = useState(false);
  const [voices, setVoices] = useState([]);
  const supported = useSyncExternalStore(
    emptySubscribe,
    () => typeof window !== "undefined" && "speechSynthesis" in window,
    () => false
  );

  useEffect(() => {
    if (!supported) return undefined;
    const synth = window.speechSynthesis;
    const updateVoices = () => {
      const list = synth.getVoices();
      if (Array.isArray(list) && list.length > 0) {
        setVoices(list);
      }
    };
    const timer = setTimeout(updateVoices, 0);
    synth.addEventListener?.("voiceschanged", updateVoices);

    return () => {
      clearTimeout(timer);
      synth.removeEventListener?.("voiceschanged", updateVoices);
      synth.cancel();
    };
  }, [supported]);

  if (!supported || !text) return null;

  const findVoice = (prefix) =>
    voices.find((v) => v.lang?.toLowerCase().startsWith(prefix)) || null;

  const handleToggle = () => {
    const synth = window.speechSynthesis;
    if (speaking) {
      synth.cancel();
      setSpeaking(false);
      return;
    }

    synth.cancel();
    const availableVoices = voices.length ? voices : synth.getVoices();
    const pick = (prefix) =>
      availableVoices.find((v) => v.lang?.toLowerCase().startsWith(prefix)) || null;

    let spokenText = normalizeSpokenNumbers(text, lang);
    let targetLang = SPEECH_LOCALE_MAP[lang] || "en-IN";
    let chosenVoice = pick(lang);

    if (lang === "pa") {
      if (chosenVoice) {
        targetLang = chosenVoice.lang;
      } else {
        const hiVoice = pick("hi");
        if (hiVoice) {
          chosenVoice = hiVoice;
          targetLang = hiVoice.lang;
          spokenText = gurmukhiToDevanagari(spokenText);
        } else {
          chosenVoice = findVoice("en-in") || pick("en");
          targetLang = chosenVoice?.lang || "en-IN";
          spokenText = indicToPhoneticLatin(normalizeSpokenNumbers(text, "en"));
        }
      }
    } else if (lang === "hi") {
      if (chosenVoice) {
        targetLang = chosenVoice.lang;
      } else {
        chosenVoice = findVoice("en-in") || pick("en");
        targetLang = chosenVoice?.lang || "en-IN";
        spokenText = indicToPhoneticLatin(normalizeSpokenNumbers(text, "en"));
      }
    } else if (chosenVoice) {
      targetLang = chosenVoice.lang;
    }

    const utterance = new SpeechSynthesisUtterance(spokenText);
    utterance.lang = targetLang;
    if (chosenVoice) utterance.voice = chosenVoice;
    utterance.rate = 0.95;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    synth.speak(utterance);
  };

  const baseTone = dark
    ? "bg-forest-surface-glass/90 text-on-forest-green border-dark-outline-variant hover:border-harvest-gold"
    : "bg-light-surface-container-low text-forest-green border-light-outline-variant/70 hover:border-forest-green";

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={speaking ? t("voice.stopBtn") : t("voice.listenBtn")}
      className={`no-print inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border font-label text-label-sm transition-colors ${
        speaking ? "bg-harvest-gold text-on-harvest-gold border-harvest-gold" : baseTone
      } ${className}`}
    >
      {speaking ? (
        <Square className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <Volume2 className="w-4 h-4 shrink-0" aria-hidden="true" />
      )}
      <span>{speaking ? t("voice.stopBtn") : t("voice.listenBtn")}</span>
    </button>
  );
}
