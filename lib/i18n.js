import enDict from "@/locales/en.json";
import hiDict from "@/locales/hi.json";
import paDict from "@/locales/pa.json";
import cropDict from "@/locales/crops.json";

export const DEFAULT_LANG = "en";
export const SUPPORTED_LANGS = ["en", "hi", "pa"];

export const LANGUAGE_OPTIONS = [
  { code: "en", shortLabel: "EN", nativeName: "English" },
  { code: "hi", shortLabel: "हिं", nativeName: "हिन्दी" },
  { code: "pa", shortLabel: "ਪੰ", nativeName: "ਪੰਜਾਬੀ" },
];

const DICTIONARIES = {
  en: enDict,
  hi: hiDict,
  pa: paDict,
};

const INTL_LOCALES = {
  en: "en-IN-u-nu-latn",
  hi: "hi-IN-u-nu-latn",
  pa: "pa-IN-u-nu-latn",
};

const ENGLISH_MONTH_INDEX = {
  january: 0,
  february: 1,
  march: 2,
  april: 3,
  may: 4,
  june: 5,
  july: 6,
  august: 7,
  september: 8,
  october: 9,
  november: 10,
  december: 11,
};

/**
 * Normalize any language input to one of "en", "hi", or "pa".
 */
export function normalizeLang(lang) {
  const clean = String(lang || "")
    .trim()
    .toLowerCase();
  if (SUPPORTED_LANGS.includes(clean)) return clean;
  return DEFAULT_LANG;
}

/**
 * Return the Intl locale string with Latin numerals enforced.
 */
export function getIntlLocale(lang) {
  return INTL_LOCALES[normalizeLang(lang)];
}

/**
 * Read a nested key path (e.g., "dashboard.greeting") from a dictionary object.
 */
function lookupPath(obj, keyPath) {
  if (!obj || !keyPath) return undefined;
  const parts = String(keyPath).split(".");
  let current = obj;
  for (const part of parts) {
    if (current && typeof current === "object" && part in current) {
      current = current[part];
    } else {
      return undefined;
    }
  }
  return typeof current === "string" ? current : undefined;
}

/**
 * Replace "{varName}" placeholders in a localized template string.
 */
function interpolate(template, vars = {}) {
  if (!vars || typeof vars !== "object") return template;
  return String(template).replace(/\{(\w+)\}/g, (match, name) => {
    if (vars[name] === undefined || vars[name] === null) return match;
    return String(vars[name]);
  });
}

/**
 * Translate a dot-separated key with English fallback and variable substitution.
 */
export function translate(lang, key, vars) {
  const safeLang = normalizeLang(lang);
  const localized = lookupPath(DICTIONARIES[safeLang], key);
  const fallback = lookupPath(DICTIONARIES.en, key);
  const template = localized ?? fallback ?? key;
  return interpolate(template, vars);
}

/**
 * Look up a localized entry in a section of locales/crops.json (case-insensitive).
 */
function lookupTaxonomy(sectionName, rawValue, lang) {
  if (!rawValue) return "";
  const safeLang = normalizeLang(lang);
  const section = cropDict[sectionName] || {};
  const target = String(rawValue).trim();

  if (section[target]) {
    return section[target][safeLang] || section[target].en || target;
  }

  const lower = target.toLowerCase();
  const matchedKey = Object.keys(section).find((k) => k.toLowerCase() === lower);
  if (matchedKey) {
    return section[matchedKey][safeLang] || section[matchedKey].en || target;
  }

  return target;
}

export function tCrop(name, lang = DEFAULT_LANG) {
  return lookupTaxonomy("crops", name, lang);
}

export function tSeason(name, lang = DEFAULT_LANG) {
  return lookupTaxonomy("seasons", name, lang);
}

export function tSoil(name, lang = DEFAULT_LANG) {
  return lookupTaxonomy("soils", name, lang);
}

export function tState(name, lang = DEFAULT_LANG) {
  return lookupTaxonomy("states", name, lang);
}

const PA_MONTHS_LONG = [
  "ਜਨਵਰੀ",
  "ਫ਼ਰਵਰੀ",
  "ਮਾਰਚ",
  "ਅਪ੍ਰੈਲ",
  "ਮਈ",
  "ਜੂਨ",
  "ਜੁਲਾਈ",
  "ਅਗਸਤ",
  "ਸਤੰਬਰ",
  "ਅਕਤੂਬਰ",
  "ਨਵੰਬਰ",
  "ਦਸੰਬਰ",
];

