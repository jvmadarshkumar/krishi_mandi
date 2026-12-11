"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Megaphone, Plus, Power, Trash2 } from "lucide-react";
import locations from "@/data/locations.json";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { InputField } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select";
import { useTranslation } from "@/components/LanguageProvider";

const STATE_OPTIONS = ["All", ...Object.keys(locations)];

function severityVariant(severity) {
  if (severity === "urgent") return "negative";
  if (severity === "warning") return "harvest";
  return "primaryContainer";
}

/**
 * Admin Advisories manager tab inside /admin: publish, pause/resume, or delete farmer advisories.
 */
export function AdminAdvisoriesTab({ showToast, onSessionExpired }) {
  const { t, tState, formatDate } = useTranslation();

  const [advisories, setAdvisories] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [severity, setSeverity] = useState("info");
  const [stateTarget, setStateTarget] = useState("All");

  const loadAdvisories = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/admin/advisories", { cache: "no-store" });
      if (res.status === 401 || res.status === 403) {
        if (onSessionExpired) onSessionExpired();
        return;
      }
      if (!res.ok) return;
      const json = await res.json();
      setAdvisories(Array.isArray(json?.advisories) ? json.advisories : []);
    } finally {
      setIsLoading(false);
    }
  }, [onSessionExpired]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadAdvisories();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadAdvisories]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/admin/advisories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, message, severity, state: stateTarget }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json?.error || t("admin.toastActionFailed"), "error");
        return;
      }
      setAdvisories((prev) => [json.advisory, ...prev]);
      setTitle("");
      setMessage("");
      setSeverity("info");
      setStateTarget("All");
      showToast(t("admin.advisoryPublished"));
    } catch {
      showToast(t("admin.toastActionFailed"), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleActive = async (item) => {
    try {
      const res = await fetch(`/api/admin/advisories/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !item.active }),
      });
      if (!res.ok) {
        showToast(t("admin.toastActionFailed"), "error");
        return;
      }
      const json = await res.json();
      setAdvisories((prev) => prev.map((a) => (a.id === item.id ? json.advisory : a)));
      showToast(t("admin.advisoryUpdated"));
    } catch {
      showToast(t("admin.toastActionFailed"), "error");
    }
  };

  const handleDelete = async (item) => {
    try {
      const res = await fetch(`/api/admin/advisories/${item.id}`, { method: "DELETE" });
      if (!res.ok) {
        showToast(t("admin.toastActionFailed"), "error");
        return;
      }
      setAdvisories((prev) => prev.filter((a) => a.id !== item.id));
      showToast(t("admin.advisoryDeleted"));
    } catch {
      showToast(t("admin.toastActionFailed"), "error");
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
      <Card variant="elevated" className="lg:col-span-5 gap-gutter-md">
        <header className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-headline text-headline-md text-forest-green">
              {t("admin.advisoryFormTitle")}
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t("admin.advisoryFormSub")}
            </p>
          </div>
          <Megaphone className="w-5 h-5 text-forest-green shrink-0" aria-hidden="true" />
        </header>

        <form onSubmit={handleCreate} className="flex flex-col gap-gutter-md">
          <InputField
            id="advisory-title"
            label={t("admin.advisoryTitleLabel")}
            placeholder={t("admin.advisoryTitlePlaceholder")}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="advisory-message"
              className="font-label text-label-sm text-light-on-surface-variant"
            >
              {t("admin.advisoryMessageLabel")}
            </label>
            <textarea
              id="advisory-message"
              rows={3}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={t("admin.advisoryMessagePlaceholder")}
              className="w-full rounded-xl border border-light-outline-variant bg-pure-white px-3 py-2.5 font-body text-body-md text-on-warm-cream focus:outline-none focus:ring-2 focus:ring-forest-green/30"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
            <SelectField
              id="advisory-severity"
              label={t("admin.advisorySeverityLabel")}
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
              options={[
                { value: "info", label: t("admin.severityInfo") },
                { value: "warning", label: t("admin.severityWarning") },
                { value: "urgent", label: t("admin.severityUrgent") },
              ]}
            />

            <SelectField
              id="advisory-state"
              label={t("admin.advisoryStateLabel")}
              value={stateTarget}
              onChange={(e) => setStateTarget(e.target.value)}
              options={STATE_OPTIONS.map((s) => ({
                value: s,
                label: s === "All" ? t("admin.allStates") : tState(s),
              }))}
            />
          </div>

          <Button type="submit" variant="forest" size="pill" disabled={isSubmitting}>
            {isSubmitting ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Plus className="w-4 h-4 text-harvest-gold" aria-hidden="true" />
            )}
            <span>{t("admin.publishAdvisoryBtn")}</span>
          </Button>
        </form>
      </Card>

      <Card variant="elevated" className="lg:col-span-7 gap-gutter-md">
        <div>
          <h2 className="font-headline text-headline-md text-forest-green">
            {t("admin.advisoryListTitle")}
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant">
            {t("admin.advisoryListSub")}
          </p>
        </div>

        {isLoading ? (
          <div className="flex flex-col gap-2">
            {[0, 1].map((i) => (
              <div
                key={i}
                className="h-20 rounded-xl bg-light-surface-container animate-pulse"
              />
            ))}
          </div>
        ) : advisories.length === 0 ? (
          <p className="font-body text-body-md text-light-on-surface-variant bg-light-surface-container-low rounded-xl p-gutter-md">
            {t("admin.noAdvisories")}
          </p>
        ) : (
          <div className="flex flex-col gap-gutter-sm">
            {advisories.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-light-outline-variant/50 bg-light-surface-container-low p-gutter-md flex flex-col gap-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant={severityVariant(item.severity)}>{item.severity}</Badge>
                    <Badge variant="outline">
                      {item.state === "All" ? t("admin.allStates") : tState(item.state)}
                    </Badge>
                    <Badge variant={item.active ? "positive" : "outline"}>
                      {item.active ? t("admin.advisoryActive") : t("admin.advisoryPaused")}
                    </Badge>
                  </div>
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    {formatDate(item.createdAt)}
                  </span>
                </div>

                <p className="font-title text-title-md text-forest-green">{item.title}</p>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {item.message}
                </p>

                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    type="button"
                    variant="creamOutline"
                    size="xs"
                    onClick={() => handleToggleActive(item)}
                  >
                    <Power className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{item.active ? t("admin.pauseBtn") : t("admin.resumeBtn")}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    size="xs"
                    onClick={() => handleDelete(item)}
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t("admin.actionDelete")}</span>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
