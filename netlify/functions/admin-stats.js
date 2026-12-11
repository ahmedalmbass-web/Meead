"use strict";

const { getDb } = require("../lib/db");
const { verifyToken } = require("../lib/auth");
const { ensureSchema } = require("../lib/schema-ensure");

const headers = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

function response(statusCode, data) {
  return { statusCode, headers, body: JSON.stringify(data) };
}

function getYemenDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Aden",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const v = {};
  for (const p of parts) {
    if (p.type !== "literal") v[p.type] = p.value;
  }
  return `${v.year}-${v.month}-${v.day}`;
}

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers, body: "" };
  }
  if (event.httpMethod !== "GET") {
    return response(405, { message: "طريقة الطلب غير مسموحة" });
  }

  try {
    const payload = verifyToken(event);
    if (!payload || !Number.isSafeInteger(Number(payload.sub)) || Number(payload.sub) <= 0) {
      return response(401, { message: "سجّل الدخول مجددًا للوصول إلى لوحة الإدارة" });
    }

    const db = getDb();
    await ensureSchema(db);

    const accountResult = await db.execute({
      sql: "SELECT role, is_active FROM users WHERE id = ? LIMIT 1",
      args: [Number(payload.sub)],
    });
    const account = accountResult.rows[0];
    if (!account || account.role !== "admin" || Number(account.is_active) === 0) {
      return response(403, { message: "ليس لديك صلاحية الوصول إلى إحصائيات الإدارة" });
    }

    const params = event.queryStringParameters || {};
    const today = getYemenDate();
    const startDate = /^\d{4}-\d{2}-\d{2}$/.test(params.start_date || "") ? params.start_date : "2000-01-01";
    const endDate = /^\d{4}-\d{2}-\d{2}$/.test(params.end_date || "") ? params.end_date : "2099-12-31";

    const [
      usersResult,
      providersResult,
      servicesResult,
      bookingsResult,
      searchTotalsResult,
      popularSearchesResult,
      noResultsSearchesResult,
      dailyBookingsRes,
      weeklyBookingsRes,
      monthlyBookingsRes,
      customersGrowthRes,
      providersGrowthRes,
      topProvidersRes,
      topServicesRes,
      topRatedRes,
      mostReviewedRes,
      topCitiesRes,
      topCustomersRes,
      rangeSummaryRes,
    ] = await Promise.all([
      db.execute(`
        SELECT
          COUNT(*) AS total_users,
          COALESCE(SUM(CASE WHEN role = 'customer' THEN 1 ELSE 0 END), 0) AS customers,
          COALESCE(SUM(CASE WHEN role = 'provider' THEN 1 ELSE 0 END), 0) AS provider_accounts,
          COALESCE(SUM(CASE WHEN role = 'admin' THEN 1 ELSE 0 END), 0) AS admins
        FROM users
      `),
      db.execute(`
        SELECT
          COUNT(*) AS total,
          COALESCE(SUM(CASE WHEN is_published = 1 THEN 1 ELSE 0 END), 0) AS published,
          COALESCE(SUM(CASE WHEN is_published = 0 THEN 1 ELSE 0 END), 0) AS unpublished
        FROM providers
      `),
      db.execute("SELECT COUNT(*) AS total FROM services"),
      db.execute({
        sql: `
          SELECT
            COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN appointment_date = ? THEN 1 ELSE 0 END), 0) AS today_count,
            COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS pending,
            COALESCE(SUM(CASE WHEN status = 'confirmed' THEN 1 ELSE 0 END), 0) AS confirmed,
            COALESCE(SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END), 0) AS cancelled,
            COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0) AS completed,
            COALESCE(SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END), 0) AS rejected
          FROM bookings
        `,
        args: [today],
      }),
      db.execute(`
        SELECT COUNT(*) AS total_searches,
               COALESCE(SUM(results_count = 0), 0) AS searches_without_results
        FROM search_logs
      `),
      db.execute(`
        SELECT search_term, COUNT(*) AS search_count, MAX(created_at) AS last_searched
        FROM search_logs
        GROUP BY LOWER(TRIM(search_term))
        ORDER BY search_count DESC, last_searched DESC
        LIMIT 10
      `),
      db.execute(`
        SELECT search_term, COUNT(*) AS search_count, MAX(created_at) AS last_searched
        FROM search_logs
        WHERE results_count = 0
        GROUP BY LOWER(TRIM(search_term))
        ORDER BY search_count DESC, last_searched DESC
        LIMIT 10
      `),
      db.execute(`
        SELECT appointment_date AS label, COUNT(*) AS count
        FROM bookings
        GROUP BY appointment_date
        ORDER BY appointment_date DESC
        LIMIT 14
      `),
      db.execute(`
        SELECT strftime('%Y-W%W', appointment_date) AS label, COUNT(*) AS count
        FROM bookings
        GROUP BY label
        ORDER BY label DESC
        LIMIT 8
      `),
      db.execute(`
        SELECT strftime('%Y-%m', appointment_date) AS label, COUNT(*) AS count
        FROM bookings
        GROUP BY label
        ORDER BY label DESC
        LIMIT 6
      `),
      db.execute(`
        SELECT strftime('%Y-%m', created_at) AS label, COUNT(*) AS count
        FROM users
        WHERE role = 'customer' AND created_at IS NOT NULL
        GROUP BY label
        ORDER BY label DESC
        LIMIT 6
      `),
      db.execute(`
        SELECT strftime('%Y-%m', created_at) AS label, COUNT(*) AS count
        FROM users
        WHERE role = 'provider' AND created_at IS NOT NULL
        GROUP BY label
        ORDER BY label DESC
        LIMIT 6
      `),
      db.execute({
        sql: `
          SELECT p.id, p.business_name, p.city, COUNT(b.id) AS total
          FROM bookings b
          JOIN providers p ON p.id = b.provider_id
          WHERE b.appointment_date BETWEEN ? AND ?
          GROUP BY p.id
          ORDER BY total DESC
          LIMIT 8
        `,
        args: [startDate, endDate],
      }),
      db.execute({
        sql: `
          SELECT s.id, s.name, p.business_name, COUNT(b.id) AS total
          FROM bookings b
          JOIN services s ON s.id = b.service_id
          JOIN providers p ON p.id = b.provider_id
          WHERE b.appointment_date BETWEEN ? AND ?
          GROUP BY s.id
          ORDER BY total DESC
          LIMIT 8
        `,
        args: [startDate, endDate],
      }),
      db.execute(`
        SELECT p.id, p.business_name, p.city, ROUND(AVG(r.rating), 2) AS avg_rating, COUNT(r.id) AS reviews_count
        FROM reviews r
        JOIN providers p ON p.id = r.provider_id
        GROUP BY p.id
        ORDER BY avg_rating DESC, reviews_count DESC
        LIMIT 8
      `),
      db.execute(`
        SELECT p.id, p.business_name, COUNT(r.id) AS reviews_count, ROUND(AVG(r.rating), 2) AS avg_rating
        FROM reviews r
        JOIN providers p ON p.id = r.provider_id
        GROUP BY p.id
        ORDER BY reviews_count DESC
        LIMIT 8
      `),
      db.execute({
        sql: `
          SELECT p.city, COUNT(b.id) AS bookings_count
          FROM bookings b
          JOIN providers p ON p.id = b.provider_id
          WHERE b.appointment_date BETWEEN ? AND ?
          GROUP BY p.city
          ORDER BY bookings_count DESC
          LIMIT 8
        `,
        args: [startDate, endDate],
      }),
      db.execute({
        sql: `
          SELECT u.id, u.name, u.phone, COUNT(b.id) AS bookings_count
          FROM bookings b
          JOIN users u ON u.id = b.customer_user_id
          WHERE b.appointment_date BETWEEN ? AND ?
          GROUP BY u.id
          ORDER BY bookings_count DESC
          LIMIT 8
        `,
        args: [startDate, endDate],
      }),
      db.execute({
        sql: `
          SELECT
            COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END), 0) AS cancelled,
            COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0) AS completed
          FROM bookings
          WHERE appointment_date BETWEEN ? AND ?
        `,
        args: [startDate, endDate],
      }),
    ]);

    const num = (v) => Number(v || 0);
    const users = usersResult.rows[0];
    const providers = providersResult.rows[0];
    const services = servicesResult.rows[0];
    const bookings = bookingsResult.rows[0];
    const searchTotals = searchTotalsResult.rows[0];
    const rangeRow = rangeSummaryRes.rows[0];
    const rangeTotal = num(rangeRow.total);

    return response(200, {
      stats: {
        users: {
          total: num(users.total_users),
          customers: num(users.customers),
          providerAccounts: num(users.provider_accounts),
          admins: num(users.admins),
        },
        providers: {
          total: num(providers.total),
          published: num(providers.published),
          unpublished: num(providers.unpublished),
        },
        services: { total: num(services.total) },
        bookings: {
          total: num(bookings.total),
          today: num(bookings.today_count),
          pending: num(bookings.pending),
          confirmed: num(bookings.confirmed),
          cancelled: num(bookings.cancelled),
          completed: num(bookings.completed),
          rejected: num(bookings.rejected),
        },
        searches: {
          total: num(searchTotals.total_searches),
          withoutResults: num(searchTotals.searches_without_results),
          popular: popularSearchesResult.rows.map((r) => ({
            searchTerm: r.search_term,
            count: num(r.search_count),
            lastSearched: r.last_searched,
          })),
          noResults: noResultsSearchesResult.rows.map((r) => ({
            searchTerm: r.search_term,
            count: num(r.search_count),
            lastSearched: r.last_searched,
          })),
        },
        charts: {
          dailyBookings: dailyBookingsRes.rows.reverse().map((r) => ({ label: r.label, count: num(r.count) })),
          weeklyBookings: weeklyBookingsRes.rows.reverse().map((r) => ({ label: r.label, count: num(r.count) })),
          monthlyBookings: monthlyBookingsRes.rows.reverse().map((r) => ({ label: r.label, count: num(r.count) })),
          customersGrowth: customersGrowthRes.rows.reverse().map((r) => ({ label: r.label || "غير محدد", count: num(r.count) })),
          providersGrowth: providersGrowthRes.rows.reverse().map((r) => ({ label: r.label || "غير محدد", count: num(r.count) })),
        },
        reports: {
          rangeTotal,
          cancellationRate: rangeTotal ? Math.round((num(rangeRow.cancelled) / rangeTotal) * 1000) / 10 : 0,
          completionRate: rangeTotal ? Math.round((num(rangeRow.completed) / rangeTotal) * 1000) / 10 : 0,
          topProviders: topProvidersRes.rows.map((r) => ({ id: num(r.id), business_name: r.business_name, city: r.city, total: num(r.total) })),
          topServices: topServicesRes.rows.map((r) => ({ id: num(r.id), name: r.name, business_name: r.business_name, total: num(r.total) })),
          topRated: topRatedRes.rows.map((r) => ({ id: num(r.id), business_name: r.business_name, city: r.city, avg_rating: Number(r.avg_rating || 0), reviews_count: num(r.reviews_count) })),
          mostReviewed: mostReviewedRes.rows.map((r) => ({ id: num(r.id), business_name: r.business_name, reviews_count: num(r.reviews_count), avg_rating: Number(r.avg_rating || 0) })),
          topCities: topCitiesRes.rows.map((r) => ({ city: r.city, bookings_count: num(r.bookings_count) })),
          topCustomers: topCustomersRes.rows.map((r) => ({ id: num(r.id), name: r.name, phone: r.phone, bookings_count: num(r.bookings_count) })),
        },
      },
    });
  } catch (error) {
    console.error("Admin stats error:", error.message);
    return response(500, { message: "تعذر تحميل الإحصائيات حاليًا" });
  }
};
