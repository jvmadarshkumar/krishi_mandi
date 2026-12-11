"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Clock,
  Compass,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  Route as RouteIcon,
  Search as SearchIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { InputField } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select";
import { SurfaceReveal } from "@/components/ui/motion-primitives";
import { DataSourceBadge } from "@/components/cards/DataSourceBadge";
import { VoiceSearchButton } from "@/components/ui/VoiceControls";
import { CROP_OPTIONS, getCropEmoji, useFarm } from "@/components/providers/FarmContext";
import { useTranslation } from "@/components/LanguageProvider";
import { MandiRouteMap } from "@/components/mandis/MandiRouteMap";

function formatDuration(minutes) {
  const mins = Math.max(1, Math.round(Number(minutes || 0)));
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem ? `${hrs} hr ${rem} min` : `${hrs} hr`;
}

function MandisPageInner() {
  const searchParams = useSearchParams();
  const { farm } = useFarm();
  const { t, tCrop, tState } = useTranslation();

  const initialQuery = searchParams.get("query") || farm.district || "Ludhiana";
  const initialCrop = searchParams.get("crop") || "";
  const targetMarketParam = searchParams.get("market") || "";

  const [locationInput, setLocationInput] = useState(initialQuery);
  const [selectedCrop, setSelectedCrop] = useState(initialCrop);
  const [transportPerQtlKm, setTransportPerQtlKm] = useState("1.5");

  const [origin, setOrigin] = useState(null);
  const [mandis, setMandis] = useState([]);
  const [source, setSource] = useState("sample");
  const [selectedMandi, setSelectedMandi] = useState(null);
  const [routeData, setRouteData] = useState(null);

  const [isLoadingMandis, setIsLoadingMandis] = useState(true);
  const [isLoadingRoute, setIsLoadingRoute] = useState(false);
  const [isLocatingGps, setIsLocatingGps] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const routeReqRef = useRef(0);

  const cropSelectOptions = [
    { value: "", label: t("mandis.allCropsOption") },
    ...CROP_OPTIONS.map((c) => ({
      value: c.value,
      label: `${c.emoji} ${tCrop(c.value)}`,
    })),
  ];

  const loadRouteForMandi = useCallback(async (fromOrigin, mandi) => {
    if (!fromOrigin || !mandi) return;
    const reqId = ++routeReqRef.current;
    setIsLoadingRoute(true);
    try {
      const qs = new URLSearchParams({
        fromLat: String(fromOrigin.lat),
        fromLng: String(fromOrigin.lng),
        toLat: String(mandi.lat),
        toLng: String(mandi.lng),
      }).toString();
      const res = await fetch(`/api/mandis/route?${qs}`, { cache: "no-store" });
      if (reqId !== routeReqRef.current) return;
      if (res.ok) {
        const json = await res.json();
        setRouteData(json);
      }
    } catch {
      // Map still displays straight-line origin/destination markers cleanly
    } finally {
      if (reqId === routeReqRef.current) {
        setIsLoadingRoute(false);
      }
    }
  }, []);

  const searchNearestMandis = useCallback(
    async ({ lat = null, lng = null, query = "", crop = "" } = {}) => {
      setIsLoadingMandis(true);
      setErrorMessage("");
      try {
        const params = new URLSearchParams();
        if (lat !== null && lng !== null) {
          params.set("lat", String(lat));
          params.set("lng", String(lng));
        }
        if (query) params.set("query", query);
        if (crop) params.set("crop", crop);

        const res = await fetch(`/api/mandis/nearest?${params.toString()}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (!res.ok) {
          setErrorMessage(json?.error || t("mandis.searchError"));
          setMandis([]);
          setSelectedMandi(null);
          setRouteData(null);
          return;
        }

        const nextOrigin = json.origin || null;
        const list = Array.isArray(json.mandis) ? json.mandis : [];
        setOrigin(nextOrigin);
        setMandis(list);
        setSource(json.source || "sample");

        const preselected =
          (targetMarketParam &&
            list.find((m) => m.market.toLowerCase() === targetMarketParam.toLowerCase())) ||
          list[0] ||
          null;
        setSelectedMandi(preselected);
        if (nextOrigin && preselected) {
          loadRouteForMandi(nextOrigin, preselected);
        } else {
          setRouteData(null);
        }
      } catch {
        setErrorMessage(t("mandis.searchError"));
      } finally {
        setIsLoadingMandis(false);
      }
    },
    [loadRouteForMandi, t, targetMarketParam]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      searchNearestMandis({ query: initialQuery, crop: initialCrop });
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectMandi = useCallback(
    (mandi) => {
      setSelectedMandi(mandi);
      if (origin && mandi) {
        loadRouteForMandi(origin, mandi);
      }
    },
    [origin, loadRouteForMandi]
  );

  const handleUseGps = () => {
    if (!navigator?.geolocation) {
      setErrorMessage(t("mandis.gpsUnsupported"));
      return;
    }
    setIsLocatingGps(true);
    setErrorMessage("");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setLocationInput(`${lat.toFixed(4)}, ${lng.toFixed(4)}`);
        setIsLocatingGps(false);
        searchNearestMandis({
          lat,
          lng,
          query: t("mandis.gpsLabel"),
          crop: selectedCrop,
        });
      },
      () => {
        setIsLocatingGps(false);
        setErrorMessage(t("mandis.gpsDenied"));
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    searchNearestMandis({
      query: locationInput.trim() || "Ludhiana",
      crop: selectedCrop,
    });
  };

  const perKmRate = Math.max(0, Number(transportPerQtlKm) || 0);
  const googleMapsUrl =
    origin && selectedMandi
      ? `https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lng}&destination=${selectedMandi.lat},${selectedMandi.lng}&travelmode=driving`
      : "#";

  return (
    <div className="flex flex-col">
      {/* Header Banner */}
      <section className="bg-forest-green text-on-forest-green border-b border-dark-outline-variant/60 grain-overlay relative overflow-hidden">
        <div className="gold-glow absolute -top-24 right-0 w-96 h-96 pointer-events-none" />

        <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin py-gutter-xl flex flex-col gap-gutter-lg relative z-10">
          <SurfaceReveal className="flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-sm">
              <div className="inline-flex items-center gap-1.5 self-start px-3 py-1 rounded-full glass-panel">
                <Compass className="w-4 h-4 text-harvest-gold shrink-0" aria-hidden="true" />
                <span className="font-label text-label-sm text-harvest-gold">
                  {t("mandis.eyebrow")}
                </span>
              </div>
              <h1 className="font-headline text-display-md-mobile md:text-display-md text-on-forest-green text-balance">
                {t("mandis.title")}
              </h1>
              <p className="font-body text-body-lg text-dark-on-surface-variant max-w-2xl text-pretty">
                {t("mandis.subtitle")}
              </p>
            </div>

            {origin && (
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="glass">
                  <MapPin className="w-3.5 h-3.5 text-harvest-gold" aria-hidden="true" />
                  <span>{origin.label}</span>
                </Badge>
                <DataSourceBadge source={source} />
              </div>
            )}
          </SurfaceReveal>

          {/* Search & GPS Controls */}
          <form
            onSubmit={handleSearchSubmit}
            className="rounded-2xl bg-forest-surface-glass/90 border border-dark-outline-variant p-gutter-md grid grid-cols-1 md:grid-cols-12 gap-gutter-sm items-end"
          >
            <div className="md:col-span-5 flex items-end gap-2">
              <div className="flex-1 min-w-0">
                <InputField
                  id="mandi-location-input"
                  type="text"
                  label={t("mandis.locationLabel")}
                  labelClassName="text-dark-on-surface-variant"
                  icon={SearchIcon}
                  placeholder={t("mandis.locationPlaceholder")}
                  value={locationInput}
                  onChange={(e) => setLocationInput(e.target.value)}
                />
              </div>
              <VoiceSearchButton
                dark
                onResult={({ raw, crop, state }) => {
                  const nextQuery = state || raw;
                  const nextCrop = crop || selectedCrop;
                  if (nextQuery) setLocationInput(nextQuery);
                  if (crop) setSelectedCrop(crop);
                  searchNearestMandis({ query: nextQuery || locationInput, crop: nextCrop });
                }}
              />
            </div>

            <div className="md:col-span-3">
              <SelectField
                id="mandi-crop-select"
                label={t("mandis.cropFilterLabel")}
                labelClassName="text-dark-on-surface-variant"
                value={selectedCrop}
                onChange={(e) => {
                  const nextCrop = e.target.value;
                  setSelectedCrop(nextCrop);
                  searchNearestMandis({
                    query: locationInput.trim() || "Ludhiana",
                    crop: nextCrop,
                  });
                }}
                options={cropSelectOptions}
              />
            </div>

            <div className="md:col-span-2">
              <InputField
                id="mandi-transport-rate"
                type="number"
                min="0"
                step="0.5"
                label={t("mandis.transportRateLabel")}
                labelClassName="text-dark-on-surface-variant"
                value={transportPerQtlKm}
                onChange={(e) => setTransportPerQtlKm(e.target.value)}
              />
            </div>

            <div className="md:col-span-2 flex gap-2">
              <Button type="submit" variant="harvest" className="flex-1" disabled={isLoadingMandis}>
                {isLoadingMandis ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <SearchIcon className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{t("mandis.findBtn")}</span>
              </Button>
              <Button
                type="button"
                variant="glass"
                onClick={handleUseGps}
                disabled={isLocatingGps}
                title={t("mandis.useGpsBtn")}
                aria-label={t("mandis.useGpsBtn")}
              >
                {isLocatingGps ? (
                  <Loader2 className="w-4 h-4 animate-spin text-harvest-gold" aria-hidden="true" />
                ) : (
                  <Navigation className="w-4 h-4 text-harvest-gold" aria-hidden="true" />
                )}
              </Button>
            </div>
          </form>
        </div>
      </section>

      {/* Main Map + List Workspace */}
      <section className="max-w-7xl mx-auto w-full px-gutter-md md:px-page-margin py-gutter-xl flex flex-col gap-gutter-lg">
        {errorMessage && (
          <Card variant="elevated" className="border-light-error/30 bg-light-error-container/40">
            <div className="flex items-center gap-gutter-sm text-light-on-error-container">
              <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
              <p className="font-body text-body-md">{errorMessage}</p>
            </div>
          </Card>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
          {/* Left: Nearest Mandis List */}
          <div className="lg:col-span-5 flex flex-col gap-gutter-sm max-h-[680px] overflow-y-auto pr-1">
            <div className="flex items-center justify-between px-1">
              <h2 className="font-headline text-headline-md text-forest-green">
                {t("mandis.nearestListTitle", { count: mandis.length })}
              </h2>
            </div>

            {isLoadingMandis ? (
              [0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-24 rounded-2xl bg-light-surface-container animate-pulse border border-light-outline-variant/40"
                />
              ))
            ) : mandis.length === 0 ? (
              <Card variant="elevated" className="text-center py-gutter-xl">
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {t("mandis.noMandisFound")}
                </p>
              </Card>
            ) : (
              mandis.map((mandi, idx) => {
                const isSelected =
                  selectedMandi &&
                  selectedMandi.market === mandi.market &&
                  selectedMandi.district === mandi.district;
                const estTransport = Math.round(mandi.distanceKm * perKmRate);
                const netPrice = Math.max(0, Number(mandi.modalPrice || 0) - estTransport);

                return (
                  <button
                    key={`${mandi.market}-${mandi.district}-${idx}`}
                    type="button"
                    onClick={() => handleSelectMandi(mandi)}
                    className={`w-full text-left rounded-2xl p-gutter-md border transition-all duration-state-change ${
                      isSelected
                        ? "bg-forest-green text-on-forest-green border-harvest-gold shadow-md"
                        : "bg-pure-white text-on-warm-cream border-light-outline-variant/60 hover:border-forest-green/40"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-title text-title-md truncate">{mandi.market}</span>
                          {idx === 0 && (
                            <Badge variant={isSelected ? "harvest" : "primaryContainer"}>
                              {t("mandis.closestBadge")}
                            </Badge>
                          )}
                        </div>
                        <p
                          className={`font-label text-label-sm ${
                            isSelected ? "text-dark-on-surface-variant" : "text-light-on-surface-variant"
                          }`}
                        >
                          {mandi.district}, {tState(mandi.state)} • {getCropEmoji(mandi.crop)}{" "}
                          {tCrop(mandi.crop)}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <p
                          className={`font-mono text-title-md tabular-nums ${
                            isSelected ? "text-harvest-gold" : "text-forest-green"
                          }`}
                        >
                          ₹{Number(mandi.modalPrice || 0).toLocaleString("en-IN")}
                          {t("common.perQtl")}
                        </p>
                        <p
                          className={`font-mono text-label-sm tabular-nums ${
                            isSelected ? "text-dark-secondary" : "text-light-secondary"
                          }`}
                        >
                          {t("mandis.netAfterTransport", {
                            net: netPrice.toLocaleString("en-IN"),
                          })}
                        </p>
                      </div>
                    </div>

                    <div
                      className={`mt-2 pt-2 border-t flex items-center justify-between text-label-sm font-label ${
                        isSelected
                          ? "border-dark-outline-variant/60 text-dark-on-surface-variant"
                          : "border-light-outline-variant/40 text-light-on-surface-variant"
                      }`}
                    >
                      <span>{t("common.kmAway", { km: mandi.distanceKm })}</span>
                      <span>
                        {t("mandis.transportCostTag", { cost: estTransport.toLocaleString("en-IN") })}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Right: Interactive Map + Turn-by-Turn Directions */}
          <div className="lg:col-span-7 flex flex-col gap-gutter-md">
            <Card variant="elevated" className="gap-gutter-md p-gutter-md">
              <MandiRouteMap
                origin={origin}
                mandis={mandis}
                selectedMandi={selectedMandi}
                routeCoordinates={routeData?.coordinates || []}
                onSelectMandi={handleSelectMandi}
              />

              {selectedMandi && (
                <div className="flex flex-col gap-gutter-md">
                  <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                    <div className="min-w-0">
                      <span className="font-label text-label-sm text-light-secondary uppercase">
                        {t("mandis.routeToLabel")}
                      </span>
                      <h3 className="font-headline text-headline-md text-forest-green">
                        {selectedMandi.market} ({selectedMandi.district})
                      </h3>
                    </div>

                    <a
                      href={googleMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-harvest-gold text-on-harvest-gold font-label text-label-lg shadow-sm hover:-translate-y-0.5 transition-transform"
                    >
                      <Navigation className="w-4 h-4" aria-hidden="true" />
                      <span>{t("mandis.openGoogleMaps")}</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  </div>

                  {/* Route Summary Metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-gutter-sm">
                    <div className="rounded-xl bg-light-surface-container-low p-gutter-sm">
                      <span className="font-label text-label-sm text-light-on-surface-variant flex items-center gap-1">
                        <RouteIcon className="w-3.5 h-3.5 text-forest-green" aria-hidden="true" />
                        {t("mandis.roadDistanceLabel")}
                      </span>
                      <p className="font-mono text-title-lg text-forest-green tabular-nums mt-0.5">
                        {isLoadingRoute
                          ? "..."
                          : `${routeData?.distanceKm ?? selectedMandi.distanceKm} ${t("common.kmShort")}`}
                      </p>
                    </div>

                    <div className="rounded-xl bg-light-surface-container-low p-gutter-sm">
                      <span className="font-label text-label-sm text-light-on-surface-variant flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-forest-green" aria-hidden="true" />
                        {t("mandis.driveTimeLabel")}
                      </span>
                      <p className="font-mono text-title-lg text-forest-green tabular-nums mt-0.5">
                        {isLoadingRoute
                          ? "..."
                          : formatDuration(routeData?.durationMin ?? Math.round((selectedMandi.distanceKm / 42) * 60))}
                      </p>
                    </div>

                    <div className="rounded-xl bg-light-surface-container-low p-gutter-sm col-span-2 sm:col-span-1">
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        {t("mandis.modalRateLabel")}
                      </span>
                      <p className="font-mono text-title-lg text-light-secondary tabular-nums mt-0.5">
                        ₹{Number(selectedMandi.modalPrice || 0).toLocaleString("en-IN")}
                        {t("common.perQtl")}
                      </p>
                    </div>
                  </div>

                  {/* Turn-by-Turn Steps */}
                  {Array.isArray(routeData?.steps) && routeData.steps.length > 0 && (
                    <div className="rounded-xl bg-light-surface-container-low p-gutter-md flex flex-col gap-2 max-h-56 overflow-y-auto">
                      <h4 className="font-title text-title-md text-forest-green">
                        {t("mandis.directionsHeading")}
                      </h4>
                      <ol className="flex flex-col gap-1.5 list-decimal list-inside">
                        {routeData.steps.map((step, i) => (
                          <li
                            key={i}
                            className="font-body text-body-md text-on-warm-cream flex items-center justify-between gap-2 border-b border-light-outline-variant/30 pb-1 last:border-none"
                          >
                            <span className="min-w-0">
                              {i + 1}. {step.instruction}
                            </span>
                            <span className="font-mono text-label-sm text-light-on-surface-variant shrink-0 tabular-nums">
                              {step.distanceKm} {t("common.kmShort")}
                            </span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>
              )}
            </Card>
          </div>
        </div>
      </section>
    </div>
  );
}

export default function MandisPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-warm-cream" />}>
      <MandisPageInner />
    </Suspense>
  );
}
