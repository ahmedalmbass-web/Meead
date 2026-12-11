"use strict";

const { getDb } = require("../lib/db");
const { verifyToken } = require("../lib/auth");
const { ensureSchema } = require("../lib/schema-ensure");

const headers = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

function response(statusCode, data) {
  return { statusCode, headers, body: JSON.stringify(data) };
}

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers, body: "" };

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

    if (event.httpMethod === "GET") {
      const customersRes = await db.execute({
        sql: `
          SELECT
            u.id AS customer_user_id,
            u.name,
            u.phone,
            p.id AS provider_id,
            p.business_name,
            COUNT(b.id) AS bookings_count,
            MAX(b.appointment_date) AS last_visit,
            pcn.note AS internal_note
          FROM bookings b
          JOIN providers p ON p.id = b.provider_id
          JOIN users u ON u.id = b.customer_user_id
          LEFT JOIN provider_customer_notes pcn
            ON pcn.provider_id = p.id AND pcn.customer_user_id = u.id
          WHERE p.owner_user_id = ?
          GROUP BY p.id, u.id
          ORDER BY last_visit DESC
        `,
        args: [userId],
      });

      const bookingsRes = await db.execute({
        sql: `
          SELECT b.id, b.customer_user_id, b.provider_id, b.appointment_date, b.start_time, b.status, s.name AS service_name, s.price, s.currency
          FROM bookings b
          JOIN providers p ON p.id = b.provider_id
          LEFT JOIN services s ON s.id = b.service_id
          WHERE p.owner_user_id = ?
          ORDER BY b.appointment_date DESC, b.start_time DESC
          LIMIT 500
        `,
        args: [userId],
      });

      const byPair = new Map();
      for (const bk of bookingsRes.rows) {
        const key = `${bk.provider_id}:${bk.customer_user_id}`;
        if (!byPair.has(key)) byPair.set(key, []);
        byPair.get(key).push(bk);
      }

      return response(200, {
        customers: customersRes.rows.map((c) => ({
          customer_user_id: Number(c.customer_user_id),
          provider_id: Number(c.provider_id),
          business_name: c.business_name,
          name: c.name,
          phone: c.phone,
          bookings_count: Number(c.bookings_count || 0),
          last_visit: c.last_visit,
          internal_note: c.internal_note || "",
          bookings: byPair.get(`${c.provider_id}:${c.customer_user_id}`) || [],
        })),
      });
    }

    if (event.httpMethod === "POST") {
      let body = {};
      try {
        body = JSON.parse(event.body || "{}");
      } catch {
        return response(400, { message: "بيانات الطلب غير صالحة" });
      }

      const providerId = Number(body.provider_id);
      const customerId = Number(body.customer_user_id);
      const note = String(body.note || "").trim();

      if (!Number.isSafeInteger(providerId) || !Number.isSafeInteger(customerId) || note.length > 1000) {
        return response(400, { message: "تحقق من البيانات المدخلة" });
      }

      const owned = (
        await db.execute({
          sql: "SELECT id FROM providers WHERE id = ? AND owner_user_id = ? LIMIT 1",
          args: [providerId, userId],
        })
      ).rows[0];
      if (!owned) return response(403, { message: "لا تملك صلاحية على هذا النشاط" });

      await db.execute({
        sql: `INSERT INTO provider_customer_notes (provider_id, customer_user_id, note, updated_at)
              VALUES (?, ?, ?, CURRENT_TIMESTAMP)
              ON CONFLICT(provider_id, customer_user_id)
              DO UPDATE SET note = excluded.note, updated_at = CURRENT_TIMESTAMP`,
        args: [providerId, customerId, note],
      });

      return response(200, { message: "تم حفظ الملاحظة الداخلية بنجاح" });
    }

    return response(405, { message: "طريقة الطلب غير مدعومة" });
  } catch (err) {
    console.error("Provider customers error:", err.message);
    return response(500, { message: "تعذر تنفيذ الطلب حاليًا" });
  }
};
