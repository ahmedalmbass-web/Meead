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
  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers, body: "" };
  }

  if (!["GET", "POST"].includes(event.httpMethod)) {
    return response(405, { message: "طريقة الطلب غير مدعومة" });
  }

  const token = verifyToken(event);
  if (!token || !Number.isSafeInteger(Number(token.sub))) {
    return response(401, { message: "سجّل الدخول أولًا" });
  }

  const customerId = Number(token.sub);

  try {
    const db = getDb();
    await ensureSchema(db);

    if (event.httpMethod === "GET") {
      const res = await db.execute({
        sql: `
          SELECT r.id, r.booking_id, r.rating, r.comment, r.created_at, r.updated_at,
                 p.id AS provider_id, p.business_name, s.name AS service_name,
                 rr.reply_text, rr.updated_at AS reply_updated_at
          FROM reviews r
          JOIN providers p ON p.id = r.provider_id
          LEFT JOIN services s ON s.id = r.service_id
          LEFT JOIN review_replies rr ON rr.review_id = r.id
          WHERE r.customer_user_id = ?
          ORDER BY r.id DESC
        `,
        args: [customerId],
      });
      return response(200, { reviews: res.rows });
    }

    let body;
    try {
      body = JSON.parse(event.body || "{}");
    } catch {
      return response(400, { message: "بيانات الطلب غير صالحة" });
    }

    const rating = Number(body.rating);
    const comment = typeof body.comment === "string" ? body.comment.trim() : "";

    if (!Number.isInteger(rating) || rating < 1 || rating > 5 || comment.length > 1000) {
      return response(400, { message: "تحقق من التقييم (1 إلى 5) والتعليق" });
    }

    if (body.action === "update") {
      const reviewId = Number(body.review_id);
      if (!Number.isSafeInteger(reviewId) || reviewId < 1) {
        return response(400, { message: "معرّف التقييم غير صالح" });
      }
      const res = await db.execute({
        sql: "UPDATE reviews SET rating = ?, comment = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND customer_user_id = ?",
        args: [rating, comment || null, reviewId, customerId],
      });
      if (Number(res.rowsAffected) === 0) {
        return response(404, { message: "التقييم غير موجود أو لا يخص حسابك" });
      }
      return response(200, { message: "تم تحديث تقييمك بنجاح" });
    }

    const bookingId = Number(body.booking_id);
    if (!Number.isSafeInteger(bookingId) || bookingId < 1) {
      return response(400, { message: "تحقق من رقم الحجز والتقييم والتعليق" });
    }

    const booking = await db.execute({
      sql: `SELECT b.id, b.customer_user_id, b.provider_id, b.service_id, p.owner_user_id, p.business_name
            FROM bookings b
            JOIN providers p ON p.id = b.provider_id
            WHERE b.id = ?
              AND b.customer_user_id = ?
              AND b.status = 'completed'`,
      args: [bookingId, customerId],
    });

    if (!booking.rows.length) {
      return response(403, { message: "يمكنك تقييم حجز مكتمل يخص حسابك فقط" });
    }

    const existing = await db.execute({
      sql: "SELECT id FROM reviews WHERE booking_id = ?",
      args: [bookingId],
    });

    if (existing.rows.length) {
      return response(409, { message: "سبق لك تقييم هذا الحجز" });
    }

    const b = booking.rows[0];
    await db.execute({
      sql: `INSERT INTO reviews (
              booking_id, customer_user_id, provider_id, service_id, rating, comment
            )
            VALUES (?, ?, ?, ?, ?, ?)`,
      args: [b.id, customerId, b.provider_id, b.service_id, rating, comment || null],
    });

    if (b.owner_user_id) {
      await createNotification(db, {
        userId: Number(b.owner_user_id),
        role: "provider",
        type: "new_review",
        title: `تقييم جديد (${rating} ★)`,
        message: `حصل نشاط "${b.business_name}" على تقييم جديد للحجز #${bookingId}.`,
        link: "provider-dashboard.html",
        relatedId: bookingId,
      });
    }

    return response(201, { message: "تم حفظ تقييمك بنجاح" });
  } catch (error) {
    if (String(error.message).includes("UNIQUE constraint failed")) {
      return response(409, { message: "سبق تقييم هذا الحجز" });
    }
    console.error("Review creation error:", error.message);
    return response(500, { message: "تعذر حفظ التقييم حاليًا" });
  }
};
