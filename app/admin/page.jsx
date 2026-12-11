"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Activity,
  AlertCircle,
  Ban,
  CheckCircle2,
  Download,
  Eye,
  Inbox,
  Loader2,
  Megaphone,
  RefreshCw,
  Search as SearchIcon,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { InputField } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select";
import { SurfaceReveal } from "@/components/ui/motion-primitives";
import { NumberTicker } from "@/components/ui/number-ticker";
import { UserAvatar } from "@/components/ui/navbar";
import {
  AdminLoginsBarChart,
  AdminProviderDonutChart,
  AdminSignupsLineChart,
} from "@/components/admin/AdminCharts";
import { AdminMessagesTab } from "@/components/admin/AdminMessagesTab";
import { AdminAdvisoriesTab } from "@/components/admin/AdminAdvisoriesTab";
import { useTranslation } from "@/components/LanguageProvider";

function methodBadgeVariant(method) {
  if (method === "google") return "harvest";
  if (method === "otp") return "clay";
  return "primaryContainer";
}

function getMethodLabel(method, t) {
  if (method === "google") return t("admin.methodGoogle");
  if (method === "otp") return t("admin.methodOtp");
  return t("admin.methodCredentials");
}

export default function AdminPage() {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();
  const { t, tCrop, tState, tRecommendation, formatDate } = useTranslation();

  // Active tab: "overview" | "farmers" | "logins" | "messages"
  const [activeTab, setActiveTab] = useState("overview");
  const [currentAdminId, setCurrentAdminId] = useState("");
  const [newMessagesCount, setNewMessagesCount] = useState(0);
  const [messagesRefreshSignal, setMessagesRefreshSignal] = useState(0);

  // Overview states
  const [statsData, setStatsData] = useState(null);
  const [recent5Logins, setRecent5Logins] = useState([]);
  const [isLoadingOverview, setIsLoadingOverview] = useState(true);
  const [overviewError, setOverviewError] = useState(false);

  // Farmers table states
  const [users, setUsers] = useState([]);
  const [usersPagination, setUsersPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [providerFilter, setProviderFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [sortBy, setSortBy] = useState("newest");
  const [usersPage, setUsersPage] = useState(1);
  const [isLoadingUsers, setIsLoadingUsers] = useState(true);
  const [usersError, setUsersError] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  // Login activity feed states
  const [loginsFeed, setLoginsFeed] = useState([]);
  const [loginsPagination, setLoginsPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loginMethodFilter, setLoginMethodFilter] = useState("all");
  const [loginsPage, setLoginsPage] = useState(1);
  const [isLoadingLogins, setIsLoadingLogins] = useState(true);
  const [loginsError, setLoginsError] = useState(false);

  // View Details drawer states
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [drawerData, setDrawerData] = useState(null);

  // In-page confirmation modal state: `{ type: "block"|"unblock"|"delete", user }`
  const [confirmModal, setConfirmModal] = useState(null);
  const [isProcessingAction, setIsProcessingAction] = useState(false);

  // Toast feedback
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((message, tone = "success") => {
    setToast({ message, tone });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 4000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Load current admin identity defensively on mount
  useEffect(() => {
    let active = true;
    async function loadMe() {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        if (!active) return;
        if (!res.ok) {
          router.replace("/dashboard");
          return;
        }
        const json = await res.json();
        if (json?.user?.role !== "admin") {
          router.replace("/dashboard");
          return;
        }
        setCurrentAdminId(json.user.id || "");
        const tabParam = new URLSearchParams(window.location.search).get("tab");
        if (tabParam && ["overview", "farmers", "logins", "messages"].includes(tabParam)) {
          setActiveTab(tabParam);
        }
      } catch {
        if (active) router.replace("/dashboard");
      }
    }
    loadMe();
    return () => {
      active = false;
    };
  }, [router]);

  // Fetch Overview stats + 5 most recent logins
  const fetchOverview = useCallback(async () => {
    try {
      const [statsRes, loginsRes] = await Promise.all([
        fetch("/api/admin/stats", { cache: "no-store" }),
        fetch("/api/admin/logins?page=1&limit=5", { cache: "no-store" }),
      ]);

      if (statsRes.status === 401 || statsRes.status === 403) {
        router.replace("/dashboard");
        return;
      }

      if (!statsRes.ok || !loginsRes.ok) {
        setOverviewError(true);
        return;
      }

      const statsJson = await statsRes.json();
      const loginsJson = await loginsRes.json();
      setOverviewError(false);
      setStatsData(statsJson);
      setNewMessagesCount(Number(statsJson?.stats?.newMessagesCount || 0));
      setRecent5Logins(Array.isArray(loginsJson?.logs) ? loginsJson.logs : []);
    } catch {
      setOverviewError(true);
    } finally {
      setIsLoadingOverview(false);
    }
  }, [router]);

  // Fetch paginated Farmers list
  const fetchUsers = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        page: String(usersPage),
        limit: "10",
        search: appliedSearch,
        status: statusFilter,
        provider: providerFilter,
        role: roleFilter,
        sort: sortBy,
      }).toString();

      const res = await fetch(`/api/admin/users?${qs}`, { cache: "no-store" });
      if (res.status === 401 || res.status === 403) {
        router.replace("/dashboard");
        return;
      }
      if (!res.ok) {
        setUsersError(true);
        return;
      }
      const json = await res.json();
      setUsersError(false);
      setUsers(Array.isArray(json?.users) ? json.users : []);
      setUsersPagination(json?.pagination || { page: 1, totalPages: 1, total: 0 });
    } catch {
      setUsersError(true);
    } finally {
      setIsLoadingUsers(false);
    }
  }, [usersPage, appliedSearch, statusFilter, providerFilter, roleFilter, sortBy, router]);

  // Fetch paginated Login Activity list
  const fetchLogins = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        page: String(loginsPage),
        limit: "15",
        method: loginMethodFilter,
      }).toString();

      const res = await fetch(`/api/admin/logins?${qs}`, { cache: "no-store" });
      if (res.status === 401 || res.status === 403) {
        router.replace("/dashboard");
        return;
      }
      if (!res.ok) {
        setLoginsError(true);
        return;
      }
      const json = await res.json();
      setLoginsError(false);
      setLoginsFeed(Array.isArray(json?.logs) ? json.logs : []);
      setLoginsPagination(json?.pagination || { page: 1, totalPages: 1, total: 0 });
    } catch {
      setLoginsError(true);
    } finally {
      setIsLoadingLogins(false);
    }
  }, [loginsPage, loginMethodFilter, router]);

  useEffect(() => {
    let active = true;
    async function run() {
      if (!active) return;
      await fetchOverview();
    }
    run();
    return () => {
      active = false;
    };
  }, [fetchOverview]);

  useEffect(() => {
    let active = true;
    async function run() {
      if (!active) return;
      await fetchUsers();
    }
    run();
    return () => {
      active = false;
    };
  }, [fetchUsers]);

  useEffect(() => {
    let active = true;
    async function run() {
      if (!active) return;
      await fetchLogins();
    }
    run();
    return () => {
      active = false;
    };
  }, [fetchLogins]);

  // Debounce farmer search cleanly
  useEffect(() => {
    const timer = setTimeout(() => {
      const clean = searchInput.trim();
      if (clean !== appliedSearch) {
        setIsLoadingUsers(true);
        setUsersPage(1);
        setAppliedSearch(clean);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, appliedSearch]);

  // Close Drawer & Modal with Escape key
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        if (confirmModal && !isProcessingAction) {
          setConfirmModal(null);
        } else if (drawerOpen) {
          setDrawerOpen(false);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen, confirmModal, isProcessingAction]);

  const handleOpenUserDetails = async (userId) => {
    setDrawerOpen(true);
    setDrawerLoading(true);
    setDrawerData(null);

    try {
      const res = await fetch(`/api/admin/users/${userId}`, { cache: "no-store" });
      if (!res.ok) {
        showToast(t("admin.toastActionFailed"), "error");
        setDrawerOpen(false);
        return;
      }
      const json = await res.json();
      setDrawerData(json);
    } catch {
      showToast(t("admin.toastActionFailed"), "error");
      setDrawerOpen(false);
    } finally {
      setDrawerLoading(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmModal || isProcessingAction) return;
    const { type, user: target } = confirmModal;
    setIsProcessingAction(true);

    try {
      if (type === "block" || type === "unblock") {
        const nextBlocked = type === "block";
        const res = await fetch(`/api/admin/users/${target.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isBlocked: nextBlocked }),
        });

        if (!res.ok) {
          showToast(t("admin.toastActionFailed"), "error");
          return;
        }

        const json = await res.json();
        setUsers((prev) =>
          prev.map((item) => (item.id === target.id ? json.user : item))
        );
        if (drawerData?.user?.id === target.id) {
          setDrawerData((prev) => (prev ? { ...prev, user: json.user } : prev));
        }
        showToast(
          nextBlocked
            ? t("admin.toastBlocked", { name: target.name })
            : t("admin.toastUnblocked", { name: target.name })
        );
        setConfirmModal(null);
      } else if (type === "delete") {
        const res = await fetch(`/api/admin/users/${target.id}`, {
          method: "DELETE",
        });

        if (!res.ok) {
          showToast(t("admin.toastActionFailed"), "error");
          return;
        }

        if (drawerData?.user?.id === target.id) {
          setDrawerOpen(false);
          setDrawerData(null);
        }
        showToast(t("admin.toastDeleted", { name: target.name }));
        setConfirmModal(null);
        setIsLoadingUsers(true);
        await Promise.all([fetchUsers(), fetchOverview(), fetchLogins()]);
      }
    } catch {
      showToast(t("admin.toastActionFailed"), "error");
    } finally {
      setIsProcessingAction(false);
    }
  };

  const handleExportCsv = async () => {
    if (isExporting) return;
    setIsExporting(true);

    try {
      const res = await fetch("/api/admin/users/export", { cache: "no-store" });
      if (!res.ok) {
        showToast(t("admin.toastActionFailed"), "error");
        return;
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "krishi-mandi-users.csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      showToast(t("admin.toastExported"));
    } catch {
      showToast(t("admin.toastActionFailed"), "error");
    } finally {
      setIsExporting(false);
    }
  };

  const handleRefreshAll = () => {
    setIsLoadingOverview(true);
    setOverviewError(false);
    setIsLoadingUsers(true);
    setUsersError(false);
    setIsLoadingLogins(true);
    setLoginsError(false);
    setMessagesRefreshSignal((n) => n + 1);
    fetchOverview();
    fetchUsers();
    fetchLogins();
  };

  const handleTabSelect = (tabId) => {
    setActiveTab(tabId);
    if (tabId === "messages") {
      setMessagesRefreshSignal((n) => n + 1);
    } else if (tabId === "overview") {
      fetchOverview();
    }
  };

  const handleSessionExpired = useCallback(() => {
    router.replace("/dashboard");
  }, [router]);

  const handleNewMessagesCountChange = useCallback((count) => {
    const safeCount = Math.max(0, Number(count || 0));
    setNewMessagesCount(safeCount);
    setStatsData((prev) =>
      prev?.stats
        ? {
            ...prev,
            stats: {
              ...prev.stats,
              newMessagesCount: safeCount,
            },
          }
        : prev
    );
  }, []);

  const stats = statsData?.stats || {
    totalUsers: 0,
    verifiedUsers: 0,
    unverifiedUsers: 0,
    googleUsers: 0,
    emailUsers: 0,
    newUsersToday: 0,
    newUsers7d: 0,
    loginsToday: 0,
    totalSearches: 0,
    totalPlans: 0,
    newMessagesCount: 0,
    totalMessagesCount: 0,
  };

  return (
    <div className="flex flex-col">
      {/* Deep Forest Green Header Banner */}
      <section className="bg-forest-green text-on-forest-green border-b border-dark-outline-variant/60 grain-overlay relative overflow-hidden">
        <div className="gold-glow absolute -top-24 right-0 w-96 h-96 pointer-events-none" />

        <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin py-gutter-xl flex flex-col gap-gutter-lg relative z-10">
          <SurfaceReveal className="flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-sm min-w-0">
              <div className="inline-flex items-center gap-1.5 self-start px-3 py-1 rounded-full glass-panel">
                <ShieldCheck className="w-4 h-4 text-harvest-gold shrink-0" aria-hidden="true" />
                <span className="font-label text-label-sm text-harvest-gold">
                  {t("admin.eyebrow")}
                </span>
              </div>

              <h1 className="font-headline text-display-md-mobile md:text-display-md text-on-forest-green text-balance">
                {t("admin.title")}
              </h1>

              <p className="font-body text-body-lg text-dark-on-surface-variant max-w-2xl text-pretty">
                {t("admin.subtitle")}
              </p>
            </div>

            <Button
              type="button"
              variant="glass"
              size="pill"
              onClick={handleRefreshAll}
              className="self-start lg:self-auto shrink-0"
            >
              <RefreshCw className="w-4 h-4 text-harvest-gold" aria-hidden="true" />
              <span>{t("admin.refreshBtn")}</span>
            </Button>
          </SurfaceReveal>

          {/* Navigation Tabs */}
          <div
            role="tablist"
            aria-label={t("admin.title")}
            className="flex flex-wrap items-center gap-gutter-xs p-1.5 rounded-2xl bg-forest-surface-glass/90 border border-dark-outline-variant w-fit max-w-full"
          >
            {[
              { id: "overview", labelKey: "admin.tabOverview", icon: Activity },
              { id: "farmers", labelKey: "admin.tabFarmers", icon: Users },
              { id: "logins", labelKey: "admin.tabLogins", icon: ShieldCheck },
              { id: "messages", labelKey: "admin.tabMessages", icon: Inbox, badgeCount: newMessagesCount },
              { id: "advisories", labelKey: "admin.tabAdvisories", icon: Megaphone },
            ].map((tab) => {
              const Icon = tab.icon;
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => handleTabSelect(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-gutter-md py-2 rounded-xl font-label text-label-sm sm:text-label-lg transition-colors duration-state-change ${
                    isSelected
                      ? "bg-harvest-gold text-on-harvest-gold shadow-sm"
                      : "text-on-forest-green/85 hover:text-harvest-gold"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{t(tab.labelKey)}</span>
                  {typeof tab.badgeCount === "number" && tab.badgeCount > 0 && (
                    <span
                      className={`inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full font-mono text-[11px] font-bold tabular-nums ${
                        isSelected
                          ? "bg-forest-green text-harvest-gold"
                          : "bg-harvest-gold text-on-harvest-gold"
                      }`}
                    >
                      {tab.badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Main Bento Workspace */}
      <section className="max-w-7xl mx-auto w-full px-gutter-md md:px-page-margin py-gutter-xl flex flex-col gap-gutter-xl">
        {/* TAB 1: OVERVIEW */}
        {activeTab === "overview" && (
          <div className="flex flex-col gap-gutter-xl">
            {overviewError ? (
              <Card variant="elevated" className="flex-row flex-wrap items-center justify-between gap-gutter-md">
                <div className="flex items-center gap-gutter-sm text-light-error">
                  <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <p className="font-body text-body-md">{t("admin.loadError")}</p>
                </div>
                <Button type="button" variant="harvest" size="sm" onClick={handleRefreshAll}>
                  {t("admin.retryBtn")}
                </Button>
              </Card>
            ) : isLoadingOverview ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-gutter-md">
                {[0, 1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-32 rounded-2xl bg-light-surface-container animate-pulse border border-light-outline-variant/40"
                  />
                ))}
              </div>
            ) : (
              <>
                {/* 5 Animated KPI Stat Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-gutter-md">
                  <Card variant="featured" className="justify-between gap-gutter-sm">
                    <span className="font-label text-label-sm text-harvest-gold">
                      {t("admin.kpiTotalUsers")}
                    </span>
                    <p className="font-mono text-display-md-mobile md:text-display-md text-on-forest-green tabular-nums">
                      <NumberTicker value={stats.totalUsers} durationMs={600} />
                    </p>
                    <p className="font-label text-label-sm text-dark-secondary">
                      {t("admin.kpiVerifiedSub", {
                        verified: stats.verifiedUsers,
                        unverified: stats.unverifiedUsers,
                      })}
                    </p>
                  </Card>

                  <Card variant="elevated" className="justify-between gap-gutter-sm">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t("admin.kpiNewUsers")}
                    </span>
                    <p className="font-mono text-display-md-mobile md:text-display-md text-forest-green tabular-nums">
                      <NumberTicker value={stats.newUsers7d} durationMs={600} />
                    </p>
                    <p className="font-label text-label-sm text-light-secondary">
                      {t("admin.kpiNewSub", {
                        today: stats.newUsersToday,
                        week: stats.newUsers7d,
                      })}
                    </p>
                  </Card>

                  <Card variant="elevated" className="justify-between gap-gutter-sm">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t("admin.kpiLoginsToday")}
                    </span>
                    <p className="font-mono text-display-md-mobile md:text-display-md text-forest-green tabular-nums">
                      <NumberTicker value={stats.loginsToday} durationMs={600} />
                    </p>
                    <p className="font-label text-label-sm text-light-on-surface-variant">
                      {t("admin.kpiLoginsTodaySub")}
                    </p>
                  </Card>

                  <Card variant="elevated" className="justify-between gap-gutter-sm">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {t("admin.kpiEngagement")}
                    </span>
                    <p className="font-mono text-display-md-mobile md:text-display-md text-forest-green tabular-nums">
                      <NumberTicker
                        value={stats.totalSearches + stats.totalPlans}
                        durationMs={600}
                      />
                    </p>
                    <p className="font-label text-label-sm text-light-secondary">
                      {t("admin.kpiEngagementSub", {
                        searches: stats.totalSearches,
                        plans: stats.totalPlans,
                      })}
                    </p>
                  </Card>

                  <Card
                    variant="elevated"
                    className={`justify-between gap-gutter-sm ${
                      newMessagesCount > 0
                        ? "border-harvest-gold/70 bg-light-tertiary-container/35"
                        : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        {t("admin.kpiNewMessages")}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleTabSelect("messages")}
                        className="font-label text-label-sm text-light-secondary hover:underline shrink-0"
                      >
                        {t("admin.kpiOpenInbox")}
                      </button>
                    </div>
                    <p className="font-mono text-display-md-mobile md:text-display-md text-forest-green tabular-nums">
                      <NumberTicker value={newMessagesCount} durationMs={600} />
                    </p>
                    <p className="font-label text-label-sm text-light-on-surface-variant">
                      {t("admin.kpiNewMessagesSub", {
                        total: stats.totalMessagesCount || 0,
                      })}
                    </p>
                  </Card>
                </div>

                {/* Charts Bento Row */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
                  <Card variant="elevated" className="lg:col-span-5 gap-gutter-md min-w-0">
                    <div>
                      <h2 className="font-headline text-headline-md text-forest-green">
                        {t("admin.signupsChartTitle")}
                      </h2>
                      <p className="font-body text-body-md text-light-on-surface-variant">
                        {t("admin.signupsChartSub")}
                      </p>
                    </div>
                    <AdminSignupsLineChart data={statsData?.signupsPerDay || []} />
                  </Card>

                  <Card variant="elevated" className="lg:col-span-4 gap-gutter-md min-w-0">
                    <div>
                      <h2 className="font-headline text-headline-md text-forest-green">
                        {t("admin.loginsChartTitle")}
                      </h2>
                      <p className="font-body text-body-md text-light-on-surface-variant">
                        {t("admin.loginsChartSub")}
                      </p>
                    </div>
                    <AdminLoginsBarChart data={statsData?.loginsPerDay || []} />
                  </Card>

                  <Card variant="elevated" className="lg:col-span-3 gap-gutter-md min-w-0">
                    <div>
                      <h2 className="font-headline text-headline-md text-forest-green">
                        {t("admin.providerChartTitle")}
                      </h2>
                      <p className="font-body text-body-md text-light-on-surface-variant">
                        {t("admin.providerChartSub")}
                      </p>
                    </div>
                    <AdminProviderDonutChart
                      googleUsers={stats.googleUsers}
                      emailUsers={stats.emailUsers}
                    />
                  </Card>
                </div>

                {/* 5 Most Recent Logins */}
                <Card variant="elevated" className="gap-gutter-md">
                  <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
                    <div>
                      <h2 className="font-headline text-headline-md text-forest-green">
                        {t("admin.recentLoginsTitle")}
                      </h2>
                      <p className="font-body text-body-md text-light-on-surface-variant">
                        {t("admin.recentLoginsSub")}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="creamOutline"
                      size="sm"
                      onClick={() => setActiveTab("logins")}
                    >
                      {t("admin.viewAllLogins")}
                    </Button>
                  </header>

                  {recent5Logins.length === 0 ? (
                    <p className="font-body text-body-md text-light-on-surface-variant bg-light-surface-container-low rounded-xl p-gutter-md">
                      {t("admin.noLoginsFound")}
                    </p>
                  ) : (
                    <div className="flex flex-col gap-gutter-sm">
                      {recent5Logins.map((log) => (
                        <div
                          key={log.id}
                          className="rounded-xl bg-light-surface-container-low border border-light-outline-variant/40 px-gutter-md py-gutter-sm flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm"
                        >
                          <div className="flex items-center gap-gutter-sm min-w-0">
                            <UserAvatar name={log.userName} avatar={log.userAvatar} sizeClass="w-8 h-8 text-xs" />
                            <div className="min-w-0">
                              <p className="font-title text-title-md text-forest-green truncate">
                                {log.userName}
                              </p>
                              <p className="font-label text-label-sm text-light-on-surface-variant truncate">
                                {log.userEmail}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-gutter-sm shrink-0">
                            <Badge variant={methodBadgeVariant(log.method)}>
                              {getMethodLabel(log.method, t)}
                            </Badge>
                            <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                              {log.ip}
                            </span>
                            <span className="font-label text-label-sm text-light-on-surface-variant">
                              {formatDate(log.createdAt, {
                                day: "numeric",
                                month: "short",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                {/* Top Searched Crops & States Analytics */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
                  <Card variant="elevated" className="gap-gutter-sm">
                    <h2 className="font-headline text-headline-md text-forest-green">
                      {t("admin.topCropsTitle")}
                    </h2>
                    {Array.isArray(statsData?.topCrops) && statsData.topCrops.length > 0 ? (
                      <div className="flex flex-col gap-2">
                        {statsData.topCrops.map((item) => (
                          <div
                            key={item.name}
                            className="flex items-center justify-between rounded-xl bg-light-surface-container-low px-3 py-2"
                          >
                            <span className="font-title text-title-md text-forest-green">
                              {tCrop(item.name)}
                            </span>
                            <Badge variant="primaryContainer">{item.count}</Badge>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="font-body text-body-md text-light-on-surface-variant">
                        {t("admin.noSearchAnalytics")}
                      </p>
                    )}
                  </Card>

                  <Card variant="elevated" className="gap-gutter-sm">
                    <h2 className="font-headline text-headline-md text-forest-green">
                      {t("admin.topStatesTitle")}
                    </h2>
                    {Array.isArray(statsData?.topStates) && statsData.topStates.length > 0 ? (
                      <div className="flex flex-col gap-2">
                        {statsData.topStates.map((item) => (
                          <div
                            key={item.name}
                            className="flex items-center justify-between rounded-xl bg-light-surface-container-low px-3 py-2"
                          >
                            <span className="font-title text-title-md text-forest-green">
                              {tState(item.name)}
                            </span>
                            <Badge variant="harvest">{item.count}</Badge>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="font-body text-body-md text-light-on-surface-variant">
                        {t("admin.noSearchAnalytics")}
                      </p>
                    )}
                  </Card>
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 2: FARMERS MANAGEMENT */}
        {activeTab === "farmers" && (
          <div className="flex flex-col gap-gutter-lg">
            {/* Search, Filter, Sort & CSV Export Card */}
            <Card variant="elevated" className="gap-gutter-md">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-md">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-gutter-sm flex-1 min-w-0">
                  <InputField
                    id="admin-user-search"
                    type="text"
                    icon={SearchIcon}
                    placeholder={t("admin.searchPlaceholder")}
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    className="sm:col-span-2 lg:col-span-2 self-end"
                  />

                  <SelectField
                    id="admin-filter-status"
                    label={t("admin.filterStatusLabel")}
                    value={statusFilter}
                    onChange={(e) => {
                      setIsLoadingUsers(true);
                      setUsersPage(1);
                      setStatusFilter(e.target.value);
                    }}
                    options={[
                      { value: "all", label: t("admin.statusAll") },
                      { value: "verified", label: t("admin.statusVerified") },
                      { value: "unverified", label: t("admin.statusUnverified") },
                      { value: "active", label: t("admin.statusActive") },
                      { value: "blocked", label: t("admin.statusBlocked") },
                    ]}
                  />

                  <SelectField
                    id="admin-filter-provider"
                    label={t("admin.filterProviderLabel")}
                    value={providerFilter}
                    onChange={(e) => {
                      setIsLoadingUsers(true);
                      setUsersPage(1);
                      setProviderFilter(e.target.value);
                    }}
                    options={[
                      { value: "all", label: t("admin.providerAll") },
                      { value: "credentials", label: t("admin.providerEmail") },
                      { value: "google", label: t("admin.providerGoogle") },
                    ]}
                  />

                  <div className="grid grid-cols-2 gap-gutter-xs sm:col-span-2 lg:col-span-1">
                    <SelectField
                      id="admin-filter-role"
                      label={t("admin.filterRoleLabel")}
                      value={roleFilter}
                      onChange={(e) => {
                        setIsLoadingUsers(true);
                        setUsersPage(1);
                        setRoleFilter(e.target.value);
                      }}
                      options={[
                        { value: "all", label: t("admin.roleAll") },
                        { value: "farmer", label: t("admin.roleFarmer") },
                        { value: "admin", label: t("admin.roleAdmin") },
                      ]}
                    />

                    <SelectField
                      id="admin-sort-select"
                      label={t("admin.sortLabel")}
                      value={sortBy}
                      onChange={(e) => {
                        setIsLoadingUsers(true);
                        setUsersPage(1);
                        setSortBy(e.target.value);
                      }}
                      options={[
                        { value: "newest", label: t("admin.sortNewest") },
                        { value: "oldest", label: t("admin.sortOldest") },
                        { value: "lastLogin", label: t("admin.sortLastLogin") },
                        { value: "logins", label: t("admin.sortLogins") },
                        { value: "name", label: t("admin.sortName") },
                      ]}
                    />
                  </div>
                </div>

                <Button
                  type="button"
                  variant="forest"
                  size="pill"
                  onClick={handleExportCsv}
                  disabled={isExporting}
                  className="shrink-0 self-start lg:self-end"
                >
                  {isExporting ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Download className="w-4 h-4 text-harvest-gold" aria-hidden="true" />
                  )}
                  <span>{isExporting ? t("admin.exportingCsv") : t("admin.exportCsv")}</span>
                </Button>
              </div>
            </Card>

            {/* Farmers Table (Desktop) & Cards (Mobile 360px) */}
            {usersError ? (
              <Card variant="elevated" className="flex-row flex-wrap items-center justify-between gap-gutter-md">
                <div className="flex items-center gap-gutter-sm text-light-error">
                  <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <p className="font-body text-body-md">{t("admin.loadError")}</p>
                </div>
                <Button
                  type="button"
                  variant="harvest"
                  size="sm"
                  onClick={() => {
                    setIsLoadingUsers(true);
                    fetchUsers();
                  }}
                >
                  {t("admin.retryBtn")}
                </Button>
              </Card>
            ) : isLoadingUsers ? (
              <div className="flex flex-col gap-gutter-sm">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-20 rounded-2xl bg-light-surface-container animate-pulse border border-light-outline-variant/40"
                  />
                ))}
              </div>
            ) : users.length === 0 ? (
              <Card variant="elevated" className="text-center py-gutter-xl">
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {t("admin.noUsersFound")}
                </p>
              </Card>
            ) : (
              <>
                {/* Desktop Table */}
                <Card variant="elevated" className="hidden md:block overflow-hidden p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-light-outline-variant/50 bg-light-surface-container-low">
                          <th className="px-gutter-md py-3 font-label text-label-sm text-forest-green">
                            {t("admin.colUser")}
                          </th>
                          <th className="px-gutter-sm py-3 font-label text-label-sm text-forest-green">
                            {t("admin.colStatus")}
                          </th>
                          <th className="px-gutter-sm py-3 font-label text-label-sm text-forest-green">
                            {t("admin.colProvider")}
                          </th>
                          <th className="px-gutter-sm py-3 font-label text-label-sm text-forest-green">
                            {t("admin.colRole")}
                          </th>
                          <th className="px-gutter-sm py-3 font-label text-label-sm text-forest-green">
                            {t("admin.colJoined")}
                          </th>
                          <th className="px-gutter-sm py-3 font-label text-label-sm text-forest-green">
                            {t("admin.colLastLogin")}
                          </th>
                          <th className="px-gutter-md py-3 font-label text-label-sm text-forest-green text-right">
                            {t("admin.colActions")}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {users.map((u) => {
                          const isSelf = u.id === currentAdminId;
                          const isAdmin = u.role === "admin";
                          return (
                            <tr
                              key={u.id}
                              className="border-b border-light-outline-variant/30 last:border-b-0 hover:bg-light-surface-container-low/60 transition-colors"
                            >
                              <td className="px-gutter-md py-3">
                                <div className="flex items-center gap-gutter-sm min-w-0">
                                  <UserAvatar name={u.name} avatar={u.avatar} sizeClass="w-9 h-9 text-xs" />
                                  <div className="min-w-0">
                                    <p className="font-title text-title-md text-forest-green truncate max-w-44">
                                      {u.name}
                                    </p>
                                    <p className="font-label text-label-sm text-light-on-surface-variant truncate max-w-48">
                                      {u.email}
                                    </p>
                                  </div>
                                </div>
                              </td>
                              <td className="px-gutter-sm py-3">
                                <div className="flex flex-wrap gap-1">
                                  {u.isBlocked ? (
                                    <Badge variant="negative">{t("admin.badgeBlocked")}</Badge>
                                  ) : u.emailVerified ? (
                                    <Badge variant="positive">{t("admin.badgeVerified")}</Badge>
                                  ) : (
                                    <Badge variant="tertiary">{t("admin.badgeUnverified")}</Badge>
                                  )}
                                </div>
                              </td>
                              <td className="px-gutter-sm py-3">
                                <div className="flex flex-wrap gap-1">
                                  <Badge
                                    variant={u.authProvider === "google" ? "harvest" : "primaryContainer"}
                                  >
                                    {u.authProvider === "google"
                                      ? t("admin.providerGoogle")
                                      : t("admin.providerEmail")}
                                  </Badge>
                                </div>
                              </td>
                              <td className="px-gutter-sm py-3">
                                <Badge variant={isAdmin ? "clay" : "outline"}>
                                  {isAdmin ? t("admin.roleAdmin") : t("admin.roleFarmer")}
                                </Badge>
                              </td>
                              <td className="px-gutter-sm py-3 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                                {u.createdAt ? formatDate(u.createdAt) : "—"}
                              </td>
                              <td className="px-gutter-sm py-3">
                                <p className="font-label text-label-sm text-forest-green whitespace-nowrap">
                                  {u.lastLoginAt
                                    ? formatDate(u.lastLoginAt, {
                                        day: "numeric",
                                        month: "short",
                                        hour: "2-digit",
                                        minute: "2-digit",
                                      })
                                    : t("admin.neverLoggedIn")}
                                </p>
                                <p className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                                  {t("admin.statsInline", {
                                    logins: u.loginCount,
                                    searches: u.searchCount,
                                    plans: u.planCount,
                                  })}
                                </p>
                              </td>
                              <td className="px-gutter-md py-3 text-right">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <Button
                                    type="button"
                                    variant="creamOutline"
                                    size="xs"
                                    onClick={() => handleOpenUserDetails(u.id)}
                                  >
                                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>{t("admin.actionView")}</span>
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="xs"
                                    disabled={isSelf}
                                    onClick={() =>
                                      setConfirmModal({
                                        type: u.isBlocked ? "unblock" : "block",
                                        user: u,
                                      })
                                    }
                                  >
                                    <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>
                                      {u.isBlocked ? t("admin.actionUnblock") : t("admin.actionBlock")}
                                    </span>
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="destructive"
                                    size="xs"
                                    disabled={isSelf || isAdmin}
                                    onClick={() => setConfirmModal({ type: "delete", user: u })}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>{t("admin.actionDelete")}</span>
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </Card>

                {/* Mobile Cards (360px friendly) */}
                <div className="flex flex-col gap-gutter-md md:hidden">
                  {users.map((u) => {
                    const isSelf = u.id === currentAdminId;
                    const isAdmin = u.role === "admin";
                    return (
                      <Card key={u.id} variant="elevated" className="gap-gutter-sm">
                        <div className="flex items-start justify-between gap-gutter-sm">
                          <div className="flex items-center gap-gutter-sm min-w-0">
                            <UserAvatar name={u.name} avatar={u.avatar} sizeClass="w-9 h-9 text-xs" />
                            <div className="min-w-0">
                              <p className="font-title text-title-md text-forest-green truncate">
                                {u.name}
                              </p>
                              <p className="font-label text-label-sm text-light-on-surface-variant break-all">
                                {u.email}
                              </p>
                            </div>
                          </div>
                          <Badge variant={isAdmin ? "clay" : "outline"} className="shrink-0">
                            {isAdmin ? t("admin.roleAdmin") : t("admin.roleFarmer")}
                          </Badge>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {u.isBlocked ? (
                            <Badge variant="negative">{t("admin.badgeBlocked")}</Badge>
                          ) : u.emailVerified ? (
                            <Badge variant="positive">{t("admin.badgeVerified")}</Badge>
                          ) : (
                            <Badge variant="tertiary">{t("admin.badgeUnverified")}</Badge>
                          )}
                          <Badge
                            variant={u.authProvider === "google" ? "harvest" : "primaryContainer"}
                          >
                            {u.authProvider === "google"
                              ? t("admin.providerGoogle")
                              : t("admin.providerEmail")}
                          </Badge>
                        </div>

                        <p className="font-label text-label-sm text-light-on-surface-variant">
                          {t("admin.colJoined")}: {u.createdAt ? formatDate(u.createdAt) : "—"} •{" "}
                          {t("admin.colLastLogin")}:{" "}
                          {u.lastLoginAt ? formatDate(u.lastLoginAt) : t("admin.neverLoggedIn")}
                        </p>

                        <p className="font-mono text-label-sm text-forest-green tabular-nums">
                          {t("admin.statsInline", {
                            logins: u.loginCount,
                            searches: u.searchCount,
                            plans: u.planCount,
                          })}
                        </p>

                        <div className="flex flex-wrap gap-gutter-xs pt-1 border-t border-light-outline-variant/35">
                          <Button
                            type="button"
                            variant="creamOutline"
                            size="xs"
                            onClick={() => handleOpenUserDetails(u.id)}
                          >
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t("admin.actionView")}</span>
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            disabled={isSelf}
                            onClick={() =>
                              setConfirmModal({
                                type: u.isBlocked ? "unblock" : "block",
                                user: u,
                              })
                            }
                          >
                            <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>
                              {u.isBlocked ? t("admin.actionUnblock") : t("admin.actionBlock")}
                            </span>
                          </Button>
                          <Button
                            type="button"
                            variant="destructive"
                            size="xs"
                            disabled={isSelf || isAdmin}
                            onClick={() => setConfirmModal({ type: "delete", user: u })}
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t("admin.actionDelete")}</span>
                          </Button>
                        </div>
                      </Card>
                    );
                  })}
                </div>

                {/* Pagination Bar */}
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                  <p className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                    {t("admin.pageInfo", {
                      page: usersPagination.page,
                      totalPages: usersPagination.totalPages,
                      total: usersPagination.total,
                    })}
                  </p>
                  <div className="flex items-center gap-gutter-sm">
                    <Button
                      type="button"
                      variant="creamOutline"
                      size="sm"
                      disabled={usersPage <= 1}
                      onClick={() => {
                        setIsLoadingUsers(true);
                        setUsersPage((p) => Math.max(1, p - 1));
                      }}
                    >
                      {t("admin.prevPage")}
                    </Button>
                    <Button
                      type="button"
                      variant="creamOutline"
                      size="sm"
                      disabled={usersPage >= usersPagination.totalPages}
                      onClick={() => {
                        setIsLoadingUsers(true);
                        setUsersPage((p) => p + 1);
                      }}
                    >
                      {t("admin.nextPage")}
                    </Button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 3: LOGIN ACTIVITY FEED */}
        {activeTab === "logins" && (
          <div className="flex flex-col gap-gutter-lg">
            <Card variant="elevated" className="gap-gutter-md">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-gutter-md">
                <div>
                  <h2 className="font-headline text-headline-md text-forest-green">
                    {t("admin.loginsTitle")}
                  </h2>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {t("admin.loginsSubtitle")}
                  </p>
                </div>

                <div className="w-full sm:w-52 shrink-0">
                  <SelectField
                    id="admin-login-method-filter"
                    label={t("admin.methodFilterLabel")}
                    value={loginMethodFilter}
                    onChange={(e) => {
                      setIsLoadingLogins(true);
                      setLoginsPage(1);
                      setLoginMethodFilter(e.target.value);
                    }}
                    options={[
                      { value: "all", label: t("admin.methodAll") },
                      { value: "credentials", label: t("admin.methodCredentials") },
                      { value: "google", label: t("admin.methodGoogle") },
                      { value: "otp", label: t("admin.methodOtp") },
                    ]}
                  />
                </div>
              </div>
            </Card>

            {loginsError ? (
              <Card variant="elevated" className="flex-row flex-wrap items-center justify-between gap-gutter-md">
                <div className="flex items-center gap-gutter-sm text-light-error">
                  <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <p className="font-body text-body-md">{t("admin.loadError")}</p>
                </div>
                <Button
                  type="button"
                  variant="harvest"
                  size="sm"
                  onClick={() => {
                    setIsLoadingLogins(true);
                    fetchLogins();
                  }}
                >
                  {t("admin.retryBtn")}
                </Button>
              </Card>
            ) : isLoadingLogins ? (
              <div className="flex flex-col gap-gutter-sm">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-16 rounded-2xl bg-light-surface-container animate-pulse"
                  />
                ))}
              </div>
            ) : loginsFeed.length === 0 ? (
              <Card variant="elevated" className="text-center py-gutter-xl">
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {t("admin.noLoginsFound")}
                </p>
              </Card>
            ) : (
              <>
                <Card variant="elevated" className="hidden md:block overflow-hidden p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-light-outline-variant/50 bg-light-surface-container-low">
                          <th className="px-gutter-md py-3 font-label text-label-sm text-forest-green">
                            {t("admin.colUser")}
                          </th>
                          <th className="px-gutter-sm py-3 font-label text-label-sm text-forest-green">
                            {t("admin.colMethod")}
                          </th>
                          <th className="px-gutter-sm py-3 font-label text-label-sm text-forest-green">
                            {t("admin.colIp")}
                          </th>
                          <th className="px-gutter-md py-3 font-label text-label-sm text-forest-green text-right">
                            {t("admin.colTime")}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {loginsFeed.map((log) => (
                          <tr
                            key={log.id}
                            className="border-b border-light-outline-variant/30 last:border-b-0"
                          >
                            <td className="px-gutter-md py-3">
                              <div className="flex items-center gap-gutter-sm min-w-0">
                                <UserAvatar
                                  name={log.userName}
                                  avatar={log.userAvatar}
                                  sizeClass="w-8 h-8 text-xs"
                                />
                                <div className="min-w-0">
                                  <p className="font-title text-title-md text-forest-green truncate">
                                    {log.userName}
                                  </p>
                                  <p className="font-label text-label-sm text-light-on-surface-variant truncate">
                                    {log.userEmail}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="px-gutter-sm py-3">
                              <Badge variant={methodBadgeVariant(log.method)}>
                                {getMethodLabel(log.method, t)}
                              </Badge>
                            </td>
                            <td className="px-gutter-sm py-3 font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                              {log.ip}
                            </td>
                            <td className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant text-right whitespace-nowrap">
                              {formatDate(log.createdAt, {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>

                {/* Mobile Cards for Login Feed */}
                <div className="flex flex-col gap-gutter-sm md:hidden">
                  {loginsFeed.map((log) => (
                    <Card key={log.id} variant="elevated" className="gap-gutter-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <UserAvatar
                            name={log.userName}
                            avatar={log.userAvatar}
                            sizeClass="w-8 h-8 text-xs"
                          />
                          <div className="min-w-0">
                            <p className="font-title text-title-md text-forest-green truncate">
                              {log.userName}
                            </p>
                            <p className="font-label text-label-sm text-light-on-surface-variant break-all">
                              {log.userEmail}
                            </p>
                          </div>
                        </div>
                        <Badge variant={methodBadgeVariant(log.method)} className="shrink-0">
                          {getMethodLabel(log.method, t)}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-light-outline-variant/30">
                        <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                          {log.ip}
                        </span>
                        <span className="font-label text-label-sm text-light-on-surface-variant">
                          {formatDate(log.createdAt, {
                            day: "numeric",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                    </Card>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                  <p className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                    {t("admin.pageInfo", {
                      page: loginsPagination.page,
                      totalPages: loginsPagination.totalPages,
                      total: loginsPagination.total,
                    })}
                  </p>
                  <div className="flex items-center gap-gutter-sm">
                    <Button
                      type="button"
                      variant="creamOutline"
                      size="sm"
                      disabled={loginsPage <= 1}
                      onClick={() => {
                        setIsLoadingLogins(true);
                        setLoginsPage((p) => Math.max(1, p - 1));
                      }}
                    >
                      {t("admin.prevPage")}
                    </Button>
                    <Button
                      type="button"
                      variant="creamOutline"
                      size="sm"
                      disabled={loginsPage >= loginsPagination.totalPages}
                      onClick={() => {
                        setIsLoadingLogins(true);
                        setLoginsPage((p) => p + 1);
                      }}
                    >
                      {t("admin.nextPage")}
                    </Button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 4: MESSAGES INBOX */}
        {activeTab === "messages" && (
          <AdminMessagesTab
            showToast={showToast}
            onNewCountChange={handleNewMessagesCountChange}
            refreshSignal={messagesRefreshSignal}
            onSessionExpired={handleSessionExpired}
          />
        )}

        {/* TAB 5: ADVISORIES */}
        {activeTab === "advisories" && (
          <AdminAdvisoriesTab
            showToast={showToast}
            onSessionExpired={handleSessionExpired}
          />
        )}
      </section>

      {/* Slide-over User Details Drawer */}
      <AnimatePresence>
        {drawerOpen && (
          <div className="fixed inset-0 z-50 flex justify-end">
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setDrawerOpen(false)}
              className="fixed inset-0 bg-forest-green/60 backdrop-blur-xs"
            />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label={t("admin.drawerTitle")}
              initial={prefersReducedMotion ? false : { x: "100%" }}
              animate={{ x: 0 }}
              exit={prefersReducedMotion ? undefined : { x: "100%" }}
              transition={{ duration: 0.25, ease: [0.2, 0, 0, 1] }}
              className="relative z-10 w-full max-w-xl bg-warm-cream text-on-warm-cream h-full overflow-y-auto shadow-2xl border-l border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-lg"
            >
              <header className="flex items-center justify-between gap-gutter-sm border-b border-light-outline-variant/50 pb-gutter-md">
                <h2 className="font-headline text-headline-md text-forest-green">
                  {t("admin.drawerTitle")}
                </h2>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label={t("admin.drawerCloseAria")}
                  className="w-9 h-9 rounded-full bg-light-surface-container hover:bg-light-surface-container-high flex items-center justify-center text-forest-green transition-colors"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </header>

              {drawerLoading || !drawerData ? (
                <div className="flex flex-col gap-gutter-md">
                  <div className="h-24 rounded-2xl bg-light-surface-container animate-pulse" />
                  <div className="h-40 rounded-2xl bg-light-surface-container animate-pulse" />
                  <div className="h-40 rounded-2xl bg-light-surface-container animate-pulse" />
                </div>
              ) : (
                <div className="flex flex-col gap-gutter-lg">
                  {/* Profile Header */}
                  <div className="rounded-2xl bg-forest-green text-on-forest-green p-gutter-md flex flex-col gap-gutter-sm">
                    <div className="flex items-center gap-gutter-sm">
                      <UserAvatar
                        name={drawerData.user.name}
                        avatar={drawerData.user.avatar}
                        sizeClass="w-11 h-11 text-sm"
                      />
                      <div className="min-w-0">
                        <p className="font-title text-title-lg text-on-forest-green truncate">
                          {drawerData.user.name}
                        </p>
                        <p className="font-label text-label-sm text-dark-on-surface-variant break-all">
                          {drawerData.user.email}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <Badge variant={drawerData.user.emailVerified ? "darkPositive" : "harvest"}>
                        {drawerData.user.emailVerified
                          ? t("admin.badgeVerified")
                          : t("admin.badgeUnverified")}
                      </Badge>
                      <Badge variant="glass">
                        {drawerData.user.authProvider === "google"
                          ? t("admin.providerGoogle")
                          : t("admin.providerEmail")}
                      </Badge>
                      {drawerData.user.googleLinked && drawerData.user.authProvider !== "google" && (
                        <Badge variant="glass">{t("admin.badgeGoogleLinked")}</Badge>
                      )}
                      {drawerData.user.isBlocked && (
                        <Badge variant="negative">{t("admin.badgeBlocked")}</Badge>
                      )}
                    </div>

                    <p className="font-mono text-label-sm text-harvest-gold tabular-nums">
                      {t("admin.drawerStatsLine", {
                        logins: drawerData.user.loginCount,
                        searches: drawerData.user.searchCount,
                        plans: drawerData.user.planCount,
                      })}
                    </p>
                  </div>

                  {/* Last 10 Logins */}
                  <div className="flex flex-col gap-gutter-xs">
                    <h3 className="font-title text-title-md text-forest-green">
                      {t("admin.drawerLoginsHeading")}
                    </h3>
                    {drawerData.recentLogins?.length === 0 ? (
                      <p className="font-body text-body-md text-light-on-surface-variant">
                        {t("admin.drawerEmptySection")}
                      </p>
                    ) : (
                      <div className="flex flex-col gap-1.5">
                        {drawerData.recentLogins.map((l) => (
                          <div
                            key={l.id}
                            className="rounded-xl bg-light-surface-container-low px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                          >
                            <Badge variant={methodBadgeVariant(l.method)}>
                              {getMethodLabel(l.method, t)}
                            </Badge>
                            <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                              {l.ip}
                            </span>
                            <span className="font-label text-label-sm text-light-on-surface-variant">
                              {formatDate(l.createdAt, {
                                day: "numeric",
                                month: "short",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Last 10 Farm Searches */}
                  <div className="flex flex-col gap-gutter-xs">
                    <h3 className="font-title text-title-md text-forest-green">
                      {t("admin.drawerSearchesHeading")}
                    </h3>
                    {drawerData.recentSearches?.length === 0 ? (
                      <p className="font-body text-body-md text-light-on-surface-variant">
                        {t("admin.drawerEmptySection")}
                      </p>
                    ) : (
                      <div className="flex flex-col gap-1.5">
                        {drawerData.recentSearches.map((s) => (
                          <div
                            key={s.id}
                            className="rounded-xl bg-light-surface-container-low px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                          >
                            <span className="font-label text-label-sm text-forest-green">
                              {tCrop(s.crop)} • {s.district}, {tState(s.state)}
                            </span>
                            <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                              {s.landAcres} {t("common.acres")} • {formatDate(s.createdAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Last 5 Saved Plans */}
                  <div className="flex flex-col gap-gutter-xs">
                    <h3 className="font-title text-title-md text-forest-green">
                      {t("admin.drawerPlansHeading")}
                    </h3>
                    {drawerData.recentPlans?.length === 0 ? (
                      <p className="font-body text-body-md text-light-on-surface-variant">
                        {t("admin.drawerEmptySection")}
                      </p>
                    ) : (
                      <div className="flex flex-col gap-1.5">
                        {drawerData.recentPlans.map((p) => (
                          <div
                            key={p.id}
                            className="rounded-xl bg-light-surface-container-low px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                          >
                            <span className="font-label text-label-sm text-forest-green">
                              {tCrop(p.crop)} • {tRecommendation(p.canonicalVerdict)}
                            </span>
                            <span className="font-mono text-label-sm text-light-secondary tabular-nums">
                              {p.netProfit < 0 ? "-" : ""}₹
                              {Math.abs(p.netProfit).toLocaleString("en-IN")} •{" "}
                              {formatDate(p.createdAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* In-Page Confirmation Modal (Block / Unblock / Delete) */}
      <AnimatePresence>
        {confirmModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-gutter-md">
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={() => {
                if (!isProcessingAction) setConfirmModal(null);
              }}
              className="fixed inset-0 bg-forest-green/60 backdrop-blur-xs"
            />
            <motion.div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="admin-confirm-title"
              aria-describedby="admin-confirm-desc"
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
              className="relative z-10 w-full max-w-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-2xl flex flex-col gap-gutter-md"
            >
              <h3 id="admin-confirm-title" className="font-headline text-headline-md text-forest-green">
                {confirmModal.type === "block"
                  ? t("admin.confirmBlockTitle", { name: confirmModal.user.name })
                  : confirmModal.type === "unblock"
                    ? t("admin.confirmUnblockTitle", { name: confirmModal.user.name })
                    : t("admin.confirmDeleteTitle", { name: confirmModal.user.name })}
              </h3>

              <p id="admin-confirm-desc" className="font-body text-body-md text-light-on-surface-variant">
                {confirmModal.type === "block"
                  ? t("admin.confirmBlockDesc")
                  : confirmModal.type === "unblock"
                    ? t("admin.confirmUnblockDesc", { email: confirmModal.user.email })
                    : t("admin.confirmDeleteDesc")}
              </p>

              <div className="flex flex-wrap justify-end gap-gutter-sm pt-2">
                <Button
                  type="button"
                  variant="creamOutline"
                  size="pill"
                  disabled={isProcessingAction}
                  onClick={() => setConfirmModal(null)}
                >
                  {t("admin.confirmCancel")}
                </Button>
                <Button
                  type="button"
                  variant={confirmModal.type === "delete" ? "destructive" : "harvest"}
                  size="pill"
                  disabled={isProcessingAction}
                  onClick={handleConfirmAction}
                >
                  {isProcessingAction ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>{t("admin.processingAction")}</span>
                    </>
                  ) : (
                    <span>{t("admin.confirmProceed")}</span>
                  )}
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Bottom-Right Toast Feedback */}
      <AnimatePresence>
        {toast && (
          <motion.div
            role="status"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, y: 12 }}
            transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
            className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-2xl px-gutter-md py-3 shadow-xl border flex items-center gap-gutter-sm ${
              toast.tone === "error"
                ? "bg-light-error-container text-light-on-error-container border-light-error/30"
                : "bg-forest-green text-on-forest-green border-harvest-gold/40"
            }`}
          >
            {toast.tone === "error" ? (
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-harvest-gold shrink-0" aria-hidden="true" />
            )}
            <span className="font-label text-label-sm">{toast.message}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
