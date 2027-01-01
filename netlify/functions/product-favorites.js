"use strict";
const { getDb } = require("../lib/db");
const { verifyToken } = require("../lib/auth");
const { ensureSchema } = require("../lib/schema-ensure");
const headers = {"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"};
const response=(statusCode,data)=>({statusCode,headers,body:JSON.stringify(data)});
exports.handler=async(event)=>{
 if(event.httpMethod==="OPTIONS")return{statusCode:204,headers,body:""};
 if(!["GET","POST"].includes(event.httpMethod))return response(405,{message:"طريقة الطلب غير مدعومة"});
 const token=verifyToken(event);const userId=Number(token?.sub);
 if(!Number.isSafeInteger(userId)||userId<1)return response(401,{message:"سجّل الدخول أولًا"});
 try{const db=getDb();await ensureSchema(db);
  if(event.httpMethod==="GET"){
   const result=await db.execute({sql:`SELECT f.product_id FROM marketplace_product_favorites f JOIN marketplace_products p ON p.id=f.product_id WHERE f.user_id=? AND p.status='published'`,args:[userId]});
   return response(200,{product_ids:result.rows.map(r=>Number(r.product_id))});
  }
  let body;try{body=JSON.parse(event.body||"{}")}catch{return response(400,{message:"بيانات الطلب غير صالحة"})}
  const productId=Number(body.product_id);const action=body.action;
  if(!Number.isSafeInteger(productId)||productId<1||!["add","remove","toggle"].includes(action))return response(400,{message:"بيانات المفضلة غير صحيحة"});
  const product=await db.execute({sql:"SELECT id FROM marketplace_products WHERE id=? AND status='published'",args:[productId]});
  if(!product.rows.length)return response(404,{message:"المنتج غير متاح"});
  const exists=await db.execute({sql:"SELECT 1 FROM marketplace_product_favorites WHERE user_id=? AND product_id=?",args:[userId,productId]});
  const remove=action==="remove"||(action==="toggle"&&exists.rows.length);
  if(remove)await db.execute({sql:"DELETE FROM marketplace_product_favorites WHERE user_id=? AND product_id=?",args:[userId,productId]});
  else await db.execute({sql:"INSERT OR IGNORE INTO marketplace_product_favorites(user_id,product_id) VALUES(?,?)",args:[userId,productId]});
  return response(200,{favorited:!remove,message:remove?"أزيل المنتج من المفضلة":"أضيف المنتج إلى المفضلة"});
 }catch(error){console.error("Product favorites API:",error.message);return response(500,{message:"تعذر تحديث المفضلة حاليًا"})}
};
