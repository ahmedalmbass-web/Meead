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
  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers, body: "" };
  }

  const token = verifyToken(event);
  if (!token || !Number.isSafeInteger(Number(token.sub)) || Number(token.sub) <= 0) {
    return response(401, { message: "سجّل الدخول أولًا" });
  }

  const userId = Number(token.sub);

  try {
    const db = getDb();
    await ensureSchema(db);

    const userRes = await db.execute({
      sql: "SELECT id, role, is_active FROM users WHERE id = ? LIMIT 1",
      args: [userId],
    });
    const user = userRes.rows[0];
    if (!user || Number(user.is_active) === 0) {
      return response(403, { message: "الحساب غير نشط" });
    }

    if (event.httpMethod === "GET") {
      const limit = Math.min(100, Math.max(10, Number(event.queryStringParameters?.limit) || 40));
      const [itemsRes, countRes] = await Promise.all([
        db.execute({
          sql: `SELECT id, type, title, message, link, related_id, is_read, created_at
                FROM notifications
                WHERE user_id = ?
                ORDER BY id DESC
                LIMIT ?`,
          args: [userId, limit],
        }),
        db.execute({
          sql: "SELECT COUNT(*) AS unread FROM notifications WHERE user_id = ? AND is_read = 0",
          args: [userId],
        }),
      ]);

      return response(200, {
        unread_count: Number(countRes.rows[0]?.unread || 0),
        notifications: itemsRes.rows.map((r) => ({
          id: Number(r.id),
          type: r.type,
          title: r.title,
          message: r.message,
          link: r.link || "",
          related_id: r.related_id ? Number(r.related_id) : null,
          is_read: Number(r.is_read) === 1,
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

      const action = event.queryStringParameters?.action || body.action || "";

      if (action === "mark-read") {
        const notifId = Number(body.id);
        if (!Number.isSafeInteger(notifId) || notifId < 1) {
          return response(400, { message: "معرّف الإشعار غير صالح" });
        }
        await db.execute({
          sql: "UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?",
          args: [notifId, userId],
        });
        return response(200, { message: "تم تحديد الإشعار كمقروء" });
      }

      if (action === "mark-all-read") {
        await db.execute({
          sql: "UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0",
          args: [userId],
        });
        return response(200, { message: "تم تحديد جميع الإشعارات كمقروءة" });
      }

      return response(400, { message: "إجراء غير مدعوم" });
    }

    return response(405, { message: "طريقة الطلب غير مدعومة" });
  } catch (err) {
    console.error("Notifications API error:", err.message);
    return response(500, { message: "تعذر تحميل الإشعارات حاليًا" });
  }
};
