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
 */
export function SpeakButton({ text, className = "", dark = false }) {
  const { lang, t } = useTranslation();
  const [speaking, setSpeaking] = useState(false);
  const supported = useSyncExternalStore(
    emptySubscribe,
    () => typeof window !== "undefined" && "speechSynthesis" in window,
    () => false
  );

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  if (!supported || !text) return null;

  const handleToggle = () => {
    const synth = window.speechSynthesis;
    if (speaking) {
      synth.cancel();
      setSpeaking(false);
      return;
    }

    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = SPEECH_LOCALE_MAP[lang] || "en-IN";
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
