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

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers, body: "" };
  }
  if (event.httpMethod !== "GET") {
    return response(405, { message: "طريقة الطلب غير مدعومة" });
  }

  const token = verifyToken(event);
  if (!token || !Number.isSafeInteger(Number(token.sub)) || Number(token.sub) <= 0) {
    return response(401, { message: "سجّل الدخول مجددًا" });
  }

  try {
    const db = getDb();
    await ensureSchema(db);

    const account = await db.execute({
      sql: "SELECT role, is_active FROM users WHERE id = ? LIMIT 1",
      args: [Number(token.sub)],
    });
    if (!account.rows[0] || account.rows[0].role !== "admin" || Number(account.rows[0].is_active) === 0) {
      return response(403, { message: "ليس لديك صلاحية عرض سجل عمليات الإدارة" });
    }

    const res = await db.execute({
      sql: `SELECT id, admin_user_id, admin_name, action_type, target_type, target_id, details, created_at
            FROM admin_activity_logs
            ORDER BY id DESC
            LIMIT 250`,
      args: [],
    });

    return response(200, { logs: res.rows });
  } catch (error) {
    console.error("Admin logs error:", error.message);
    return response(500, { message: "تعذر تحميل سجل العمليات حاليًا" });
  }
};
