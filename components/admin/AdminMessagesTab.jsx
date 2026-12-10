"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  Download,
  Eye,
  Inbox,
  Link2,
  Loader2,
  Mail,
  Save,
  Search as SearchIcon,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { InputField } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select";
import { useTranslation } from "@/components/LanguageProvider";

const STATUS_CHIPS = [
  { value: "all", labelKey: "admin.msgFilterAll" },
  { value: "new", labelKey: "admin.msgStatusNew" },
  { value: "in-progress", labelKey: "admin.msgStatusInProgress" },
  { value: "resolved", labelKey: "admin.msgStatusResolved" },
];

const TYPE_CHIPS = [
  { value: "all", labelKey: "admin.msgTypeAll" },
  { value: "issue", labelKey: "contact.typeIssue" },
  { value: "help", labelKey: "contact.typeHelp" },
  { value: "feedback", labelKey: "contact.typeFeedback" },
  { value: "suggestion", labelKey: "contact.typeSuggestion" },
];

function statusBadgeVariant(status) {
  if (status === "resolved") return "positive";
  if (status === "in-progress") return "clay";
  return "harvest";
}

function priorityBadgeVariant(priority) {
  if (priority === "high") return "negative";
  if (priority === "low") return "primaryContainer";
  return "outline";
}

function typeBadgeVariant(type) {
  if (type === "issue") return "negative";
  if (type === "feedback") return "positive";
  if (type === "suggestion") return "clay";
  return "primaryContainer";
}

function getStatusLabel(status, t) {
  if (status === "resolved") return t("admin.msgStatusResolved");
  if (status === "in-progress") return t("admin.msgStatusInProgress");
  return t("admin.msgStatusNew");
}

function getPriorityLabel(priority, t) {
  if (priority === "high") return t("admin.msgPriorityHigh");
  if (priority === "low") return t("admin.msgPriorityLow");
  return t("admin.msgPriorityNormal");
}

function getTypeLabel(type, t) {
  if (type === "issue") return t("contact.typeIssue");
  if (type === "feedback") return t("contact.typeFeedback");
  if (type === "suggestion") return t("contact.typeSuggestion");
  return t("contact.typeHelp");
}

