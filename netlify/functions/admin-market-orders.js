"use strict";

const { getDb } = require("../lib/db");
const { verifyToken } = require("../lib/auth");
const { ensureSchema } = require("../lib/schema-ensure");
const { logAdminAction, createNotification } = require("../lib/notify");

const headers = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};
const response = (statusCode, data) => ({ statusCode, headers, body: JSON.stringify(data) });
const labels = { pending: "قيد المراجعة", accepted: "مقبول", rejected: "مرفوض", completed: "مكتمل", cancelled: "ملغي" };

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers, body: "" };
  if (!["GET", "POST"].includes(event.httpMethod)) return response(405, { message: "طريقة الطلب غير مدعومة" });
  const token = verifyToken(event);
  const adminId = Number(token?.sub);
  if (!Number.isSafeInteger(adminId) || adminId < 1) return response(401, { message: "سجّل الدخول مجددًا" });

  try {
    const db = getDb();
    await ensureSchema(db);
    const adminResult = await db.execute({
      sql: "SELECT id, name FROM users WHERE id = ? AND role = 'admin' AND is_active = 1 LIMIT 1",
      args: [adminId],
    });
    const admin = adminResult.rows[0];
    if (!admin) return response(403, { message: "ليس لديك صلاحية إدارة طلبات السوق" });

    if (event.httpMethod === "GET") {
      const requestedStatus = String(event.queryStringParameters?.status || "");
      const validStatus = Object.prototype.hasOwnProperty.call(labels, requestedStatus);
      const result = await db.execute({
        sql: `SELECT o.id, o.product_id, o.product_name, o.unit_price, o.currency, o.quantity,
                     o.total_price, o.buyer_name, o.buyer_phone, o.delivery_address, o.notes,
                     o.status, o.created_at, o.updated_at, p.business_name,
                     buyer.name AS customer_account_name, buyer.phone AS customer_account_phone,
                     owner.name AS provider_owner_name, owner.phone AS provider_owner_phone
              FROM marketplace_orders o
              JOIN providers p ON p.id = o.provider_id
              JOIN users buyer ON buyer.id = o.customer_user_id
              JOIN users owner ON owner.id = p.owner_user_id
              ${validStatus ? "WHERE o.status = ?" : ""}
              ORDER BY CASE o.status WHEN 'pending' THEN 0 ELSE 1 END, o.id DESC
              LIMIT 400`,
        args: validStatus ? [requestedStatus] : [],
      });
      return response(200, { orders: result.rows, statuses: labels });
    }

    let body;
    try { body = JSON.parse(event.body || "{}"); }
    catch { return response(400, { message: "بيانات الطلب غير صالحة" }); }
    const orderId = Number(body.order_id);
    const status = String(body.status || "");
    const note = String(body.note || "").trim();
    if (!Number.isSafeInteger(orderId) || orderId < 1 ||
        !["accepted", "rejected", "completed", "cancelled"].includes(status) || note.length > 500) {
      return response(400, { message: "تحقق من رقم الطلب والحالة والملاحظة" });
    }

    const orderResult = await db.execute({
      sql: `SELECT o.id, o.status, o.product_name, o.customer_user_id, p.owner_user_id, p.business_name
            FROM marketplace_orders o JOIN providers p ON p.id = o.provider_id
            WHERE o.id = ? LIMIT 1`,
      args: [orderId],
    });
    const order = orderResult.rows[0];
    if (!order) return response(404, { message: "طلب السوق غير موجود" });
    if (order.status === status) return response(200, { message: "الطلب بالفعل بهذه الحالة", status });

    const allowed = {
      pending: ["accepted", "rejected", "cancelled"],
      accepted: ["completed", "cancelled"],
      rejected: [], completed: [], cancelled: [],
    };
    if (!allowed[order.status]?.includes(status)) {
      return response(409, { message: `لا يمكن تغيير الطلب من ${labels[order.status] || order.status} إلى ${labels[status]}` });
    }

    await db.execute({
      sql: "UPDATE marketplace_orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      args: [status, orderId],
    });
    await Promise.all([
      createNotification(db, {
        userId: Number(order.customer_user_id), role: "customer", type: "market_order_admin",
        title: `تحديث طلب السوق #${orderId}`,
        message: `تم تحديث طلبك رقم #${orderId} إلى: ${labels[status]}.${note ? ` ملاحظة الإدارة: ${note}` : ""}`,
        link: "market-orders.html", relatedId: orderId,
      }),
      createNotification(db, {
        userId: Number(order.owner_user_id), role: "provider", type: "market_order_admin",
        title: `تدخل الإدارة في طلب السوق #${orderId}`,
        message: `غيّرت الإدارة حالة الطلب إلى: ${labels[status]}.${note ? ` الملاحظة: ${note}` : ""}`,
        link: "provider-dashboard.html", relatedId: orderId,
      }),
      logAdminAction(db, {
        adminUserId: adminId, adminName: admin.name, actionType: "market_order_status",
        targetType: "marketplace_order", targetId: orderId,
        details: `طلب #${orderId} (${order.product_name} / ${order.business_name}): ${labels[order.status]} ← ${labels[status]}${note ? ` — ${note}` : ""}`,
      }),
    ]);
    return response(200, { message: "تم تحديث حالة الطلب وإشعار الأطراف وتسجيل العملية", status });
  } catch (error) {
    console.error("Admin market orders error:", error.message);
    return response(500, { message: "تعذر إدارة طلبات السوق حاليًا" });
  }
};
