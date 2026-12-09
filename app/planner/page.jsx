"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  AlertTriangle,
  BookmarkCheck,
  BookmarkPlus,
  Calculator,
  CheckCircle2,
  History,
  Loader2,
  Printer,
  RefreshCw,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import cropsCatalog from "@/data/crops.json";
import locations from "@/data/locations.json";
import mspData from "@/data/msp.json";
import {
  buildDefaultCostBreakdown,
  calculateProfitPlan,
  COST_CATEGORIES,
} from "@/lib/planner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { InputField } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select";
import { SurfaceReveal } from "@/components/ui/motion-primitives";
import { NumberTicker } from "@/components/ui/number-ticker";
import { DataSourceBadge } from "@/components/cards/DataSourceBadge";
import {
  CostBreakdownDonutChart,
  getScenarioTitle,
  ScenarioProfitChart,
} from "@/components/planner/ProfitCharts";
import {
  CROP_OPTIONS,
  getCropEmoji,
  useFarm,
} from "@/components/providers/FarmContext";
import { useTranslation } from "@/components/LanguageProvider";

const STATE_OPTIONS = Object.keys(locations);
const MSP_BY_CROP = mspData?.crops || {};

const COST_FIELD_KEYS = [
  { key: "seeds", labelKey: "planner.costSeeds" },
  { key: "fertilizer", labelKey: "planner.costFertilizer" },
  { key: "pesticide", labelKey: "planner.costPesticide" },
  { key: "labour", labelKey: "planner.costLabour" },
  { key: "irrigation", labelKey: "planner.costIrrigation" },
  { key: "machinery", labelKey: "planner.costMachinery" },
  { key: "transport", labelKey: "planner.costTransport" },
  { key: "other", labelKey: "planner.costOther" },
];

function getCropMeta(cropName) {
  return (
    cropsCatalog.find((c) => c.crop.toLowerCase() === String(cropName || "").toLowerCase()) ||
    cropsCatalog[0]
  );
}

function getInitialCropMsp(cropName) {
  const val = MSP_BY_CROP[cropName];
  return typeof val === "number" && val > 0 ? String(val) : "";
}

