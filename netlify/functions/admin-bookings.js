"use strict";

const { getDb } = require("../lib/db");
const { verifyToken } = require("../lib/auth");
const { ensureSchema } = require("../lib/schema-ensure");
const { logAdminAction, recordBookingHistory, createNotification } = require("../lib/notify");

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
      return response(403, { message: "ليس لديك صلاحية إدارة الحجوزات" });
    }

    const params = event.queryStringParameters || {};

    if (event.httpMethod === "GET") {
      if (params.action === "history" && params.booking_id) {
        const bookingId = Number(params.booking_id);
        const historyRes = await db.execute({
          sql: `SELECT h.id, h.old_status, h.new_status, h.changed_by_role, h.note, h.created_at, u.name AS changed_by_name
                FROM booking_status_history h
                LEFT JOIN users u ON u.id = h.changed_by_user_id
                WHERE h.booking_id = ?
                ORDER BY h.id DESC`,
          args: [bookingId],
        });
        return response(200, { history: historyRes.rows });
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
                customer.name AS customer_name,
                customer.phone AS customer_phone,
                customer.email AS customer_email,
                p.id AS provider_id,
                p.business_name,
                owner.name AS owner_name,
                s.name AS service_name,
                s.price,
                s.currency
              FROM bookings b
              LEFT JOIN users customer ON customer.id = b.customer_user_id
              LEFT JOIN providers p ON p.id = b.provider_id
              LEFT JOIN users owner ON owner.id = p.owner_user_id
              LEFT JOIN services s ON s.id = b.service_id
              ORDER BY b.id DESC
              LIMIT 400`,
        args: [],
      });

      return response(200, { bookings: result.rows });
    }

    if (event.httpMethod === "POST") {
      let body = {};
      try {
        body = JSON.parse(event.body || "{}");
      } catch {
        return response(400, { message: "بيانات الطلب غير صالحة" });
      }

      const bookingId = Number(body.booking_id);
      const newStatus = String(body.status || "");
      const note = String(body.note || "").trim();

      if (!Number.isSafeInteger(bookingId) || bookingId < 1 || !["pending", "confirmed", "completed", "cancelled", "rejected"].includes(newStatus)) {
        return response(400, { message: "بيانات التدخل الإداري غير صالحة" });
      }

      const booking = (
        await db.execute({
          sql: `SELECT b.id, b.status, b.customer_user_id, p.owner_user_id, p.business_name
                FROM bookings b
                LEFT JOIN providers p ON p.id = b.provider_id
                WHERE b.id = ? LIMIT 1`,
          args: [bookingId],
        })
      ).rows[0];

      if (!booking) return response(404, { message: "الحجز غير موجود" });

      await db.execute({
        sql: "UPDATE bookings SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        args: [newStatus, bookingId],
      });

      await recordBookingHistory(db, {
        bookingId,
        oldStatus: booking.status,
        newStatus,
        changedByUserId: adminId,
        changedByRole: "admin",
        note: note || "تدخل إداري",
      });

      const statusLabels = {
        pending: "قيد الانتظار",
        confirmed: "مؤكد",
        completed: "مكتمل",
        cancelled: "ملغي",
        rejected: "مرفوض",
      };

      await Promise.all([
        createNotification(db, {
          userId: Number(booking.customer_user_id),
          role: "customer",
          type: "booking_status",
          title: `تحديث حالة الحجز #${bookingId}`,
          message: `تم تحديث حالة حجزك لدى "${booking.business_name}" إلى: ${statusLabels[newStatus]}.${note ? ` (${note})` : ""}`,
          link: "my-bookings.html",
          relatedId: bookingId,
        }),
        booking.owner_user_id
          ? createNotification(db, {
              userId: Number(booking.owner_user_id),
              role: "provider",
              type: "booking_status",
              title: `تدخل إداري في الحجز #${bookingId}`,
              message: `قامت الإدارة بتغيير حالة الحجز #${bookingId} إلى: ${statusLabels[newStatus]}.`,
              link: "provider-dashboard.html",
              relatedId: bookingId,
            })
          : Promise.resolve(),
        logAdminAction(db, {
          adminUserId: adminId,
          adminName: adminUser.name,
          actionType: "booking_intervention",
          targetType: "booking",
          targetId: bookingId,
          details: `تغيير حالة الحجز #${bookingId} من ${booking.status} إلى ${newStatus}${note ? ` - ${note}` : ""}`,
        }),
      ]);

      return response(200, { message: "تم تحديث حالة الحجز وتسجيل الإجراء بنجاح" });
    }

    return response(405, { message: "طريقة الطلب غير مدعومة" });
  } catch (error) {
    console.error("Admin bookings error:", error.message);
    return response(500, { message: "تعذر تنفيذ العملية حاليًا" });
  }
};
