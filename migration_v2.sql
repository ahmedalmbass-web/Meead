-- ==============================================================
-- Meead Platform - Safe Incremental Migration (v2)
-- تحديث قاعدة البيانات الحالية بأمان دون حذف أي بيانات قائمة
-- ==============================================================

-- 1. أعمدة إضافية على الجداول الحالية
ALTER TABLE users ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'approved';
ALTER TABLE users ADD COLUMN avatar_url TEXT;

ALTER TABLE providers ADD COLUMN email TEXT;
ALTER TABLE providers ADD COLUMN district TEXT;
ALTER TABLE providers ADD COLUMN latitude REAL;
ALTER TABLE providers ADD COLUMN longitude REAL;
ALTER TABLE providers ADD COLUMN social_links TEXT;
ALTER TABLE providers ADD COLUMN logo_url TEXT;
ALTER TABLE providers ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'approved';
ALTER TABLE providers ADD COLUMN payment_info TEXT;

ALTER TABLE services ADD COLUMN image_url TEXT;

ALTER TABLE bookings ADD COLUMN internal_notes TEXT;
ALTER TABLE bookings ADD COLUMN rejection_reason TEXT;
ALTER TABLE bookings ADD COLUMN updated_at DATETIME;

ALTER TABLE reviews ADD COLUMN updated_at DATETIME;

-- 2. جدول الإشعارات الموحد
CREATE TABLE IF NOT EXISTS notifications (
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
);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read, id DESC);

-- 3. جدول المفضلة للعملاء
CREATE TABLE IF NOT EXISTS favorites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider_id INTEGER NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(customer_user_id, provider_id)
);
CREATE INDEX IF NOT EXISTS idx_favorites_customer ON favorites(customer_user_id);

-- 4. جدول أوقات الاستراحة اليومية للنشاط
CREATE TABLE IF NOT EXISTS business_breaks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    provider_id INTEGER NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
    weekday INTEGER NOT NULL CHECK(weekday BETWEEN 0 AND 6),
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_breaks_provider ON business_breaks(provider_id, weekday);

-- 5. جدول الإجازات والاستثناءات لتواريخ محددة
CREATE TABLE IF NOT EXISTS business_days_off (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    provider_id INTEGER NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
    off_date TEXT NOT NULL,
    reason TEXT,
    start_time TEXT,
    end_time TEXT,
    is_full_day INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_days_off_provider ON business_days_off(provider_id, off_date);

-- 6. جدول سجل تغييرات حالات الحجوزات
CREATE TABLE IF NOT EXISTS booking_status_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    old_status TEXT,
    new_status TEXT NOT NULL,
    changed_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    changed_by_role TEXT,
    note TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_booking_history_booking ON booking_status_history(booking_id, id DESC);

-- 7. جدول سجل عمليات الإدارة
CREATE TABLE IF NOT EXISTS admin_activity_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    admin_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    admin_name TEXT NOT NULL,
    action_type TEXT NOT NULL,
    target_type TEXT,
    target_id INTEGER,
    details TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_admin_logs_created ON admin_activity_logs(id DESC);

-- 8. جدول ردود أصحاب الأنشطة على التقييمات
CREATE TABLE IF NOT EXISTS review_replies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    review_id INTEGER UNIQUE NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
    provider_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reply_text TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_review_replies_review ON review_replies(review_id);

-- 9. جدول الملاحظات الداخلية للنشاط حول العملاء
CREATE TABLE IF NOT EXISTS provider_customer_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    provider_id INTEGER NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
    customer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    note TEXT NOT NULL,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(provider_id, customer_user_id)
);


-- Phase 2 marketplace additions: product favorites and purchase requests.
CREATE TABLE IF NOT EXISTS marketplace_products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider_id INTEGER NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  name TEXT NOT NULL, description TEXT, category TEXT NOT NULL,
  price REAL NOT NULL DEFAULT 0, currency TEXT NOT NULL DEFAULT 'YER' CHECK(currency IN ('YER','USD')),
  is_negotiable INTEGER NOT NULL DEFAULT 0, condition_label TEXT NOT NULL DEFAULT 'جديد',
  image_url TEXT, city TEXT, views_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','published','rejected','archived')),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_market_products_status_created ON marketplace_products(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_market_products_provider ON marketplace_products(provider_id, status);
CREATE TABLE IF NOT EXISTS marketplace_product_favorites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES marketplace_products(id) ON DELETE CASCADE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, product_id)
);
CREATE INDEX IF NOT EXISTS idx_market_product_favorites_user ON marketplace_product_favorites(user_id, created_at DESC);
CREATE TABLE IF NOT EXISTS marketplace_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES marketplace_products(id) ON DELETE RESTRICT,
  provider_id INTEGER NOT NULL REFERENCES providers(id) ON DELETE RESTRICT,
  customer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  product_name TEXT NOT NULL, unit_price REAL NOT NULL,
  currency TEXT NOT NULL CHECK(currency IN ('YER','USD')),
  quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 99), total_price REAL NOT NULL,
  buyer_name TEXT NOT NULL, buyer_phone TEXT NOT NULL, delivery_address TEXT NOT NULL, notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','rejected','completed','cancelled')) ,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_market_orders_customer ON marketplace_orders(customer_user_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_market_orders_provider ON marketplace_orders(provider_id, status, id DESC);
