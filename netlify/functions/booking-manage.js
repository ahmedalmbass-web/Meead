"use strict";

const { getDb } = require("../lib/db");
const { verifyToken } = require("../lib/auth");
const { ensureSchema } = require("../lib/schema-ensure");
const { recordBookingHistory, createNotification } = require("../lib/notify");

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

const VALID_TRANSITIONS = {
  pending: ["confirmed", "rejected", "cancelled"],
  confirmed: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
  rejected: [],
};

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers, body: "" };
  }

  if (!["GET", "POST"].includes(event.httpMethod)) {
    return response(405, { message: "طريقة الطلب غير مدعومة" });
  }

  const token = verifyToken(event);
  if (!token) return response(401, { message: "سجّل الدخول أولًا" });

  try {
    const db = getDb();
    await ensureSchema(db);
    const userId = Number(token.sub);

    if (!Number.isSafeInteger(userId) || userId < 1) {
      return response(401, { message: "جلسة الدخول غير صالحة، سجّل الدخول مجددًا" });
    }

    const userResult = await db.execute({
      sql: "SELECT id, role, is_active FROM users WHERE id = ? LIMIT 1",
      args: [userId],
    });
    const user = userResult.rows[0];
    if (!user) return response(401, { message: "الحساب غير موجود، سجّل الدخول مجددًا" });
    if (user.role !== "provider" || Number(user.is_active) === 0) {
      return response(403, { message: "ليس لديك صلاحية إدارة الحجوزات" });
    }

    const params = event.queryStringParameters || {};

    if (event.httpMethod === "GET") {
      if (params.action === "history" && params.booking_id) {
        const bookingId = Number(params.booking_id);
        const owned = (
          await db.execute({
            sql: `SELECT b.id FROM bookings b JOIN providers p ON p.id = b.provider_id
                  WHERE b.id = ? AND p.owner_user_id = ? LIMIT 1`,
            args: [bookingId, userId],
          })
        ).rows[0];
        if (!owned) return response(403, { message: "لا تملك صلاحية عرض هذا الحجز" });

        const hist = await db.execute({
          sql: `SELECT h.old_status, h.new_status, h.changed_by_role, h.note, h.created_at, u.name AS changed_by_name
                FROM booking_status_history h
                LEFT JOIN users u ON u.id = h.changed_by_user_id
                WHERE h.booking_id = ?
                ORDER BY h.id DESC`,
          args: [bookingId],
        });
        return response(200, { history: hist.rows });
      }

      const result = await db.execute({
        sql: `SELECT
                b.id,
                b.appointment_date,
                b.start_time,
                b.end_time,
                b.status,
                b.customer_notes,
                b.internal_notes,
                b.rejection_reason,
                b.created_at,
                s.name AS service_name,
                s.price,
                s.currency,
                p.id AS provider_id,
                p.business_name,
                u.name AS customer_name,
                u.phone AS customer_phone,
                pp.status AS payment_proof_status,
                pp.reference_number AS payment_reference_number,
                pp.sender_name AS payment_sender_name
              FROM bookings b
              JOIN providers p ON p.id = b.provider_id
              JOIN services s ON s.id = b.service_id
              JOIN users u ON u.id = b.customer_user_id
              LEFT JOIN payment_proofs pp ON pp.booking_id = b.id
              WHERE p.owner_user_id = ?
              ORDER BY b.appointment_date DESC, b.start_time DESC`,
        args: [userId],
      });

      return response(200, { bookings: result.rows });
    }

    let body;
    try {
      body = JSON.parse(event.body || "{}");
    } catch {
      return response(400, { message: "بيانات الطلب غير صالحة" });
    }

    const bookingId = Number(body.booking_id);
    if (!Number.isSafeInteger(bookingId) || bookingId < 1) {
      return response(400, { message: "معرّف الحجز غير صالح" });
    }

    const existing = (
      await db.execute({
        sql: `SELECT b.id, b.status, b.customer_user_id, b.appointment_date, b.start_time,
                     p.business_name, s.name AS service_name
              FROM bookings b
              JOIN providers p ON p.id = b.provider_id
              JOIN services s ON s.id = b.service_id
              WHERE b.id = ? AND p.owner_user_id = ?
              LIMIT 1`,
        args: [bookingId, userId],
      })
    ).rows[0];

    if (!existing) {
      return response(404, { message: "الحجز غير موجود أو لا تملك صلاحية عليه" });
    }

    if (body.action === "save-note") {
      const internalNotes = String(body.internal_notes || "").trim().slice(0, 1000);
      await db.execute({
        sql: "UPDATE bookings SET internal_notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        args: [internalNotes || null, bookingId],
      });
      return response(200, { message: "تم حفظ الملاحظة الداخلية بنجاح" });
    }

    const status = String(body.status || "");
    if (status === "confirmed") {
      const proof = (await db.execute({ sql: "SELECT status FROM payment_proofs WHERE booking_id = ? LIMIT 1", args: [bookingId] })).rows[0];
      if (proof && proof.status !== "verified") {
        return response(409, { message: proof.status === "rejected" ? "تم رفض سند الدفع؛ اطلب من العميل إرسال سند صحيح قبل تأكيد الموعد." : "لا يمكن تأكيد الموعد قبل مراجعة سند التحويل واعتماد استلام المبلغ." });
      }
    }
    const allowed = VALID_TRANSITIONS[existing.status] || [];
    if (!allowed.includes(status)) {
      return response(409, {
        message: "لا يمكن تنفيذ هذا الانتقال في حالة الحجز الحالية",
      });
    }

    const rejectionReason = status === "rejected" ? String(body.rejection_reason || "").trim().slice(0, 500) : null;
    const internalNotes = body.internal_notes !== undefined ? String(body.internal_notes || "").trim().slice(0, 1000) : undefined;

    if (internalNotes !== undefined) {
      await db.execute({
        sql: "UPDATE bookings SET status = ?, rejection_reason = COALESCE(?, rejection_reason), internal_notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        args: [status, rejectionReason, internalNotes || null, bookingId],
      });
    } else {
      await db.execute({
        sql: "UPDATE bookings SET status = ?, rejection_reason = COALESCE(?, rejection_reason), updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        args: [status, rejectionReason, bookingId],
      });
    }

    await recordBookingHistory(db, {
      bookingId,
      oldStatus: existing.status,
      newStatus: status,
      changedByUserId: userId,
      changedByRole: "provider",
      note: rejectionReason || body.note || "",
    });

    const msgMap = {
      confirmed: {
        title: `تم قبول وتأكيد حجزك #${bookingId}`,
        msg: `أكد "${existing.business_name}" موعدك لخدمة (${existing.service_name}) بتاريخ ${existing.appointment_date} الساعة ${existing.start_time}.`,
      },
      rejected: {
        title: `تم رفض الحجز #${bookingId}`,
        msg: `نعتذر، رفض "${existing.business_name}" طلب الحجز #${bookingId}.${rejectionReason ? ` السبب: ${rejectionReason}` : ""}`,
      },
      cancelled: {
        title: `تم إلغاء الحجز #${bookingId}`,
        msg: `تم إلغاء حجزك لدى "${existing.business_name}" بتاريخ ${existing.appointment_date}.`,
      },
      completed: {
        title: `اكتمل موعدك #${bookingId} — شاركنا تقييمك`,
        msg: `تم تسجيل اكتمال موعدك لدى "${existing.business_name}". يمكنك الآن تقييم الخدمة من صفحة حجوزاتي.`,
      },
    };

    const notif = msgMap[status];
    if (notif) {
      await createNotification(db, {
        userId: Number(existing.customer_user_id),
        role: "customer",
        type: `booking_${status}`,
        title: notif.title,
        message: notif.msg,
        link: "my-bookings.html",
        relatedId: bookingId,
      });
    }

    return response(200, {
      message: "تم تحديث حالة الحجز بنجاح",
      booking_id: bookingId,
      status,
    });
  } catch (error) {
    console.error("Booking management error:", error.message);
    return response(500, { message: "تعذر تحديث الحجز حاليًا" });
  }
};
