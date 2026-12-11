"use strict";

const { getDb } = require("../lib/db");
const { verifyToken } = require("../lib/auth");
const { ensureSchema } = require("../lib/schema-ensure");
const { createNotification } = require("../lib/notify");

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
      const [reviewsRes, summaryRes] = await Promise.all([
        db.execute({
          sql: `
            SELECT r.id, r.booking_id, r.rating, r.comment, r.created_at,
                   u.name AS customer_name, p.business_name, s.name AS service_name,
                   rr.reply_text, rr.updated_at AS reply_updated_at
            FROM reviews r
            JOIN providers p ON p.id = r.provider_id
            LEFT JOIN users u ON u.id = r.customer_user_id
            LEFT JOIN services s ON s.id = r.service_id
            LEFT JOIN review_replies rr ON rr.review_id = r.id
            WHERE p.owner_user_id = ?
            ORDER BY r.id DESC
          `,
          args: [userId],
        }),
        db.execute({
          sql: `
            SELECT COUNT(r.id) AS total, ROUND(AVG(r.rating), 1) AS avg_rating
            FROM reviews r
            JOIN providers p ON p.id = r.provider_id
            WHERE p.owner_user_id = ?
          `,
          args: [userId],
        }),
      ]);

      return response(200, {
        total_reviews: Number(summaryRes.rows[0]?.total || 0),
        avg_rating: Number(summaryRes.rows[0]?.avg_rating || 0),
        reviews: reviewsRes.rows.map((r) => ({ ...r, id: Number(r.id), rating: Number(r.rating) })),
      });
    }

    if (event.httpMethod === "POST") {
      let body = {};
      try {
        body = JSON.parse(event.body || "{}");
      } catch {
        return response(400, { message: "بيانات الطلب غير صالحة" });
      }

      const reviewId = Number(body.review_id);
      const replyText = String(body.reply_text || "").trim();
      if (!Number.isSafeInteger(reviewId) || reviewId < 1 || replyText.length < 2 || replyText.length > 1000) {
        return response(400, { message: "تحقق من نص الرد (بين حرفين و1000 حرف)" });
      }

      const rev = (
        await db.execute({
          sql: `SELECT r.id, r.customer_user_id, p.business_name
                FROM reviews r
                JOIN providers p ON p.id = r.provider_id
                WHERE r.id = ? AND p.owner_user_id = ?
                LIMIT 1`,
          args: [reviewId, userId],
        })
      ).rows[0];

      if (!rev) return response(403, { message: "لا تملك صلاحية الرد على هذا التقييم" });

      await db.execute({
        sql: `INSERT INTO review_replies (review_id, provider_user_id, reply_text)
              VALUES (?, ?, ?)
              ON CONFLICT(review_id)
              DO UPDATE SET reply_text = excluded.reply_text, updated_at = CURRENT_TIMESTAMP`,
        args: [reviewId, userId, replyText],
      });

      await createNotification(db, {
        userId: Number(rev.customer_user_id),
        role: "customer",
        type: "review_reply",
        title: `رد جديد من ${rev.business_name}`,
        message: `رد صاحب النشاط على تقييمك: "${replyText.slice(0, 80)}"`,
        link: "my-bookings.html",
        relatedId: reviewId,
      });

      return response(200, { message: "تم حفظ ردك على التقييم بنجاح" });
    }

    return response(405, { message: "طريقة الطلب غير مدعومة" });
  } catch (err) {
    console.error("Provider reviews error:", err.message);
    return response(500, { message: "تعذر تنفيذ الطلب حاليًا" });
  }
};
