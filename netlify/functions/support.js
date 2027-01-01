"use strict";

const { getDb } = require("../lib/db");
const { verifyToken } = require("../lib/auth");
const { ensureSchema } = require("../lib/schema-ensure");
const { createNotification, notifyAdmins, logAdminAction } = require("../lib/notify");
const { clientKey, rateLimit } = require("../lib/rate-limit");

const headers = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};
const response = (statusCode, data) => ({ statusCode, headers, body: JSON.stringify(data) });
const statuses = ["new", "in_progress", "waiting_user", "resolved", "closed"];
const priorities = ["low", "normal", "high", "urgent"];
const categories = ["general", "booking", "payment", "market", "account", "provider", "technical", "complaint"];
function parseBody(event) { try { return JSON.parse(event.body || "{}"); } catch { return null; } }
function validId(v) { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : null; }
function cleanText(v, max) { return typeof v === "string" ? v.trim().slice(0, max) : ""; }
function attachment(body) {
  if (!body.attachment) return { data: null, mime: null };
  const m = String(body.attachment).match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m || m[2].length > 700000) return null;
  return { data: m[2], mime: m[1] };
}
async function identity(db, event) {
  const token = verifyToken(event);
  const id = validId(token?.sub);
  if (!id) return null;
  const r = await db.execute({ sql: "SELECT id,name,role,is_active FROM users WHERE id=? LIMIT 1", args: [id] });
  const u = r.rows[0];
  return u && Number(u.is_active) !== 0 ? u : null;
}
async function ticketFor(db, id) {
  const r = await db.execute({sql:`SELECT t.*,u.name AS user_name,u.email AS user_email,u.phone AS user_phone,u.role AS user_role,
      a.name AS assigned_admin_name FROM support_tickets t JOIN users u ON u.id=t.user_id
      LEFT JOIN users a ON a.id=t.assigned_admin_id WHERE t.id=? LIMIT 1`,args:[id]});
  return r.rows[0] || null;
}
exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers, body: "" };
  if (!["GET", "POST"].includes(event.httpMethod)) return response(405, { message: "طريقة الطلب غير مدعومة" });
  try {
    const db = getDb(); await ensureSchema(db);
    const user = await identity(db, event);
    if (!user) return response(401, { message: "سجّل الدخول أولًا" });
    const admin = user.role === "admin";
    if (event.httpMethod === "GET") {
      const params = event.queryStringParameters || {};
      const ticketId = validId(params.ticket_id);
      if (ticketId) {
        const ticket = await ticketFor(db, ticketId);
        if (!ticket || (!admin && Number(ticket.user_id) !== Number(user.id))) return response(404, {message:"لم يتم العثور على التذكرة"});
        const messages = await db.execute({sql:`SELECT m.id,m.sender_user_id,m.sender_role,m.message,m.attachment_data,m.attachment_mime,m.created_at,u.name AS sender_name
          FROM support_messages m JOIN users u ON u.id=m.sender_user_id WHERE m.ticket_id=? ORDER BY m.id ASC`,args:[ticketId]});
        const history = admin ? await db.execute({sql:`SELECT h.*,u.name AS actor_name FROM support_ticket_history h LEFT JOIN users u ON u.id=h.actor_user_id WHERE h.ticket_id=? ORDER BY h.id DESC LIMIT 100`,args:[ticketId]}) : {rows:[]};
        return response(200,{ticket,messages:messages.rows,history:history.rows});
      }
      if (admin) {
        const status = statuses.includes(params.status) ? params.status : null;
        const q = cleanText(params.q,80);
        const args=[]; let where="1=1";
        if(status){where+=" AND t.status=?";args.push(status);}
        if(q){where+=" AND (t.ticket_code LIKE ? OR t.subject LIKE ? OR u.name LIKE ? OR u.phone LIKE ?)";args.push(`%${q}%`,`%${q}%`,`%${q}%`,`%${q}%`);}
        const rows=await db.execute({sql:`SELECT t.id,t.ticket_code,t.subject,t.category,t.priority,t.status,t.created_at,t.updated_at,t.last_message_at,
          u.name AS user_name,u.phone AS user_phone,u.role AS user_role,a.name AS assigned_admin_name,
          (SELECT COUNT(*) FROM support_messages m WHERE m.ticket_id=t.id) AS messages_count
          FROM support_tickets t JOIN users u ON u.id=t.user_id LEFT JOIN users a ON a.id=t.assigned_admin_id
          WHERE ${where} ORDER BY CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END,
          CASE t.status WHEN 'new' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'waiting_user' THEN 2 ELSE 3 END,t.last_message_at DESC LIMIT 300`,args});
        const counts=await db.execute(`SELECT COUNT(*) AS total,
          SUM(CASE WHEN status IN ('new','in_progress','waiting_user') THEN 1 ELSE 0 END) AS open,
          SUM(CASE WHEN status='new' THEN 1 ELSE 0 END) AS fresh,
          SUM(CASE WHEN status='resolved' THEN 1 ELSE 0 END) AS resolved FROM support_tickets`);
        return response(200,{tickets:rows.rows,counts:counts.rows[0]||{}});
      }
      const rows=await db.execute({sql:`SELECT id,ticket_code,subject,category,priority,status,created_at,updated_at,last_message_at FROM support_tickets WHERE user_id=? ORDER BY id DESC LIMIT 100`,args:[Number(user.id)]});
      return response(200,{tickets:rows.rows});
    }
    const body=parseBody(event); if(!body) return response(400,{message:"صيغة البيانات غير صحيحة"});
    const action=cleanText(body.action,30);
    if(["create","reply"].includes(action)) {
      const limit = await rateLimit(db, `support:${action}:${Number(user.id)}:${clientKey(event)}`, action === "create" ? 5 : 25, 900);
      if (!limit.allowed) return response(429, { message: `وصلت إلى الحد المؤقت للطلبات. حاول بعد ${limit.retryAfter} ثانية.` });
    }
    if(action==="create") {
      if(admin) return response(403,{message:"لا يمكن إنشاء تذكرة عميل من حساب الإدارة"});
      const subject=cleanText(body.subject,120), message=cleanText(body.message,4000), category=categories.includes(body.category)?body.category:"general";
      const att=attachment(body);
      if(subject.length<4 || message.length<5) return response(400,{message:"اكتب عنوانًا وتفاصيل واضحة للطلب"});
      if(!att) return response(400,{message:"المرفق غير صالح أو حجمه كبير؛ استخدم PNG أو JPG أو WebP حتى 500KB"});
      const ins=await db.execute({sql:`INSERT INTO support_tickets(user_id,subject,category) VALUES(?,?,?)`,args:[Number(user.id),subject,category]});
      const id=Number(ins.lastInsertRowid);
      const code=`MYD-${String(id).padStart(7,"0")}`;
      await db.execute({sql:"UPDATE support_tickets SET ticket_code=? WHERE id=?",args:[code,id]});
      await db.execute({sql:`INSERT INTO support_messages(ticket_id,sender_user_id,sender_role,message,attachment_data,attachment_mime) VALUES(?,?,?,?,?,?)`,args:[id,Number(user.id),user.role,message,att.data,att.mime]});
      await db.execute({sql:`INSERT INTO support_ticket_history(ticket_id,actor_user_id,action,new_value,note) VALUES(?,?,'created','new',?)`,args:[id,Number(user.id),subject]});
      await notifyAdmins(db,{type:"support_ticket",title:"شكوى أو طلب دعم جديد",message:`${user.name}: ${subject}`,link:"admin.html#support",relatedId:id});
      return response(201,{message:"تم إرسال طلبك بنجاح",ticket:{id,ticket_code:code,subject,category,status:"new"}});
    }
    const ticketId=validId(body.ticket_id);
    if(!ticketId) return response(400,{message:"رقم التذكرة غير صحيح"});
    const ticket=await ticketFor(db,ticketId);
    if(!ticket || (!admin && Number(ticket.user_id)!==Number(user.id))) return response(404,{message:"لم يتم العثور على التذكرة"});
    if(action==="reply") {
      const message=cleanText(body.message,4000),att=attachment(body);
      if(message.length<1 && !att) return response(400,{message:"اكتب ردًا أو أرفق صورة"});
      if(!att) return response(400,{message:"المرفق غير صالح أو حجمه كبير"});
      if(ticket.status==="closed") return response(409,{message:"التذكرة مغلقة؛ اطلب من الإدارة إعادة فتحها"});
      await db.execute({sql:`INSERT INTO support_messages(ticket_id,sender_user_id,sender_role,message,attachment_data,attachment_mime) VALUES(?,?,?,?,?,?)`,args:[ticketId,Number(user.id),user.role,message||"مرفق",att.data,att.mime]});
      const nextStatus=admin?"waiting_user":"in_progress";
      await db.execute({sql:"UPDATE support_tickets SET status=?,last_message_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=?",args:[nextStatus,ticketId]});
      if(admin) await createNotification(db,{userId:ticket.user_id,role:ticket.user_role,type:"support_reply",title:"رد جديد من دعم ميعاد",message:`تم الرد على تذكرتك ${ticket.ticket_code}`,link:"support.html?ticket="+ticketId,relatedId:ticketId});
      else await notifyAdmins(db,{type:"support_reply",title:"رد جديد على تذكرة دعم",message:`${user.name} رد على ${ticket.ticket_code}`,link:"admin.html#support",relatedId:ticketId});
      return response(200,{message:"تم إرسال الرد"});
    }
    if(action==="update" && admin) {
      const nextStatus=statuses.includes(body.status)?body.status:ticket.status;
      const nextPriority=priorities.includes(body.priority)?body.priority:ticket.priority;
      const assigned=body.assigned_admin_id===null?null:(validId(body.assigned_admin_id)||Number(user.id));
      if(assigned){const a=await db.execute({sql:"SELECT id FROM users WHERE id=? AND role='admin' AND is_active=1",args:[assigned]});if(!a.rows.length)return response(400,{message:"المسؤول المحدد غير صالح"});}
      const note=cleanText(body.note,500);
      await db.execute({sql:`UPDATE support_tickets SET status=?,priority=?,assigned_admin_id=?,updated_at=CURRENT_TIMESTAMP,
        resolved_at=CASE WHEN ? IN ('resolved','closed') THEN CURRENT_TIMESTAMP ELSE NULL END WHERE id=?`,args:[nextStatus,nextPriority,assigned,nextStatus,ticketId]});
      for(const [field,oldV,newV] of [["status",ticket.status,nextStatus],["priority",ticket.priority,nextPriority],["assigned_admin_id",ticket.assigned_admin_id,assigned]]) if(String(oldV??"")!==String(newV??"")) await db.execute({sql:`INSERT INTO support_ticket_history(ticket_id,actor_user_id,action,old_value,new_value,note) VALUES(?,?,?,?,?,?)`,args:[ticketId,Number(user.id),field,String(oldV??""),String(newV??""),note]});
      if(ticket.status!==nextStatus) await createNotification(db,{userId:ticket.user_id,role:ticket.user_role,type:"support_status",title:"تحديث حالة طلب الدعم",message:`حالة التذكرة ${ticket.ticket_code}: ${nextStatus}`,link:"support.html?ticket="+ticketId,relatedId:ticketId});
      await logAdminAction(db,{adminUserId:user.id,adminName:user.name,actionType:"support_ticket_updated",targetType:"support_ticket",targetId:ticketId,details:`${ticket.ticket_code}: ${ticket.status} → ${nextStatus}; الأولوية ${nextPriority}`});
      return response(200,{message:"تم تحديث التذكرة"});
    }
    return response(400,{message:"الإجراء غير معروف أو لا تملك صلاحيته"});
  } catch(error) {
    console.error("Support API error:",error.message);
    return response(500,{message:"حدث خطأ أثناء معالجة طلب الدعم"});
  }
};