export function AdminMessagesTab({
  showToast,
  onNewCountChange,
  refreshSignal = 0,
  onSessionExpired,
}) {
  const prefersReducedMotion = useReducedMotion();
  const { t, formatDate } = useTranslation();

  // List & filter states
  const [messages, setMessages] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [sortBy, setSortBy] = useState("newest");
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  // Details drawer states
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [drawerMsg, setDrawerMsg] = useState(null);
  const [draftStatus, setDraftStatus] = useState("new");
  const [draftPriority, setDraftPriority] = useState("normal");
  const [draftNote, setDraftNote] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  // In-page Delete confirmation dialog state (never window.confirm)
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const fetchMessages = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: "10",
        search: appliedSearch,
        status: statusFilter,
        type: typeFilter,
        priority: priorityFilter,
        sort: sortBy,
      }).toString();

      const res = await fetch(`/api/admin/messages?${qs}`, { cache: "no-store" });
      if (res.status === 401 || res.status === 403) {
        onSessionExpired?.();
        return;
      }
      if (!res.ok) {
        setHasError(true);
        return;
      }

      const json = await res.json();
      setHasError(false);
      setMessages(Array.isArray(json?.messages) ? json.messages : []);
      setPagination(json?.pagination || { page: 1, totalPages: 1, total: 0 });
      if (typeof json?.newCount === "number") {
        onNewCountChange?.(json.newCount);
      }
    } catch {
      setHasError(true);
    } finally {
      setIsLoading(false);
    }
  }, [
    page,
    appliedSearch,
    statusFilter,
    typeFilter,
    priorityFilter,
    sortBy,
    onNewCountChange,
    onSessionExpired,
  ]);

  useEffect(() => {
    let active = true;
    async function run() {
      if (!active) return;
      await fetchMessages();
    }
    run();
    return () => {
      active = false;
    };
  }, [fetchMessages, refreshSignal]);

  // Debounce inbox search cleanly
  useEffect(() => {
    const timer = setTimeout(() => {
      const clean = searchInput.trim();
      if (clean !== appliedSearch) {
        setIsLoading(true);
        setPage(1);
        setAppliedSearch(clean);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, appliedSearch]);

  // Escape closes delete dialog first, then details drawer
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        if (deleteTarget && !isDeleting) {
          setDeleteTarget(null);
        } else if (drawerOpen) {
          setDrawerOpen(false);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen, deleteTarget, isDeleting]);

  const handleOpenDetails = async (messageId) => {
    setDrawerOpen(true);
    setDrawerLoading(true);
    setDrawerMsg(null);

    try {
      const res = await fetch(`/api/admin/messages/${messageId}`, { cache: "no-store" });
      if (res.status === 401 || res.status === 403) {
        onSessionExpired?.();
        return;
      }
      if (!res.ok) {
        showToast(t("admin.toastActionFailed"), "error");
        setDrawerOpen(false);
        return;
      }
      const json = await res.json();
      const loaded = json?.message || null;
      setDrawerMsg(loaded);
      if (loaded) {
        setDraftStatus(loaded.status || "new");
        setDraftPriority(loaded.priority || "normal");
        setDraftNote(loaded.adminNote || "");
      }
    } catch {
      showToast(t("admin.toastActionFailed"), "error");
      setDrawerOpen(false);
    } finally {
      setDrawerLoading(false);
    }
  };

  const handleSaveMessageChanges = async (event) => {
    event.preventDefault();
    if (!drawerMsg || isSaving) return;

    setIsSaving(true);
    try {
      const res = await fetch(`/api/admin/messages/${drawerMsg.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: draftStatus,
          priority: draftPriority,
          adminNote: draftNote,
        }),
      });

      if (res.status === 401 || res.status === 403) {
        onSessionExpired?.();
        return;
      }

      if (!res.ok) {
        showToast(t("admin.toastActionFailed"), "error");
        return;
      }

      const json = await res.json();
      const updated = json?.message;
      if (updated) {
        setDrawerMsg((prev) =>
          prev
            ? {
                ...updated,
                senderUser: prev.senderUser || null,
              }
            : updated
        );
        setMessages((prev) =>
          prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item))
        );
      }
      if (typeof json?.newCount === "number") {
        onNewCountChange?.(json.newCount);
      }
      showToast(t("admin.msgToastSaved", { ticketId: drawerMsg.ticketId }));
      fetchMessages();
    } catch {
      showToast(t("admin.toastActionFailed"), "error");
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || isDeleting) return;
    setIsDeleting(true);

    try {
      const res = await fetch(`/api/admin/messages/${deleteTarget.id}`, {
        method: "DELETE",
      });

      if (res.status === 401 || res.status === 403) {
        onSessionExpired?.();
        return;
      }

      if (!res.ok) {
        showToast(t("admin.toastActionFailed"), "error");
        return;
      }

      const json = await res.json();
      if (typeof json?.newCount === "number") {
        onNewCountChange?.(json.newCount);
      }
      if (drawerMsg?.id === deleteTarget.id) {
        setDrawerOpen(false);
        setDrawerMsg(null);
      }
      showToast(t("admin.msgToastDeleted", { ticketId: deleteTarget.ticketId }));
      setDeleteTarget(null);
      setIsLoading(true);
      await fetchMessages();
    } catch {
      showToast(t("admin.toastActionFailed"), "error");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleExportCsv = async () => {
    if (isExporting) return;
    setIsExporting(true);

    try {
      const qs = new URLSearchParams({
        search: appliedSearch,
        status: statusFilter,
        type: typeFilter,
        priority: priorityFilter,
      }).toString();

      const res = await fetch(`/api/admin/messages/export?${qs}`, { cache: "no-store" });
      if (!res.ok) {
        showToast(t("admin.toastActionFailed"), "error");
        return;
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "krishi-mandi-messages.csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      showToast(t("admin.msgToastExported"));
    } catch {
      showToast(t("admin.toastActionFailed"), "error");
    } finally {
      setIsExporting(false);
    }
  };

  const mailtoReplyHref = drawerMsg
    ? `mailto:${drawerMsg.email}?subject=${encodeURIComponent(
        `Re: [${drawerMsg.ticketId}] ${drawerMsg.subject}`
      )}`
    : "#";

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* Search, Filter Chips, Priority/Sort & Export Card */}
      <Card variant="elevated" className="gap-gutter-md">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-md">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-sm flex-1 min-w-0">
            <InputField
              id="admin-msg-search"
              type="text"
              icon={SearchIcon}
              placeholder={t("admin.msgSearchPlaceholder")}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="sm:col-span-2 self-end"
            />

            <SelectField
              id="admin-msg-priority"
              label={t("admin.msgFilterPriorityLabel")}
              value={priorityFilter}
              onChange={(e) => {
                setIsLoading(true);
                setPage(1);
                setPriorityFilter(e.target.value);
              }}
              options={[
                { value: "all", label: t("admin.msgPriorityAll") },
                { value: "high", label: t("admin.msgPriorityHigh") },
                { value: "normal", label: t("admin.msgPriorityNormal") },
                { value: "low", label: t("admin.msgPriorityLow") },
              ]}
            />

            <SelectField
              id="admin-msg-sort"
              label={t("admin.sortLabel")}
              value={sortBy}
              onChange={(e) => {
                setIsLoading(true);
                setPage(1);
                setSortBy(e.target.value);
              }}
              options={[
                { value: "newest", label: t("admin.msgSortNewest") },
                { value: "oldest", label: t("admin.msgSortOldest") },
                { value: "priority", label: t("admin.msgSortPriority") },
              ]}
            />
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

        {/* Status & Type Filter Chips */}
        <div className="flex flex-col gap-gutter-sm pt-gutter-xs border-t border-light-outline-variant/40">
          <div className="flex flex-wrap items-center gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant mr-1">
              {t("admin.filterStatusLabel")}:
            </span>
            {STATUS_CHIPS.map((chip) => {
              const active = statusFilter === chip.value;
              return (
                <button
                  key={chip.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    if (active) return;
                    setIsLoading(true);
                    setPage(1);
                    setStatusFilter(chip.value);
                  }}
                  className={`px-3 py-1 rounded-full font-label text-label-sm transition-colors duration-state-change ${
                    active
                      ? "bg-forest-green text-on-forest-green"
                      : "bg-light-surface-container-low text-forest-green border border-light-outline-variant hover:bg-light-surface-container"
                  }`}
                >
                  {t(chip.labelKey)}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant mr-1">
              {t("admin.msgTypeLabel")}:
            </span>
            {TYPE_CHIPS.map((chip) => {
              const active = typeFilter === chip.value;
              return (
                <button
                  key={chip.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    if (active) return;
                    setIsLoading(true);
                    setPage(1);
                    setTypeFilter(chip.value);
                  }}
                  className={`px-3 py-1 rounded-full font-label text-label-sm transition-colors duration-state-change ${
                    active
                      ? "bg-harvest-gold text-on-harvest-gold"
                      : "bg-light-surface-container-low text-forest-green border border-light-outline-variant hover:bg-light-surface-container"
                  }`}
                >
                  {t(chip.labelKey)}
                </button>
              );
            })}
          </div>
        </div>
      </Card>

      {/* Messages Table (Desktop) & Cards (Mobile 360px) */}
      {hasError ? (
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
              setIsLoading(true);
              fetchMessages();
            }}
          >
            {t("admin.retryBtn")}
          </Button>
        </Card>
      ) : isLoading ? (
        <div className="flex flex-col gap-gutter-sm">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-20 rounded-2xl bg-light-surface-container animate-pulse border border-light-outline-variant/40"
            />
          ))}
        </div>
      ) : messages.length === 0 ? (
        <Card variant="elevated" className="text-center py-gutter-xl items-center">
          <Inbox className="w-8 h-8 text-light-outline mb-1" aria-hidden="true" />
          <p className="font-body text-body-md text-light-on-surface-variant">
            {t("admin.msgEmpty")}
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
                      {t("admin.msgColTicket")}
                    </th>
                    <th className="px-gutter-sm py-3 font-label text-label-sm text-forest-green">
                      {t("admin.msgColSender")}
                    </th>
                    <th className="px-gutter-sm py-3 font-label text-label-sm text-forest-green">
                      {t("admin.msgColType")}
                    </th>
                    <th className="px-gutter-sm py-3 font-label text-label-sm text-forest-green">
                      {t("admin.msgColSubject")}
                    </th>
                    <th className="px-gutter-sm py-3 font-label text-label-sm text-forest-green">
                      {t("admin.msgColPriority")}
                    </th>
                    <th className="px-gutter-sm py-3 font-label text-label-sm text-forest-green">
                      {t("admin.colStatus")}
                    </th>
                    <th className="px-gutter-sm py-3 font-label text-label-sm text-forest-green">
                      {t("admin.msgColDate")}
                    </th>
                    <th className="px-gutter-md py-3 font-label text-label-sm text-forest-green text-right">
                      {t("admin.colActions")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {messages.map((msg) => {
                    const isNew = msg.status === "new";
                    return (
                      <tr
                        key={msg.id}
                        className={`border-b border-light-outline-variant/30 last:border-b-0 transition-colors ${
                          isNew
                            ? "bg-light-tertiary-container/40 border-l-4 border-l-harvest-gold hover:bg-light-tertiary-container/60"
                            : "hover:bg-light-surface-container-low/60"
                        }`}
                      >
                        <td className="px-gutter-md py-3 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {isNew && (
                              <span
                                className="w-2 h-2 rounded-full bg-harvest-gold shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            <span className="font-mono text-label-sm font-bold text-forest-green tabular-nums">
                              {msg.ticketId}
                            </span>
                          </div>
                        </td>
                        <td className="px-gutter-sm py-3">
                          <div className="min-w-0 max-w-44">
                            <p className="font-title text-title-md text-forest-green truncate">
                              {msg.name}
                            </p>
                            <p className="font-label text-label-sm text-light-on-surface-variant truncate">
                              {msg.email}
                            </p>
                          </div>
                        </td>
                        <td className="px-gutter-sm py-3">
                          <Badge variant={typeBadgeVariant(msg.type)}>
                            {getTypeLabel(msg.type, t)}
                          </Badge>
                        </td>
                        <td className="px-gutter-sm py-3 max-w-56">
                          <p className="font-body text-body-md text-on-warm-cream truncate font-medium">
                            {msg.subject}
                          </p>
                        </td>
                        <td className="px-gutter-sm py-3">
                          <Badge variant={priorityBadgeVariant(msg.priority)}>
                            {getPriorityLabel(msg.priority, t)}
                          </Badge>
                        </td>
                        <td className="px-gutter-sm py-3">
                          <Badge variant={statusBadgeVariant(msg.status)}>
                            {getStatusLabel(msg.status, t)}
                          </Badge>
                        </td>
                        <td className="px-gutter-sm py-3 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                          {msg.createdAt
                            ? formatDate(msg.createdAt, {
                                day: "numeric",
                                month: "short",
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : "—"}
                        </td>
                        <td className="px-gutter-md py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <Button
                              type="button"
                              variant="creamOutline"
                              size="xs"
                              onClick={() => handleOpenDetails(msg.id)}
                            >
                              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{t("admin.actionView")}</span>
                            </Button>
                            <Button
                              type="button"
                              variant="destructive"
                              size="xs"
                              onClick={() => setDeleteTarget(msg)}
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

          {/* Mobile Cards (360px safe) */}
          <div className="flex flex-col gap-gutter-md md:hidden">
            {messages.map((msg) => {
              const isNew = msg.status === "new";
              return (
                <Card
                  key={msg.id}
                  variant="elevated"
                  className={`gap-gutter-sm ${
                    isNew ? "border-l-4 border-l-harvest-gold bg-light-tertiary-container/30" : ""
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5">
                      {isNew && (
                        <span
                          className="w-2 h-2 rounded-full bg-harvest-gold shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <span className="font-mono text-label-sm font-bold text-forest-green tabular-nums">
                        {msg.ticketId}
                      </span>
                    </div>
                    <Badge variant={statusBadgeVariant(msg.status)}>
                      {getStatusLabel(msg.status, t)}
                    </Badge>
                  </div>

                  <p className="font-title text-title-md text-forest-green break-words">
                    {msg.subject}
                  </p>

                  <div className="min-w-0">
                    <p className="font-label text-label-sm text-forest-green break-words">
                      {msg.name}
                    </p>
                    <p className="font-label text-label-sm text-light-on-surface-variant break-all">
                      {msg.email}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant={typeBadgeVariant(msg.type)}>
                      {getTypeLabel(msg.type, t)}
                    </Badge>
                    <Badge variant={priorityBadgeVariant(msg.priority)}>
                      {getPriorityLabel(msg.priority, t)}
                    </Badge>
                  </div>

                  <p className="font-label text-label-sm text-light-on-surface-variant">
                    {msg.createdAt
                      ? formatDate(msg.createdAt, {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : "—"}
                  </p>

                  <div className="flex flex-wrap gap-gutter-xs pt-1 border-t border-light-outline-variant/35">
                    <Button
                      type="button"
                      variant="creamOutline"
                      size="xs"
                      onClick={() => handleOpenDetails(msg.id)}
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t("admin.actionView")}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      size="xs"
                      onClick={() => setDeleteTarget(msg)}
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t("admin.actionDelete")}</span>
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Pagination */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <p className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
              {t("admin.pageInfo", {
                page: pagination.page,
                totalPages: pagination.totalPages,
                total: pagination.total,
              })}
            </p>
            <div className="flex items-center gap-gutter-sm">
              <Button
                type="button"
                variant="creamOutline"
                size="sm"
                disabled={page <= 1}
                onClick={() => {
                  setIsLoading(true);
                  setPage((p) => Math.max(1, p - 1));
                }}
              >
                {t("admin.prevPage")}
              </Button>
              <Button
                type="button"
                variant="creamOutline"
                size="sm"
                disabled={page >= pagination.totalPages}
                onClick={() => {
                  setIsLoading(true);
                  setPage((p) => p + 1);
                }}
              >
                {t("admin.nextPage")}
              </Button>
            </div>
          </div>
        </>
      )}

      {/* Message Details Drawer */}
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
              aria-label={t("admin.msgDrawerTitle")}
              initial={prefersReducedMotion ? false : { x: "100%" }}
              animate={{ x: 0 }}
              exit={prefersReducedMotion ? undefined : { x: "100%" }}
              transition={{ duration: 0.25, ease: [0.2, 0, 0, 1] }}
              className="relative z-10 w-full max-w-xl bg-warm-cream text-on-warm-cream h-full overflow-y-auto shadow-2xl border-l border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-lg"
            >
              <header className="flex items-center justify-between gap-gutter-sm border-b border-light-outline-variant/50 pb-gutter-md">
                <h2 className="font-headline text-headline-md text-forest-green">
                  {t("admin.msgDrawerTitle")}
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

              {drawerLoading || !drawerMsg ? (
                <div className="flex flex-col gap-gutter-md">
                  <div className="h-24 rounded-2xl bg-light-surface-container animate-pulse" />
                  <div className="h-40 rounded-2xl bg-light-surface-container animate-pulse" />
                  <div className="h-40 rounded-2xl bg-light-surface-container animate-pulse" />
                </div>
              ) : (
                <div className="flex flex-col gap-gutter-md">
                  {/* Ticket Banner */}
                  <div className="rounded-2xl bg-forest-green text-on-forest-green p-gutter-md flex flex-col gap-gutter-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-mono-md text-harvest-gold tabular-nums">
                        {drawerMsg.ticketId}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        <Badge variant={typeBadgeVariant(drawerMsg.type)}>
                          {getTypeLabel(drawerMsg.type, t)}
                        </Badge>
                        <Badge variant={statusBadgeVariant(drawerMsg.status)}>
                          {getStatusLabel(drawerMsg.status, t)}
                        </Badge>
                      </div>
                    </div>

                    <h3 className="font-headline text-headline-md text-on-forest-green break-words">
                      {drawerMsg.subject}
                    </h3>

                    <p className="font-label text-label-sm text-dark-on-surface-variant">
                      {t("admin.msgReceivedOn", {
                        date: formatDate(drawerMsg.createdAt, {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        }),
                      })}
                      {drawerMsg.resolvedAt
                        ? ` • ${t("admin.msgResolvedOn", {
                            date: formatDate(drawerMsg.resolvedAt, {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            }),
                          })}`
                        : ""}
                    </p>
                  </div>

                  {/* Full Message Content (Strictly Plain Text, Never HTML) */}
                  <div className="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant/50 p-gutter-md flex flex-col gap-2">
                    <span className="font-label text-label-sm text-light-on-surface-variant uppercase">
                      {t("admin.msgBodyHeading")}
                    </span>
                    <p className="font-body text-body-md text-on-warm-cream whitespace-pre-wrap break-words">
                      {drawerMsg.message}
                    </p>
                    {drawerMsg.pageUrl && (
                      <div className="mt-2 pt-2 border-t border-light-outline-variant/40 flex items-start gap-1.5 text-light-on-surface-variant">
                        <Link2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                        <span className="font-mono text-label-sm break-all">
                          {drawerMsg.pageUrl}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Sender Info + Optional Linked User Info */}
                  <div className="rounded-2xl bg-light-surface-container-low border border-light-outline-variant/50 p-gutter-md flex flex-col gap-gutter-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-label text-label-sm text-forest-green uppercase">
                        {t("admin.msgSenderHeading")}
                      </span>
                      <a
                        href={mailtoReplyHref}
                        className={buttonVariants({ variant: "creamOutline", size: "xs" })}
                      >
                        <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t("admin.msgReplyEmailBtn")}</span>
                      </a>
                    </div>

                    <p className="font-title text-title-md text-forest-green break-words">
                      {drawerMsg.name}
                    </p>
                    <p className="font-label text-label-sm text-light-on-surface-variant break-all">
                      {drawerMsg.email}
                    </p>
                    {drawerMsg.ip && (
                      <p className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                        {t("admin.colIp")}: {drawerMsg.ip}
                      </p>
                    )}

                    {drawerMsg.senderUser && (
                      <div className="mt-2 pt-2 border-t border-light-outline-variant/50 flex flex-col gap-1">
                        <span className="inline-flex items-center gap-1 font-label text-label-sm text-light-secondary">
                          <UserCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{t("admin.msgLinkedUserLabel")}</span>
                        </span>
                        <p className="font-label text-label-sm text-forest-green break-words">
                          {drawerMsg.senderUser.name} ({drawerMsg.senderUser.email})
                        </p>
                        <p className="font-label text-label-sm text-light-on-surface-variant">
                          {t("admin.colProvider")}:{" "}
                          {drawerMsg.senderUser.provider === "google"
                            ? t("admin.providerGoogle")
                            : t("admin.providerEmail")}{" "}
                          • {t("admin.colJoined")}:{" "}
                          {drawerMsg.senderUser.createdAt
                            ? formatDate(drawerMsg.senderUser.createdAt)
                            : "—"}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Status, Priority & Admin Note Editor */}
                  <form
                    onSubmit={handleSaveMessageChanges}
                    className="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant/50 p-gutter-md flex flex-col gap-gutter-md"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                      <SelectField
                        id="admin-msg-edit-status"
                        label={t("admin.colStatus")}
                        value={draftStatus}
                        onChange={(e) => setDraftStatus(e.target.value)}
                        disabled={isSaving}
                        options={[
                          { value: "new", label: t("admin.msgStatusNew") },
                          { value: "in-progress", label: t("admin.msgStatusInProgress") },
                          { value: "resolved", label: t("admin.msgStatusResolved") },
                        ]}
                      />

                      <SelectField
                        id="admin-msg-edit-priority"
                        label={t("admin.msgColPriority")}
                        value={draftPriority}
                        onChange={(e) => setDraftPriority(e.target.value)}
                        disabled={isSaving}
                        options={[
                          { value: "low", label: t("admin.msgPriorityLow") },
                          { value: "normal", label: t("admin.msgPriorityNormal") },
                          { value: "high", label: t("admin.msgPriorityHigh") },
                        ]}
                      />
                    </div>

                    <div className="flex flex-col gap-gutter-xs">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="admin-msg-note"
                          className="font-label text-label-lg text-forest-green"
                        >
                          {t("admin.msgAdminNoteLabel")}
                        </label>
                        <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                          {draftNote.length} / 2000
                        </span>
                      </div>
                      <textarea
                        id="admin-msg-note"
                        rows={4}
                        maxLength={2000}
                        value={draftNote}
                        onChange={(e) => setDraftNote(e.target.value)}
                        placeholder={t("admin.msgAdminNotePlaceholder")}
                        disabled={isSaving}
                        className="w-full min-w-0 rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-2.5 font-body text-body-md text-on-warm-cream placeholder:text-light-outline transition-colors duration-state-change outline-none focus-visible:border-forest-green focus-visible:ring-2 focus-visible:ring-harvest-gold/50 disabled:opacity-50 resize-y"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-1">
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={isSaving}
                        onClick={() => setDeleteTarget(drawerMsg)}
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                        <span>{t("admin.actionDelete")}</span>
                      </Button>

                      <Button
                        type="submit"
                        variant="harvest"
                        size="pill"
                        disabled={isSaving}
                      >
                        {isSaving ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                            <span>{t("admin.processingAction")}</span>
                          </>
                        ) : (
                          <>
                            <Save className="w-4 h-4" aria-hidden="true" />
                            <span>{t("admin.msgSaveBtn")}</span>
                          </>
                        )}
                      </Button>
                    </div>
                  </form>
                </div>
              )}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* In-Page Delete Confirmation Modal (never window.confirm) */}
      <AnimatePresence>
        {deleteTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-gutter-md">
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={() => {
                if (!isDeleting) setDeleteTarget(null);
              }}
              className="fixed inset-0 bg-forest-green/60 backdrop-blur-xs"
            />
            <motion.div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="admin-msg-delete-title"
              aria-describedby="admin-msg-delete-desc"
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
              className="relative z-10 w-full max-w-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-2xl flex flex-col gap-gutter-md"
            >
              <h3 id="admin-msg-delete-title" className="font-headline text-headline-md text-forest-green">
                {t("admin.msgConfirmDeleteTitle", { ticketId: deleteTarget.ticketId })}
              </h3>

              <p id="admin-msg-delete-desc" className="font-body text-body-md text-light-on-surface-variant">
                {t("admin.msgConfirmDeleteDesc")}
              </p>

              <div className="flex flex-wrap justify-end gap-gutter-sm pt-2">
                <Button
                  type="button"
                  variant="creamOutline"
                  size="pill"
                  disabled={isDeleting}
                  onClick={() => setDeleteTarget(null)}
                >
                  {t("admin.confirmCancel")}
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="pill"
                  disabled={isDeleting}
                  onClick={handleConfirmDelete}
                >
                  {isDeleting ? (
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
    </div>
  );
}
