"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, LocateFixed, MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { SurfaceReveal } from "@/components/ui/motion-primitives";
import { DataSourceBadge } from "@/components/cards/DataSourceBadge";
import { PriceTrendChart } from "@/components/charts/PriceTrendChart";
import { getCropEmoji, useFarm } from "@/components/providers/FarmContext";
import { useTranslation } from "@/components/LanguageProvider";

export default function TrendsPage() {
  const { farm, setFarm, setHasSavedFarm, trendsCacheRef } = useFarm();
  const { t, tCrop, tState } = useTranslation();

  // Apply mandi link query params (?crop=&state=&district=) when arriving from /overview
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const qCrop = params.get("crop")?.trim();
    const qState = params.get("state")?.trim();
    const qDistrict = params.get("district")?.trim();
    if (qCrop || qState || qDistrict) {
      setFarm((prev) => ({
        ...prev,
        ...(qCrop ? { crop: qCrop } : {}),
        ...(qState ? { state: qState } : {}),
        ...(qDistrict ? { district: qDistrict } : {}),
      }));
      setHasSavedFarm(true);
    }
  }, [setFarm, setHasSavedFarm]);

  const [days, setDays] = useState(30);
  const [historyData, setHistoryData] = useState({ found: true, series: [], stats: null });
  const [forecastPoints, setForecastPoints] = useState([]);
  const [source, setSource] = useState("sample");
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [historyErrorKey, setHistoryErrorKey] = useState("");

  const [markets, setMarkets] = useState([]);
  const [isLoadingMarkets, setIsLoadingMarkets] = useState(true);
  const [marketsErrorKey, setMarketsErrorKey] = useState("");
  const [selectedMarketName, setSelectedMarketName] = useState("");

  // Load historical price series whenever selected farm or timeframe changes
  useEffect(() => {
    let active = true;

    async function fetchHistory() {
      const cacheKey = `hist|${farm.crop}|${farm.state}|${farm.district}|${days}`.toLowerCase();
      const cached = trendsCacheRef?.current?.get(cacheKey);
      if (cached && Date.now() - cached.timestamp < 3 * 60 * 1000) {
        setHistoryErrorKey("");
        setHistoryData(cached.historyData);
        if (cached.source) setSource(cached.source);
        setIsLoadingHistory(false);
        return;
      }

      setIsLoadingHistory(true);
      setHistoryErrorKey("");
      try {
        const qs = new URLSearchParams({
          crop: farm.crop,
          state: farm.state,
          district: farm.district,
          days: String(days),
        }).toString();

        const res = await fetch(`/api/prices/history?${qs}`, { cache: "no-store" });
        const json = await res.json();
        if (!active) return;

        if (!res.ok) {
          setHistoryErrorKey("errors.trendsLoadFailed");
          setHistoryData({ found: false, series: [], stats: null });
          return;
        }

        const nextHistory = {
          found: Boolean(json?.found),
          series: Array.isArray(json?.series) ? json.series : [],
          stats: json?.stats || null,
        };
        setHistoryData(nextHistory);
        if (json?.source) setSource(json.source);
        trendsCacheRef?.current?.set(cacheKey, {
          timestamp: Date.now(),
          historyData: nextHistory,
          source: json?.source,
        });
      } catch {
        if (active) {
          setHistoryErrorKey("errors.trendsNetwork");
          setHistoryData({ found: false, series: [], stats: null });
        }
      } finally {
        if (active) setIsLoadingHistory(false);
      }
    }

    fetchHistory();
    return () => {
      active = false;
    };
  }, [farm.crop, farm.state, farm.district, days, trendsCacheRef]);

  // Load real linear-regression forecast line & nearby markets for the selected farm
  useEffect(() => {
    let active = true;

    async function fetchMarketsAndForecast() {
      const cacheKey = `mkt|${farm.crop}|${farm.state}|${farm.district}`.toLowerCase();
      const cached = trendsCacheRef?.current?.get(cacheKey);
      if (cached && Date.now() - cached.timestamp < 3 * 60 * 1000) {
        setMarketsErrorKey("");
        setMarkets(cached.markets);
        setForecastPoints(cached.forecastPoints);
        const top = cached.markets.find((m) => m.bestPrice) || cached.markets[0];
        if (top) setSelectedMarketName(top.market);
        setIsLoadingMarkets(false);
        return;
      }

      setIsLoadingMarkets(true);
      setMarketsErrorKey("");
      try {
        const qs = new URLSearchParams({
          crop: farm.crop,
          state: farm.state,
          district: farm.district,
        }).toString();

        const [marketRes, sellingRes] = await Promise.all([
          fetch(`/api/markets/nearby?${qs}`, { cache: "no-store" }),
          fetch("/api/insights/selling", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              crop: farm.crop,
              state: farm.state,
              district: farm.district,
              includeAi: false,
            }),
          }),
        ]);

        if (!active) return;

        const marketJson = await marketRes.json();
        let nextMarkets = [];
        let nextForecast = [];

        if (!marketRes.ok) {
          setMarketsErrorKey("errors.marketsLoadFailed");
          setMarkets([]);
        } else {
          nextMarkets = Array.isArray(marketJson?.markets) ? marketJson.markets : [];
          setMarkets(nextMarkets);
          const top = nextMarkets.find((m) => m.bestPrice) || nextMarkets[0];
          if (top) setSelectedMarketName(top.market);
        }

        if (sellingRes.ok) {
          const sellingJson = await sellingRes.json();
          nextForecast = Array.isArray(sellingJson?.forecast?.next30)
            ? sellingJson.forecast.next30
            : [];
          setForecastPoints(nextForecast);
        }

        if (marketRes.ok) {
          trendsCacheRef?.current?.set(cacheKey, {
            timestamp: Date.now(),
            markets: nextMarkets,
            forecastPoints: nextForecast,
          });
        }
      } catch {
        if (active) {
          setMarketsErrorKey("errors.marketsNetwork");
          setMarkets([]);
        }
      } finally {
        if (active) setIsLoadingMarkets(false);
      }
    }

    fetchMarketsAndForecast();
    return () => {
      active = false;
    };
  }, [farm.crop, farm.state, farm.district, trendsCacheRef]);

  const handleDaysChange = (nextDays) => {
    setIsLoadingHistory(true);
    setDays(nextDays);
  };

  const activePinMarket =
    markets.find((m) => m.market === selectedMarketName) || markets[0] || null;
  const topPins = markets.slice(0, 3);
  const localizedCrop = tCrop(farm.crop);
  const localizedState = tState(farm.state);

  return (
    <div className="flex flex-col">
      {/* Page Header Strip */}
      <section className="bg-forest-green text-on-forest-green border-b border-dark-outline-variant/60 grain-overlay">
        <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin py-gutter-lg flex flex-col md:flex-row md:items-end justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs min-w-0">
            <span className="font-label text-label-sm text-harvest-gold uppercase">
              {t("trends.eyebrow")}
            </span>
            <h1 className="font-headline text-display-md-mobile md:text-display-md text-on-forest-green">
              {getCropEmoji(farm.crop)} {t("trends.pageTitle", { crop: localizedCrop })}
            </h1>
            <p className="font-body text-body-md text-dark-on-surface-variant">
              {t("trends.pageSubtitle", { district: farm.district, state: localizedState })}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm self-start md:self-auto">
            {!isLoadingHistory && historyData.found && (
              <DataSourceBadge source={source} dark />
            )}
            <Link
              href="/dashboard"
              className="px-3 py-1.5 rounded-full glass-panel font-label text-label-sm text-dark-secondary hover:border-harvest-gold/50 transition-colors"
            >
              {t("trends.changeCropDistrict")}
            </Link>
          </div>
        </div>
      </section>

      {/* Main 2-Column Content */}
      <section className="max-w-7xl mx-auto w-full px-gutter-md md:px-page-margin py-gutter-xl grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        <SurfaceReveal className="lg:col-span-7 min-w-0">
          <PriceTrendChart
            days={days}
            onDaysChange={handleDaysChange}
            series={historyData.series}
            forecastPoints={forecastPoints}
            stats={historyData.stats}
            found={historyData.found}
            isLoading={isLoadingHistory}
            error={historyErrorKey ? t(historyErrorKey) : ""}
          />
        </SurfaceReveal>

        <SurfaceReveal delay={0.08} className="lg:col-span-5 flex flex-col gap-gutter-lg min-w-0">
          {/* Nearby Markets List */}
          <Card variant="elevated">
            <header className="flex items-center justify-between gap-gutter-sm">
              <div className="min-w-0">
                <span className="font-label text-label-sm text-light-secondary uppercase">
                  {t("trends.compareToday")}
                </span>
                <h2 className="font-headline text-headline-md text-forest-green">
                  {t("trends.nearbyMarkets")}
                </h2>
              </div>
              <MapPin className="w-5 h-5 text-forest-green shrink-0" aria-hidden="true" />
            </header>

            {isLoadingMarkets ? (
              <div className="flex flex-col gap-gutter-sm">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-16 rounded-xl bg-light-surface-container animate-pulse"
                  />
                ))}
              </div>
            ) : marketsErrorKey ? (
              <div className="flex items-center gap-gutter-sm p-gutter-md rounded-xl bg-light-error-container/50 text-light-on-error-container">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <p className="font-body text-body-md">{t(marketsErrorKey)}</p>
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
                  <article
                    key={market.market}
                    className={`p-gutter-md rounded-xl flex flex-wrap items-center justify-between gap-gutter-sm ${
                      market.bestPrice
                        ? "bg-light-primary-container/35 border border-leaf-green/40"
                        : "bg-light-surface-container-low"
                    }`}
                  >
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <div className="flex items-center gap-gutter-xs flex-wrap">
                        <h3 className="font-title text-title-md text-forest-green break-words">
                          {market.market}
                        </h3>
                        {market.bestPrice && (
                          <Badge variant="harvest" className="px-2 py-0.5">
                            {t("trends.bestPrice")}
                          </Badge>
                        )}
                      </div>
                      <p className="font-label text-label-sm text-light-on-surface-variant">
                        {market.district}, {tState(market.state)} •{" "}
                        {market.sameDistrict
                          ? t("trends.sameDistrict")
                          : t("trends.statewideMandi")}
                      </p>
                    </div>
                    <p className="font-mono text-mono-lg text-forest-green tabular-nums shrink-0 ml-auto">
                      ₹{Number(market.modalPrice).toLocaleString("en-IN")}
                      {t("common.perQtl")}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </Card>

          {/* Regional Mandi Map Pin Panel */}
          <div className="rounded-2xl bg-forest-green text-on-forest-green p-gutter-lg border border-dark-outline-variant/60 shadow-xl map-grid-bg relative overflow-hidden min-h-56 flex flex-col justify-between gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm relative z-10">
              <Badge variant="glass" className="px-3 py-1">
                {t("trends.mapBadge", { state: localizedState })}
              </Badge>
              <LocateFixed className="w-5 h-5 text-harvest-gold shrink-0" aria-hidden="true" />
            </div>

            {topPins.length > 0 ? (
              <>
                <div className="flex flex-wrap items-center justify-around py-gutter-md relative z-10 gap-gutter-sm">
                  {topPins.map((pin) => {
                    const isSelected = activePinMarket?.market === pin.market;
                    return (
                      <button
                        key={pin.market}
                        type="button"
                        onClick={() => setSelectedMarketName(pin.market)}
                        className="flex flex-col items-center gap-1 transition-transform duration-state-change hover:-translate-y-0.5"
                      >
                        <span
                          className={`px-2.5 py-1 rounded-full font-mono text-label-sm shadow-md tabular-nums ${
                            pin.bestPrice || isSelected
                              ? "bg-harvest-gold text-on-harvest-gold"
                              : "glass-panel text-dark-secondary"
                          }`}
                        >
                          ₹{Number(pin.modalPrice).toLocaleString("en-IN")}
                          {t("common.perQtl")}
                        </span>
                        <span className="font-label text-label-sm text-on-forest-green">
                          {pin.district}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <p className="font-label text-label-sm text-dark-on-surface-variant text-center relative z-10">
                  {activePinMarket?.market} • {activePinMarket?.district},{" "}
                  {tState(activePinMarket?.state)}
                </p>
              </>
            ) : (
              <p className="font-label text-label-sm text-dark-on-surface-variant text-center relative z-10 my-auto">
                {t("common.noPricesFound")}
              </p>
            )}
          </div>
        </SurfaceReveal>
      </section>
    </div>
  );
}
