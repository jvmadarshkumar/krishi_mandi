import { connectDB } from "@/lib/db";
import { getPrices } from "@/lib/prices";
import { sendPriceAlertEmail } from "@/lib/mailer";
import PriceAlert from "@/models/PriceAlert";

/**
 * Evaluate active PriceAlerts (either for a single user or across all users),
 * send branded emails when triggered, and deactivate triggered alerts so users aren't spammed.
 */
export async function evaluatePriceAlerts({ userId = null } = {}) {
  await connectDB();

  const filter = { isActive: true };
  if (userId) filter.userId = userId;

  const alerts = await PriceAlert.find(filter).sort({ createdAt: -1 }).limit(100);
  if (alerts.length === 0) {
    return { checked: 0, triggered: 0, results: [] };
  }

  // Group price lookups by crop|state|district to avoid duplicate API/DB calls
  const priceCache = new Map();
  let triggered = 0;
  const results = [];

  for (const alert of alerts) {
    const key = `${alert.crop.toLowerCase()}|${alert.state.toLowerCase()}|${alert.district.toLowerCase()}`;
    let priceInfo = priceCache.get(key);

    if (!priceInfo) {
      const { data, source } = await getPrices({
        crop: alert.crop,
        state: alert.state,
        district: alert.district,
        days: 14,
        preferDistrict: true,
      });

      const latestDate = data.reduce((m, r) => (r.date > m ? r.date : m), "");
      const latestRows = latestDate ? data.filter((r) => r.date === latestDate) : [];
      const avgModal = latestRows.length
        ? Math.round(latestRows.reduce((s, r) => s + r.modalPrice, 0) / latestRows.length)
        : 0;

      priceInfo = {
        modalPrice: avgModal,
        market: latestRows[0]?.market || alert.district,
        source,
      };
      priceCache.set(key, priceInfo);
    }

    alert.lastCheckedAt = new Date();
    const current = priceInfo.modalPrice;
    const hit =
      current > 0 &&
      (alert.condition === "below"
        ? current <= alert.targetPrice
        : current >= alert.targetPrice);

    if (hit) {
      const mailRes = await sendPriceAlertEmail({
        to: alert.email,
        name: alert.name,
        crop: alert.crop,
        state: alert.state,
        district: alert.district,
        condition: alert.condition,
        targetPrice: alert.targetPrice,
        currentPrice: current,
        market: priceInfo.market,
      });

      alert.isActive = false;
      alert.triggeredAt = new Date();
      alert.lastTriggeredPrice = current;
      triggered += 1;

      results.push({
        id: alert._id.toString(),
        crop: alert.crop,
        currentPrice: current,
        targetPrice: alert.targetPrice,
        emailed: Boolean(mailRes?.sent),
      });
    }

    await alert.save();
  }

  return { checked: alerts.length, triggered, results };
}