const PA_MONTHS_SHORT = [
  "ਜਨ",
  "ਫ਼ਰ",
  "ਮਾਰਚ",
  "ਅਪ੍ਰੈ",
  "ਮਈ",
  "ਜੂਨ",
  "ਜੁਲਾ",
  "ਅਗ",
  "ਸਤੰ",
  "ਅਕਤੂ",
  "ਨਵੰ",
  "ਦਸੰ",
];

const PA_WEEKDAYS_SHORT = ["ਐਤ", "ਸੋਮ", "ਮੰਗਲ", "ਬੁੱਧ", "ਵੀਰ", "ਸ਼ੁੱਕਰ", "ਸ਼ਨਿ"];

/**
 * Format an ISO date string (YYYY-MM-DD or Date) using Intl.DateTimeFormat with Latin digits
 * and explicit Gurmukhi labels so browsers lacking Punjabi ICU data never fall back to "M12".
 */
export function formatLocaleDate(dateInput, lang = DEFAULT_LANG, options) {
  if (!dateInput) return "";
  const raw = String(dateInput).trim();
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(raw);
  const dt = new Date(isDateOnly ? `${raw}T00:00:00Z` : raw);
  if (Number.isNaN(dt.getTime())) return raw;

  const safeLang = normalizeLang(lang);
  const formatOptions = options || {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  };

  if (safeLang === "pa") {
    const useUtc = formatOptions.timeZone === "UTC";
    if (formatOptions.weekday === "short" && !formatOptions.day && !formatOptions.month) {
      return PA_WEEKDAYS_SHORT[useUtc ? dt.getUTCDay() : dt.getDay()];
    }
    const day = useUtc ? dt.getUTCDate() : dt.getDate();
    const monthIndex = useUtc ? dt.getUTCMonth() : dt.getMonth();
    const year = useUtc ? dt.getUTCFullYear() : dt.getFullYear();
    const monthList = formatOptions.month === "long" ? PA_MONTHS_LONG : PA_MONTHS_SHORT;
    const monthLabel = monthList[monthIndex];

    const hasTime = Boolean(formatOptions.hour || formatOptions.minute);
    const timeSuffix = hasTime
      ? `, ${String(useUtc ? dt.getUTCHours() : dt.getHours()).padStart(2, "0")}:${String(
          useUtc ? dt.getUTCMinutes() : dt.getMinutes()
        ).padStart(2, "0")}`
      : "";

    if (formatOptions.year) {
      return `${day} ${monthLabel} ${year}${timeSuffix}`;
    }
    if (formatOptions.month && formatOptions.day) {
      return `${day} ${monthLabel}${timeSuffix}`;
    }
    if (formatOptions.month) {
      return monthLabel;
    }
  }

  return new Intl.DateTimeFormat(getIntlLocale(safeLang), formatOptions).format(dt);
}

/**
 * Format a calendar month index (0-11), YYYY-MM key, or English month name in the chosen locale.
 */
export function formatLocaleMonth(monthInput, lang = DEFAULT_LANG, monthStyle = "long") {
  let monthIndex = -1;

  if (typeof monthInput === "number" && Number.isInteger(monthInput)) {
    monthIndex = monthInput;
  } else if (typeof monthInput === "string") {
    const clean = monthInput.trim();
    const ymMatch = /^\d{4}-(\d{2})$/.exec(clean);
    if (ymMatch) {
      monthIndex = Number(ymMatch[1]) - 1;
    } else if (clean.toLowerCase() in ENGLISH_MONTH_INDEX) {
      monthIndex = ENGLISH_MONTH_INDEX[clean.toLowerCase()];
    }
  }

  if (monthIndex < 0 || monthIndex > 11) {
    return String(monthInput || "");
  }

  const safeLang = normalizeLang(lang);
  if (safeLang === "pa") {
    return monthStyle === "short" ? PA_MONTHS_SHORT[monthIndex] : PA_MONTHS_LONG[monthIndex];
  }

  const dt = new Date(Date.UTC(2026, monthIndex, 15));
  return new Intl.DateTimeFormat(getIntlLocale(safeLang), {
    month: monthStyle,
    timeZone: "UTC",
  }).format(dt);
}

