"use strict";

const { ensureSchema } = require("./schema-ensure");

async function createNotification(db, { userId, role = "customer", type, title, message, link = "", relatedId = null }) {
  if (!userId) return;
  await ensureSchema(db);
  await db.execute({
    sql: `INSERT INTO notifications (user_id, role, type, title, message, link, related_id)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
    args: [Number(userId), String(role), String(type), String(title), String(message), String(link || ""), relatedId ? Number(relatedId) : null],
  }).catch((err) => {
    console.error("Create notification error:", err.message);
  });
}

async function notifyAdmins(db, { type, title, message, link = "admin.html", relatedId = null }) {
  await ensureSchema(db);
  const admins = await db.execute("SELECT id FROM users WHERE role = 'admin'").catch(() => ({ rows: [] }));
  for (const admin of admins.rows) {
    await createNotification(db, {
      userId: Number(admin.id),
      role: "admin",
      type,
      title,
      message,
      link,
      relatedId,
    });
  }
}

async function logAdminAction(db, { adminUserId, adminName, actionType, targetType = null, targetId = null, details = "" }) {
  await ensureSchema(db);
  await db.execute({
    sql: `INSERT INTO admin_activity_logs (admin_user_id, admin_name, action_type, target_type, target_id, details)
          VALUES (?, ?, ?, ?, ?, ?)`,
    args: [
      adminUserId ? Number(adminUserId) : null,
      String(adminName || "مدير النظام"),
      String(actionType),
      targetType ? String(targetType) : null,
      targetId ? Number(targetId) : null,
      String(details || ""),
    ],
  }).catch((err) => {
    console.error("Admin activity log error:", err.message);
  });
}

async function recordBookingHistory(db, { bookingId, oldStatus = null, newStatus, changedByUserId = null, changedByRole = "system", note = "" }) {
  await ensureSchema(db);
  await db.execute({
    sql: `INSERT INTO booking_status_history (booking_id, old_status, new_status, changed_by_user_id, changed_by_role, note)
          VALUES (?, ?, ?, ?, ?, ?)`,
    args: [
      Number(bookingId),
      oldStatus ? String(oldStatus) : null,
      String(newStatus),
      changedByUserId ? Number(changedByUserId) : null,
      String(changedByRole || "system"),
      String(note || ""),
    ],
  }).catch((err) => {
    console.error("Booking history error:", err.message);
  });
}

module.exports = {
  createNotification,
  notifyAdmins,
  logAdminAction,
  recordBookingHistory,
};
