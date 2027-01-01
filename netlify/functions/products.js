"use strict";

const { getDb } = require("../lib/db");
const { verifyToken } = require("../lib/auth");
const { ensureSchema } = require("../lib/schema-ensure");

const headers = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};
const response = (statusCode, data) => ({ statusCode, headers, body: JSON.stringify(data) });

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers, body: "" };
  if (!["GET", "POST"].includes(event.httpMethod)) return response(405, { message: "طريقة الطلب غير مدعومة" });

  try {
    const db = getDb();
    await ensureSchema(db);

    if (event.httpMethod === "GET") {
      const p = event.queryStringParameters || {};
      const q = String(p.q || "").trim().slice(0, 100);
      const category = String(p.category || "").trim().slice(0, 80);
      const city = String(p.city || "").trim().slice(0, 80);
      const conditions = ["x.status = 'published'", "pr.is_published = 1"];
      const args = [];
      if (q) { conditions.push("(x.name LIKE ? OR x.description LIKE ? OR x.category LIKE ? OR pr.business_name LIKE ?)"); const term = `%${q}%`; args.push(term, term, term, term); }
      if (category) { conditions.push("x.category = ?"); args.push(category); }
      if (city) { conditions.push("(x.city LIKE ? OR pr.city LIKE ?)"); args.push(`%${city}%`, `%${city}%`); }
      const productId = Number(p.id || 0);
      if (p.id && (!Number.isSafeInteger(productId) || productId < 1)) return response(400, { message: "معرّف المنتج غير صالح" });
      if (productId) {
        const detail = await db.execute({
          sql: `SELECT x.id, x.provider_id, x.name, x.description, x.category, x.price, x.currency, x.is_negotiable, x.condition_label, x.image_url, x.city, x.views_count, x.created_at,
                       pr.business_name, pr.city AS provider_city, pr.phone AS provider_phone, pr.image_url AS provider_image
                FROM marketplace_products x JOIN providers pr ON pr.id = x.provider_id
                WHERE x.id = ? AND x.status = 'published' AND pr.is_published = 1 LIMIT 1`,
          args: [productId],
        });
        if (!detail.rows.length) return response(404, { message: "المنتج غير موجود أو لم يعد متاحًا" });
        await db.execute({ sql: "UPDATE marketplace_products SET views_count = views_count + 1 WHERE id = ? AND status = 'published'", args: [productId] });
        return response(200, { product: { ...detail.rows[0], views_count: Number(detail.rows[0].views_count || 0) + 1 } });
      }
      const result = await db.execute({
        sql: `SELECT x.id, x.provider_id, x.name, x.description, x.category, x.price, x.currency, x.is_negotiable, x.condition_label, x.image_url, x.city, x.views_count, x.created_at, pr.business_name, pr.city AS provider_city
              FROM marketplace_products x JOIN providers pr ON pr.id = x.provider_id
              WHERE ${conditions.join(" AND ")} ORDER BY x.created_at DESC, x.id DESC LIMIT 60`,
        args,
      });
      return response(200, { products: result.rows });
    }

    const token = verifyToken(event);
    if (!token || !Number.isSafeInteger(Number(token.sub)) || Number(token.sub) < 1) return response(401, { message: "سجّل الدخول أولًا" });
    let body;
    try { body = JSON.parse(event.body || "{}"); } catch { return response(400, { message: "بيانات الطلب غير صالحة" }); }
    const providerId = Number(body.provider_id);
    const name = String(body.name || "").trim();
    const description = String(body.description || "").trim();
    const category = String(body.category || "").trim();
    const price = Number(body.price);
    const currency = String(body.currency || "YER").toUpperCase();
    const city = String(body.city || "").trim();
    const imageUrl = String(body.image_url || "").trim();
    if (!Number.isSafeInteger(providerId) || providerId < 1 || name.length < 2 || name.length > 150 || description.length > 2500 || category.length < 2 || category.length > 80 || !Number.isFinite(price) || price < 0 || price > 100000000000 || !["YER", "USD"].includes(currency) || city.length > 80 || imageUrl.length > 2000 || (imageUrl && !/^https:\/\//i.test(imageUrl))) {
      return response(400, { message: "تحقق من بيانات المنتج والسعر والصورة" });
    }
    const owner = await db.execute({ sql: `SELECT p.id FROM providers p JOIN users u ON u.id = p.owner_user_id
      WHERE p.id = ? AND p.owner_user_id = ? AND p.is_published = 1
        AND u.is_active = 1 AND u.approval_status = 'approved' LIMIT 1`, args: [providerId, Number(token.sub)] });
    if (!owner.rows.length) return response(403, { message: "لا تملك صلاحية إضافة منتجات لهذا المتجر" });
    const inserted = await db.execute({
      sql: `INSERT INTO marketplace_products (provider_id, name, description, category, price, currency, is_negotiable, condition_label, image_url, city, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
      args: [providerId, name, description || null, category, price, currency, body.is_negotiable ? 1 : 0, String(body.condition_label || "جديد").slice(0, 30), imageUrl || null, city || null],
    });
    return response(201, { message: "تم إرسال المنتج للمراجعة. سيظهر في السوق بعد موافقة الإدارة.", product_id: Number(inserted.lastInsertRowid), status: "pending" });
  } catch (error) {
    console.error("Products API error:", error.message);
    return response(500, { message: "تعذر إكمال الطلب حاليًا" });
  }
};
