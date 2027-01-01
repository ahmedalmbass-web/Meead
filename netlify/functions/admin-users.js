"use strict";

const { getDb } = require("../lib/db");
const { verifyToken } = require("../lib/auth");
const { ensureSchema } = require("../lib/schema-ensure");
const { logAdminAction, createNotification } = require("../lib/notify");

const headers = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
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
      return response(403, { message: "ليس لديك صلاحية للوصول إلى إدارة المستخدمين" });
    }

    const params = event.queryStringParameters || {};

    if (event.httpMethod === "GET") {
      if (params.action === "detail" && params.id) {
        const targetId = Number(params.id);
        if (!Number.isSafeInteger(targetId) || targetId < 1) {
          return response(400, { message: "معرّف المستخدم غير صالح" });
        }

        const userRow = (
          await db.execute({
            sql: "SELECT id, name, email, phone, role, is_active, approval_status, email_verified_at, created_at FROM users WHERE id = ? LIMIT 1",
            args: [targetId],
          })
        ).rows[0];
        if (!userRow) return response(404, { message: "المستخدم غير موجود" });

        const [providersRes, servicesRes, bookingsRes, reviewsRes] = await Promise.all([
          db.execute({
            sql: "SELECT id, business_name, category, city, phone, is_published, approval_status, created_at FROM providers WHERE owner_user_id = ? ORDER BY id DESC",
            args: [targetId],
          }),
          db.execute({
            sql: `SELECT s.id, s.name, s.price, s.currency, s.duration_minutes, s.is_active, p.business_name
                  FROM services s JOIN providers p ON p.id = s.provider_id
                  WHERE p.owner_user_id = ? ORDER BY s.id DESC`,
            args: [targetId],
          }),
          db.execute({
            sql: `SELECT b.id, b.appointment_date, b.start_time, b.status, s.name AS service_name, s.price, s.currency,
                         p.business_name, cu.name AS customer_name
                  FROM bookings b
                  LEFT JOIN services s ON s.id = b.service_id
                  LEFT JOIN providers p ON p.id = b.provider_id
                  LEFT JOIN users cu ON cu.id = b.customer_user_id
                  WHERE b.customer_user_id = ? OR p.owner_user_id = ?
                  ORDER BY b.appointment_date DESC, b.start_time DESC
                  LIMIT 100`,
            args: [targetId, targetId],
          }),
          db.execute({
            sql: `SELECT r.id, r.rating, r.comment, r.created_at, p.business_name, cu.name AS customer_name
                  FROM reviews r
                  LEFT JOIN providers p ON p.id = r.provider_id
                  LEFT JOIN users cu ON cu.id = r.customer_user_id
                  WHERE r.customer_user_id = ? OR p.owner_user_id = ?
                  ORDER BY r.id DESC
                  LIMIT 50`,
            args: [targetId, targetId],
          }),
        ]);

        return response(200, {
          user: {
            ...userRow,
            id: Number(userRow.id),
            is_active: Number(userRow.is_active ?? 1),
          },
          providers: providersRes.rows,
          services: servicesRes.rows,
          bookings: bookingsRes.rows,
          reviews: reviewsRes.rows,
        });
      }

      const roleFilter = ["customer", "provider", "admin"].includes(params.role) ? params.role : null;
      const where = roleFilter ? "WHERE u.role = ?" : "";
      const args = roleFilter ? [roleFilter] : [];

      const result = await db.execute({
        sql: `SELECT u.id, u.name, u.email, u.phone, u.role,
                     COALESCE(u.is_active, 1) AS is_active,
                     COALESCE(u.approval_status, 'approved') AS approval_status,
                     u.created_at,
                     (SELECT COUNT(*) FROM bookings b WHERE b.customer_user_id = u.id) AS customer_bookings_count,
                     (SELECT COUNT(*) FROM providers p WHERE p.owner_user_id = u.id) AS providers_count,
                     (SELECT COUNT(*) FROM bookings b2 JOIN providers p2 ON p2.id = b2.provider_id WHERE p2.owner_user_id = u.id) AS provider_bookings_count,
                     (SELECT COUNT(*) FROM reviews r WHERE r.customer_user_id = u.id) AS reviews_count
              FROM users u
              ${where}
              ORDER BY u.id DESC
              LIMIT 300`,
        args,
      });

      return response(200, {
        users: result.rows.map((row) => ({
          id: Number(row.id),
          name: row.name,
          email: row.email,
          phone: row.phone,
          role: row.role,
          is_active: Number(row.is_active),
          approval_status: row.approval_status,
          created_at: row.created_at,
          customer_bookings_count: Number(row.customer_bookings_count || 0),
          providers_count: Number(row.providers_count || 0),
          provider_bookings_count: Number(row.provider_bookings_count || 0),
          reviews_count: Number(row.reviews_count || 0),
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

      const action = body.action || "";
      const targetId = Number(body.user_id);
      if (!Number.isSafeInteger(targetId) || targetId < 1) {
        return response(400, { message: "معرّف المستخدم غير صالح" });
      }

      const existing = (
        await db.execute({
          sql: "SELECT id, name, email, role, is_active FROM users WHERE id = ? LIMIT 1",
          args: [targetId],
        })
      ).rows[0];
      if (!existing) return response(404, { message: "المستخدم غير موجود" });

      if (action === "toggle-active") {
        if (targetId === adminId) {
          return response(400, { message: "لا يمكنك تعطيل حسابك الحالي" });
        }
        const nextActive = Number(body.is_active) ? 1 : 0;
        await db.execute({
          sql: "UPDATE users SET is_active = ? WHERE id = ?",
          args: [nextActive, targetId],
        });
        await logAdminAction(db, {
          adminUserId: adminId,
          adminName: adminUser.name,
          actionType: nextActive ? "enable_user" : "disable_user",
          targetType: "user",
          targetId,
          details: `${nextActive ? "تفعيل" : "تعطيل"} حساب: ${existing.name} (${existing.email})`,
        });
        return response(200, { message: nextActive ? "تم تفعيل الحساب بنجاح" : "تم تعطيل الحساب بنجاح" });
      }

      if (action === "approve") {
        const status = body.approval_status === "rejected" ? "rejected" : "approved";
        await db.execute({
          sql: "UPDATE users SET approval_status = ?, is_active = ? WHERE id = ?",
          args: [status, status === "approved" ? 1 : 0, targetId],
        });
        await createNotification(db, {
          userId: targetId,
          role: existing.role,
          type: "account_approval",
          title: status === "approved" ? "تمت الموافقة على حسابك" : "تم رفض طلب الحساب",
          message: status === "approved" ? "تمت مراجعة حسابك والموافقة عليه من قِبل الإدارة." : "نعتذر، لم تتم الموافقة على طلب الحساب.",
        });
        await logAdminAction(db, {
          adminUserId: adminId,
          adminName: adminUser.name,
          actionType: "approve_user",
          targetType: "user",
          targetId,
          details: `تغيير حالة الموافقة إلى ${status} للحساب: ${existing.name}`,
        });
        return response(200, { message: status === "approved" ? "تمت الموافقة على الحساب" : "تم رفض الحساب" });
      }

      if (action === "update") {
        const name = String(body.name || "").trim();
        const phone = String(body.phone || "").trim();
        const email = String(body.email || "").trim().toLowerCase();
        if (name.length < 2 || name.length > 100 || !/^7[0-9]{8}$/.test(phone) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          return response(400, { message: "تحقق من صحة الاسم والبريد ورقم الهاتف اليمني (9 أرقام تبدأ بـ 7)" });
        }
        await db.execute({
          sql: "UPDATE users SET name = ?, email = ?, phone = ? WHERE id = ?",
          args: [name, email, phone, targetId],
        });
        await logAdminAction(db, {
          adminUserId: adminId,
          adminName: adminUser.name,
          actionType: "update_user",
          targetType: "user",
          targetId,
          details: `تعديل بيانات المستخدم: ${name} (${email})`,
        });
        return response(200, { message: "تم تحديث بيانات المستخدم بنجاح" });
      }

      if (action === "delete") {
        if (targetId === adminId) {
          return response(400, { message: "لا يمكنك حذف حسابك الحالي" });
        }
        // Keep marketplace order records intact: their foreign keys intentionally restrict deletion.
        const marketOrders = await db.execute({
          sql: `SELECT COUNT(*) AS total FROM marketplace_orders
                WHERE customer_user_id = ?
                   OR provider_id IN (SELECT id FROM providers WHERE owner_user_id = ?)`,
          args: [targetId, targetId],
        });
        if (Number(marketOrders.rows[0]?.total || 0) > 0) {
          return response(409, { message: "لا يمكن حذف هذا الحساب نهائيًا لارتباطه بطلبات شراء في السوق. يمكنك تعطيل الحساب بدلًا من حذف سجل الطلبات." });
        }
        const tx = await db.transaction("write");
        try {
          // Safe cascade cleanup for foreign keys without ON DELETE CASCADE
          await tx.execute({ sql: "DELETE FROM reviews WHERE customer_user_id = ?", args: [targetId] });
          await tx.execute({ sql: "DELETE FROM bookings WHERE customer_user_id = ?", args: [targetId] });
          await tx.execute({
            sql: "DELETE FROM bookings WHERE provider_id IN (SELECT id FROM providers WHERE owner_user_id = ?)",
            args: [targetId],
          });
          await tx.execute({
            sql: "DELETE FROM reviews WHERE provider_id IN (SELECT id FROM providers WHERE owner_user_id = ?)",
            args: [targetId],
          });
          await tx.execute({ sql: "DELETE FROM providers WHERE owner_user_id = ?", args: [targetId] });
          await tx.execute({ sql: "DELETE FROM users WHERE id = ?", args: [targetId] });
          await tx.commit();
        } catch (err) {
          await tx.rollback().catch(() => {});
          throw err;
        }
        await logAdminAction(db, {
          adminUserId: adminId,
          adminName: adminUser.name,
          actionType: "delete_user",
          targetType: "user",
          targetId,
          details: `حذف المستخدم نهائيًا مع بياناته: ${existing.name} (${existing.email})`,
        });
        return response(200, { message: "تم حذف الحساب والبيانات المرتبطة به بأمان" });
      }

      return response(400, { message: "إجراء غير مدعوم" });
    }

    return response(405, { message: "طريقة الطلب غير مدعومة" });
  } catch (error) {
    console.error("Admin users error:", error.message);
    return response(500, { message: "تعذر تنفيذ العملية حاليًا" });
  }
};
