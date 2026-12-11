"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell,
  Bookmark,
  CheckCircle2,
  KeyRound,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sprout,
  Trash2,
  User as UserIcon,
} from "lucide-react";
import locations from "@/data/locations.json";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { InputField } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select";
import { SurfaceReveal } from "@/components/ui/motion-primitives";
import { UserAvatar } from "@/components/ui/navbar";
import {
  CROP_OPTIONS,
  getCropEmoji,
  SEASON_OPTIONS,
  SOIL_OPTIONS,
  useFarm,
} from "@/components/providers/FarmContext";
import { useTranslation } from "@/components/LanguageProvider";

const STATE_OPTIONS = Object.keys(locations);

export default function ProfilePage() {
  const router = useRouter();
  const { farm, setFarm, setHasSavedFarm, watchlist, setWatchlist, refreshProfile } = useFarm();
  const { t, tCrop, tSeason, tSoil, tState, tRecommendation, formatDate } = useTranslation();

  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [toast, setToast] = useState(null);

  // Farm profile form
  const [nameInput, setNameInput] = useState("");
  const [fpState, setFpState] = useState(farm.state);
  const [fpDistrict, setFpDistrict] = useState(farm.district);
  const [fpCrop, setFpCrop] = useState(farm.crop);
  const [fpSoil, setFpSoil] = useState(farm.soilType);
  const [fpSeason, setFpSeason] = useState(farm.season);
  const [fpAcres, setFpAcres] = useState(farm.landAcres);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Password form
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [isSavingPassword, setIsSavingPassword] = useState(false);

  // Price alerts
  const [alerts, setAlerts] = useState([]);
  const [alertCrop, setAlertCrop] = useState(farm.crop);
  const [alertCondition, setAlertCondition] = useState("above");
  const [alertTarget, setAlertTarget] = useState("2700");
  const [isCreatingAlert, setIsCreatingAlert] = useState(false);
  const [isCheckingAlerts, setIsCheckingAlerts] = useState(false);

  // Saved plans & support tickets
  const [plans, setPlans] = useState([]);
  const [tickets, setTickets] = useState([]);

  const showNotice = useCallback((message, tone = "success") => {
    setToast({ message, tone });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    try {
      const [profRes, alertsRes, plansRes, ticketsRes] = await Promise.all([
        fetch("/api/profile", { cache: "no-store" }),
        fetch("/api/alerts", { cache: "no-store" }),
        fetch("/api/plans", { cache: "no-store" }),
        fetch("/api/contact/mine", { cache: "no-store" }),
      ]);

      if (profRes.status === 401) {
        router.replace("/auth");
        return;
      }

      if (profRes.ok) {
        const pj = await profRes.json();
        const u = pj.user;
        setUser(u);
        setNameInput(u.name || "");
        if (u.farmProfile?.state && locations[u.farmProfile.state]) {
          setFpState(u.farmProfile.state);
          setFpDistrict(u.farmProfile.district || locations[u.farmProfile.state][0]);
          setFpCrop(u.farmProfile.crop || farm.crop);
          setFpSoil(u.farmProfile.soilType || farm.soilType);
          setFpSeason(u.farmProfile.season || farm.season);
          setFpAcres(u.farmProfile.landAcres || farm.landAcres);
        }
      }
      if (alertsRes.ok) {
        const aj = await alertsRes.json();
        setAlerts(Array.isArray(aj.alerts) ? aj.alerts : []);
      }
      if (plansRes.ok) {
        const plj = await plansRes.json();
        setPlans(Array.isArray(plj.plans) ? plj.plans : []);
      }
      if (ticketsRes.ok) {
        const tj = await ticketsRes.json();
        setTickets(Array.isArray(tj.messages) ? tj.messages : []);
      }
    } finally {
      setIsLoading(false);
    }
  }, [router, farm.crop, farm.soilType, farm.season, farm.landAcres]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadAll();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadAll]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setIsSavingProfile(true);
    try {
      const farmProfile = {
        state: fpState,
        district: fpDistrict,
        crop: fpCrop,
        soilType: fpSoil,
        season: fpSeason,
        landAcres: fpAcres || "1",
      };
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: nameInput, farmProfile }),
      });
      const json = await res.json();
      if (!res.ok) {
        showNotice(json?.error || t("profile.saveError"), "error");
        return;
      }
      setUser(json.user);
      setFarm(farmProfile);
      setHasSavedFarm(true);
      await refreshProfile();
      window.dispatchEvent(new Event("krishi-auth-changed"));
      showNotice(t("profile.savedSuccess"));
    } catch {
      showNotice(t("profile.saveError"), "error");
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleRemoveWatchlist = async (item) => {
    const next = watchlist.filter(
      (w) =>
        !(
          w.crop.toLowerCase() === item.crop.toLowerCase() &&
          w.state.toLowerCase() === item.state.toLowerCase() &&
          w.district.toLowerCase() === item.district.toLowerCase()
        )
    );
    const res = await fetch("/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ watchlist: next }),
    });
    if (res.ok) {
      setWatchlist(next);
      showNotice(t("profile.watchlistUpdated"));
    }
  };

  const handleCreateAlert = async (e) => {
    e.preventDefault();
    setIsCreatingAlert(true);
    try {
      const res = await fetch("/api/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          crop: alertCrop,
          state: fpState,
          district: fpDistrict,
          condition: alertCondition,
          targetPrice: Number(alertTarget),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showNotice(json?.error || t("profile.alertError"), "error");
        return;
      }
      setAlerts((prev) => [json.alert, ...prev]);
      showNotice(t("profile.alertCreated"));
    } catch {
      showNotice(t("profile.alertError"), "error");
    } finally {
      setIsCreatingAlert(false);
    }
  };

  const handleCheckAlertsNow = async () => {
    setIsCheckingAlerts(true);
    try {
      const res = await fetch("/api/alerts/check", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        showNotice(json?.error || t("profile.alertError"), "error");
        return;
      }
      await loadAll();
      showNotice(
        t("profile.alertsCheckedSummary", {
          checked: json.checked || 0,
          triggered: json.triggered || 0,
        })
      );
    } finally {
      setIsCheckingAlerts(false);
    }
  };

  const handleDeleteAlert = async (id) => {
    const res = await fetch(`/api/alerts?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      setAlerts((prev) => prev.filter((a) => a.id !== id));
      showNotice(t("profile.alertDeleted"));
    }
  };

  const handleDeletePlan = async (id) => {
    const res = await fetch(`/api/plans?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      setPlans((prev) => prev.filter((p) => p.id !== id));
      showNotice(t("profile.planDeleted"));
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setIsSavingPassword(true);
    try {
      const res = await fetch("/api/profile/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const json = await res.json();
      if (!res.ok) {
        showNotice(json?.error || t("profile.passwordError"), "error");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setUser((prev) => (prev ? { ...prev, hasPassword: true } : prev));
      showNotice(t("profile.passwordUpdated"));
    } catch {
      showNotice(t("profile.passwordError"), "error");
    } finally {
      setIsSavingPassword(false);
    }
  };

  const districtOptions = locations[fpState] || [];

  return (
    <div className="flex flex-col">
      <section className="bg-forest-green text-on-forest-green border-b border-dark-outline-variant/60 grain-overlay relative overflow-hidden">
        <div className="gold-glow absolute -top-24 right-0 w-96 h-96 pointer-events-none" />
        <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin py-gutter-xl flex flex-col md:flex-row md:items-center justify-between gap-gutter-md relative z-10">
          <SurfaceReveal className="flex items-center gap-gutter-md">
            <UserAvatar
              name={user?.name || "Farmer"}
              avatar={user?.avatar}
              sizeClass="w-14 h-14 text-lg"
            />
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full glass-panel mb-1">
                <UserIcon className="w-3.5 h-3.5 text-harvest-gold" aria-hidden="true" />
                <span className="font-label text-label-sm text-harvest-gold">
                  {t("profile.eyebrow")}
                </span>
              </div>
              <h1 className="font-headline text-display-md-mobile md:text-display-md text-on-forest-green">
                {user?.name || t("profile.title")}
              </h1>
              <p className="font-body text-body-md text-dark-on-surface-variant">
                {user?.email || ""}
              </p>
            </div>
          </SurfaceReveal>

          {user && (
            <div className="flex flex-wrap gap-2">
              <Badge variant={user.emailVerified ? "darkPositive" : "harvest"}>
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{user.emailVerified ? t("admin.badgeVerified") : t("admin.badgeUnverified")}</span>
              </Badge>
              {user.googleLinked && <Badge variant="glass">{t("admin.badgeGoogleLinked")}</Badge>}
            </div>
          )}
        </div>
      </section>

      <section className="max-w-7xl mx-auto w-full px-gutter-md md:px-page-margin py-gutter-xl flex flex-col gap-gutter-lg">
        {toast && (
          <div
            className={`rounded-xl px-4 py-3 flex items-center gap-2 font-body text-body-md border ${
              toast.tone === "error"
                ? "bg-light-error-container/50 text-light-on-error-container border-light-error/30"
                : "bg-light-primary-container/60 text-forest-green border-forest-green/25"
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{toast.message}</span>
          </div>
        )}

        {isLoading ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-64 rounded-2xl bg-light-surface-container animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
            {/* Saved Farm Profile & Account Name */}
            <Card variant="elevated" className="lg:col-span-6 gap-gutter-md">
              <header className="flex items-center justify-between">
                <div>
                  <h2 className="font-headline text-headline-md text-forest-green">
                    {t("profile.farmSectionTitle")}
                  </h2>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {t("profile.farmSectionSub")}
                  </p>
                </div>
                <Sprout className="w-5 h-5 text-forest-green" aria-hidden="true" />
              </header>

              <form onSubmit={handleSaveProfile} className="flex flex-col gap-gutter-sm">
                <InputField
                  id="profile-name"
                  label={t("profile.nameLabel")}
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  required
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                  <SelectField
                    id="profile-state"
                    label={t("dashboard.stateLabel")}
                    value={fpState}
                    onChange={(e) => {
                      const next = e.target.value;
                      setFpState(next);
                      setFpDistrict((locations[next] || [])[0] || "");
                    }}
                    options={STATE_OPTIONS.map((s) => ({ value: s, label: tState(s) }))}
                  />
                  <SelectField
                    id="profile-district"
                    label={t("dashboard.districtLabel")}
                    value={fpDistrict}
                    onChange={(e) => setFpDistrict(e.target.value)}
                    options={districtOptions}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
                  <SelectField
                    id="profile-crop"
                    label={t("dashboard.cropLabel")}
                    value={fpCrop}
                    onChange={(e) => setFpCrop(e.target.value)}
                    options={CROP_OPTIONS.map((c) => ({
                      value: c.value,
                      label: `${c.emoji} ${tCrop(c.value)}`,
                    }))}
                  />
                  <SelectField
                    id="profile-soil"
                    label={t("dashboard.soilLabel")}
                    value={fpSoil}
                    onChange={(e) => setFpSoil(e.target.value)}
                    options={SOIL_OPTIONS.map((s) => ({ value: s, label: tSoil(s) }))}
                  />
                  <SelectField
                    id="profile-season"
                    label={t("dashboard.seasonLabel")}
                    value={fpSeason}
                    onChange={(e) => setFpSeason(e.target.value)}
                    options={SEASON_OPTIONS.map((s) => ({ value: s, label: tSeason(s) }))}
                  />
                </div>

                <InputField
                  id="profile-acres"
                  type="number"
                  min="0.1"
                  step="0.1"
                  label={t("dashboard.acresLabel")}
                  value={fpAcres}
                  onChange={(e) => setFpAcres(e.target.value)}
                />

                <Button type="submit" variant="forest" size="pill" disabled={isSavingProfile}>
                  {isSavingProfile && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  <span>{t("profile.saveProfileBtn")}</span>
                </Button>
              </form>
            </Card>

            {/* Target Price Alerts */}
            <Card variant="elevated" className="lg:col-span-6 gap-gutter-md">
              <header className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-headline text-headline-md text-forest-green">
                    {t("profile.alertsTitle")}
                  </h2>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {t("profile.alertsSub")}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="creamOutline"
                  size="sm"
                  onClick={handleCheckAlertsNow}
                  disabled={isCheckingAlerts}
                >
                  {isCheckingAlerts ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{t("profile.checkAlertsBtn")}</span>
                </Button>
              </header>

              <form
                onSubmit={handleCreateAlert}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end"
              >
                <div className="sm:col-span-4">
                  <SelectField
                    id="alert-crop"
                    label={t("dashboard.cropLabel")}
                    value={alertCrop}
                    onChange={(e) => setAlertCrop(e.target.value)}
                    options={CROP_OPTIONS.map((c) => ({
                      value: c.value,
                      label: `${c.emoji} ${tCrop(c.value)}`,
                    }))}
                  />
                </div>
                <div className="sm:col-span-3">
                  <SelectField
                    id="alert-cond"
                    label={t("profile.alertCondLabel")}
                    value={alertCondition}
                    onChange={(e) => setAlertCondition(e.target.value)}
                    options={[
                      { value: "above", label: t("profile.alertAbove") },
                      { value: "below", label: t("profile.alertBelow") },
                    ]}
                  />
                </div>
                <div className="sm:col-span-3">
                  <InputField
                    id="alert-target"
                    type="number"
                    min="50"
                    label={t("profile.alertTargetLabel")}
                    value={alertTarget}
                    onChange={(e) => setAlertTarget(e.target.value)}
                    required
                  />
                </div>
                <div className="sm:col-span-2">
                  <Button type="submit" variant="harvest" className="w-full" disabled={isCreatingAlert}>
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>{t("profile.addAlertBtn")}</span>
                  </Button>
                </div>
              </form>

              {alerts.length === 0 ? (
                <p className="font-body text-body-md text-light-on-surface-variant bg-light-surface-container-low rounded-xl p-gutter-md">
                  {t("profile.noAlerts")}
                </p>
              ) : (
                <div className="flex flex-col gap-2 max-h-60 overflow-y-auto">
                  {alerts.map((al) => (
                    <div
                      key={al.id}
                      className="rounded-xl bg-light-surface-container-low p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-title text-title-md text-forest-green">
                          {getCropEmoji(al.crop)} {tCrop(al.crop)} • {al.district}
                        </p>
                        <p className="font-mono text-label-sm text-light-on-surface-variant">
                          {al.condition === "below" ? "≤" : "≥"} ₹
                          {Number(al.targetPrice).toLocaleString("en-IN")}/qtl •{" "}
                          {al.isActive
                            ? t("profile.alertActive")
                            : t("profile.alertTriggered", {
                                price: Number(al.lastTriggeredPrice || 0).toLocaleString("en-IN"),
                              })}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="destructive"
                        size="xs"
                        onClick={() => handleDeleteAlert(al.id)}
                        aria-label={t("admin.actionDelete")}
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            {/* Watchlist & Password Security */}
            <Card variant="elevated" className="lg:col-span-6 gap-gutter-md">
              <header className="flex items-center justify-between">
                <div>
                  <h2 className="font-headline text-headline-md text-forest-green">
                    {t("profile.watchlistTitle")}
                  </h2>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {t("profile.watchlistSub")}
                  </p>
                </div>
                <Bookmark className="w-5 h-5 text-forest-green" aria-hidden="true" />
              </header>

              {watchlist.length === 0 ? (
                <p className="font-body text-body-md text-light-on-surface-variant bg-light-surface-container-low rounded-xl p-gutter-md">
                  {t("profile.noWatchlist")}
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {watchlist.map((w) => (
                    <div
                      key={`${w.crop}-${w.state}-${w.district}`}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-light-surface-container-low border border-light-outline-variant/50"
                    >
                      <Link
                        href="/dashboard"
                        onClick={() => {
                          setFarm((prev) => ({
                            ...prev,
                            crop: w.crop,
                            state: w.state,
                            district: w.district,
                          }));
                          setHasSavedFarm(true);
                        }}
                        className="font-label text-label-sm text-forest-green hover:underline"
                      >
                        {getCropEmoji(w.crop)} {tCrop(w.crop)} • {w.district}
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleRemoveWatchlist(w)}
                        className="text-light-error hover:opacity-75"
                        aria-label={t("admin.actionDelete")}
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="border-t border-light-outline-variant/40 pt-gutter-md flex flex-col gap-gutter-sm">
                <div className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-forest-green" aria-hidden="true" />
                  <h3 className="font-title text-title-md text-forest-green">
                    {t("profile.passwordTitle")}
                  </h3>
                </div>
                <form onSubmit={handleChangePassword} className="flex flex-col gap-2">
                  {user?.hasPassword && (
                    <InputField
                      id="current-password"
                      type="password"
                      label={t("profile.currentPasswordLabel")}
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      required
                    />
                  )}
                  <InputField
                    id="new-password"
                    type="password"
                    minLength={6}
                    label={t("profile.newPasswordLabel")}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                  />
                  <Button type="submit" variant="forest" size="sm" disabled={isSavingPassword}>
                    {isSavingPassword && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                    <span>{t("profile.updatePasswordBtn")}</span>
                  </Button>
                </form>
              </div>
            </Card>

            {/* Saved Profit Plans & Support Tickets */}
            <Card variant="elevated" className="lg:col-span-6 gap-gutter-md">
              <header className="flex items-center justify-between">
                <h2 className="font-headline text-headline-md text-forest-green">
                  {t("profile.savedPlansTitle")}
                </h2>
                <Bell className="w-5 h-5 text-forest-green" aria-hidden="true" />
              </header>

              {plans.length === 0 ? (
                <p className="font-body text-body-md text-light-on-surface-variant bg-light-surface-container-low rounded-xl p-gutter-md">
                  {t("profile.noPlans")}
                </p>
              ) : (
                <div className="flex flex-col gap-2 max-h-48 overflow-y-auto">
                  {plans.map((p) => (
                    <div
                      key={p.id}
                      className="rounded-xl bg-light-surface-container-low p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-title text-title-md text-forest-green">
                          {getCropEmoji(p.inputs?.crop)} {tCrop(p.inputs?.crop)} •{" "}
                          {p.inputs?.district}
                        </p>
                        <p className="font-mono text-label-sm text-light-secondary">
                          {tRecommendation(p.results?.canonicalVerdict)} • ₹
                          {Math.abs(Number(p.results?.bestNetProfit || 0)).toLocaleString("en-IN")} •{" "}
                          {formatDate(p.createdAt)}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="destructive"
                        size="xs"
                        onClick={() => handleDeletePlan(p.id)}
                        aria-label={t("admin.actionDelete")}
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              <div className="border-t border-light-outline-variant/40 pt-gutter-md flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-forest-green" aria-hidden="true" />
                  <h3 className="font-title text-title-md text-forest-green">
                    {t("profile.ticketsTitle")}
                  </h3>
                </div>
                {tickets.length === 0 ? (
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {t("profile.noTickets")}
                  </p>
                ) : (
                  <div className="flex flex-col gap-2 max-h-44 overflow-y-auto">
                    {tickets.map((tk) => (
                      <div
                        key={tk.id}
                        className="rounded-xl bg-light-surface-container-low p-3 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="font-title text-title-md text-forest-green truncate">
                            {tk.ticketId} • {tk.subject}
                          </p>
                          <p className="font-label text-label-sm text-light-on-surface-variant">
                            {tk.status} • {formatDate(tk.createdAt)}
                          </p>
                        </div>
                        <Badge variant="outline">{tk.type}</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          </div>
        )}
      </section>
    </div>
  );
}
