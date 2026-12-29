"use strict";

let ensurePromise = null;

/**
 * Safely ensures all v2 columns and tables exist in Turso/LibSQL without dropping
 * or resetting any existing data. Runs once per cold-start lambda instance.
 */
async function ensureSchema(db) {
  if (ensurePromise) {
    return ensurePromise;
  }

  ensurePromise = (async () => {
    const alterStatements = [
      "ALTER TABLE users ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1",
      "ALTER TABLE users ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'approved'",
      "ALTER TABLE users ADD COLUMN avatar_url TEXT",
      "ALTER TABLE providers ADD COLUMN email TEXT",
      "ALTER TABLE providers ADD COLUMN district TEXT",
      "ALTER TABLE providers ADD COLUMN latitude REAL",
      "ALTER TABLE providers ADD COLUMN longitude REAL",
      "ALTER TABLE providers ADD COLUMN social_links TEXT",
      "ALTER TABLE providers ADD COLUMN logo_url TEXT",
      "ALTER TABLE providers ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'approved'",
      "ALTER TABLE providers ADD COLUMN payment_info TEXT",
      "ALTER TABLE services ADD COLUMN image_url TEXT",
      "ALTER TABLE bookings ADD COLUMN internal_notes TEXT",
      "ALTER TABLE bookings ADD COLUMN rejection_reason TEXT",
      "ALTER TABLE bookings ADD COLUMN updated_at DATETIME",
      "ALTER TABLE reviews ADD COLUMN updated_at DATETIME",
    ];

    for (const sql of alterStatements) {
      await db.execute(sql).catch(() => {});
    }

    const createStatements = [
      `CREATE TABLE IF NOT EXISTS payment_proofs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        booking_id INTEGER NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE CASCADE,
        customer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        provider_id INTEGER NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
        mime_type TEXT NOT NULL,
        image_data TEXT NOT NULL,
        reference_number TEXT,
        sender_name TEXT,
        status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','verified','rejected')),
        review_note TEXT,
        reviewed_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`,
      "CREATE INDEX IF NOT EXISTS idx_payment_proofs_provider_status ON payment_proofs(provider_id, status)",

      `CREATE TABLE IF NOT EXISTS notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role TEXT NOT NULL DEFAULT 'customer',
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        link TEXT,
        related_id INTEGER,
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`,
      "CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read, id DESC)",

      `CREATE TABLE IF NOT EXISTS favorites (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        provider_id INTEGER NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(customer_user_id, provider_id)
      )`,
      "CREATE INDEX IF NOT EXISTS idx_favorites_customer ON favorites(customer_user_id)",

      `CREATE TABLE IF NOT EXISTS business_breaks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        provider_id INTEGER NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
        weekday INTEGER NOT NULL CHECK(weekday BETWEEN 0 AND 6),
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`,
      "CREATE INDEX IF NOT EXISTS idx_breaks_provider ON business_breaks(provider_id, weekday)",

      `CREATE TABLE IF NOT EXISTS business_days_off (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        provider_id INTEGER NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
        off_date TEXT NOT NULL,
        reason TEXT,
        start_time TEXT,
        end_time TEXT,
        is_full_day INTEGER NOT NULL DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`,
      "CREATE INDEX IF NOT EXISTS idx_days_off_provider ON business_days_off(provider_id, off_date)",

      `CREATE TABLE IF NOT EXISTS booking_status_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
        old_status TEXT,
        new_status TEXT NOT NULL,
        changed_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        changed_by_role TEXT,
        note TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`,
      "CREATE INDEX IF NOT EXISTS idx_booking_history_booking ON booking_status_history(booking_id, id DESC)",

      `CREATE TABLE IF NOT EXISTS admin_activity_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        admin_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        admin_name TEXT NOT NULL,
        action_type TEXT NOT NULL,
        target_type TEXT,
        target_id INTEGER,
        details TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`,
      "CREATE INDEX IF NOT EXISTS idx_admin_logs_created ON admin_activity_logs(id DESC)",

      `CREATE TABLE IF NOT EXISTS review_replies (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        review_id INTEGER UNIQUE NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
        provider_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        reply_text TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`,
      "CREATE INDEX IF NOT EXISTS idx_review_replies_review ON review_replies(review_id)",

      `CREATE TABLE IF NOT EXISTS provider_customer_notes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        provider_id INTEGER NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
        customer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        note TEXT NOT NULL,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(provider_id, customer_user_id)
      )`,
    ];

    for (const sql of createStatements) {
      await db.execute(sql).catch((err) => {
        console.error("Schema ensure warning:", err.message);
      });
    }
  })().catch((err) => {
    ensurePromise = null;
    throw err;
  });

  return ensurePromise;
}

module.exports = { ensureSchema };
