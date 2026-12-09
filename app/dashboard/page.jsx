"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ChevronRight,
  History,
  Loader2,
  Sparkles,
  Sprout,
  Store,
  Sun,
} from "lucide-react";
import locations from "@/data/locations.json";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { InputField } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select";
import { SurfaceReveal } from "@/components/ui/motion-primitives";
import { DataSourceBadge } from "@/components/cards/DataSourceBadge";
import { PriceCard } from "@/components/cards/PriceCard";
import {
  CROP_OPTIONS,
  getCropEmoji,
  SEASON_OPTIONS,
  SOIL_OPTIONS,
  useFarm,
} from "@/components/providers/FarmContext";
import { useTranslation } from "@/components/LanguageProvider";

const STATE_OPTIONS = Object.keys(locations);

function formatDelta(value) {
  const num = Number(value || 0);
  const sign = num > 0 ? "+" : "";
  return `${sign}${num.toFixed(1)}%`;
}

export default function DashboardPage() {
  const { farm, setFarm, hasSavedFarm, setHasSavedFarm } = useFarm();
  const { t, tCrop, tSeason, tSoil, tState, formatDate } = useTranslation();

  // Form inputs (initialized from shared FarmContext with English internal IDs)
  const [formState, setFormState] = useState(farm.state);
  const [formDistrict, setFormDistrict] = useState(farm.district);
  const [formCrop, setFormCrop] = useState(farm.crop);
  const [formSoil, setFormSoil] = useState(farm.soilType);
  const [formSeason, setFormSeason] = useState(farm.season);
  const [formAcres, setFormAcres] = useState(farm.landAcres);

  // Logged-in farmer first name (falls back cleanly to translated generic label)
  const [farmerName, setFarmerName] = useState("");

  // Price & market states
  const [currentData, setCurrentData] = useState(null);
  const [markets, setMarkets] = useState([]);
  const [source, setSource] = useState("sample");
  const [isLoadingPrices, setIsLoadingPrices] = useState(true);
  const [priceErrorKey, setPriceErrorKey] = useState("");
  const priceReqIdRef = useRef(0);

  // Recent searches & live weather states
  const [recentSearches, setRecentSearches] = useState([]);
  const [isLoadingSearches, setIsLoadingSearches] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [weather, setWeather] = useState(null);

  const districtOptions = locations[formState] || [];
  const stateSelectOptions = STATE_OPTIONS.map((s) => ({ value: s, label: tState(s) }));
  const cropSelectOptions = CROP_OPTIONS.map((c) => ({
    value: c.value,
    label: `${c.emoji} ${tCrop(c.value)}`,
  }));
  const soilSelectOptions = SOIL_OPTIONS.map((s) => ({ value: s, label: tSoil(s) }));
  const seasonSelectOptions = SEASON_OPTIONS.map((s) => ({ value: s, label: tSeason(s) }));

  const handleStateChange = (nextState) => {
    setFormState(nextState);
    const nextDistricts = locations[nextState] || [];
    setFormDistrict(nextDistricts[0] || "");
  };

  // Load current prices + nearby markets from our API routes with stale-request cancellation
  const loadPricesAndMarkets = useCallback(async ({ crop, state, district }) => {
    const reqId = ++priceReqIdRef.current;
    try {
      const qs = new URLSearchParams({ crop, state, district }).toString();
      const [priceRes, marketRes] = await Promise.all([
        fetch(`/api/prices/current?${qs}`, { cache: "no-store" }),
        fetch(`/api/markets/nearby?${qs}`, { cache: "no-store" }),
      ]);

      if (reqId !== priceReqIdRef.current) return;

      const priceJson = await priceRes.json();
      const marketJson = await marketRes.json();

      if (reqId !== priceReqIdRef.current) return;

      if (!priceRes.ok) {
        setPriceErrorKey("errors.pricesLoadFailed");
        setCurrentData(null);
        setMarkets([]);
        return;
      }

      setPriceErrorKey("");
      setCurrentData(priceJson);
      setSource(priceJson?.source || marketJson?.source || "sample");
      setMarkets(Array.isArray(marketJson?.markets) ? marketJson.markets.slice(0, 3) : []);
    } catch {
      if (reqId === priceReqIdRef.current) {
        setPriceErrorKey("errors.pricesNetwork");
        setCurrentData(null);
        setMarkets([]);
      }
    } finally {
      if (reqId === priceReqIdRef.current) {
        setIsLoadingPrices(false);
      }
    }
  }, []);

  // Load initial logged-in farmer name and recent saved searches once on mount
  useEffect(() => {
    let active = true;

    async function loadUserAndSearches() {
      try {
        const [meRes, searchesRes] = await Promise.all([
          fetch("/api/auth/me", { cache: "no-store" }),
          fetch("/api/searches", { cache: "no-store" }),
        ]);

        if (!active) return;

        if (meRes.ok) {
          const meData = await meRes.json();
          if (meData?.user?.name) {
            setFarmerName(meData.user.name.split(" ")[0]);
          }
        }

        if (searchesRes.ok) {
          const searchData = await searchesRes.json();
          const savedList = Array.isArray(searchData?.searches) ? searchData.searches : [];
          setRecentSearches(savedList);
          if (savedList.length > 0) {
            const latest = savedList[0];
            if (!hasSavedFarm && latest?.state && locations[latest.state]) {
              const validDistrict = locations[latest.state].includes(latest.district)
                ? latest.district
                : locations[latest.state][0];
              const restored = {
                state: latest.state,
                district: validDistrict,
                crop: latest.crop || "Wheat",
                soilType: latest.soilType || "Alluvial",
                season: latest.season || "Rabi",
                landAcres: String(latest.landAcres || "1"),
              };
              setFormState(restored.state);
              setFormDistrict(restored.district);
              setFormCrop(restored.crop);
              setFormSoil(restored.soilType);
              setFormSeason(restored.season);
              setFormAcres(restored.landAcres);
              setFarm(restored);
            }
            setHasSavedFarm(true);
          }
        }
      } catch {
        // Non-blocking background metadata load
      } finally {
        if (active) {
          setIsLoadingSearches(false);
        }
      }
    }

    loadUserAndSearches();
    return () => {
      active = false;
    };
  }, [hasSavedFarm, setFarm, setHasSavedFarm]);

  // Fetch live Open-Meteo weather for the selected state & district
  useEffect(() => {
    let active = true;
    async function fetchWeather() {
      try {
        const qs = new URLSearchParams({
          state: farm.state,
          district: farm.district,
        }).toString();
        const res = await fetch(`/api/weather?${qs}`, { cache: "no-store" });
        if (!active || !res.ok) return;
        const json = await res.json();
        if (active && json?.available) {
          setWeather(json);
        } else if (active) {
          setWeather(null);
        }
      } catch {
        if (active) setWeather(null);
      }
    }
    fetchWeather();
    return () => {
      active = false;
    };
  }, [farm.state, farm.district]);

  // Fetch current prices and nearby markets whenever active farm selection changes
  useEffect(() => {
    let active = true;

    async function syncPricesAndMarkets() {
      if (!active) return;
      await loadPricesAndMarkets({
        crop: farm.crop,
        state: farm.state,
        district: farm.district,
      });
    }

    syncPricesAndMarkets();
    return () => {
      active = false;
    };
  }, [farm.crop, farm.state, farm.district, loadPricesAndMarkets]);

  // Save search to MongoDB and refresh prices on form submission
  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextFarm = {
      state: formState,
      district: formDistrict,
      crop: formCrop,
      soilType: formSoil,
      season: formSeason,
      landAcres: formAcres || "1",
    };

    const sameLookup =
      nextFarm.crop === farm.crop &&
      nextFarm.state === farm.state &&
      nextFarm.district === farm.district;

    setIsSubmitting(true);
    setPriceErrorKey("");
    setIsLoadingPrices(true);
    setFarm(nextFarm);
    setHasSavedFarm(true);

    if (sameLookup) {
      loadPricesAndMarkets(nextFarm);
    }

    try {
      const saveRes = await fetch("/api/searches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...nextFarm,
          landAcres: Number(nextFarm.landAcres) || 1,
        }),
      });

      if (saveRes.ok) {
        const refreshed = await fetch("/api/searches", { cache: "no-store" });
        if (refreshed.ok) {
          const data = await refreshed.json();
          setRecentSearches(Array.isArray(data?.searches) ? data.searches : []);
        }
      }
    } catch {
      // Keep price lookup running even if saving search fails temporarily
    } finally {
      setIsSubmitting(false);
    }
  };

  // Load prices when clicking a saved recent search
  const handleQuickSelect = (item) => {
    setFormState(item.state);
    setFormDistrict(item.district);
    setFormCrop(item.crop);
    setFormSoil(item.soilType);
    setFormSeason(item.season);
    setFormAcres(String(item.landAcres));

    const nextFarm = {
      state: item.state,
      district: item.district,
      crop: item.crop,
      soilType: item.soilType,
      season: item.season,
      landAcres: String(item.landAcres),
    };

    const sameLookup =
      nextFarm.crop === farm.crop &&
      nextFarm.state === farm.state &&
      nextFarm.district === farm.district;

    setPriceErrorKey("");
    setIsLoadingPrices(true);
    setFarm(nextFarm);
    setHasSavedFarm(true);

    if (sameLookup) {
      loadPricesAndMarkets(nextFarm);
    }
  };

  const displayFarmerName = farmerName || t("dashboard.defaultFarmerName");
  const localizedFarmCrop = tCrop(farm.crop);
  const localizedFarmState = tState(farm.state);

  return (
    <div className="flex flex-col">
      {/* Top Greeting Banner (Dark Forest Green Strip) */}
      <section className="bg-forest-green text-on-forest-green border-b border-dark-outline-variant/60 grain-overlay">
        <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin py-gutter-lg flex flex-col md:flex-row md:items-center justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs min-w-0">
            <span className="font-label text-label-sm text-harvest-gold uppercase">
              {t("dashboard.eyebrow")}
            </span>
            <h1 className="font-headline text-display-md-mobile md:text-display-md text-on-forest-green">
              {t("dashboard.greeting", { name: displayFarmerName })}
            </h1>
            <p className="font-body text-body-md text-dark-on-surface-variant">
              {t("dashboard.snapshotSubtitle", {
                crop: localizedFarmCrop,
                district: farm.district,
                state: localizedFarmState,
              })}
            </p>
          </div>

          <div className="glass-panel rounded-2xl px-gutter-lg py-gutter-md flex items-center gap-gutter-md self-start md:self-auto shrink-0 max-w-full">
            <span className="w-11 h-11 rounded-xl bg-harvest-gold text-on-harvest-gold flex items-center justify-center shrink-0">
              <Sun className="w-6 h-6" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="font-mono text-mono-md text-on-forest-green tabular-nums">
                {weather
                  ? `${weather.tempC}°C • ${weather.condition}`
                  : t("dashboard.weatherTitle")}
              </p>
              <p className="font-label text-label-sm text-dark-on-surface-variant">
                {weather
                  ? `${farm.district} • Humidity ${weather.humidity}%`
                  : t("dashboard.weatherMeta", { district: farm.district })}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Main Bento Workspace */}
      <section className="max-w-7xl mx-auto w-full px-gutter-md md:px-page-margin py-gutter-xl grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        {/* Left Panel: Farm Details Form */}
        <SurfaceReveal className="lg:col-span-4">
          <Card variant="elevated">
            <header className="flex items-center justify-between gap-gutter-sm pb-gutter-sm border-b border-light-outline-variant/40">
              <div className="min-w-0">
                <h2 className="font-headline text-headline-md text-forest-green">
                  {t("dashboard.formTitle")}
                </h2>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {t("dashboard.formSubtitle")}
                </p>
              </div>
              <span className="w-10 h-10 rounded-xl bg-light-primary-container text-light-on-primary-container flex items-center justify-center shrink-0">
                <Sprout className="w-5 h-5" aria-hidden="true" />
              </span>
            </header>

            <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-gutter-md">
                <SelectField
                  id="input-state"
                  label={t("dashboard.stateLabel")}
                  value={formState}
                  onChange={(e) => handleStateChange(e.target.value)}
                  options={stateSelectOptions}
                />

                <SelectField
                  id="input-district"
                  label={t("dashboard.districtLabel")}
                  value={formDistrict}
                  onChange={(e) => setFormDistrict(e.target.value)}
                  options={districtOptions}
                />
              </div>

              <SelectField
                id="input-crop"
                label={t("dashboard.cropLabel")}
                value={formCrop}
                onChange={(e) => setFormCrop(e.target.value)}
                options={cropSelectOptions}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <SelectField
                  id="input-soil"
                  label={t("dashboard.soilLabel")}
                  value={formSoil}
                  onChange={(e) => setFormSoil(e.target.value)}
                  options={soilSelectOptions}
                />

                <SelectField
                  id="input-season"
                  label={t("dashboard.seasonLabel")}
                  value={formSeason}
                  onChange={(e) => setFormSeason(e.target.value)}
                  options={seasonSelectOptions}
                />
              </div>

              <InputField
                id="input-acres"
                type="number"
                min="0.1"
                step="0.1"
                label={t("dashboard.acresLabel")}
                value={formAcres}
                onChange={(e) => setFormAcres(e.target.value)}
                placeholder={t("dashboard.acresPlaceholder")}
                inputClassName="font-mono text-mono-md"
              />

              <Button
                type="submit"
                variant="emerald"
                size="tile"
                disabled={isSubmitting || isLoadingPrices}
                className="w-full mt-gutter-xs rounded-full"
              >
                {isSubmitting || isLoadingPrices ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>{t("dashboard.fetchingRates")}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" aria-hidden="true" />
                    <span>{t("dashboard.getInsights")}</span>
                  </>
                )}
              </Button>
            </form>
          </Card>
        </SurfaceReveal>

        {/* Right Panel: Bento Grid */}
        <div className="lg:col-span-8 flex flex-col gap-gutter-lg min-w-0">
          {/* Selected crop + Data source badge bar */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="flex flex-wrap items-center gap-gutter-sm min-w-0">
              <span className="font-title text-title-md text-forest-green">
                {getCropEmoji(farm.crop)} {localizedFarmCrop} •{" "}
                {currentData?.usedStateFallback && currentData?.district
                  ? `${currentData.district} (${localizedFarmState})`
                  : `${farm.district}, ${localizedFarmState}`}
              </span>
              {!isLoadingPrices && currentData?.found && (
                <DataSourceBadge source={source} />
              )}
              {!isLoadingPrices && currentData?.usedStateFallback && (
                <Badge variant="outline" className="text-light-on-surface-variant">
                  {t("dashboard.stateAvgTag")}
                </Badge>
              )}
            </div>
            <Link
              href="/trends"
              className="font-label text-label-lg text-light-secondary hover:underline"
            >
              {t("dashboard.viewTrendsLink")}
            </Link>
          </div>

          {/* Row 1: Min / Modal / Max Price Cards */}
          {isLoadingPrices ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-lg">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="h-44 rounded-2xl bg-light-surface-container animate-pulse border border-light-outline-variant/40"
                />
              ))}
            </div>
          ) : priceErrorKey ? (
            <Card variant="elevated" className="border-light-error/30 bg-light-error-container/40">
              <div className="flex items-center gap-gutter-sm text-light-on-error-container">
                <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                <p className="font-body text-body-md">{t(priceErrorKey)}</p>
              </div>
            </Card>
          ) : !currentData?.found ? (
            <Card variant="elevated" className="text-center py-gutter-xl items-center">
              <p className="font-headline text-headline-md text-forest-green">
                {t("common.noPricesFound")}
              </p>
              <p className="font-body text-body-md text-light-on-surface-variant max-w-md">
                {t("dashboard.emptyDistrictHint")}
              </p>
            </Card>
          ) : (
            <SurfaceReveal className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-lg items-stretch">
              <PriceCard
                label={t("dashboard.minPriceLabel")}
                price={currentData.minPrice}
                priceSuffix={t("common.perQtl")}
                delta={formatDelta(currentData.minChangePercent)}
                positive={(currentData.minChangePercent ?? 0) >= 0}
                note={t("dashboard.minPriceNote")}
              />
              <PriceCard
                label={t("dashboard.modalPriceLabel")}
                price={currentData.modalPrice}
                priceSuffix={t("common.perQtl")}
                delta={formatDelta(currentData.changePercent)}
                positive={(currentData.changePercent ?? 0) >= 0}
                note={t("dashboard.latestDateNote", { date: formatDate(currentData.date) })}
                featured
              />
              <PriceCard
                label={t("dashboard.maxPriceLabel")}
                price={currentData.maxPrice}
                priceSuffix={t("common.perQtl")}
                delta={formatDelta(currentData.maxChangePercent)}
                positive={(currentData.maxChangePercent ?? 0) >= 0}
                note={t("dashboard.maxPriceNote")}
              />
            </SurfaceReveal>
          )}

          {/* Row 2: Today's Top Markets Mini List + Recent Searches */}
          <SurfaceReveal delay={0.08} className="grid grid-cols-1 md:grid-cols-12 gap-gutter-lg items-stretch">
            <Card variant="elevated" className="md:col-span-7 justify-between">
              <header className="flex items-center justify-between gap-gutter-sm">
                <div className="min-w-0">
                  <span className="font-label text-label-sm text-light-secondary uppercase">
                    {t("dashboard.liveBidsInState", { state: localizedFarmState })}
                  </span>
                  <h3 className="font-headline text-headline-md text-forest-green">
                    {t("dashboard.todaysTopMarkets")}
                  </h3>
                </div>
                <Store className="w-5 h-5 text-forest-green shrink-0" aria-hidden="true" />
              </header>

              {isLoadingPrices ? (
                <div className="flex flex-col gap-gutter-sm">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="h-16 rounded-xl bg-light-surface-container animate-pulse"
                    />
                  ))}
                </div>
              ) : markets.length === 0 ? (
                <div className="p-gutter-md rounded-xl bg-light-surface-container-low text-center">
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {t("common.noPricesFound")}
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-gutter-sm">
                  {markets.map((market) => (
                    <div
                      key={market.market}
                      className="flex flex-wrap items-center justify-between gap-gutter-sm p-gutter-md rounded-xl bg-light-surface-container-low"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-gutter-xs flex-wrap">
                          <p className="font-title text-title-md text-forest-green break-words">
                            {market.market}
                          </p>
                          {market.bestPrice && (
                            <Badge variant="harvest" className="px-2 py-0.5">
                              {t("dashboard.bestPrice")}
                            </Badge>
                          )}
                        </div>
                        <p className="font-label text-label-sm text-light-on-surface-variant">
                          {market.district}, {tState(market.state)}
                        </p>
                      </div>
                      <div className="text-right shrink-0 ml-auto">
                        <p className="font-mono text-mono-md text-forest-green tabular-nums">
                          ₹{Number(market.modalPrice).toLocaleString("en-IN")}
                          {t("common.perQtl")}
                        </p>
                        <span className="font-label text-label-sm text-light-secondary">
                          {market.sameDistrict
                            ? t("dashboard.sameDistrict")
                            : t("dashboard.stateMandi")}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card variant="elevated" className="md:col-span-5 justify-between">
              <header className="flex items-center justify-between gap-gutter-sm">
                <div className="min-w-0">
                  <span className="font-label text-label-sm text-light-on-surface-variant uppercase">
                    {t("dashboard.quickSwitch")}
                  </span>
                  <h3 className="font-headline text-headline-md text-forest-green">
                    {t("dashboard.recentSearches")}
                  </h3>
                </div>
                <History className="w-5 h-5 text-forest-green shrink-0" aria-hidden="true" />
              </header>

              {isLoadingSearches ? (
                <div className="flex flex-col gap-gutter-sm">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="h-16 rounded-xl bg-light-surface-container animate-pulse"
                    />
                  ))}
                </div>
              ) : recentSearches.length === 0 ? (
                <div className="p-gutter-md rounded-xl bg-light-surface-container-low text-center">
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {t("dashboard.noSavedSearches")}
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-gutter-sm">
                  {recentSearches.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleQuickSelect(item)}
                      className="w-full flex items-center justify-between gap-gutter-sm p-gutter-md rounded-xl bg-light-surface-container-low hover:bg-light-primary-container/50 transition-colors duration-state-change text-left"
                    >
                      <div className="min-w-0">
                        <p className="font-title text-title-md text-forest-green break-words">
                          {getCropEmoji(item.crop)} {tCrop(item.crop)} • {item.district}
                        </p>
                        <p className="font-label text-label-sm text-light-on-surface-variant break-words">
                          {t("dashboard.recentMeta", {
                            season: tSeason(item.season),
                            soil: tSoil(item.soilType),
                            acres: item.landAcres,
                          })}
                        </p>
                      </div>
                      <ChevronRight
                        className="w-5 h-5 text-forest-green shrink-0"
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                </div>
              )}
            </Card>
          </SurfaceReveal>
        </div>
      </section>
    </div>
  );
}
