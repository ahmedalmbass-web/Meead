"use strict";
const {getDb}=require("../lib/db");const {verifyToken}=require("../lib/auth");const {ensureSchema}=require("../lib/schema-ensure");
const headers={"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"};const response=(statusCode,data)=>({statusCode,headers,body:JSON.stringify(data)});
exports.handler=async(event)=>{
 if(event.httpMethod==="OPTIONS")return{statusCode:204,headers,body:""};if(!["GET","POST","PATCH"].includes(event.httpMethod))return response(405,{message:"طريقة الطلب غير مدعومة"});
 const token=verifyToken(event);const userId=Number(token?.sub);if(!Number.isSafeInteger(userId)||userId<1)return response(401,{message:"سجّل الدخول أولًا"});
 try{const db=getDb();await ensureSchema(db);const userRes=await db.execute({sql:"SELECT id,name,phone,role,is_active,approval_status FROM users WHERE id=? LIMIT 1",args:[userId]});const user=userRes.rows[0];if(!user||Number(user.is_active)===0||user.approval_status!=="approved")return response(403,{message:"الحساب غير مفعل أو لم تكتمل الموافقة عليه"});
  if(event.httpMethod==="GET"){
   const providerMode=user.role==="provider";const sql=providerMode?`SELECT o.*,p.business_name,u.name AS buyer_name,u.phone AS buyer_phone FROM marketplace_orders o JOIN providers p ON p.id=o.provider_id JOIN users u ON u.id=o.customer_user_id WHERE p.owner_user_id=? ORDER BY o.id DESC LIMIT 100`:`SELECT o.*,p.business_name FROM marketplace_orders o JOIN providers p ON p.id=o.provider_id WHERE o.customer_user_id=? ORDER BY o.id DESC LIMIT 100`;
   const result=await db.execute({sql,args:[userId]});return response(200,{orders:result.rows,view:providerMode?"provider":"customer"});
  }
  let body;try{body=JSON.parse(event.body||"{}")}catch{return response(400,{message:"بيانات الطلب غير صالحة"})}
  if(event.httpMethod==="POST"){
   if(user.role!=="customer")return response(403,{message:"طلبات الشراء متاحة لحسابات العملاء فقط"});
   const productId=Number(body.product_id),quantity=Number(body.quantity||1),buyerName=String(body.buyer_name||user.name||"").trim(),buyerPhone=String(body.buyer_phone||user.phone||"").trim(),address=String(body.delivery_address||"").trim(),notes=String(body.notes||"").trim();
   if(!Number.isSafeInteger(productId)||productId<1||!Number.isSafeInteger(quantity)||quantity<1||quantity>99||buyerName.length<2||buyerName.length>100||!/^[0-9+()\-\s]{7,20}$/.test(buyerPhone)||address.length<3||address.length>300||notes.length>1000)return response(400,{message:"تحقق من الاسم ورقم الهاتف والعنوان والكمية"});
   const productRes=await db.execute({sql:`SELECT x.id,x.provider_id,x.name,x.price,x.currency,pr.owner_user_id FROM marketplace_products x JOIN providers pr ON pr.id=x.provider_id WHERE x.id=? AND x.status='published' AND pr.is_published=1 LIMIT 1`,args:[productId]});const p=productRes.rows[0];if(!p)return response(404,{message:"المنتج غير متاح حاليًا"});if(Number(p.owner_user_id)===userId)return response(400,{message:"لا يمكنك طلب منتج من متجرك"});
   const total=Number(p.price)*quantity;if(!Number.isFinite(total)||total>1e14)return response(400,{message:"قيمة الطلب غير صالحة"});
   const inserted=await db.execute({sql:`INSERT INTO marketplace_orders(product_id,provider_id,customer_user_id,product_name,unit_price,currency,quantity,total_price,buyer_name,buyer_phone,delivery_address,notes,status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,'pending')`,args:[productId,p.provider_id,userId,p.name,p.price,p.currency,quantity,total,buyerName,buyerPhone,address,notes||null]});
   await db.execute({sql:`INSERT INTO notifications(user_id,role,type,title,message,link,related_id) VALUES(?, 'provider','market_order','طلب شراء جديد',?,?,?)`,args:[Number(p.owner_user_id),`وصلك طلب جديد على المنتج: ${p.name}`,"provider-dashboard.html",Number(inserted.lastInsertRowid)]}).catch(()=>{});
   return response(201,{message:"تم إرسال طلبك إلى المتجر. يمكنك متابعة حالته من طلباتي.",order_id:Number(inserted.lastInsertRowid)});
  }
  const orderId=Number(body.order_id),status=String(body.status||"");if(!Number.isSafeInteger(orderId)||orderId<1||!["accepted","rejected","completed","cancelled"].includes(status))return response(400,{message:"بيانات تحديث الطلب غير صحيحة"});
  const orderRes=await db.execute({sql:`SELECT o.id,o.status,o.customer_user_id,p.owner_user_id FROM marketplace_orders o JOIN providers p ON p.id=o.provider_id WHERE o.id=? LIMIT 1`,args:[orderId]});const order=orderRes.rows[0];if(!order)return response(404,{message:"الطلب غير موجود"});
  const isOwner=user.role==="provider"&&Number(order.owner_user_id)===userId;const isBuyer=user.role==="customer"&&Number(order.customer_user_id)===userId;if(!isOwner&&!isBuyer)return response(403,{message:"لا تملك صلاحية تعديل هذا الطلب"});
  if(isBuyer&&status!=="cancelled")return response(403,{message:"يمكن للعميل إلغاء الطلب فقط"});if(isOwner&&!["accepted","rejected","completed"].includes(status))return response(400,{message:"حالة الطلب غير مدعومة"});if(order.status!=="pending"&&!(isOwner&&order.status==="accepted"&&status==="completed"))return response(409,{message:"لا يمكن تغيير حالة هذا الطلب الآن"});if(status==="completed"&&order.status!=="accepted")return response(409,{message:"يجب قبول الطلب قبل تأكيد إكماله"});
  await db.execute({sql:"UPDATE marketplace_orders SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?",args:[status,orderId]});
  const notifyUser=isOwner?Number(order.customer_user_id):Number(order.owner_user_id);await db.execute({sql:`INSERT INTO notifications(user_id,role,type,title,message,link,related_id) VALUES(?,?,'market_order_update','تحديث طلب السوق',?,?,?)`,args:[notifyUser,isOwner?"customer":"provider",`تم تحديث حالة طلبك إلى: ${status}`,isOwner?"market-orders.html":"provider-dashboard.html",orderId]}).catch(()=>{});
  return response(200,{message:"تم تحديث حالة الطلب",status});
 }catch(error){console.error("Market orders API:",error.message);return response(500,{message:"تعذر تنفيذ طلب السوق حاليًا"})}
};
