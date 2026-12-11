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

    if (event.httpMethod === "GET") {
      const res = await db.execute({
        sql: `
          SELECT f.id AS favorite_id, f.provider_id, f.created_at,
                 p.business_name, p.category, p.city, p.district, p.image_url, p.phone,
                 (SELECT ROUND(AVG(r.rating), 1) FROM reviews r WHERE r.provider_id = p.id) AS avg_rating,
                 (SELECT COUNT(*) FROM reviews r WHERE r.provider_id = p.id) AS reviews_count
          FROM favorites f
          JOIN providers p ON p.id = f.provider_id
          WHERE f.customer_user_id = ?
            AND p.is_published = 1
          ORDER BY f.id DESC
        `,
        args: [userId],
      });

      return response(200, {
        favorites: res.rows.map((r) => ({
          favorite_id: Number(r.favorite_id),
          provider_id: Number(r.provider_id),
          business_name: r.business_name,
          category: r.category,
          city: r.city,
          district: r.district || "",
          image_url: r.image_url || "",
          phone: r.phone || "",
          avg_rating: r.avg_rating ? Number(r.avg_rating) : 0,
          reviews_count: Number(r.reviews_count || 0),
          created_at: r.created_at,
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
      const action = body.action || "toggle";
      if (!Number.isSafeInteger(providerId) || providerId < 1) {
        return response(400, { message: "معرّف النشاط غير صالح" });
      }

      const existing = (
        await db.execute({
          sql: "SELECT id FROM favorites WHERE customer_user_id = ? AND provider_id = ? LIMIT 1",
          args: [userId, providerId],
        })
      ).rows[0];

      if (action === "remove" || (action === "toggle" && existing)) {
        await db.execute({
          sql: "DELETE FROM favorites WHERE customer_user_id = ? AND provider_id = ?",
          args: [userId, providerId],
        });
        return response(200, { favorited: false, message: "تمت الإزالة من المفضلة" });
      }

      const prov = (
        await db.execute({ sql: "SELECT id FROM providers WHERE id = ? AND is_published = 1 LIMIT 1", args: [providerId] })
      ).rows[0];
      if (!prov) return response(404, { message: "النشاط غير موجود" });

      await db.execute({
        sql: "INSERT OR IGNORE INTO favorites (customer_user_id, provider_id) VALUES (?, ?)",
        args: [userId, providerId],
      });
      return response(200, { favorited: true, message: "تمت الإضافة إلى المفضلة" });
    }

    return response(405, { message: "طريقة الطلب غير مدعومة" });
  } catch (err) {
    console.error("Favorites API error:", err.message);
    return response(500, { message: "تعذر تنفيذ الطلب حاليًا" });
  }
};
