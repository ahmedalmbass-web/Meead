"use strict";

const { getDb } = require("../lib/db");
const { verifyToken } = require("../lib/auth");
const { ensureSchema } = require("../lib/schema-ensure");

const headers = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

function response(statusCode, data) {
  return { statusCode, headers, body: JSON.stringify(data) };
}

function getYemenDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Aden",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const v = {};
  for (const p of parts) {
    if (p.type !== "literal") v[p.type] = p.value;
  }
  return `${v.year}-${v.month}-${v.day}`;
}

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers, body: "" };
  if (event.httpMethod !== "GET") return response(405, { message: "طريقة الطلب غير مدعومة" });

  const token = verifyToken(event);
  if (!token || !Number.isSafeInteger(Number(token.sub)) || Number(token.sub) < 1) {
    return response(401, { message: "سجّل الدخول أولًا" });
  }

  const userId = Number(token.sub);

  try {
    const db = getDb();
    await ensureSchema(db);

    const user = (await db.execute({ sql: "SELECT id, role, is_active FROM users WHERE id = ? LIMIT 1", args: [userId] })).rows[0];
    if (!user || user.role !== "provider" || Number(user.is_active) === 0) {
      return response(403, { message: "هذه العملية متاحة لحسابات أصحاب الأنشطة فقط" });
    }

    const today = getYemenDate();

    const [summaryRes, ratingRes, chartRes] = await Promise.all([
      db.execute({
        sql: `
          SELECT
            COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN b.appointment_date = ? THEN 1 ELSE 0 END), 0) AS today_count,
            COALESCE(SUM(CASE WHEN b.appointment_date >= ? AND b.status IN ('pending', 'confirmed') THEN 1 ELSE 0 END), 0) AS upcoming_count,
            COALESCE(SUM(CASE WHEN b.status = 'pending' THEN 1 ELSE 0 END), 0) AS pending_count,
            COALESCE(SUM(CASE WHEN b.status = 'confirmed' THEN 1 ELSE 0 END), 0) AS confirmed_count,
            COALESCE(SUM(CASE WHEN b.status = 'completed' THEN 1 ELSE 0 END), 0) AS completed_count,
            COALESCE(SUM(CASE WHEN b.status IN ('cancelled', 'rejected') THEN 1 ELSE 0 END), 0) AS cancelled_count,
            COUNT(DISTINCT b.customer_user_id) AS customers_count,
            COALESCE(SUM(CASE WHEN b.status IN ('confirmed', 'completed') THEN s.price ELSE 0 END), 0) AS revenue
          FROM bookings b
          JOIN providers p ON p.id = b.provider_id
          LEFT JOIN services s ON s.id = b.service_id
          WHERE p.owner_user_id = ?
        `,
        args: [today, today, userId],
      }),
      db.execute({
        sql: `
          SELECT COUNT(r.id) AS total_reviews, ROUND(AVG(r.rating), 1) AS avg_rating
          FROM reviews r
          JOIN providers p ON p.id = r.provider_id
          WHERE p.owner_user_id = ?
        `,
        args: [userId],
      }),
      db.execute({
        sql: `
          SELECT b.appointment_date AS label, COUNT(*) AS count
          FROM bookings b
          JOIN providers p ON p.id = b.provider_id
          WHERE p.owner_user_id = ?
          GROUP BY b.appointment_date
          ORDER BY b.appointment_date DESC
          LIMIT 14
        `,
        args: [userId],
      }),
    ]);

    const s = summaryRes.rows[0] || {};
    const r = ratingRes.rows[0] || {};
    const n = (v) => Number(v || 0);

    return response(200, {
      stats: {
        total: n(s.total),
        today: n(s.today_count),
        upcoming: n(s.upcoming_count),
        pending: n(s.pending_count),
        confirmed: n(s.confirmed_count),
        completed: n(s.completed_count),
        cancelled: n(s.cancelled_count),
        customers: n(s.customers_count),
        revenue: n(s.revenue),
        avg_rating: Number(r.avg_rating || 0),
        total_reviews: n(r.total_reviews),
        daily_chart: chartRes.rows.reverse().map((row) => ({ label: row.label, count: n(row.count) })),
      },
    });
  } catch (err) {
    console.error("Provider stats error:", err.message);
    return response(500, { message: "تعذر تحميل إحصائيات النشاط" });
  }
};
