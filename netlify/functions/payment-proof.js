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
const json = (statusCode, data) => ({ statusCode, headers, body: JSON.stringify(data) });
const positive = (v) => Number.isSafeInteger(Number(v)) && Number(v) > 0 ? Number(v) : null;

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers, body: "" };
  if (!["GET", "POST"].includes(event.httpMethod)) return json(405, { message: "طريقة الطلب غير مدعومة" });
  const token = verifyToken(event);
  if (!token) return json(401, { message: "سجّل الدخول أولًا" });

  try {
    const db = getDb();
    await ensureSchema(db);
    const userId = positive(token.sub);
    if (!userId) return json(401, { message: "جلسة الدخول غير صالحة" });

    if (event.httpMethod === "GET") {
      const bookingId = positive(event.queryStringParameters?.booking_id);
      if (!bookingId) return json(400, { message: "رقم الحجز غير صالح" });
      const row = (await db.execute({
        sql: `SELECT pp.id, pp.mime_type, pp.image_data, pp.reference_number, pp.sender_name, pp.status, pp.review_note
              FROM payment_proofs pp JOIN bookings b ON b.id = pp.booking_id
              JOIN providers p ON p.id = b.provider_id
              WHERE pp.booking_id = ? AND p.owner_user_id = ? LIMIT 1`,
        args: [bookingId, userId],
      })).rows[0];
      if (!row) return json(404, { message: "لا يوجد سند لهذا الحجز" });
      return json(200, { proof: { id: Number(row.id), data_url: `data:${row.mime_type};base64,${row.image_data}`, reference_number: row.reference_number, sender_name: row.sender_name, status: row.status, review_note: row.review_note } });
    }

    let body;
    try { body = JSON.parse(event.body || "{}"); } catch { return json(400, { message: "بيانات الطلب غير صالحة" }); }
    const bookingId = positive(body.booking_id);
    if (!bookingId) return json(400, { message: "رقم الحجز غير صالح" });

    if (body.action === "upload") {
      const owned = (await db.execute({
        sql: `SELECT b.id, b.status, b.customer_user_id, b.provider_id FROM bookings b WHERE b.id = ? AND b.customer_user_id = ? LIMIT 1`,
        args: [bookingId, userId],
      })).rows[0];
      if (!owned) return json(404, { message: "الحجز غير موجود أو لا يخص حسابك" });
      if (owned.status !== "pending") return json(409, { message: "لا يمكن رفع سند لهذا الحجز في حالته الحالية" });
      const mime = String(body.mime_type || "");
      if (!["image/jpeg", "image/png", "image/webp"].includes(mime)) return json(400, { message: "صيغة الصورة غير مدعومة" });
      const b64 = String(body.image_base64 || "").replace(/^data:[^;]+;base64,/, "");
      if (!b64 || b64.length > 1400000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return json(413, { message: "حجم السند كبير أو بيانات الصورة غير صالحة (الحد الأقصى 1 ميجابايت)" });
      const bytes = Buffer.from(b64, "base64");
      if (!bytes.length || bytes.length > 1024 * 1024) return json(413, { message: "الحد الأقصى لصورة السند 1 ميجابايت" });
      const valid = (mime === "image/jpeg" && bytes[0] === 0xff && bytes[1] === 0xd8) || (mime === "image/png" && bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) || (mime === "image/webp" && bytes.toString("ascii",8,12) === "WEBP");
      if (!valid) return json(400, { message: "محتوى الصورة لا يطابق صيغتها" });
      await db.execute({
        sql: `INSERT INTO payment_proofs (booking_id, customer_user_id, provider_id, mime_type, image_data, reference_number, sender_name, status)
              VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')
              ON CONFLICT(booking_id) DO UPDATE SET mime_type=excluded.mime_type, image_data=excluded.image_data,
              reference_number=excluded.reference_number, sender_name=excluded.sender_name, status='pending', review_note=NULL, updated_at=CURRENT_TIMESTAMP`,
        args: [bookingId, userId, Number(owned.provider_id), mime, b64, String(body.reference_number || "").slice(0,100), String(body.sender_name || "").slice(0,120)],
      });
      return json(201, { message: "تم إرسال سند التحويل لصاحب النشاط، بانتظار مراجعته" });
    }

    if (body.action === "review") {
      const status = String(body.status || "");
      if (!["verified", "rejected"].includes(status)) return json(400, { message: "قرار المراجعة غير صالح" });
      const owned = (await db.execute({
        sql: `SELECT pp.id FROM payment_proofs pp JOIN providers p ON p.id = pp.provider_id
              WHERE pp.booking_id = ? AND p.owner_user_id = ? LIMIT 1`,
        args: [bookingId, userId],
      })).rows[0];
      if (!owned) return json(404, { message: "السند غير موجود أو لا تملك صلاحية مراجعته" });
      await db.execute({ sql: `UPDATE payment_proofs SET status = ?, review_note = ?, reviewed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE booking_id = ?`, args: [status, String(body.review_note || "").slice(0,500) || null, bookingId] });
      return json(200, { message: status === "verified" ? "تم اعتماد استلام المبلغ" : "تم رفض إثبات الدفع" });
    }
    return json(400, { message: "الإجراء غير معروف" });
  } catch (err) {
    console.error("payment-proof error:", err);
    return json(500, { message: "تعذر معالجة إثبات الدفع حاليًا" });
  }
};
