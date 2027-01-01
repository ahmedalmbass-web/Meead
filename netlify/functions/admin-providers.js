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
      return response(403, { message: "ليس لديك صلاحية إدارة الأنشطة التجارية" });
    }

    const params = event.queryStringParameters || {};

    if (event.httpMethod === "GET") {
      if (params.action === "detail" && params.id) {
        const providerId = Number(params.id);
        if (!Number.isSafeInteger(providerId) || providerId < 1) {
          return response(400, { message: "معرّف النشاط غير صالح" });
        }

        const provider = (
          await db.execute({
            sql: `SELECT p.*, u.name AS owner_name, u.email AS owner_email, u.phone AS owner_phone
                  FROM providers p LEFT JOIN users u ON u.id = p.owner_user_id
                  WHERE p.id = ? LIMIT 1`,
            args: [providerId],
          })
        ).rows[0];
        if (!provider) return response(404, { message: "النشاط غير موجود" });

        const [servicesRes, imagesRes, reviewsRes] = await Promise.all([
          db.execute({
            sql: "SELECT * FROM services WHERE provider_id = ? ORDER BY id DESC",
            args: [providerId],
          }),
          db.execute({
            sql: "SELECT id FROM provider_images WHERE provider_id = ? ORDER BY sort_order ASC, id ASC",
            args: [providerId],
          }),
          db.execute({
            sql: `SELECT r.id, r.rating, r.comment, r.created_at, u.name AS customer_name
                  FROM reviews r LEFT JOIN users u ON u.id = r.customer_user_id
                  WHERE r.provider_id = ? ORDER BY r.id DESC LIMIT 50`,
            args: [providerId],
          }),
        ]);

        return response(200, {
          provider: { ...provider, id: Number(provider.id), is_published: Number(provider.is_published) },
          services: servicesRes.rows,
          images: imagesRes.rows.map((r) => ({ id: Number(r.id), url: `/.netlify/functions/provider-images?image=${r.id}` })),
          reviews: reviewsRes.rows,
        });
      }

      const result = await db.execute({
        sql: `SELECT
                p.id, p.owner_user_id, p.business_name, p.category, p.city, p.district, p.address,
                p.description, p.phone, p.email, p.image_url, p.is_published,
                COALESCE(p.approval_status, 'approved') AS approval_status,
                p.created_at,
                u.name AS owner_name, u.email AS owner_email,
                (SELECT COUNT(*) FROM services s WHERE s.provider_id = p.id) AS services_count,
                (SELECT COUNT(*) FROM bookings b WHERE b.provider_id = p.id) AS bookings_count,
                (SELECT ROUND(AVG(r.rating), 1) FROM reviews r WHERE r.provider_id = p.id) AS avg_rating,
                (SELECT COUNT(*) FROM reviews r WHERE r.provider_id = p.id) AS reviews_count
              FROM providers p
              LEFT JOIN users u ON u.id = p.owner_user_id
              ORDER BY p.id DESC
              LIMIT 300`,
        args: [],
      });

      return response(200, {
        providers: result.rows.map((row) => ({
          ...row,
          id: Number(row.id),
          owner_user_id: Number(row.owner_user_id),
          is_published: Number(row.is_published),
          services_count: Number(row.services_count || 0),
          bookings_count: Number(row.bookings_count || 0),
          avg_rating: row.avg_rating ? Number(row.avg_rating) : 0,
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

      if (action === "update-service" || action === "delete-service") {
        const serviceId = Number(body.service_id);
        if (!Number.isSafeInteger(serviceId) || serviceId < 1) {
          return response(400, { message: "معرّف الخدمة غير صالح" });
        }

        const svc = (await db.execute({ sql: "SELECT id, name, provider_id FROM services WHERE id = ? LIMIT 1", args: [serviceId] })).rows[0];
        if (!svc) return response(404, { message: "الخدمة غير موجودة" });

        if (action === "delete-service") {
          await db.execute({ sql: "DELETE FROM services WHERE id = ?", args: [serviceId] });
          await logAdminAction(db, {
            adminUserId: adminId,
            adminName: adminUser.name,
            actionType: "delete_service",
            targetType: "service",
            targetId: serviceId,
            details: `حذف خدمة: ${svc.name}`,
          });
          return response(200, { message: "تم حذف الخدمة بنجاح" });
        }

        const name = String(body.name || "").trim();
        const price = Number(body.price);
        const duration = Number(body.duration_minutes);
        const isActive = Number(body.is_active) ? 1 : 0;
        if (name.length < 2 || !Number.isFinite(price) || price < 0 || !Number.isInteger(duration) || duration < 5) {
          return response(400, { message: "بيانات الخدمة غير صالحة" });
        }

        await db.execute({
          sql: "UPDATE services SET name = ?, price = ?, duration_minutes = ?, is_active = ? WHERE id = ?",
          args: [name, price, duration, isActive, serviceId],
        });
        await logAdminAction(db, {
          adminUserId: adminId,
          adminName: adminUser.name,
          actionType: "update_service",
          targetType: "service",
          targetId: serviceId,
          details: `تعديل خدمة: ${name} (${price} - ${duration} دقيقة)`,
        });
        return response(200, { message: "تم تحديث الخدمة بنجاح" });
      }

      const providerId = Number(body.provider_id);
      if (!Number.isSafeInteger(providerId) || providerId < 1) {
        return response(400, { message: "معرّف النشاط غير صالح" });
      }

      const existing = (
        await db.execute({
          sql: "SELECT id, owner_user_id, business_name, is_published FROM providers WHERE id = ? LIMIT 1",
          args: [providerId],
        })
      ).rows[0];
      if (!existing) return response(404, { message: "النشاط غير موجود" });

      if (action === "toggle-publish") {
        const nextPub = Number(body.is_published) ? 1 : 0;
        await db.execute({
          sql: "UPDATE providers SET is_published = ? WHERE id = ?",
          args: [nextPub, providerId],
        });
        await createNotification(db, {
          userId: Number(existing.owner_user_id),
          role: "provider",
          type: "provider_status",
          title: nextPub ? "تم نشر وتفعيل نشاطك" : "تم إيقاف نشر نشاطك مؤقتًا",
          message: nextPub ? `تم تفعيل ونشر نشاط "${existing.business_name}" ليظهر للعملاء.` : `تم إيقاف ظهور نشاط "${existing.business_name}" من قِبل الإدارة.`,
          link: "provider-dashboard.html",
          relatedId: providerId,
        });
        await logAdminAction(db, {
          adminUserId: adminId,
          adminName: adminUser.name,
          actionType: nextPub ? "publish_provider" : "unpublish_provider",
          targetType: "provider",
          targetId: providerId,
          details: `${nextPub ? "تفعيل ونشر" : "تعطيل"} نشاط: ${existing.business_name}`,
        });
        return response(200, { message: nextPub ? "تم تفعيل ونشر النشاط" : "تم تعطيل النشاط" });
      }

      if (action === "approve") {
        const status = body.approval_status === "rejected" ? "rejected" : "approved";
        const pub = status === "approved" ? 1 : 0;
        await db.execute({
          sql: "UPDATE providers SET approval_status = ?, is_published = ? WHERE id = ?",
          args: [status, pub, providerId],
        });
        await createNotification(db, {
          userId: Number(existing.owner_user_id),
          role: "provider",
          type: "provider_approval",
          title: status === "approved" ? "تمت الموافقة على نشاطك" : "تم رفض طلب النشاط",
          message: status === "approved" ? `تمت الموافقة على نشاط "${existing.business_name}" وأصبح متاحًا للحجز.` : `تم رفض طلب نشاط "${existing.business_name}".`,
          link: "provider-dashboard.html",
          relatedId: providerId,
        });
        await logAdminAction(db, {
          adminUserId: adminId,
          adminName: adminUser.name,
          actionType: "approve_provider",
          targetType: "provider",
          targetId: providerId,
          details: `تعيين حالة موافقة النشاط (${existing.business_name}) إلى: ${status}`,
        });
        return response(200, { message: status === "approved" ? "تم قبول النشاط ونشره" : "تم رفض النشاط" });
      }

      if (action === "update") {
        const businessName = String(body.business_name || "").trim();
        const category = String(body.category || "").trim();
        const city = String(body.city || "").trim();
        const district = String(body.district || "").trim();
        const address = String(body.address || "").trim();
        const phone = String(body.phone || "").trim();
        const description = String(body.description || "").trim();
        if (businessName.length < 2 || category.length < 2 || city.length < 2 || !/^7[0-9]{8}$/.test(phone)) {
          return response(400, { message: "تحقق من اسم النشاط والتصنيف والمدينة ورقم الهاتف اليمني" });
        }
        await db.execute({
          sql: `UPDATE providers SET business_name = ?, category = ?, city = ?, district = ?, address = ?, phone = ?, description = ? WHERE id = ?`,
          args: [businessName, category, city, district || null, address || null, phone, description || null, providerId],
        });
        await logAdminAction(db, {
          adminUserId: adminId,
          adminName: adminUser.name,
          actionType: "update_provider",
          targetType: "provider",
          targetId: providerId,
          details: `تعديل بيانات النشاط: ${businessName}`,
        });
        return response(200, { message: "تم تحديث بيانات النشاط بنجاح" });
      }

      if (action === "delete") {
        const linkedOrders = await db.execute({
          sql: "SELECT COUNT(*) AS total FROM marketplace_orders WHERE provider_id = ?",
          args: [providerId],
        });
        if (Number(linkedOrders.rows[0]?.total || 0) > 0) {
          return response(409, { message: "لا يمكن حذف هذا النشاط نهائيًا لوجود طلبات شراء مرتبطة به. أوقف نشر النشاط بدلًا من حذف سجل الطلبات." });
        }
        const tx = await db.transaction("write");
        try {
          await tx.execute({ sql: "DELETE FROM reviews WHERE provider_id = ?", args: [providerId] });
          await tx.execute({ sql: "DELETE FROM bookings WHERE provider_id = ?", args: [providerId] });
          await tx.execute({ sql: "DELETE FROM providers WHERE id = ?", args: [providerId] });
          await tx.commit();
        } catch (err) {
          await tx.rollback().catch(() => {});
          throw err;
        }
        await logAdminAction(db, {
          adminUserId: adminId,
          adminName: adminUser.name,
          actionType: "delete_provider",
          targetType: "provider",
          targetId: providerId,
          details: `حذف النشاط نهائيًا: ${existing.business_name}`,
        });
        return response(200, { message: "تم حذف النشاط بنجاح" });
      }

      return response(400, { message: "إجراء غير مدعوم" });
    }

    return response(405, { message: "طريقة الطلب غير مدعومة" });
  } catch (error) {
    console.error("Admin providers error:", error.message);
    return response(500, { message: "تعذر تنفيذ العملية حاليًا" });
  }
};
