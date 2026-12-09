"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowRight, RotateCcw, Search, Sparkles, X, Zap } from "lucide-react";
import locations from "@/data/locations.json";
import { Badge, LiveDotBadge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NumberTicker } from "@/components/ui/number-ticker";
import { SurfaceReveal } from "@/components/ui/motion-primitives";
import { DataSourceBadge } from "@/components/cards/DataSourceBadge";
import { HarvestIllustration } from "@/components/cards/HarvestIllustration";
import { PriceCard } from "@/components/cards/PriceCard";
import { getCropEmoji } from "@/components/providers/FarmContext";
import { useTranslation } from "@/components/LanguageProvider";

const STATE_LIST = Object.keys(locations);

const FILTERS = [
  { key: "all", crop: null, labelKey: "overview.filterAll" },
  { key: "wheat", crop: "Wheat" },
  { key: "onion", crop: "Onion" },
  { key: "soybean", crop: "Soybean" },
  { key: "tomato", crop: "Tomato" },
  { key: "rice", crop: "Rice" },
  { key: "cotton", crop: "Cotton" },
  { key: "mustard", crop: "Mustard" },
  { key: "potato", crop: "Potato" },
];

export default function OverviewPage() {
  const { t, tCrop, tState, formatDate } = useTranslation();
  const [cropFilter, setCropFilter] = useState("all");
  const [selectedState, setSelectedState] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");

  const [overviewData, setOverviewData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorKey, setErrorKey] = useState("");
  const requestIdRef = useRef(0);

  const fetchOverview = useCallback(async (stateVal, queryVal, cropVal) => {
    const reqId = ++requestIdRef.current;

    try {
      const qs = new URLSearchParams();
      if (stateVal) qs.set("state", stateVal);
      if (queryVal) qs.set("q", queryVal);
      if (cropVal && cropVal !== "all") qs.set("crop", cropVal);

      const url = `/api/prices/overview${qs.toString() ? `?${qs.toString()}` : ""}`;
      const res = await fetch(url, { cache: "no-store" });
      const json = await res.json();

      if (reqId !== requestIdRef.current) return;

      if (!res.ok) {
        setErrorKey("overview.overviewLoadFailed");
        return;
      }

      setErrorKey("");
      setOverviewData(json);
    } catch {
      if (reqId === requestIdRef.current) {
        setErrorKey("overview.overviewLoadFailed");
      }
    } finally {
      if (reqId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function syncOverview() {
      if (!active) return;
      await fetchOverview(selectedState, appliedQuery, cropFilter);
    }

    syncOverview();
    return () => {
      active = false;
    };
  }, [selectedState, appliedQuery, cropFilter, fetchOverview]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const trimmed = searchInput.trim();
    setErrorKey("");
    setIsLoading(true);
    setCropFilter("all");

    if (trimmed === appliedQuery && cropFilter === "all") {
      fetchOverview(selectedState, trimmed, "all");
    } else {
      setAppliedQuery(trimmed);
    }
  };

  const handleClearSearch = () => {
    setSearchInput("");
    setErrorKey("");
    if (appliedQuery || cropFilter !== "all") {
      setIsLoading(true);
      setCropFilter("all");
      setAppliedQuery("");
    }
  };

  const handleResetAll = () => {
    setSearchInput("");
    setErrorKey("");
    if (selectedState || appliedQuery || cropFilter !== "all") {
      setIsLoading(true);
      setSelectedState("");
      setCropFilter("all");
      setAppliedQuery("");
    }
  };

  const handleStateChange = (nextState) => {
    setErrorKey("");
    setIsLoading(true);
    setCropFilter("all");
    setSelectedState(nextState);
  };

  const handleCropTabClick = (nextCrop) => {
    if (nextCrop === cropFilter) return;
    setErrorKey("");
    setIsLoading(true);
    setCropFilter(nextCrop);
  };

  const isFound = overviewData ? Boolean(overviewData.found) : true;
  const visibleCrops = Array.isArray(overviewData?.cards) ? overviewData.cards : [];
  const liveMandis = Array.isArray(overviewData?.mandis) ? overviewData.mandis : [];
  const strategies = Array.isArray(overviewData?.strategies) ? overviewData.strategies : [];
  const momentumObj = overviewData?.momentum || { mode: "empty", cropKey: "", state: "", bars: [] };
  const momentumBars = Array.isArray(momentumObj?.bars) ? momentumObj.bars : [];

  const barPrices = momentumBars.map((b) => Number(b.modalPrice || 0)).filter((n) => n > 0);
  const barMinPrice = barPrices.length > 0 ? Math.min(...barPrices) : 0;
  const barMaxPrice = barPrices.length > 0 ? Math.max(...barPrices) : 0;

  const spotlight = overviewData?.spotlight || null;
  const stats = overviewData?.stats || null;
  const activeMandisCount = overviewData?.activeMandisCount ?? 0;

  const liveBadgeText = selectedState
    ? t("overview.liveDotBadgeState", { state: tState(selectedState), count: activeMandisCount })
    : overviewData
      ? t("overview.liveDotBadgeDynamic", { count: activeMandisCount })
      : t("overview.liveDotBadge");

  return (
    <div className="flex flex-col">
      {/* Dark Forest Green Hero Section */}
      <section className="relative overflow-hidden bg-forest-green text-on-forest-green grain-overlay">
        <div className="gold-glow absolute -top-24 right-0 w-96 h-96 pointer-events-none" />

        <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin py-gutter-xl md:py-section grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center relative z-10">
          <SurfaceReveal className="lg:col-span-7 flex flex-col gap-gutter-lg min-w-0">
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <LiveDotBadge label={liveBadgeText} />
              {!isLoading && overviewData?.source && isFound && (
                <DataSourceBadge source={overviewData.source} dark />
              )}
            </div>

            <h1 className="font-headline text-display-lg-mobile md:text-display-lg text-on-forest-green text-balance">
              {t("overview.heroTitleStart")}
              <span className="text-harvest-gold">{t("overview.heroTitleHighlight")}</span>
              {t("overview.heroTitleEnd")}
            </h1>

            <p className="font-body text-body-lg text-dark-on-surface-variant max-w-prose text-pretty">
              {t("overview.heroSubtitle")}
            </p>

            {/* Full-Width Search Input + State Filter + Submit */}
            <form
              onSubmit={handleSearchSubmit}
              className="glass-panel rounded-2xl p-gutter-sm flex flex-col gap-gutter-sm max-w-2xl"
            >
              <label
                htmlFor="overview-search"
                className="w-full flex items-center gap-gutter-sm px-gutter-md py-2.5 bg-dark-surface-container-lowest/70 rounded-xl border border-dark-outline-variant/60 min-w-0 focus-within:border-harvest-gold/70"
              >
                <Search className="w-5 h-5 text-harvest-gold shrink-0" aria-hidden="true" />
                <input
                  id="overview-search"
                  name="q"
                  type="text"
                  inputMode="search"
                  enterKeyHint="search"
                  aria-label={t("overview.searchLabel")}
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={t("overview.searchPlaceholder")}
                  className="w-full min-w-0 bg-transparent border-0 p-0 text-sm sm:text-body-md text-on-forest-green placeholder:text-dark-on-surface-variant/75 focus:outline-none"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    aria-label={t("overview.clearSearchAria")}
                    className="p-1 rounded-full text-dark-on-surface-variant hover:text-harvest-gold transition-colors shrink-0"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </label>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-gutter-sm">
                <select
                  id="overview-state"
                  name="state"
                  aria-label={t("overview.stateFilterAria")}
                  value={selectedState}
                  onChange={(e) => handleStateChange(e.target.value)}
                  className="flex-1 min-w-0 px-gutter-md py-3 rounded-xl bg-dark-surface-container-lowest/70 border border-dark-outline-variant/60 font-label text-label-lg text-on-forest-green focus:outline-none focus:border-harvest-gold"
                >
                  <option value="" className="bg-forest-green text-on-forest-green">
                    {t("overview.allStates")}
                  </option>
                  {STATE_LIST.map((st) => (
                    <option key={st} value={st} className="bg-forest-green text-on-forest-green">
                      {tState(st)}
                    </option>
                  ))}
                </select>

                <Button type="submit" variant="harvestTile" size="tile" className="sm:shrink-0">
                  <Zap className="w-4 h-4" aria-hidden="true" />
                  <span>{t("overview.checkRatesBtn")}</span>
                </Button>
              </div>
            </form>

            {/* Hero Highlight Stats */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md pt-gutter-sm max-w-xl">
              <div className="glass-panel rounded-xl p-gutter-md min-w-0">
                {isLoading ? (
                  <div className="h-7 w-24 rounded bg-dark-surface-container-low animate-pulse mb-1" />
                ) : stats?.primaryPrice ? (
                  <p className="font-mono text-mono-lg text-harvest-gold">
                    <NumberTicker value={stats.primaryPrice} prefix="₹" />
                  </p>
                ) : (
                  <p className="font-mono text-mono-lg text-dark-on-surface-variant tabular-nums">—</p>
                )}
                <p className="font-label text-label-sm text-dark-on-surface-variant break-words">
                  {stats?.primaryCrop
                    ? t("overview.statTopCropLabel", { crop: tCrop(stats.primaryCrop) })
                    : overviewData && !isFound
                      ? t("overview.statNoCropLabel")
                      : t("overview.statWheatLabel")}
                </p>
              </div>

              <div className="glass-panel rounded-xl p-gutter-md min-w-0">
                {isLoading ? (
                  <div className="h-7 w-20 rounded bg-dark-surface-container-low animate-pulse mb-1" />
                ) : stats ? (
                  <p
                    className={`font-mono text-mono-lg tabular-nums ${
                      stats.secondaryPositive ? "text-dark-secondary" : "text-soft-clay"
                    }`}
                  >
                    {stats.secondaryDelta}
                  </p>
                ) : (
                  <p className="font-mono text-mono-lg text-dark-on-surface-variant tabular-nums">—</p>
                )}
                <p className="font-label text-label-sm text-dark-on-surface-variant break-words">
                  {stats?.secondaryCrop
                    ? `${tCrop(stats.secondaryCrop)} • ${t("overview.statMarketDeltaLabel")}`
                    : t("overview.statMarketDeltaLabel")}
                </p>
              </div>

              <div className="glass-panel rounded-xl p-gutter-md min-w-0">
                {isLoading ? (
                  <div className="h-7 w-16 rounded bg-dark-surface-container-low animate-pulse mb-1" />
                ) : (
                  <p className="font-mono text-mono-lg text-on-forest-green tabular-nums">
                    <NumberTicker value={activeMandisCount} suffix={activeMandisCount >= 10 ? "+" : ""} />
                  </p>
                )}
                <p className="font-label text-label-sm text-dark-on-surface-variant">
                  {t("overview.activeMandisLabel")}
                </p>
              </div>
            </div>
          </SurfaceReveal>

          {/* Hero Right: Visual + Floating Glassmorphic AI Card */}
          <SurfaceReveal delay={0.08} className="lg:col-span-5 relative flex flex-col items-center min-w-0">
            <div className="relative w-full rounded-2xl overflow-hidden border border-harvest-gold/25 shadow-2xl bg-dark-surface-container-low">
              <HarvestIllustration variant="sun" className="h-72 md:h-80" />
              <div className="glass-panel rounded-xl p-gutter-md m-gutter-md -mt-12 relative z-10 shadow-xl">
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm mb-gutter-xs">
                  <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-harvest-gold">
                    <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                    {t("overview.aiAdvisorTitle")}
                  </span>
                  {isFound && <Badge variant="darkPositive">{t("overview.sellSignal")}</Badge>}
                </div>
                <p className="font-body text-body-md text-on-forest-green text-pretty">
                  {spotlight
                    ? `${getCropEmoji(spotlight.cropKey || spotlight.rawCrop)} ${t(
                        "overview.spotlightBody",
                        {
                          crop: tCrop(spotlight.cropKey || spotlight.rawCrop),
                          market: spotlight.market,
                          district: spotlight.district,
                          price: Number(spotlight.price).toLocaleString("en-IN"),
                        }
                      )}`
                    : !isFound
                      ? t("overview.emptySearchHint")
                      : t("overview.aiAdvisorBody")}
                </p>
              </div>
            </div>
          </SurfaceReveal>
        </div>
      </section>

      {/* Warm Cream Content Section */}
      <section className="max-w-7xl mx-auto w-full px-gutter-md md:px-page-margin py-gutter-xl md:py-section flex flex-col gap-gutter-xl">
        <div className="flex flex-col gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <span className="font-label text-label-sm text-light-secondary uppercase">
                {t("overview.boardEyebrow")}
              </span>
              {!isLoading && overviewData?.source && isFound && (
                <DataSourceBadge source={overviewData.source} />
              )}
              {!isLoading && overviewData?.updatedDate && isFound && (
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  {t("overview.latestUpdatedPrefix", {
                    date: formatDate(overviewData.updatedDate),
                  })}
                </span>
              )}
            </div>
            <h2 className="font-headline text-display-md-mobile md:text-display-md text-forest-green text-balance">
              {t("overview.boardHeading")}
            </h2>
          </div>

          <div
            className="flex flex-wrap items-center gap-gutter-sm"
            role="tablist"
            aria-label={t("overview.filterAria")}
          >
            {FILTERS.map((item) => {
              const filterId = item.crop || "all";
              const active = cropFilter === filterId;
              return (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleCropTabClick(filterId)}
                  className={`px-gutter-md py-2 rounded-full font-label text-label-lg transition-colors duration-state-change ${
                    active
                      ? "bg-forest-green text-on-forest-green"
                      : "bg-light-surface-container-lowest text-forest-green border border-light-outline-variant hover:bg-light-surface-container"
                  }`}
                >
                  {item.crop ? `${getCropEmoji(item.crop)} ${tCrop(item.crop)}` : t(item.labelKey)}
                </button>
              );
            })}
          </div>
        </div>

        {/* Bento Grid: Live Crop Price Cards with 3D Tilt + NumberTicker */}
        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-lg">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-44 rounded-2xl bg-light-surface-container animate-pulse border border-light-outline-variant/40"
              />
            ))}
          </div>
        ) : errorKey ? (
          <Card variant="elevated" className="border-light-error/30 bg-light-error-container/40">
            <div className="flex items-center gap-gutter-sm text-light-on-error-container">
              <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
              <p className="font-body text-body-md">{t(errorKey)}</p>
            </div>
          </Card>
        ) : !isFound || visibleCrops.length === 0 ? (
          <Card variant="elevated" className="text-center py-gutter-xl items-center">
            <p className="font-headline text-headline-md text-forest-green">
              {t("common.noPricesFound")}
            </p>
            <p className="font-body text-body-md text-light-on-surface-variant max-w-md">
              {t("overview.emptySearchHint")}
            </p>
            <Button type="button" variant="harvest" size="pill" onClick={handleResetAll}>
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>{t("overview.clearFiltersBtn")}</span>
            </Button>
          </Card>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-lg items-stretch">
            {visibleCrops.map((card) => (
              <div key={`${card.key}-${card.market}-${card.district}`} className="flex">
                <PriceCard
                  title={`${getCropEmoji(card.cropKey || card.rawCrop)} ${tCrop(
                    card.cropKey || card.rawCrop
                  )}`}
                  subtitle={`${card.market} • ${card.district}, ${tState(card.state)}`}
                  price={card.price}
                  priceSuffix={t("common.perQtlSpaced")}
                  delta={card.delta}
                  positive={card.positive}
                  note={t("overview.minMaxNote", {
                    min: Number(card.minPrice).toLocaleString("en-IN"),
                    max: Number(card.maxPrice).toLocaleString("en-IN"),
                  })}
                  className="w-full"
                />
              </div>
            ))}
          </div>
        )}

        {/* Bento Row 2 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">
          <Card variant="elevated" className="lg:col-span-7 justify-between gap-gutter-lg">
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm">
              <div className="min-w-0">
                <span className="font-label text-label-sm text-light-secondary">
                  {momentumObj.mode === "trend"
                    ? t("overview.momentumEyebrow")
                    : t("overview.momentumLiveBadge")}
                </span>
                <h3 className="font-headline text-headline-md text-forest-green">
                  {momentumObj.cropKey
                    ? momentumObj.mode === "trend"
                      ? `${getCropEmoji(momentumObj.cropKey)} ${t("overview.momentumTrendTitle", {
                          crop: tCrop(momentumObj.cropKey),
                        })}`
                      : `${getCropEmoji(momentumObj.cropKey)} ${t("overview.momentumMandiTitle", {
                          crop: tCrop(momentumObj.cropKey),
                        })}`
                    : overviewData && !isFound
                      ? t("overview.momentumEmptyHeading")
                      : t("overview.momentumHeading")}
                </h3>
              </div>
              {momentumObj.state && (
                <Badge variant="clay" className="font-label self-start shrink-0">
                  {tState(momentumObj.state)}
                </Badge>
              )}
            </header>

            <div className="bg-light-surface-container-low rounded-xl p-gutter-md min-h-48 flex flex-col justify-end">
              {isLoading ? (
                <div className="h-40 w-full rounded-lg bg-light-surface-container animate-pulse" />
              ) : momentumBars.length === 0 ? (
                <p className="font-body text-body-md text-light-on-surface-variant text-center my-auto">
                  {t("overview.momentumNoData")}
                </p>
              ) : (
                <div className="w-full overflow-x-auto pb-2.5 sm:overflow-visible sm:pb-0">
                  <div
                    className={`grid gap-gutter-xs sm:gap-gutter-sm items-end h-44 pt-gutter-md ${
                      momentumBars.length > 4 ? "min-w-[520px] sm:min-w-0" : "w-full"
                    }`}
                    style={{
                      gridTemplateColumns: `repeat(${momentumBars.length}, minmax(0, 1fr))`,
                    }}
                  >
                    {momentumBars.map((bar, idx) => {
                      const barLabel = bar.date
                        ? formatDate(bar.date, { day: "numeric", month: "short", timeZone: "UTC" })
                        : bar.label;
                      const barColor = bar.highlight
                        ? "bg-harvest-gold shadow-sm"
                        : idx >= Math.max(1, momentumBars.length - 2)
                          ? "bg-leaf-green"
                          : "bg-forest-green/45";
                      return (
                        <div
                          key={bar.key}
                          className="flex flex-col items-center gap-1 h-full justify-end min-w-0"
                          title={
                            bar.subLabel
                              ? `${bar.subLabel}: ₹${Number(bar.modalPrice).toLocaleString("en-IN")}${t("common.perQtl")}`
                              : `₹${Number(bar.modalPrice).toLocaleString("en-IN")}${t("common.perQtl")}`
                          }
                        >
                          <span className="font-mono text-[10px] sm:text-label-sm text-forest-green tabular-nums max-w-full">
                            ₹{Number(bar.modalPrice).toLocaleString("en-IN")}
                          </span>
                          <div className="w-full max-w-10 flex-1 flex items-end">
                            <div
                              style={{ height: `${bar.heightPercent ?? 65}%` }}
                              className={`w-full rounded-t-lg transition-all duration-card-hover ${barColor}`}
                            />
                          </div>
                          <span
                            className={`font-label text-[11px] sm:text-label-sm leading-tight text-center whitespace-nowrap ${
                              bar.highlight
                                ? "text-forest-green font-bold"
                                : "text-light-on-surface-variant"
                            }`}
                          >
                            {barLabel}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <footer className="flex flex-wrap items-center justify-between gap-gutter-md pt-gutter-xs">
              <p className="font-body text-body-md text-light-on-surface-variant">
                {barPrices.length > 0
                  ? t("overview.momentumRangeSummary", {
                      min: barMinPrice.toLocaleString("en-IN"),
                      max: barMaxPrice.toLocaleString("en-IN"),
                    })
                  : t("overview.momentumNoData")}
              </p>
              <Link
                href="/trends"
                className="inline-flex items-center gap-1 font-label text-label-lg text-forest-green hover:text-light-secondary transition-colors"
              >
                <span>{t("overview.fullAnalytics")}</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </Link>
            </footer>
          </Card>

          <Card variant="featured" className="lg:col-span-5 justify-between gap-gutter-lg">
            <header className="flex flex-wrap items-start justify-between gap-gutter-sm">
              <div>
                <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-harvest-gold">
                  <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                  {t("overview.strategyEyebrow")}
                </span>
                <h3 className="font-headline text-headline-md text-on-forest-green mt-1">
                  {spotlight
                    ? `${getCropEmoji(spotlight.cropKey || spotlight.rawCrop)} ${tCrop(
                        spotlight.cropKey || spotlight.rawCrop
                      )} • ${spotlight.district}`
                    : overviewData && !isFound
                      ? t("overview.strategyEmptyHeading")
                      : t("overview.strategyHeading")}
                </h3>
              </div>
              {isFound && (
                <Badge variant="glass" className="py-1 px-3">
                  {t("overview.highConfidenceBadge")}
                </Badge>
              )}
            </header>

            <div className="flex flex-col gap-gutter-md">
              {strategies.length > 0 ? (
                strategies.map((item, idx) => (
                  <div key={`${item.key}-${item.market}-${item.district}`} className="glass-panel rounded-xl p-gutter-md">
                    <p
                      className={`font-title text-title-md ${
                        idx === 0 ? "text-harvest-gold" : "text-dark-secondary"
                      }`}
                    >
                      {getCropEmoji(item.cropKey || item.rawCrop)} {tCrop(item.cropKey || item.rawCrop)}
                    </p>
                    <p className="font-body text-body-md text-dark-on-surface-variant mt-1">
                      {t("overview.strategyPickLead", {
                        market: item.market,
                        district: item.district,
                        price: Number(item.price).toLocaleString("en-IN"),
                        min: Number(item.minPrice).toLocaleString("en-IN"),
                        max: Number(item.maxPrice).toLocaleString("en-IN"),
                      })}
                    </p>
                  </div>
                ))
              ) : (
                <div className="glass-panel rounded-xl p-gutter-md">
                  <p className="font-body text-body-md text-dark-on-surface-variant">
                    {t("overview.emptySearchHint")}
                  </p>
                </div>
              )}
            </div>

            <footer className="pt-gutter-sm border-t border-dark-outline-variant/60 flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
              <span className="font-label text-label-sm text-dark-on-surface-variant">
                {overviewData?.updatedDate
                  ? t("overview.latestUpdatedPrefix", {
                      date: formatDate(overviewData.updatedDate),
                    })
                  : t("overview.strategyUpdated")}
              </span>
              <Link href="/insights" className={buttonVariants({ variant: "harvest", size: "pill" })}>
                <span>{t("overview.getCustomAdvice")}</span>
              </Link>
            </footer>
          </Card>
        </div>

        {/* Bento Row 3: Open Mandis Today */}
        <div className="flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <h3 className="font-headline text-headline-md text-forest-green">
              {t("overview.nearbyHeading")}
            </h3>
            <span className="font-label text-label-sm text-light-on-surface-variant">
              {t("overview.sortedByLots")}
            </span>
          </div>

          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-32 rounded-2xl bg-light-surface-container animate-pulse border border-light-outline-variant/40"
                />
              ))}
            </div>
          ) : liveMandis.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
              {liveMandis.map((mandi) => (
                <Link
                  key={`${mandi.market}-${mandi.district}`}
                  href={`/trends?${new URLSearchParams({
                    crop: mandi.topCrop || "Wheat",
                    state: mandi.state || "Punjab",
                    district: mandi.district || "",
                  }).toString()}`}
                  className="flex w-full"
                >
                  <Card variant="interactive" className="w-full justify-between gap-gutter-sm">
                    <header className="flex items-center justify-between gap-2">
                      <h4 className="font-title text-title-lg text-forest-green break-words">
                        {mandi.market}
                      </h4>
                      <ArrowRight className="w-5 h-5 text-forest-green shrink-0" aria-hidden="true" />
                    </header>
                    <p className="font-label text-label-sm text-light-secondary">
                      {mandi.district}, {tState(mandi.state)}
                    </p>
                    <p className="font-body text-body-md text-light-on-surface-variant">
                      {t("overview.mandiLotsDesc", {
                        lots: mandi.lots,
                        crop: tCrop(mandi.topCrop),
                        price: Number(mandi.topModalPrice).toLocaleString("en-IN"),
                      })}
                    </p>
                  </Card>
                </Link>
              ))}
            </div>
          ) : (
            <Card variant="elevated" className="text-center py-gutter-lg">
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t("common.noPricesFound")}
              </p>
            </Card>
          )}
        </div>
      </section>
    </div>
  );
}
