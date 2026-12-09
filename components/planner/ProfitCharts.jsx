"use client";

import { useEffect, useState } from "react";
import { useReducedMotion } from "framer-motion";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { COST_CATEGORIES } from "@/lib/planner";
import { useTranslation } from "@/components/LanguageProvider";

const COST_SLICE_META = {
  seeds: { color: "#0F2E1D", labelKey: "planner.costSeeds" },
  fertilizer: { color: "#3FA34D", labelKey: "planner.costFertilizer" },
  pesticide: { color: "#D98A6C", labelKey: "planner.costPesticide" },
  labour: { color: "#F2B33D", labelKey: "planner.costLabour" },
  irrigation: { color: "#78DC7E", labelKey: "planner.costIrrigation" },
  machinery: { color: "#2F4D3A", labelKey: "planner.costMachinery" },
  transport: { color: "#7E5700", labelKey: "planner.costTransport" },
  other: { color: "#ACCFB6", labelKey: "planner.costOther" },
};

function formatCompactInr(val, lang = "en") {
  const num = Number(val) || 0;
  const abs = Math.abs(num);
  const sign = num < 0 ? "-" : "";
  const lakhSuffix = lang === "hi" ? "ला." : lang === "pa" ? "ਲ." : "L";
  const kSuffix = lang === "hi" ? "ह." : lang === "pa" ? "ਹ." : "k";
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}${lakhSuffix}`;
  if (abs >= 1000) return `${sign}₹${Math.round(abs / 1000)}${kSuffix}`;
  return `${sign}₹${Math.round(abs)}`;
}

function ProfitBarTooltip({ active, payload, t }) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="rounded-xl bg-forest-green text-on-forest-green px-3 py-2 shadow-lg border border-harvest-gold/35 max-w-56">
      <p className="font-title text-label-sm text-harvest-gold">{item.name}</p>
      <p className="font-mono text-mono-md tabular-nums text-on-forest-green mt-0.5">
        ₹{Number(item.netProfit).toLocaleString("en-IN")}
      </p>
      <p className="font-label text-label-sm text-dark-on-surface-variant">
        {t("planner.sellingPriceLabel")}: ₹{Number(item.effectivePrice).toLocaleString("en-IN")}
        {t("common.perQtl")}
      </p>
    </div>
  );
}

function CostDonutTooltip({ active, payload, t }) {
  if (!active || !payload || payload.length === 0) return null;
  const entry = payload[0]?.payload;
  if (!entry) return null;

  return (
    <div className="rounded-xl bg-forest-green text-on-forest-green px-3 py-2 shadow-lg border border-harvest-gold/35 max-w-52">
      <p className="font-label text-label-sm text-harvest-gold">{entry.name}</p>
      <p className="font-mono text-mono-md tabular-nums text-on-forest-green">
        ₹{Number(entry.totalValue).toLocaleString("en-IN")} ({entry.percent}%)
      </p>
      <p className="font-label text-label-sm text-dark-on-surface-variant">
        {t("planner.tooltipCost")}: ₹{Number(entry.perAcre).toLocaleString("en-IN")}
      </p>
    </div>
  );
}

/**
 * Resolve localized scenario label cleanly across Today, Wait, Best Month, MSP, and Custom.
 */
export function getScenarioTitle(scenario, t, formatMonth) {
  if (!scenario) return "";
  switch (scenario.id) {
    case "today":
      return t("planner.scenarioToday");
    case "wait3weeks":
      return t("planner.scenarioWait");
    case "holdBestMonth":
      return t("planner.scenarioBestMonth", {
        month: formatMonth(scenario.monthName || "", "long"),
      });
    case "msp":
      return t("planner.scenarioMsp");
    case "custom":
      return t("planner.scenarioCustom");
    default:
      return scenario.id;
  }
}

function getScenarioChartShortLabel(scenario, t, formatMonth) {
  if (!scenario) return "";
  switch (scenario.id) {
    case "today":
      return t("planner.chartToday");
    case "wait3weeks":
      return t("planner.chartWait");
    case "holdBestMonth":
      return formatMonth(scenario.monthName || "", "short");
    case "msp":
      return t("planner.chartMsp");
    case "custom":
      return t("planner.chartCustom");
    default:
      return scenario.id;
  }
}

export function ScenarioProfitChart({ scenarios = [] }) {
  const { t, formatMonth, lang } = useTranslation();
  const prefersReducedMotion = useReducedMotion();
  const [chartReady, setChartReady] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setChartReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const data = scenarios.map((sc) => ({
    id: sc.id,
    name: getScenarioTitle(sc, t, formatMonth),
    shortName: getScenarioChartShortLabel(sc, t, formatMonth),
    netProfit: sc.netProfit,
    effectivePrice: sc.effectivePrice,
    isBest: sc.isBest,
  }));

  if (!chartReady || data.length === 0) {
    return (
      <div className="h-64 sm:h-72 w-full rounded-xl bg-light-surface-container-low flex items-center justify-center px-gutter-md text-center">
        <p className="font-body text-body-md text-light-on-surface-variant">
          {t("planner.noScenariosEmpty")}
        </p>
      </div>
    );
  }

  return (
    <div className="h-64 sm:h-72 w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 12, right: 10, left: 0, bottom: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#C2C8C1" strokeOpacity={0.45} vertical={false} />
          <XAxis
            dataKey="shortName"
            tick={{ fontSize: 10, fill: "#424843" }}
            tickLine={false}
            axisLine={{ stroke: "#C2C8C1" }}
            interval={0}
          />
          <YAxis
            tickFormatter={(v) => formatCompactInr(v, lang)}
            tick={{ fontSize: 11, fill: "#424843" }}
            tickLine={false}
            axisLine={false}
            width={58}
          />
          <Tooltip content={<ProfitBarTooltip t={t} />} cursor={{ fill: "#EFEAE0", opacity: 0.45 }} />
          <ReferenceLine y={0} stroke="#727972" strokeDasharray="4 4" />
          <Bar
            dataKey="netProfit"
            radius={[8, 8, 4, 4]}
            maxBarSize={52}
            isAnimationActive={!prefersReducedMotion}
            animationDuration={650}
          >
            {data.map((entry) => {
              const fill =
                entry.netProfit < 0
                  ? "#D98A6C" // Soft clay for net loss
                  : entry.isBest
                    ? "#F2B33D" // Harvest gold for best scenario
                    : "#3FA34D"; // Fresh leaf green for profitable alternatives
              return <Cell key={entry.id} fill={fill} />;
            })}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CostBreakdownDonutChart({ costsPerAcre = {}, landAcres = 1, totalCost = 0 }) {
  const { t, lang } = useTranslation();
  const prefersReducedMotion = useReducedMotion();
  const [chartReady, setChartReady] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setChartReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const acres = Math.max(0.1, Number(landAcres) || 1);
  const perAcreSum = COST_CATEGORIES.reduce(
    (sum, cat) => sum + Math.max(0, Number(costsPerAcre[cat]) || 0),
    0
  );

  const slices = COST_CATEGORIES.map((cat) => {
    const perAcre = Math.max(0, Number(costsPerAcre[cat]) || 0);
    const totalValue = Math.round(perAcre * acres);
    const percent = perAcreSum > 0 ? Math.round((perAcre / perAcreSum) * 100) : 0;
    const meta = COST_SLICE_META[cat];
    return {
      key: cat,
      name: t(meta.labelKey),
      perAcre,
      totalValue,
      percent,
      color: meta.color,
    };
  }).filter((s) => s.totalValue > 0);

  if (!chartReady || slices.length === 0) {
    return (
      <div className="h-56 w-full rounded-xl bg-light-surface-container-low flex items-center justify-center px-gutter-md text-center">
        <p className="font-body text-body-md text-light-on-surface-variant">
          {t("planner.noScenariosEmpty")}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col sm:flex-row items-center gap-gutter-lg min-w-0">
      <div className="relative h-56 w-full sm:w-56 shrink-0 min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={slices}
              dataKey="totalValue"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={50}
              outerRadius={80}
              paddingAngle={2}
              isAnimationActive={!prefersReducedMotion}
              animationDuration={650}
            >
              {slices.map((slice) => (
                <Cell key={slice.key} fill={slice.color} stroke="#FFFFFF" strokeWidth={1.5} />
              ))}
            </Pie>
            <Tooltip content={<CostDonutTooltip t={t} />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-2">
          <span className="font-mono text-mono-md text-forest-green tabular-nums">
            {formatCompactInr(totalCost, lang)}
          </span>
        </div>
      </div>

      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-gutter-md gap-y-2 w-full min-w-0">
        {slices.map((slice) => (
          <li
            key={slice.key}
            className="flex items-center justify-between gap-2 text-body-md min-w-0 border-b border-light-outline-variant/25 pb-1"
          >
            <span className="flex items-center gap-2 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: slice.color }}
                aria-hidden="true"
              />
              <span className="font-label text-label-sm text-forest-green truncate">
                {slice.name}
              </span>
            </span>
            <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums shrink-0">
              {slice.percent}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
