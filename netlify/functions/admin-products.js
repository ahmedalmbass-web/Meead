"use strict";
const { getDb } = require("../lib/db");
const { verifyToken } = require("../lib/auth");
const { ensureSchema } = require("../lib/schema-ensure");
const { logAdminAction, createNotification } = require("../lib/notify");
const headers = {"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","Access-Control-Allow-Methods":"GET, POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type, Authorization"};
const response = (statusCode, data) => ({statusCode, headers, body:JSON.stringify(data)});
exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return {statusCode:204,headers,body:""};
  if (!["GET","POST"].includes(event.httpMethod)) return response(405,{message:"طريقة الطلب غير مدعومة"});
  const token = verifyToken(event);
  const adminId = Number(token?.sub);
  if (!Number.isSafeInteger(adminId) || adminId < 1) return response(401,{message:"سجّل الدخول بحساب الإدارة أولًا"});
  try {
    const db = getDb(); await ensureSchema(db);
    const admin = await db.execute({sql:"SELECT id,name FROM users WHERE id = ? AND role = 'admin' AND is_active = 1 LIMIT 1",args:[adminId]});
    if (!admin.rows.length) return response(403,{message:"ليس لديك صلاحية مراجعة المنتجات"});
    if (event.httpMethod === "GET") {
      const state = String(event.queryStringParameters?.status || "").trim();
      const allowed = ["pending","published","rejected","archived"];
      const where = allowed.includes(state) ? "WHERE x.status = ?" : "";
      const args = allowed.includes(state) ? [state] : [];
      const result = await db.execute({sql:`SELECT x.id,x.name,x.category,x.price,x.currency,x.city,x.status,x.created_at,x.image_url,x.provider_id,pr.business_name,pr.city AS provider_city,u.name AS owner_name FROM marketplace_products x JOIN providers pr ON pr.id=x.provider_id JOIN users u ON u.id=pr.owner_user_id ${where} ORDER BY CASE x.status WHEN 'pending' THEN 0 ELSE 1 END,x.created_at DESC LIMIT 300`,args});
      return response(200,{products:result.rows});
    }
    let body={}; try {body=JSON.parse(event.body||"{}");} catch {return response(400,{message:"بيانات الطلب غير صالحة"});}
    const id=Number(body.product_id), status=String(body.status||"");
    if (!Number.isSafeInteger(id)||id<1||!["published","rejected","archived"].includes(status)) return response(400,{message:"بيانات مراجعة المنتج غير صحيحة"});
    const product=await db.execute({sql:"SELECT x.id,x.status,x.name,x.provider_id,p.owner_user_id,p.business_name FROM marketplace_products x JOIN providers p ON p.id=x.provider_id WHERE x.id=? LIMIT 1",args:[id]});
    if (!product.rows.length) return response(404,{message:"المنتج غير موجود"});
    await db.execute({sql:"UPDATE marketplace_products SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?",args:[status,id]});
    const labels={published:"تمت الموافقة على منتجك ونشره في سوق ميعاد.",rejected:"لم تتم الموافقة على منتجك في سوق ميعاد. يمكنك مراجعة بياناته والتواصل مع الدعم.",archived:"تمت أرشفة منتجك من سوق ميعاد."};
    await logAdminAction(db,{adminUserId:adminId,adminName:admin.rows[0].name,actionType:`marketplace_product_${status}`,targetType:"marketplace_product",targetId:id,details:`${product.rows[0].name} — ${product.rows[0].business_name}`});
    await createNotification(db,{userId:Number(product.rows[0].owner_user_id),role:"provider",type:"marketplace_product",title:"تحديث حالة منتجك",message:labels[status],link:"provider-dashboard.html",relatedId:id});
    return response(200,{message:status==="published"?"تمت الموافقة على المنتج ونشره في السوق.":status==="rejected"?"تم رفض المنتج وإشعار صاحب النشاط.":"تمت أرشفة المنتج وإشعار صاحب النشاط.",product_id:id,status});
  } catch(error) { console.error("Admin products API error:",error.message); return response(500,{message:"تعذر إكمال مراجعة المنتجات حاليًا"}); }
};
