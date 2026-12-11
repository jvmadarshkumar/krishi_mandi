import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import Advisory from "@/models/Advisory";
import LoginLog from "@/models/LoginLog";
import Message from "@/models/Message";
import Plan from "@/models/Plan";
import PriceAlert from "@/models/PriceAlert";
import Search from "@/models/Search";
import User from "@/models/User";

/**
 * Build a 14-day UTC date string array (`YYYY-MM-DD`) ending today.
 */
function buildLast14DayKeys(now = new Date()) {
  const keys = [];
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  for (let offset = 13; offset >= 0; offset -= 1) {
    const dt = new Date(todayUtc - offset * 24 * 60 * 60 * 1000);
    keys.push(dt.toISOString().slice(0, 10));
  }
  return keys;
}

/**
 * GET /api/admin/stats
 * Protected admin endpoint returning KPI counts and 14-day signup/login series.
 */
export async function GET() {
  const { errorResponse } = await requireAdmin();
  if (errorResponse) return errorResponse;

  try {
    const now = new Date();
    const todayUtcStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
    );
    const days7Start = new Date(todayUtcStart.getTime() - 6 * 24 * 60 * 60 * 1000);
    const days14Start = new Date(todayUtcStart.getTime() - 13 * 24 * 60 * 60 * 1000);

    const [
      totalUsers,
      verifiedUsers,
      googleUsers,
      newUsersToday,
      newUsers7d,
      loginsToday,
      totalSearches,
      totalPlans,
      newMessagesCount,
      totalMessagesCount,
      activeAlertsCount,
      activeAdvisoriesCount,
      signupsRaw,
      loginsRaw,
      topCropsRaw,
      topStatesRaw,
    ] = await Promise.all([
      User.countDocuments({}),
      User.countDocuments({ emailVerified: true }),
      User.countDocuments({ authProvider: "google" }),
      User.countDocuments({ createdAt: { $gte: todayUtcStart } }),
      User.countDocuments({ createdAt: { $gte: days7Start } }),
      LoginLog.countDocuments({ createdAt: { $gte: todayUtcStart } }),
      Search.countDocuments({}),
      Plan.countDocuments({}),
      Message.countDocuments({ status: "new" }),
      Message.countDocuments({}),
      PriceAlert.countDocuments({ isActive: true }),
      Advisory.countDocuments({ active: true }),
      User.aggregate([
        { $match: { createdAt: { $gte: days14Start } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
            count: { $sum: 1 },
          },
        },
      ]),
      LoginLog.aggregate([
        { $match: { createdAt: { $gte: days14Start } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
            count: { $sum: 1 },
          },
        },
      ]),
      Search.aggregate([
        { $group: { _id: "$crop", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 5 },
      ]),
      Search.aggregate([
        { $group: { _id: "$state", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 5 },
      ]),
    ]);

    const signupsMap = new Map(signupsRaw.map((item) => [item._id, item.count]));
    const loginsMap = new Map(loginsRaw.map((item) => [item._id, item.count]));
    const dayKeys = buildLast14DayKeys(now);

    const signupsPerDay = dayKeys.map((date) => ({
      date,
      count: signupsMap.get(date) || 0,
    }));

    const loginsPerDay = dayKeys.map((date) => ({
      date,
      count: loginsMap.get(date) || 0,
    }));

    return NextResponse.json(
      {
        stats: {
          totalUsers,
          verifiedUsers,
          unverifiedUsers: Math.max(0, totalUsers - verifiedUsers),
          googleUsers,
          emailUsers: Math.max(0, totalUsers - googleUsers),
          newUsersToday,
          newUsers7d,
          loginsToday,
          totalSearches,
          totalPlans,
          newMessagesCount,
          totalMessagesCount,
          activeAlertsCount,
          activeAdvisoriesCount,
        },
        signupsPerDay,
        loginsPerDay,
        topCrops: topCropsRaw.map((item) => ({ name: item._id, count: item.count })),
        topStates: topStatesRaw.map((item) => ({ name: item._id, count: item.count })),
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Admin stats error:", error);
    return NextResponse.json(
      { error: "Unable to load admin statistics right now." },
      { status: 500 }
    );
  }
}
