"use client";

import { Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useTranslation } from "@/components/LanguageProvider";

const SOURCE_CONFIG = {
  live: {
    labelKey: "common.live",
    lightVariant: "positive",
    darkVariant: "darkPositive",
    dotColor: "bg-leaf-green",
  },
  cached: {
    labelKey: "common.cached",
    lightVariant: "tertiary",
    darkVariant: "glass",
    dotColor: "bg-harvest-gold",
  },
  sample: {
    labelKey: "common.sampleData",
    lightVariant: "clay",
    darkVariant: "glass",
    dotColor: "bg-soft-clay",
  },
};

/**
 * Displays whether price data came from live government API, cached MongoDB, or sample seed data.
 */
export function DataSourceBadge({ source = "sample", dark = false, className = "" }) {
  const { t } = useTranslation();
  if (!source || source === "sample") {
    return null;
  }
  const cfg = SOURCE_CONFIG[source] || SOURCE_CONFIG.cached;
  const variant = dark ? cfg.darkVariant : cfg.lightVariant;

  return (
    <Badge variant={variant} className={`font-label text-label-sm ${className}`}>
      <span className={`w-2 h-2 rounded-full shrink-0 ${cfg.dotColor}`} aria-hidden="true" />
      <span>{t(cfg.labelKey)}</span>
    </Badge>
  );
}

/**
 * Displays whether explanation copy came from Gemini AI or deterministic rule-based logic.
 */
export function AiSourceBadge({ aiGenerated = false, dark = false, className = "" }) {
  const { t } = useTranslation();
  const variant = dark
    ? aiGenerated
      ? "darkPositive"
      : "glass"
    : aiGenerated
      ? "positive"
      : "tertiary";

  return (
    <Badge variant={variant} className={`font-label text-label-sm ${className}`}>
      <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
      <span>{aiGenerated ? t("common.aiGenerated") : t("common.ruleBased")}</span>
    </Badge>
  );
}