/**
 * Localize selling recommendation strings ("Sell now", "Wait 2-3 weeks", "Hold until <Month>").
 */
export function translateRecommendation(recommendation, lang = DEFAULT_LANG) {
  const clean = String(recommendation || "").trim();
  if (!clean) return translate(lang, "common.sellNow");

  if (clean === "Sell now") {
    return translate(lang, "common.sellNow");
  }
  if (clean === "Wait 2-3 weeks") {
    return translate(lang, "common.waitWeeks");
  }
  if (clean.startsWith("Hold until ")) {
    const englishMonth = clean.slice("Hold until ".length).trim();
    const localizedMonth = formatLocaleMonth(englishMonth, lang, "long");
    return translate(lang, "common.holdUntil", { month: localizedMonth });
  }
  return clean;
}

/**
 * Localize trend label ("rising" | "falling" | "stable").
 */
export function translateTrendLabel(trend, lang = DEFAULT_LANG) {
  if (trend === "rising") return translate(lang, "common.trendRising");
  if (trend === "falling") return translate(lang, "common.trendFalling");
  return translate(lang, "common.trendStable");
}

const API_ERROR_KEY_MAP = {
  "Invalid email or password.": "errors.apiInvalidCredentials",
  "Email and password are required.": "errors.authMissingFields",
  "Full name is required.": "errors.authNameRequired",
  "Please enter a valid email address.": "errors.authEmailInvalid",
  "Password must be at least 6 characters long.": "errors.authPasswordMin",
  "An account with this email already exists.": "errors.apiDuplicateEmail",
  "This account uses Google login.": "errors.apiUseGoogleLogin",
  "Your account has been blocked. Please contact support.": "errors.apiAccountBlocked",
  "Please enter a valid 6-digit verification code.": "errors.otpInvalid",
  "Incorrect verification code. Please check and try again.": "errors.otpWrongCode",
  "Verification code expired or not found. Please request a new code.": "errors.otpExpired",
  "Too many wrong attempts. Please request a new code.": "errors.otpMaxAttempts",
  "Please wait before requesting a new verification code.": "errors.otpCooldown",
  "Too many OTP requests. Please try again in an hour.": "errors.otpHourlyLimit",
  "Unable to send password reset code right now. Please try again.": "errors.forgotSendFailed",
  "Unable to reset password right now. Please try again.": "errors.resetPasswordFailed",
  "Unable to verify code right now. Please try again.": "errors.otpVerifyFailed",
  "Unable to resend verification code right now. Please try again.": "errors.otpResendFailed",
  "Unable to send verification email right now. Please try again shortly.": "errors.otpEmailSendFailed",
  "Email service is not configured right now.": "errors.otpEmailSendFailed",
  "Authentication required.": "errors.apiAuthRequired",
  "Unable to log in right now. Please try again.": "errors.authLoginFailed",
  "Unable to create account right now. Please try again.": "errors.authSignupFailed",
  "Unable to load current mandi prices right now.": "errors.pricesLoadFailed",
  "Unable to load price history right now.": "errors.trendsLoadFailed",
  "Unable to load nearby markets right now.": "errors.marketsLoadFailed",
  "Unable to generate crop recommendations right now.": "errors.insightsLoadFailed",
  "Unable to generate selling insights right now.": "errors.insightsLoadFailed",
  "Name must be between 2 and 80 characters.": "contact.errName",
  "Please choose a valid message type.": "contact.errType",
  "Subject must be between 3 and 120 characters.": "contact.errSubject",
  "Message must be between 10 and 2000 characters.": "contact.errMessage",
  "Too many messages sent recently. Please wait an hour and try again.": "contact.errRateIp",
  "You have reached the daily limit of 3 messages for this email. Please try again tomorrow.": "contact.errRateEmail",
};

/**
 * Map known English API error messages to the active locale with safe fallback.
 */
export function translateApiError(rawMessage, lang = DEFAULT_LANG, fallbackKey) {
  const clean = String(rawMessage || "").trim();
  const mappedKey = API_ERROR_KEY_MAP[clean];
  if (mappedKey) {
    return translate(lang, mappedKey);
  }
  if (clean && normalizeLang(lang) === "en") {
    return clean;
  }
  return fallbackKey ? translate(lang, fallbackKey) : clean || translate(lang, "errors.insightsLoadFailed");
}
