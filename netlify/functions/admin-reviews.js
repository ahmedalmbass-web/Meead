"use strict";

const { getDb } = require("../lib/db");
const { verifyToken } = require("../lib/auth");
const { ensureSchema } = require("../lib/schema-ensure");
const { logAdminAction } = require("../lib/notify");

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
  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers, body: "" };
  }

  const token = verifyToken(event);
  if (!token || !Number.isSafeInteger(Number(token.sub)) || Number(token.sub) <= 0) {
    return response(401, { message: "سجّل الدخول مجددًا" });
  }

  const adminId = Number(token.sub);

  try {
    const db = getDb();
    await ensureSchema(db);

    const account = await db.execute({
      sql: "SELECT id, name, role, is_active FROM users WHERE id = ? LIMIT 1",
      args: [adminId],
    });
    const adminUser = account.rows[0];
    if (!adminUser || adminUser.role !== "admin" || Number(adminUser.is_active) === 0) {
      return response(403, { message: "ليس لديك صلاحية إدارة التقييمات" });
    }

    if (event.httpMethod === "GET") {
      const [reviewsRes, averagesRes] = await Promise.all([
        db.execute(`
          SELECT r.id, r.booking_id, r.rating, r.comment, r.created_at,
                 u.name AS customer_name, p.id AS provider_id, p.business_name,
                 s.name AS service_name, rr.reply_text
          FROM reviews r
          LEFT JOIN users u ON u.id = r.customer_user_id
          LEFT JOIN providers p ON p.id = r.provider_id
          LEFT JOIN services s ON s.id = r.service_id
          LEFT JOIN review_replies rr ON rr.review_id = r.id
          ORDER BY r.id DESC
          LIMIT 300
        `),
        db.execute(`
          SELECT p.id, p.business_name, COUNT(r.id) AS total_reviews, ROUND(AVG(r.rating), 2) AS avg_rating
          FROM providers p
          LEFT JOIN reviews r ON r.provider_id = p.id
          GROUP BY p.id
          HAVING total_reviews > 0
          ORDER BY avg_rating DESC, total_reviews DESC
        `),
      ]);

      return response(200, {
        reviews: reviewsRes.rows.map((r) => ({ ...r, id: Number(r.id), rating: Number(r.rating) })),
        provider_averages: averagesRes.rows.map((a) => ({
          id: Number(a.id),
          business_name: a.business_name,
          total_reviews: Number(a.total_reviews),
          avg_rating: Number(a.avg_rating || 0),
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

      if (body.action === "delete") {
        const reviewId = Number(body.review_id);
        if (!Number.isSafeInteger(reviewId) || reviewId < 1) {
          return response(400, { message: "معرّف التقييم غير صالح" });
        }

        const existing = (await db.execute({ sql: "SELECT id, comment, rating FROM reviews WHERE id = ? LIMIT 1", args: [reviewId] })).rows[0];
        if (!existing) return response(404, { message: "التقييم غير موجود" });

        await db.execute({ sql: "DELETE FROM reviews WHERE id = ?", args: [reviewId] });
        await logAdminAction(db, {
          adminUserId: adminId,
          adminName: adminUser.name,
          actionType: "delete_review",
          targetType: "review",
          targetId: reviewId,
          details: `حذف تقييم مخالف #${reviewId} (${existing.rating} نجوم)`,
        });
        return response(200, { message: "تم حذف التقييم بنجاح" });
      }

      return response(400, { message: "إجراء غير مدعوم" });
    }

    return response(405, { message: "طريقة الطلب غير مدعومة" });
  } catch (error) {
    console.error("Admin reviews error:", error.message);
    return response(500, { message: "تعذر تنفيذ العملية حاليًا" });
  }
};