export default function PlannerPage() {
  const { farm, setFarm, hasSavedFarm, setHasSavedFarm, plannerCacheRef } = useFarm();
  const { lang, t, tCrop, tState, formatDate, formatMonth, tRecommendation } = useTranslation();
  const prefersReducedMotion = useReducedMotion();
  const [isFarmHydrated, setIsFarmHydrated] = useState(hasSavedFarm);

  const initialMeta = getCropMeta(farm.crop);

  // Editable farm + cost breakdown inputs
  const [crop, setCrop] = useState(initialMeta.crop);
  const [stateName, setStateName] = useState(farm.state);
  const [district, setDistrict] = useState(farm.district);
  const [landAcres, setLandAcres] = useState(farm.landAcres || "8.5");
  const [yieldPerAcre, setYieldPerAcre] = useState(String(initialMeta.yieldPerAcre));
  const [costsPerAcre, setCostsPerAcre] = useState(() =>
    buildDefaultCostBreakdown(initialMeta.costPerAcre)
  );
  const [storageCostPerQtlMonth, setStorageCostPerQtlMonth] = useState("15");
  const [shrinkagePctPerMonth, setShrinkagePctPerMonth] = useState("1");
  const [mspPrice, setMspPrice] = useState(() => getInitialCropMsp(initialMeta.crop));
  const [customPrice, setCustomPrice] = useState("");
  const [whatIfPercent, setWhatIfPercent] = useState(0);

  // Market & forecast data fetched from our protected APIs
  const [marketInfo, setMarketInfo] = useState({
    todayPrice: initialMeta.fallbackPricePerQuintal,
    forecast30Price: initialMeta.fallbackPricePerQuintal,
    bestMonthName: "",
    bestMonthPrice: 0,
    source: "sample",
    usingFallback: false,
  });
  const [isLoadingMarket, setIsLoadingMarket] = useState(true);
  const [marketError, setMarketError] = useState(false);
  const marketReqIdRef = useRef(0);

  // Saved plans history + actions feedback
  const [savedPlans, setSavedPlans] = useState([]);
  const [isLoadingPlans, setIsLoadingPlans] = useState(true);
  const [isSavingPlan, setIsSavingPlan] = useState(false);
  const [planSavedFlag, setPlanSavedFlag] = useState(false);
  const [saveFeedbackKey, setSaveFeedbackKey] = useState("");

  // Track if saved farm or saved plan restored inputs so initial prefill runs cleanly
  const hydratedSavedFarmRef = useRef(false);
  const [referenceDate, setReferenceDate] = useState(null);

  useEffect(() => {
    const id = requestAnimationFrame(() => setReferenceDate(new Date()));
    return () => cancelAnimationFrame(id);
  }, []);

  const districtOptions = locations[stateName] || [];
  const stateSelectOptions = STATE_OPTIONS.map((s) => ({ value: s, label: tState(s) }));
  const cropSelectOptions = CROP_OPTIONS.map((c) => ({
    value: c.value,
    label: `${c.emoji} ${tCrop(c.value)}`,
  }));

  // Load latest saved farm search (if not already in FarmContext) & last 3 saved plans
  useEffect(() => {
    let active = true;

    async function loadSavedMetadata() {
      try {
        const requests = [fetch("/api/plans", { cache: "no-store" })];
        if (!hasSavedFarm) {
          requests.push(fetch("/api/searches", { cache: "no-store" }));
        }

        const [plansRes, searchesRes] = await Promise.all(requests);
        if (!active) return;

        if (plansRes?.ok) {
          const plansJson = await plansRes.json();
          setSavedPlans(Array.isArray(plansJson?.plans) ? plansJson.plans.slice(0, 3) : []);
        }

        if (searchesRes?.ok && !hydratedSavedFarmRef.current) {
          const searchesJson = await searchesRes.json();
          const latest = Array.isArray(searchesJson?.searches) ? searchesJson.searches[0] : null;
          if (latest && locations[latest.state]) {
            hydratedSavedFarmRef.current = true;
            const meta = getCropMeta(latest.crop);
            const validDistrict = locations[latest.state].includes(latest.district)
              ? latest.district
              : locations[latest.state][0];
            setCrop(meta.crop);
            setStateName(latest.state);
            setDistrict(validDistrict);
            setLandAcres(String(latest.landAcres));
            setYieldPerAcre(String(meta.yieldPerAcre));
            setCostsPerAcre(buildDefaultCostBreakdown(meta.costPerAcre));
            setMspPrice(getInitialCropMsp(meta.crop));
            setFarm({
              state: latest.state,
              district: validDistrict,
              crop: meta.crop,
              soilType: latest.soilType,
              season: latest.season,
              landAcres: String(latest.landAcres),
            });
            setHasSavedFarm(true);
          }
        }
        // Wait until saved farm search resolves (if needed) before triggering first price fetch
        setIsFarmHydrated(true);
      } catch {
        if (active) setIsFarmHydrated(true);
      } finally {
        if (active) setIsLoadingPlans(false);
      }
    }

    loadSavedMetadata();
    return () => {
      active = false;
    };
  }, [hasSavedFarm, setFarm, setHasSavedFarm]);

  // Fetch current & 30d forecast / best month via one lightweight /api/insights/selling call (no Gemini AI delay)
  const fetchMarketSignals = useCallback(
    async (targetCrop, targetState, targetDistrict, activeLang, { bypassCache = false } = {}) => {
      const reqId = ++marketReqIdRef.current;
      const cropMeta = getCropMeta(targetCrop);
      const cacheKey = `${targetCrop}|${targetState}|${targetDistrict}|${activeLang}`.toLowerCase();

      if (!bypassCache && plannerCacheRef?.current) {
        const cached = plannerCacheRef.current.get(cacheKey);
        if (cached && Date.now() - cached.timestamp < 3 * 60 * 1000) {
          await Promise.resolve();
          if (reqId !== marketReqIdRef.current) return;
          setMarketError(false);
          setMarketInfo(cached.marketInfo);
          setIsLoadingMarket(false);
          return;
        }
      }

      try {
        const sellingRes = await fetch("/api/insights/selling", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            crop: targetCrop,
            state: targetState,
            district: targetDistrict,
            lang: activeLang,
            includeAi: false,
          }),
        });

        if (reqId !== marketReqIdRef.current) return;

        const sellingJson = await sellingRes.json().catch(() => ({}));
        if (reqId !== marketReqIdRef.current) return;

        if (!sellingRes.ok) {
          setMarketError(true);
          setMarketInfo({
            todayPrice: cropMeta.fallbackPricePerQuintal,
            forecast30Price: cropMeta.fallbackPricePerQuintal,
            bestMonthName: "",
            bestMonthPrice: 0,
            source: "sample",
            usingFallback: true,
          });
          return;
        }

        const resolvedTodayPrice =
          sellingJson?.found && Number(sellingJson.currentModalPrice) > 0
            ? Number(sellingJson.currentModalPrice)
            : cropMeta.fallbackPricePerQuintal;

        const resolvedForecast30 =
          sellingJson?.found && Number(sellingJson.forecast?.day30Price) > 0
            ? Number(sellingJson.forecast.day30Price)
            : resolvedTodayPrice;

        // Pick the peak historical month from monthlyAverages
        const monthly = Array.isArray(sellingJson?.monthlyAverages)
          ? sellingJson.monthlyAverages
          : [];
        const peakMonthObj =
          monthly.find((m) => m.isBest) ||
          [...monthly].sort((a, b) => Number(b.avgModalPrice || 0) - Number(a.avgModalPrice || 0))[0] ||
          null;

        const bestMonthName =
          peakMonthObj?.monthFull ||
          (Array.isArray(sellingJson?.bestMonths) ? sellingJson.bestMonths[0] : "") ||
          "";
        const bestMonthPrice = peakMonthObj?.avgModalPrice ? Number(peakMonthObj.avgModalPrice) : 0;

        const usedFallback = !(sellingJson?.found && Number(sellingJson.currentModalPrice) > 0);
        const resolvedInfo = {
          todayPrice: resolvedTodayPrice,
          forecast30Price: resolvedForecast30,
          bestMonthName,
          bestMonthPrice,
          source: sellingJson?.source || "sample",
          usingFallback: usedFallback,
        };

        if (plannerCacheRef?.current) {
          plannerCacheRef.current.set(cacheKey, { timestamp: Date.now(), marketInfo: resolvedInfo });
        }

        setMarketError(false);
        setMarketInfo(resolvedInfo);
      } catch {
        if (reqId === marketReqIdRef.current) {
          setMarketError(true);
          setMarketInfo({
            todayPrice: cropMeta.fallbackPricePerQuintal,
            forecast30Price: cropMeta.fallbackPricePerQuintal,
            bestMonthName: "",
            bestMonthPrice: 0,
            source: "sample",
            usingFallback: true,
          });
        }
      } finally {
        if (reqId === marketReqIdRef.current) {
          setIsLoadingMarket(false);
        }
      }
    },
    [plannerCacheRef]
  );

  useEffect(() => {
    if (!isFarmHydrated) return;
    let active = true;
    async function syncMarket() {
      if (!active) return;
      await fetchMarketSignals(crop, stateName, district, lang);
    }
    syncMarket();
    return () => {
      active = false;
    };
  }, [isFarmHydrated, crop, stateName, district, lang, fetchMarketSignals]);

  // Handlers for inputs
  const handleCropChange = (nextCrop) => {
    const meta = getCropMeta(nextCrop);
    setIsLoadingMarket(true);
    setMarketError(false);
    setCrop(meta.crop);
    setYieldPerAcre(String(meta.yieldPerAcre));
    setCostsPerAcre(buildDefaultCostBreakdown(meta.costPerAcre));
    setMspPrice(getInitialCropMsp(meta.crop));
    setPlanSavedFlag(false);
    setSaveFeedbackKey("");
  };

  const handleStateChange = (nextState) => {
    setIsLoadingMarket(true);
    setMarketError(false);
    setStateName(nextState);
    const nextDistricts = locations[nextState] || [];
    setDistrict(nextDistricts[0] || "");
    setPlanSavedFlag(false);
    setSaveFeedbackKey("");
  };

  const handleDistrictChange = (nextDistrict) => {
    setIsLoadingMarket(true);
    setMarketError(false);
    setDistrict(nextDistrict);
    setPlanSavedFlag(false);
    setSaveFeedbackKey("");
  };

  const handleRefreshRates = () => {
    setIsLoadingMarket(true);
    setMarketError(false);
    fetchMarketSignals(crop, stateName, district, lang, { bypassCache: true });
  };

  const handleCostFieldChange = (category, rawVal) => {
    const cleaned = rawVal === "" ? 0 : Math.max(0, Number(rawVal) || 0);
    setCostsPerAcre((prev) => ({ ...prev, [category]: cleaned }));
    setPlanSavedFlag(false);
    setSaveFeedbackKey("");
  };

  const handleResetCosts = () => {
    const meta = getCropMeta(crop);
    setYieldPerAcre(String(meta.yieldPerAcre));
    setCostsPerAcre(buildDefaultCostBreakdown(meta.costPerAcre));
    setMspPrice(getInitialCropMsp(meta.crop));
    setPlanSavedFlag(false);
  };

  // Pure calculation of all scenarios, break-even, totals, and verdict
  const planResults = useMemo(() => {
    return calculateProfitPlan({
      yieldPerAcre: Number(yieldPerAcre) || 0,
      landAcres: Number(landAcres) || 0,
      costsPerAcre,
      storageCostPerQtlMonth: Number(storageCostPerQtlMonth) || 0,
      shrinkagePctPerMonth: Number(shrinkagePctPerMonth) || 0,
      todayPrice: marketInfo.todayPrice,
      forecast30Price: marketInfo.forecast30Price,
      bestMonthName: marketInfo.bestMonthName,
      bestMonthPrice: marketInfo.bestMonthPrice,
      mspPrice: mspPrice === "" ? 0 : Number(mspPrice) || 0,
      customPrice: customPrice === "" ? 0 : Number(customPrice) || 0,
      whatIfPercent,
      referenceDate,
    });
  }, [
    yieldPerAcre,
    landAcres,
    costsPerAcre,
    storageCostPerQtlMonth,
    shrinkagePctPerMonth,
    marketInfo,
    mspPrice,
    customPrice,
    whatIfPercent,
    referenceDate,
  ]);

  const bestScenario = planResults.bestScenario;
  const isProfitWinner = bestScenario ? bestScenario.netProfit >= 0 : true;
  const localizedVerdict = tRecommendation(planResults.canonicalVerdict);

  // Build plain-language verdict body sentence
  const verdictDescription = useMemo(() => {
    if (!planResults.bestTimingScenario) {
      return t("planner.noScenariosEmpty");
    }
    if (planResults.verdictType === "sellNow" || planResults.timingGainVsToday <= 0) {
      return t("planner.verdictBestIsToday");
    }
    return t("planner.verdictGainPositive", {
      action: localizedVerdict,
      amount: Math.abs(planResults.timingGainVsToday).toLocaleString("en-IN"),
    });
  }, [planResults, localizedVerdict, t]);

  // Save current plan to MongoDB via POST /api/plans
  const handleSavePlan = async () => {
    if (isSavingPlan || !bestScenario || planResults.totalProduction <= 0) return;
    setIsSavingPlan(true);
    setSaveFeedbackKey("");

    try {
      const response = await fetch("/api/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          inputs: {
            crop,
            state: stateName,
            district,
            landAcres: Number(landAcres) || 0,
            yieldPerAcre: Number(yieldPerAcre) || 0,
            costsPerAcre,
            storageCostPerQtlMonth: Number(storageCostPerQtlMonth) || 0,
            shrinkagePctPerMonth: Number(shrinkagePctPerMonth) || 0,
            mspPrice: mspPrice === "" ? null : Number(mspPrice),
            customPrice: customPrice === "" ? null : Number(customPrice),
            whatIfPercent,
          },
          results: planResults,
        }),
      });

      if (!response.ok) {
        setSaveFeedbackKey("planner.saveError");
        return;
      }

      const json = await response.json();
      if (json?.plan) {
        setSavedPlans((prev) => [json.plan, ...prev].slice(0, 3));
      }
      setPlanSavedFlag(true);
      setSaveFeedbackKey("planner.saveSuccess");
    } catch {
      setSaveFeedbackKey("planner.saveError");
    } finally {
      setIsSavingPlan(false);
    }
  };

  // Load any previously saved plan into the live calculator inputs
  const handleLoadSavedPlan = (planItem) => {
    const inp = planItem?.inputs;
    if (!inp) return;
    hydratedSavedFarmRef.current = true;
    setCrop(inp.crop || "Wheat");
    setStateName(inp.state || STATE_OPTIONS[0]);
    setDistrict(inp.district || locations[inp.state]?.[0] || "");
    setLandAcres(String(inp.landAcres ?? 1));
    setYieldPerAcre(String(inp.yieldPerAcre ?? 10));
    if (inp.costsPerAcre && typeof inp.costsPerAcre === "object") {
      const nextCosts = {};
      for (const cat of COST_CATEGORIES) {
        nextCosts[cat] = Math.max(0, Number(inp.costsPerAcre[cat] ?? 0));
      }
      setCostsPerAcre(nextCosts);
    }
    setStorageCostPerQtlMonth(String(inp.storageCostPerQtlMonth ?? 15));
    setShrinkagePctPerMonth(String(inp.shrinkagePctPerMonth ?? 1));
    setMspPrice(inp.mspPrice !== null && inp.mspPrice !== undefined ? String(inp.mspPrice) : "");
    setCustomPrice(
      inp.customPrice !== null && inp.customPrice !== undefined ? String(inp.customPrice) : ""
    );
    setWhatIfPercent(Number(inp.whatIfPercent ?? 0));
    setIsLoadingMarket(true);
    setPlanSavedFlag(false);
    setSaveFeedbackKey("");
  };

  // Share a concise WhatsApp summary via wa.me
  const handleShareWhatsapp = () => {
    if (!bestScenario) return;
    const summaryText = t("planner.whatsappSummary", {
      crop: tCrop(crop),
      district,
      state: tState(stateName),
      acres: landAcres,
      totalQtl: planResults.totalProduction.toLocaleString("en-IN"),
      totalCost: planResults.totalCost.toLocaleString("en-IN"),
      breakEven: planResults.breakEvenPrice.toLocaleString("en-IN"),
      verdict: localizedVerdict,
      netProfit: bestScenario.netProfit.toLocaleString("en-IN"),
    });
    const url = `https://wa.me/?text=${encodeURIComponent(summaryText)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  // Print / save as PDF
  const handlePrintPdf = () => {
    window.print();
  };

  const cropMeta = getCropMeta(crop);
  const hasMspReference = Boolean(MSP_BY_CROP[cropMeta.crop]);

  return (
    <div className="flex flex-col">
      {/* Dark Forest Green Hero Banner (switches to compact light surface in print mode) */}
      <section className="bg-forest-green text-on-forest-green border-b border-dark-outline-variant/60 grain-overlay relative overflow-hidden print-light-surface print-hero-compact">
        <div className="gold-glow absolute -top-24 right-0 w-96 h-96 pointer-events-none no-print" />

        <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin py-gutter-xl flex flex-col gap-gutter-lg relative z-10 print-hero-compact">
          <SurfaceReveal className="flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-lg">
            <div className="flex flex-col gap-gutter-sm min-w-0">
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full glass-panel max-w-full">
                  <Calculator className="w-4 h-4 text-harvest-gold shrink-0" aria-hidden="true" />
                  <span className="font-label text-label-sm text-harvest-gold">
                    {t("planner.eyebrow")}
                  </span>
                </div>
                <Badge variant="glass" className="py-1 px-3 whitespace-normal text-left">
                  {t("planner.farmBadge", {
                    emoji: getCropEmoji(crop),
                    crop: tCrop(crop),
                    district,
                    state: tState(stateName),
                  })}
                </Badge>
                {!isLoadingMarket && <DataSourceBadge source={marketInfo.source} dark />}
              </div>

              <h1 className="font-headline text-display-md-mobile md:text-display-md text-on-forest-green text-balance">
                {t("planner.title")}
              </h1>

              <p className="font-body text-body-lg text-dark-on-surface-variant max-w-2xl text-pretty">
                {t("planner.subtitle")}
              </p>
            </div>

            {/* Action Buttons (hidden on print) */}
            <div className="flex flex-wrap items-center gap-gutter-sm shrink-0 no-print">
              <Button
                type="button"
                variant="harvest"
                size="pill"
                onClick={handleSavePlan}
                disabled={isSavingPlan || !bestScenario || planResults.totalProduction <= 0}
              >
                {isSavingPlan ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>{t("planner.savingPlan")}</span>
                  </>
                ) : planSavedFlag ? (
                  <>
                    <BookmarkCheck className="w-4 h-4" aria-hidden="true" />
                    <span>{t("planner.savedPlan")}</span>
                  </>
                ) : (
                  <>
                    <BookmarkPlus className="w-4 h-4" aria-hidden="true" />
                    <span>{t("planner.savePlan")}</span>
                  </>
                )}
              </Button>

              <Button
                type="button"
                variant="emerald"
                size="pill"
                onClick={handleShareWhatsapp}
                disabled={!bestScenario}
              >
                <Share2 className="w-4 h-4" aria-hidden="true" />
                <span>{t("planner.shareWhatsapp")}</span>
              </Button>

              <Button type="button" variant="glass" size="pill" onClick={handlePrintPdf}>
                <Printer className="w-4 h-4 text-harvest-gold" aria-hidden="true" />
                <span>{t("planner.printPdf")}</span>
              </Button>
            </div>
          </SurfaceReveal>

          {saveFeedbackKey && (
            <p className="font-label text-label-sm text-harvest-gold no-print">
              {t(saveFeedbackKey)}
            </p>
          )}
        </div>
      </section>

      {/* Main 12-Col Bento Content Grid */}
      <section className="max-w-7xl mx-auto w-full px-gutter-md md:px-page-margin py-gutter-xl grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start print-section-compact">
        {/* LEFT COLUMN: Editable Prefilled Farm & Cost Inputs Card (5 cols) */}
        <Card variant="elevated" className="lg:col-span-5 flex flex-col gap-gutter-lg min-w-0 print-allow-break print-compact-card">
          <header className="flex flex-wrap items-start justify-between gap-gutter-sm border-b border-light-outline-variant/40 pb-gutter-md">
            <div className="min-w-0">
              <h2 className="font-headline text-headline-md text-forest-green">
                {t("planner.inputsTitle")}
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant mt-1 no-print">
                {t("planner.inputsSubtitle")}
              </p>
            </div>
            <button
              type="button"
              onClick={handleResetCosts}
              className="inline-flex items-center gap-1 font-label text-label-sm text-light-secondary hover:text-forest-green transition-colors no-print"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t("planner.resetCosts")}</span>
            </button>
          </header>

          {/* Farm Location, Crop, Land & Yield */}
          <div className="flex flex-col gap-gutter-md">
            <SelectField
              id="planner-crop"
              label={t("planner.cropLabel")}
              value={crop}
              onChange={(e) => handleCropChange(e.target.value)}
              options={cropSelectOptions}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md print-cols-2">
              <SelectField
                id="planner-state"
                label={t("planner.stateLabel")}
                value={stateName}
                onChange={(e) => handleStateChange(e.target.value)}
                options={stateSelectOptions}
              />

              <SelectField
                id="planner-district"
                label={t("planner.districtLabel")}
                value={district}
                onChange={(e) => handleDistrictChange(e.target.value)}
                options={districtOptions}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md print-cols-2">
              <InputField
                id="planner-acres"
                type="number"
                step="any"
                min="0.1"
                max="10000"
                label={t("planner.landLabel")}
                value={landAcres}
                onChange={(e) => {
                  setLandAcres(e.target.value);
                  setPlanSavedFlag(false);
                }}
                inputClassName="font-mono tabular-nums"
              />

              <InputField
                id="planner-yield"
                type="number"
                step="any"
                min="0.1"
                max="5000"
                label={t("planner.yieldLabel")}
                value={yieldPerAcre}
                onChange={(e) => {
                  setYieldPerAcre(e.target.value);
                  setPlanSavedFlag(false);
                }}
                inputClassName="font-mono tabular-nums"
              />
            </div>

            <div className="px-gutter-md py-2 rounded-xl bg-light-surface-container-low flex flex-wrap items-center justify-between gap-2">
              <span className="font-label text-label-sm text-forest-green">
                {t("planner.productionSummary", {
                  qtl: planResults.totalProduction.toLocaleString("en-IN"),
                })}
              </span>
              <span className="font-mono text-label-sm text-light-secondary tabular-nums">
                {t("planner.costPerAcreTotal", {
                  amount: planResults.costPerAcreTotal.toLocaleString("en-IN"),
                })}
              </span>
            </div>
          </div>

          {/* Per-Acre Cost Breakdown Inputs */}
          <div className="flex flex-col gap-gutter-sm border-t border-light-outline-variant/40 pt-gutter-md">
            <h3 className="font-title text-title-md text-forest-green">
              {t("planner.costsHeading")}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm print-cols-4">
              {COST_FIELD_KEYS.map((item) => (
                <InputField
                  key={item.key}
                  id={`planner-cost-${item.key}`}
                  type="number"
                  min="0"
                  step="1"
                  label={t(item.labelKey)}
                  value={costsPerAcre[item.key] ?? 0}
                  onChange={(e) => handleCostFieldChange(item.key, e.target.value)}
                  inputClassName="font-mono tabular-nums py-2"
                />
              ))}
            </div>
          </div>

          {/* Storage, Shrinkage, Optional MSP & Custom Price */}
          <div className="flex flex-col gap-gutter-md border-t border-light-outline-variant/40 pt-gutter-md">
            <h3 className="font-title text-title-md text-forest-green">
              {t("planner.storageHeading")}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md print-cols-2">
              <InputField
                id="planner-storage"
                type="number"
                min="0"
                step="1"
                label={t("planner.storageCostLabel")}
                value={storageCostPerQtlMonth}
                onChange={(e) => {
                  setStorageCostPerQtlMonth(e.target.value);
                  setPlanSavedFlag(false);
                }}
                inputClassName="font-mono tabular-nums"
              />

              <InputField
                id="planner-shrinkage"
                type="number"
                min="0"
                max="50"
                step="any"
                label={t("planner.shrinkageLabel")}
                value={shrinkagePctPerMonth}
                onChange={(e) => {
                  setShrinkagePctPerMonth(e.target.value);
                  setPlanSavedFlag(false);
                }}
                inputClassName="font-mono tabular-nums"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md print-cols-2">
              <div className="flex flex-col gap-1">
                <InputField
                  id="planner-msp"
                  type="number"
                  min="0"
                  step="1"
                  label={t("planner.mspLabel")}
                  value={mspPrice}
                  placeholder={t("planner.mspNonePlaceholder")}
                  onChange={(e) => {
                    setMspPrice(e.target.value);
                    setPlanSavedFlag(false);
                  }}
                  inputClassName="font-mono tabular-nums"
                />
                {hasMspReference && (
                  <span className="font-label text-[11px] text-light-on-surface-variant leading-snug">
                    {t("planner.mspHint")}
                  </span>
                )}
              </div>

              <InputField
                id="planner-custom-price"
                type="number"
                min="0"
                step="1"
                label={t("planner.customPriceLabel")}
                value={customPrice}
                placeholder={t("planner.customPricePlaceholder")}
                onChange={(e) => {
                  setCustomPrice(e.target.value);
                  setPlanSavedFlag(false);
                }}
                inputClassName="font-mono tabular-nums"
              />
            </div>

            <Button
              type="button"
              variant="forest"
              size="pill"
              onClick={handleRefreshRates}
              disabled={isLoadingMarket}
              className="w-full no-print"
            >
              {isLoadingMarket ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>{t("dashboard.fetchingRates")}</span>
                </>
              ) : (
                <>
                  <RefreshCw className="w-4 h-4 text-harvest-gold" aria-hidden="true" />
                  <span>{t("planner.refreshRates")}</span>
                </>
              )}
            </Button>
          </div>
        </Card>

        {/* RIGHT COLUMN: Bento Output Visuals, Charts, Slider & History (7 cols) */}
        <div className="lg:col-span-7 flex flex-col gap-gutter-lg min-w-0">
          {/* API Warning / Retry Strip if live market fetch failed */}
          {(marketError || marketInfo.usingFallback) && !isLoadingMarket && (
            <div className="rounded-xl bg-light-tertiary-container border border-harvest-gold/40 px-gutter-md py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-sm text-light-on-tertiary-container min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <p className="font-body text-body-md">{t("planner.priceFetchError")}</p>
              </div>
              <Button
                type="button"
                variant="harvestTile"
                size="sm"
                onClick={handleRefreshRates}
                className="no-print"
              >
                {t("planner.retryFetch")}
              </Button>
            </div>
          )}

          {/* 4 Big Animated Number Counter Cards (2x2 Bento Grid) */}
          {isLoadingMarket ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-32 rounded-2xl bg-light-surface-container animate-pulse border border-light-outline-variant/40"
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md print-cols-2">
              {/* Featured KPI 1: Best Net Profit */}
              <Card
                variant="featured"
                className="justify-between gap-gutter-sm print-light-surface print-compact-card"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-sm text-dark-on-surface-variant">
                    {isProfitWinner ? t("planner.kpiNetProfit") : t("planner.kpiNetLoss")}
                  </span>
                  <Badge variant={isProfitWinner ? "harvest" : "negative"}>
                    {bestScenario
                      ? getScenarioTitle(bestScenario, t, formatMonth)
                      : t("planner.scenarioToday")}
                  </Badge>
                </div>
                <p
                  className={`font-mono text-display-md-mobile md:text-display-md tabular-nums ${
                    isProfitWinner ? "text-harvest-gold" : "text-soft-clay"
                  }`}
                >
                  <NumberTicker
                    value={bestScenario ? Math.abs(bestScenario.netProfit) : 0}
                    prefix={bestScenario && bestScenario.netProfit < 0 ? "-₹" : "₹"}
                    durationMs={600}
                  />
                </p>
                <p className="font-label text-label-sm text-dark-secondary">
                  {t("planner.kpiMarginPerAcre", {
                    margin: bestScenario ? bestScenario.profitMarginPct : 0,
                    perAcre: bestScenario
                      ? bestScenario.profitPerAcre.toLocaleString("en-IN")
                      : 0,
                  })}
                </p>
              </Card>

              {/* KPI 2: Total Revenue */}
              <Card variant="elevated" className="justify-between gap-gutter-sm print-compact-card">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  {t("planner.kpiRevenue")}
                </span>
                <p className="font-mono text-display-md-mobile md:text-display-md text-forest-green tabular-nums">
                  <NumberTicker
                    value={bestScenario ? bestScenario.revenue : 0}
                    prefix="₹"
                    durationMs={600}
                  />
                </p>
                <p className="font-label text-label-sm text-light-secondary">
                  {t("planner.kpiRevenueSub", {
                    qtl: planResults.totalProduction.toLocaleString("en-IN"),
                  })}
                </p>
              </Card>

              {/* KPI 3: Total Cultivation Cost */}
              <Card variant="elevated" className="justify-between gap-gutter-sm print-compact-card">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  {t("planner.kpiCost")}
                </span>
                <p className="font-mono text-display-md-mobile md:text-display-md text-forest-green tabular-nums">
                  <NumberTicker value={planResults.totalCost} prefix="₹" durationMs={600} />
                </p>
                <p className="font-label text-label-sm text-light-on-surface-variant">
                  {t("planner.kpiCostSub", {
                    perAcre: planResults.costPerAcreTotal.toLocaleString("en-IN"),
                    acres: landAcres,
                  })}
                </p>
              </Card>

              {/* KPI 4: Break-Even Price */}
              <Card variant="elevated" className="justify-between gap-gutter-sm print-compact-card">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  {t("planner.kpiBreakEven")}
                </span>
                <p className="font-mono text-display-md-mobile md:text-display-md text-forest-green tabular-nums">
                  <NumberTicker
                    value={planResults.breakEvenPrice}
                    prefix="₹"
                    suffix={t("common.perQtl")}
                    durationMs={600}
                  />
                </p>
                <p className="font-label text-label-sm text-light-secondary">
                  {t("planner.kpiBreakEvenSub")}
                </p>
              </Card>
            </div>
          )}

          {/* Plain-Language Verdict & Break-Even Warning Card */}
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, ease: [0.2, 0, 0, 1] }}
            className="print-reveal"
          >
            <Card variant="elevated" className="border-l-4 border-l-harvest-gold gap-gutter-sm print-compact-card">
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-secondary">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  {t("planner.verdictEyebrow")}
                </span>
                <Badge variant="harvest" className="px-3 py-1">
                  {localizedVerdict}
                </Badge>
              </div>

              <p className="font-headline text-headline-md text-forest-green">
                {verdictDescription}
              </p>

              {/* Highlight MSP / Custom price bonus if one beats today */}
              {bestScenario?.id === "msp" && planResults.verdictGainVsToday > 0 && (
                <p className="font-body text-body-md text-light-secondary">
                  {t("planner.verdictMspTip", {
                    msp: bestScenario.effectivePrice.toLocaleString("en-IN"),
                    amount: planResults.verdictGainVsToday.toLocaleString("en-IN"),
                  })}
                </p>
              )}

              {bestScenario?.id === "custom" && planResults.verdictGainVsToday > 0 && (
                <p className="font-body text-body-md text-light-secondary">
                  {t("planner.verdictCustomTip", {
                    price: bestScenario.effectivePrice.toLocaleString("en-IN"),
                    amount: planResults.verdictGainVsToday.toLocaleString("en-IN"),
                  })}
                </p>
              )}

              {/* Below Break-Even Warning Banner */}
              {(planResults.isBestBelowBreakEven || planResults.isTodayBelowBreakEven) && (
                <div className="mt-1 rounded-xl bg-soft-clay-tint border border-soft-clay/50 px-gutter-md py-gutter-sm flex items-start gap-gutter-sm text-on-soft-clay">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="font-label text-label-sm">
                    {planResults.isBestBelowBreakEven
                      ? t("planner.breakEvenWarning", {
                          breakEven: planResults.breakEvenPrice.toLocaleString("en-IN"),
                        })
                      : t("planner.todayBelowBreakEvenWarning", {
                          todayPrice: (
                            planResults.scenarios.find((s) => s.id === "today")?.effectivePrice ||
                            marketInfo.todayPrice
                          ).toLocaleString("en-IN"),
                          breakEven: planResults.breakEvenPrice.toLocaleString("en-IN"),
                        })}
                  </p>
                </div>
              )}
            </Card>
          </motion.div>

          {/* Interactive "What if?" +/- 20% Selling Price Slider */}
          <Card variant="elevated" className="gap-gutter-md no-print">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-xs min-w-0">
                <SlidersHorizontal
                  className="w-4 h-4 text-harvest-gold shrink-0"
                  aria-hidden="true"
                />
                <h3 className="font-title text-title-lg text-forest-green">
                  {t("planner.whatIfTitle")}
                </h3>
              </div>

              <div className="flex items-center gap-gutter-sm shrink-0">
                <Badge
                  variant={
                    whatIfPercent > 0 ? "positive" : whatIfPercent < 0 ? "negative" : "tertiary"
                  }
                >
                  {t("planner.whatIfBadge", {
                    sign: whatIfPercent > 0 ? "+" : "",
                    pct: whatIfPercent,
                  })}
                </Badge>
                {whatIfPercent !== 0 && (
                  <button
                    type="button"
                    onClick={() => setWhatIfPercent(0)}
                    className="font-label text-label-sm text-light-secondary hover:text-forest-green underline"
                  >
                    {t("planner.whatIfReset")}
                  </button>
                )}
              </div>
            </div>

            <p className="font-body text-body-md text-light-on-surface-variant">
              {t("planner.whatIfSubtitle")}
            </p>

            <div className="flex flex-col gap-1">
              <input
                id="planner-whatif-slider"
                type="range"
                min="-20"
                max="20"
                step="1"
                aria-label={t("planner.whatIfTitle")}
                value={whatIfPercent}
                onChange={(e) => {
                  setWhatIfPercent(Number(e.target.value));
                  setPlanSavedFlag(false);
                }}
                className="w-full accent-[#F2B33D] cursor-pointer h-2 rounded-lg bg-light-surface-container-high"
              />
              <div className="flex items-center justify-between font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                <span>-20%</span>
                <span>-10%</span>
                <span>0%</span>
                <span>+10%</span>
                <span>+20%</span>
              </div>
            </div>
          </Card>

          {/* Scenario Comparison Bar Chart (Recharts) */}
          <Card variant="elevated" className="gap-gutter-md print-compact-card">
            <header className="flex flex-col gap-1">
              <h3 className="font-headline text-headline-md text-forest-green">
                {t("planner.barChartTitle")}
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t("planner.barChartSubtitle")}
              </p>
            </header>

            {isLoadingMarket ? (
              <div className="h-64 rounded-xl bg-light-surface-container animate-pulse" />
            ) : (
              <ScenarioProfitChart scenarios={planResults.scenarios} />
            )}
          </Card>

          {/* Scenario Comparison Cards Grid */}
          <div className="flex flex-col gap-gutter-md">
            <div>
              <h3 className="font-headline text-headline-md text-forest-green">
                {t("planner.scenariosHeading")}
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t("planner.scenariosSubtitle")}
              </p>
            </div>

            {isLoadingMarket ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-44 rounded-2xl bg-light-surface-container animate-pulse"
                  />
                ))}
              </div>
            ) : planResults.scenarios.length === 0 ? (
              <Card variant="elevated" className="text-center py-gutter-lg">
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {t("planner.noScenariosEmpty")}
                </p>
              </Card>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md items-stretch print-cols-2">
                {planResults.scenarios.map((sc) => {
                  const title = getScenarioTitle(sc, t, formatMonth);
                  const subText =
                    sc.id === "today"
                      ? t("planner.scenarioTodaySub")
                      : sc.id === "wait3weeks"
                        ? t("planner.scenarioWaitSub")
                        : sc.id === "holdBestMonth"
                          ? sc.monthsHeld > 0
                            ? t("planner.scenarioBestMonthSub", { months: sc.monthsHeld })
                            : t("planner.scenarioBestMonthNowSub")
                          : sc.id === "msp"
                            ? t("planner.scenarioMspSub")
                            : t("planner.scenarioCustomSub");

                  return (
                    <Card
                      key={sc.id}
                      variant="interactive"
                      className={`justify-between gap-gutter-sm print-compact-card ${
                        sc.isBest
                          ? "border-harvest-gold ring-2 ring-harvest-gold/30"
                          : ""
                      }`}
                    >
                      <header className="flex items-start justify-between gap-gutter-sm">
                        <div className="min-w-0">
                          <h4 className="font-title text-title-md text-forest-green">{title}</h4>
                          <p className="font-label text-label-sm text-light-on-surface-variant">
                            {subText}
                          </p>
                        </div>

                        <div className="flex flex-col items-end gap-1 shrink-0">
                          {sc.isBest && (
                            <Badge variant="harvest">{t("planner.bestChoiceBadge")}</Badge>
                          )}
                          <Badge variant={sc.isProfit ? "positive" : "negative"}>
                            {sc.isProfit ? (
                              <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <TrendingDown className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            <span>{sc.isProfit ? t("planner.profitTag") : t("planner.lossTag")}</span>
                          </Badge>
                        </div>
                      </header>

                      <div className="grid grid-cols-2 gap-x-gutter-md gap-y-2 py-2 border-y border-light-outline-variant/35">
                        <div>
                          <span className="font-label text-label-sm text-light-on-surface-variant block">
                            {t("planner.sellingPriceLabel")}
                          </span>
                          <span className="font-mono text-mono-md text-forest-green tabular-nums">
                            ₹{sc.effectivePrice.toLocaleString("en-IN")}
                            {t("common.perQtl")}
                          </span>
                        </div>
                        <div>
                          <span className="font-label text-label-sm text-light-on-surface-variant block">
                            {t("planner.revenueLabel")}
                          </span>
                          <span className="font-mono text-mono-md text-forest-green tabular-nums">
                            ₹{sc.revenue.toLocaleString("en-IN")}
                          </span>
                        </div>
                        <div>
                          <span className="font-label text-label-sm text-light-on-surface-variant block">
                            {t("planner.storageLossLabel")}
                          </span>
                          <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                            ₹{sc.storageCost.toLocaleString("en-IN")}
                          </span>
                        </div>
                        <div>
                          <span className="font-label text-label-sm text-light-on-surface-variant block">
                            {t("planner.shrinkageLossLabel")}
                          </span>
                          <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                            ₹{sc.shrinkageLoss.toLocaleString("en-IN")}
                          </span>
                        </div>
                      </div>

                      <footer className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-label text-label-sm text-light-on-surface-variant block">
                            {t("planner.netProfitLabel")}
                          </span>
                          <span
                            className={`font-mono text-mono-lg tabular-nums ${
                              sc.isProfit ? "text-forest-green" : "text-on-soft-clay"
                            }`}
                          >
                            {sc.netProfit < 0 ? "-" : ""}₹
                            {Math.abs(sc.netProfit).toLocaleString("en-IN")}
                          </span>
                        </div>

                        <div className="text-right">
                          <span className="font-mono text-label-sm text-light-secondary block tabular-nums">
                            {t("planner.marginLabel")}: {sc.profitMarginPct}%
                          </span>
                          <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                            {t("planner.perAcreLabel")}: {sc.profitPerAcre < 0 ? "-" : ""}₹
                            {Math.abs(sc.profitPerAcre).toLocaleString("en-IN")}
                          </span>
                        </div>
                      </footer>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>

          {/* Cost Breakdown Donut Chart */}
          <Card variant="elevated" className="gap-gutter-md print-compact-card">
            <header className="flex flex-col gap-1">
              <h3 className="font-headline text-headline-md text-forest-green">
                {t("planner.donutTitle")}
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t("planner.donutSubtitle", {
                  totalCost: planResults.totalCost.toLocaleString("en-IN"),
                })}
              </p>
            </header>

            <CostBreakdownDonutChart
              costsPerAcre={costsPerAcre}
              landAcres={Number(landAcres) || 1}
              totalCost={planResults.totalCost}
            />
          </Card>

          {/* Last 3 Saved Plans History */}
          <Card variant="elevated" className="gap-gutter-md print-allow-break print-compact-card">
            <header className="flex items-center justify-between gap-gutter-sm">
              <div className="min-w-0">
                <h3 className="font-headline text-headline-md text-forest-green">
                  {t("planner.savedPlansTitle")}
                </h3>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {t("planner.savedPlansSubtitle")}
                </p>
              </div>
              <History className="w-5 h-5 text-harvest-gold shrink-0" aria-hidden="true" />
            </header>

            {isLoadingPlans ? (
              <div className="flex flex-col gap-gutter-sm">
                {[0, 1].map((i) => (
                  <div
                    key={i}
                    className="h-16 rounded-xl bg-light-surface-container animate-pulse"
                  />
                ))}
              </div>
            ) : savedPlans.length === 0 ? (
              <p className="font-body text-body-md text-light-on-surface-variant bg-light-surface-container-low rounded-xl p-gutter-md">
                {t("planner.noSavedPlans")}
              </p>
            ) : (
              <div className="flex flex-col gap-gutter-sm">
                {savedPlans.map((item) => {
                  const inp = item.inputs || {};
                  const res = item.results || {};
                  const netVal = Number(res.bestScenario?.netProfit || 0);
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl bg-light-surface-container-low border border-light-outline-variant/40 px-gutter-md py-gutter-sm flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-title text-title-md text-forest-green">
                          {getCropEmoji(inp.crop)} {tCrop(inp.crop)} • {inp.district},{" "}
                          {tState(inp.state)}
                        </p>
                        <p className="font-label text-label-sm text-light-on-surface-variant">
                          {tRecommendation(res.canonicalVerdict)} •{" "}
                          <span className="font-mono tabular-nums text-forest-green">
                            {netVal < 0 ? "-" : ""}₹{Math.abs(netVal).toLocaleString("en-IN")}
                          </span>{" "}
                          •{" "}
                          {t("planner.savedOn", {
                            date: formatDate(item.createdAt),
                          })}
                        </p>
                      </div>

                      <Button
                        type="button"
                        variant="creamOutline"
                        size="sm"
                        onClick={() => handleLoadSavedPlan(item)}
                        className="shrink-0 self-start sm:self-auto no-print"
                      >
                        {t("planner.loadPlanBtn")}
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Disclaimer Notice */}
          <p className="font-label text-label-sm text-light-on-surface-variant">
            {t("planner.disclaimer")}
          </p>
        </div>
      </section>
    </div>
  );
}
