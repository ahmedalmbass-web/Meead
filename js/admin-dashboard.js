"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const API = {
    stats: "/.netlify/functions/admin-stats",
    users: "/.netlify/functions/admin-users",
    providers: "/.netlify/functions/admin-providers",
    bookings: "/.netlify/functions/admin-bookings",
    reviews: "/.netlify/functions/admin-reviews",
    logs: "/.netlify/functions/admin-logs",
    marketOrders: "/.netlify/functions/admin-market-orders",
  };

  const messageEl = document.getElementById("message");
  const dashboardEl = document.getElementById("dashboard");
  const refreshBtn = document.getElementById("refreshBtn");
  const logoutBtn = document.getElementById("logoutBtn");
  const modalEl = document.getElementById("adminModal");
  const modalTitle = document.getElementById("adminModalTitle");
  const modalBody = document.getElementById("adminModalBody");
  const closeAdminModal = document.getElementById("closeAdminModal");

  const charts = {};
  let cachedUsers = [];
  let cachedProviders = [];
  let cachedBookings = [];
  let cachedReviews = [];
  let cachedLogs = [];
  let cachedMarketOrders = [];

  function getToken() {
    return localStorage.getItem("meead_token") || "";
  }

  async function apiRequest(url, options = {}) {
    const token = getToken();
    if (!token) throw new Error("يجب تسجيل الدخول بحساب مدير الموقع أولًا.");
    const res = await fetch(url, {
      ...options,
      cache: "no-store",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...(options.headers || {}),
      },
    });
    let data = {};
    try {
      data = await res.json();
    } catch {}
    if (!res.ok) {
      throw new Error(data.message || "تعذر تنفيذ الطلب.");
    }
    return data;
  }

  function esc(val) {
    const d = document.createElement("div");
    d.textContent = val == null ? "" : String(val);
    return d.innerHTML;
  }

  function openModal(title, htmlOrNode) {
    modalTitle.textContent = title;
    modalBody.replaceChildren();
    if (typeof htmlOrNode === "string") {
      modalBody.innerHTML = htmlOrNode;
    } else {
      modalBody.appendChild(htmlOrNode);
    }
    modalEl.hidden = false;
  }

  function closeModal() {
    modalEl.hidden = true;
    modalBody.replaceChildren();
  }

  closeAdminModal.addEventListener("click", closeModal);
  modalEl.addEventListener("click", (e) => {
    if (e.target === modalEl) closeModal();
  });

  // Tab navigation
  const navButtons = document.querySelectorAll(".admin-nav-btn");
  const tabSections = document.querySelectorAll(".admin-tab");

  function switchTab(tabId) {
    navButtons.forEach((b) => b.classList.toggle("active", b.dataset.tab === tabId));
    tabSections.forEach((s) => {
      s.hidden = s.id !== tabId;
    });

    if (tabId === "tabProvidersUsers" || tabId === "tabCustomers") {
      if (!cachedUsers.length) loadUsers();
    } else if (tabId === "tabBusinesses") {
      if (!cachedProviders.length) loadBusinesses();
    } else if (tabId === "tabBookings") {
      if (!cachedBookings.length) loadBookings();
    } else if (tabId === "tabMarketOrders") {
      if (!cachedMarketOrders.length) loadMarketOrders();
    } else if (tabId === "tabReviews") {
      if (!cachedReviews.length) loadReviews();
    } else if (tabId === "tabLogs") {
      loadLogs();
    }
  }

  navButtons.forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  // Charts helper
  function drawChart(id, type, labels, values, label, color = "#173F35", extraColors = null) {
    const canvas = document.getElementById(id);
    if (!canvas || typeof Chart === "undefined") return;
    if (charts[id]) charts[id].destroy();
    charts[id] = new Chart(canvas, {
      type,
      data: {
        labels,
        datasets: [{
          label,
          data: values,
          backgroundColor: extraColors || (type === "line" ? "rgba(23,63,53,0.12)" : color),
          borderColor: extraColors ? "#fff" : color,
          borderWidth: 2,
          tension: 0.3,
          fill: type === "line",
        }],
      },
      options: {
        responsive: true,
        plugins: { legend: { display: type === "doughnut" } },
      },
    });
  }

  // 1. Load Stats & Reports
  async function loadStats() {
    const sd = document.getElementById("reportStartDate")?.value || "";
    const ed = document.getElementById("reportEndDate")?.value || "";
    const qs = new URLSearchParams();
    if (sd) qs.set("start_date", sd);
    if (ed) qs.set("end_date", ed);

    try {
      const data = await apiRequest(`${API.stats}${qs.toString() ? `?${qs}` : ""}`);
      const s = data.stats;

      const map = {
        customers: s.users.customers,
        providerAccounts: s.users.providerAccounts,
        providersTotal: s.providers.total,
        servicesTotal: s.services.total,
        bookingsTotal: s.bookings.total,
        bookingsToday: s.bookings.today,
        pending: s.bookings.pending,
        confirmed: s.bookings.confirmed,
        completed: s.bookings.completed,
        cancelled: s.bookings.cancelled,
        rejected: s.bookings.rejected,
        totalSearches: s.searches.total,
        searchesWithoutResults: s.searches.withoutResults,
        repRangeTotal: s.reports.rangeTotal,
      };
      for (const [id, val] of Object.entries(map)) {
        const el = document.getElementById(id);
        if (el) el.textContent = Number(val || 0).toLocaleString("ar");
      }
      const compEl = document.getElementById("repCompletionRate");
      if (compEl) compEl.textContent = `${s.reports.completionRate}%`;
      const cancEl = document.getElementById("repCancellationRate");
      if (cancEl) cancEl.textContent = `${s.reports.cancellationRate}%`;

      // Charts
      const ch = s.charts || {};
      drawChart("chartDailyBookings", "line", (ch.dailyBookings || []).map((i) => i.label), (ch.dailyBookings || []).map((i) => i.count), "حجوزات يومية", "#183C32");
      drawChart("chartWeeklyBookings", "bar", (ch.weeklyBookings || []).map((i) => i.label), (ch.weeklyBookings || []).map((i) => i.count), "حجوزات أسبوعية", "#C5A875");
      drawChart("chartMonthlyBookings", "bar", (ch.monthlyBookings || []).map((i) => i.label), (ch.monthlyBookings || []).map((i) => i.count), "حجوزات شهرية", "#183C32");
      drawChart("chartCustomersGrowth", "line", (ch.customersGrowth || []).map((i) => i.label), (ch.customersGrowth || []).map((i) => i.count), "عملاء جدد", "#1D6A4E");
      drawChart("chartProvidersGrowth", "line", (ch.providersGrowth || []).map((i) => i.label), (ch.providersGrowth || []).map((i) => i.count), "أصحاب أنشطة جدد", "#C5A875");
      drawChart(
        "chartBookingsStatus",
        "doughnut",
        ["قيد الانتظار", "مؤكد", "مكتمل", "ملغي", "مرفوض"],
        [s.bookings.pending, s.bookings.confirmed, s.bookings.completed, s.bookings.cancelled, s.bookings.rejected],
        "الحجوزات",
        "#183C32",
        ["#C5A875", "#1D6A4E", "#183C32", "#A33A34", "#85857D"]
      );

      // Reports lists
      renderReportsLists(s.reports, s.searches);

      dashboardEl.hidden = false;
      messageEl.className = "success";
      messageEl.textContent = "تم تحميل بيانات لوحة الإدارة بنجاح.";
    } catch (err) {
      messageEl.className = "error";
      messageEl.textContent = err.message;
    }
  }

  function renderReportsLists(rep, searches) {
    const grid = document.getElementById("reportsListsGrid");
    if (!grid) return;
    const boxes = [
      { title: "🏆 أكثر الأنشطة حجزاً", items: rep.topProviders.map((x) => `${esc(x.business_name)} (${esc(x.city)}) — <strong>${x.total}</strong> حجز`) },
      { title: "✂️ أكثر الخدمات طلباً", items: rep.topServices.map((x) => `${esc(x.name)} (${esc(x.business_name)}) — <strong>${x.total}</strong> طلب`) },
      { title: "⭐ أعلى الأنشطة تقييماً", items: rep.topRated.map((x) => `${esc(x.business_name)} — <strong>${x.avg_rating}</strong> ★ (${x.reviews_count} تقييم)`) },
      { title: "💬 أكثر الأنشطة حصولاً على تقييمات", items: rep.mostReviewed.map((x) => `${esc(x.business_name)} — <strong>${x.reviews_count}</strong> تقييم`) },
      { title: "📍 أكثر المحافظات نشاطاً", items: rep.topCities.map((x) => `${esc(x.city)} — <strong>${x.bookings_count}</strong> حجز`) },
      { title: "👤 العملاء الأكثر استخداماً", items: rep.topCustomers.map((x) => `${esc(x.name)} (${esc(x.phone)}) — <strong>${x.bookings_count}</strong> حجز`) },
      { title: "🔍 العبارات الأكثر بحثاً", items: (searches.popular || []).map((x) => `${esc(x.searchTerm)} — <strong>${x.count}</strong> مرة`) },
      { title: "⚠️ بحث بدون نتائج", items: (searches.noResults || []).map((x) => `${esc(x.searchTerm)} — <strong>${x.count}</strong> مرة`) },
    ];
    grid.innerHTML = boxes.map((b) => `
      <div class="card">
        <h3 style="margin-top:0;color:#173F35">${b.title}</h3>
        ${b.items.length ? `<ol style="padding-right:20px;line-height:1.9;margin:0">${b.items.map((i) => `<li>${i}</li>`).join("")}</ol>` : `<p style="color:#75817b">لا توجد بيانات كافية.</p>`}
      </div>
    `).join("");
  }

  // 2 & 3. Users (Providers & Customers)
  async function loadUsers() {
    const pStatus = document.getElementById("providerUsersStatus");
    const cStatus = document.getElementById("customersStatus");
    if (pStatus) pStatus.textContent = "جارٍ التحميل...";
    if (cStatus) cStatus.textContent = "جارٍ التحميل...";
    try {
      const data = await apiRequest(API.users);
      cachedUsers = data.users || [];
      renderProviderUsers();
      renderCustomers();
    } catch (err) {
      if (pStatus) pStatus.textContent = err.message;
      if (cStatus) cStatus.textContent = err.message;
    }
  }

  function renderProviderUsers() {
    const q = (document.getElementById("filterProviderUsers")?.value || "").trim().toLowerCase();
    const list = cachedUsers.filter((u) => u.role === "provider" && (!q || `${u.name} ${u.email} ${u.phone}`.toLowerCase().includes(q)));
    const wrap = document.getElementById("providerUsersTableWrap");
    document.getElementById("providerUsersStatus").textContent = `عدد أصحاب الأنشطة: ${list.length}`;

    if (!list.length) {
      wrap.innerHTML = "<p>لا يوجد أصحاب أنشطة مطابقون.</p>";
      return;
    }

    wrap.innerHTML = `
      <table>
        <thead><tr><th>الاسم</th><th>البريد</th><th>الهاتف</th><th>الأنشطة</th><th>الحجوزات</th><th>الحالة</th><th>إجراءات</th></tr></thead>
        <tbody>
          ${list.map((u) => `
            <tr>
              <td><strong>${esc(u.name)}</strong></td>
              <td>${esc(u.email)}</td>
              <td>${esc(u.phone)}</td>
              <td>${u.providers_count}</td>
              <td>${u.provider_bookings_count}</td>
              <td><span class="badge ${u.is_active ? "badge-ok" : "badge-err"}">${u.is_active ? "نشط" : "معطل"}</span></td>
              <td style="display:flex;gap:5px;flex-wrap:wrap">
                <button type="button" class="btn-sm btn-outline" data-user-detail="${u.id}">تفاصيل</button>
                <button type="button" class="btn-sm btn-gold" data-user-edit="${u.id}">تعديل</button>
                <button type="button" class="btn-sm" data-user-toggle="${u.id}" data-active="${u.is_active ? 0 : 1}">${u.is_active ? "تعطيل" : "تفعيل"}</button>
                <button type="button" class="btn-sm btn-danger" data-user-delete="${u.id}">حذف</button>
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    `;
    bindUserActions(wrap);
  }

  function renderCustomers() {
    const q = (document.getElementById("filterCustomersInput")?.value || "").trim().toLowerCase();
    const st = document.getElementById("filterCustomerState")?.value || "";
    const list = cachedUsers.filter((u) => {
      if (u.role !== "customer") return false;
      if (st !== "" && String(u.is_active) !== st) return false;
      return !q || `${u.name} ${u.email} ${u.phone}`.toLowerCase().includes(q);
    });
    const wrap = document.getElementById("customersTableWrap");
    document.getElementById("customersStatus").textContent = `عدد العملاء: ${list.length}`;

    if (!list.length) {
      wrap.innerHTML = "<p>لا يوجد عملاء مطابقون.</p>";
      return;
    }

    wrap.innerHTML = `
      <table>
        <thead><tr><th>العميل</th><th>البريد</th><th>الهاتف</th><th>الحجوزات</th><th>التقييمات</th><th>تاريخ التسجيل</th><th>الحالة</th><th>إجراءات</th></tr></thead>
        <tbody>
          ${list.map((u) => `
            <tr>
              <td><strong>${esc(u.name)}</strong></td>
              <td>${esc(u.email)}</td>
              <td>${esc(u.phone)}</td>
              <td>${u.customer_bookings_count}</td>
              <td>${u.reviews_count}</td>
              <td>${esc((u.created_at || "").slice(0, 10))}</td>
              <td><span class="badge ${u.is_active ? "badge-ok" : "badge-err"}">${u.is_active ? "نشط" : "معطل"}</span></td>
              <td style="display:flex;gap:5px;flex-wrap:wrap">
                <button type="button" class="btn-sm btn-outline" data-user-detail="${u.id}">سجل العميل</button>
                <button type="button" class="btn-sm" data-user-toggle="${u.id}" data-active="${u.is_active ? 0 : 1}">${u.is_active ? "تعطيل" : "تفعيل"}</button>
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    `;
    bindUserActions(wrap);
  }

  function bindUserActions(container) {
    container.querySelectorAll("[data-user-detail]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.userDetail;
        const data = await apiRequest(`${API.users}?action=detail&id=${id}`);
        const u = data.user;
        openModal(`تفاصيل الحساب: ${u.name}`, `
          <p><strong>البريد:</strong> ${esc(u.email)} | <strong>الهاتف:</strong> ${esc(u.phone)} | <strong>الدور:</strong> ${esc(u.role)} | <strong>التسجيل:</strong> ${esc(u.created_at || "—")}</p>
          ${data.providers.length ? `<h4>الأنشطة التابعة (${data.providers.length})</h4><ul>${data.providers.map((p) => `<li>${esc(p.business_name)} (${esc(p.city)})</li>`).join("")}</ul>` : ""}
          ${data.services.length ? `<h4>الخدمات (${data.services.length})</h4><ul>${data.services.map((s) => `<li>${esc(s.name)} — ${s.price} ${esc(s.currency)}</li>`).join("")}</ul>` : ""}
          <h4>سجل الحجوزات (${data.bookings.length})</h4>
          ${data.bookings.length ? `<ul>${data.bookings.slice(0, 15).map((b) => `<li>#${b.id} — ${esc(b.service_name)} (${esc(b.business_name)}) | ${esc(b.appointment_date)} | ${esc(b.status)}</li>`).join("")}</ul>` : "<p>لا توجد حجوزات.</p>"}
          <h4>التقييمات (${data.reviews.length})</h4>
          ${data.reviews.length ? `<ul>${data.reviews.map((r) => `<li>${r.rating} ★ — ${esc(r.business_name)}: ${esc(r.comment || "بدون تعليق")}</li>`).join("")}</ul>` : "<p>لا توجد تقييمات.</p>"}
        `);
      });
    });

    container.querySelectorAll("[data-user-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const u = cachedUsers.find((x) => x.id === Number(btn.dataset.userEdit));
        if (!u) return;
        const form = document.createElement("form");
        form.innerHTML = `
          <div class="form-grid">
            <div><label>الاسم</label><input name="name" value="${esc(u.name)}" required></div>
            <div><label>البريد الإلكتروني</label><input name="email" type="email" value="${esc(u.email)}" required></div>
            <div><label>رقم الهاتف</label><input name="phone" value="${esc(u.phone)}" pattern="7[0-9]{8}" required></div>
          </div>
          <button type="submit" style="margin-top:14px">حفظ التعديلات</button>
        `;
        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          await apiRequest(API.users, {
            method: "POST",
            body: JSON.stringify({
              action: "update",
              user_id: u.id,
              name: form.name.value,
              email: form.email.value,
              phone: form.phone.value,
            }),
          });
          closeModal();
          await loadUsers();
        });
        openModal(`تعديل بيانات: ${u.name}`, form);
      });
    });

    container.querySelectorAll("[data-user-toggle]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const nextActive = Number(btn.dataset.active);
        if (!confirm(nextActive ? "تفعيل هذا الحساب؟" : "تعطيل هذا الحساب؟ لن يتمكن من تسجيل الدخول.")) return;
        await apiRequest(API.users, {
          method: "POST",
          body: JSON.stringify({ action: "toggle-active", user_id: Number(btn.dataset.userToggle), is_active: nextActive }),
        });
        await loadUsers();
      });
    });

    container.querySelectorAll("[data-user-delete]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm("تحذير: سيتم حذف الحساب وجميع أنشطته وحجوزاته نهائيًا. هل أنت متأكد؟")) return;
        await apiRequest(API.users, {
          method: "POST",
          body: JSON.stringify({ action: "delete", user_id: Number(btn.dataset.userDelete) }),
        });
        await loadUsers();
        await loadStats();
      });
    });
  }

  // 4. Businesses & Services
  async function loadBusinesses() {
    const statusEl = document.getElementById("businessesStatus");
    statusEl.textContent = "جارٍ تحميل الأنشطة...";
    try {
      const data = await apiRequest(API.providers);
      cachedProviders = data.providers || [];
      populateBusinessFilters();
      renderBusinesses();
    } catch (err) {
      statusEl.textContent = err.message;
    }
  }

  function populateBusinessFilters() {
    const cities = [...new Set(cachedProviders.map((p) => p.city).filter(Boolean))];
    const cats = [...new Set(cachedProviders.map((p) => p.category).filter(Boolean))];
    const citySel = document.getElementById("filterBusinessCity");
    const catSel = document.getElementById("filterBusinessCategory");
    citySel.innerHTML = `<option value="">كل المحافظات/المدن</option>${cities.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("")}`;
    catSel.innerHTML = `<option value="">كل التصنيفات</option>${cats.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("")}`;
  }

  function renderBusinesses() {
    const q = (document.getElementById("filterBusinessesText")?.value || "").trim().toLowerCase();
    const city = document.getElementById("filterBusinessCity")?.value || "";
    const cat = document.getElementById("filterBusinessCategory")?.value || "";
    const st = document.getElementById("filterBusinessStatus")?.value || "";

    const list = cachedProviders.filter((p) => {
      if (city && p.city !== city) return false;
      if (cat && p.category !== cat) return false;
      if (st === "published" && !p.is_published) return false;
      if (st === "unpublished" && p.is_published) return false;
      if (st === "rejected" && p.approval_status !== "rejected") return false;
      return !q || `${p.business_name} ${p.owner_name || ""} ${p.city} ${p.category}`.toLowerCase().includes(q);
    });

    document.getElementById("businessesStatus").textContent = `عدد الأنشطة المعروضة: ${list.length}`;
    const wrap = document.getElementById("businessesTableWrap");
    if (!list.length) {
      wrap.innerHTML = "<p>لا توجد أنشطة مطابقة.</p>";
      return;
    }

    wrap.innerHTML = `
      <table>
        <thead><tr><th>النشاط</th><th>التصنيف</th><th>المدينة</th><th>المالك</th><th>الخدمات</th><th>التقييم</th><th>الحالة</th><th>إجراءات</th></tr></thead>
        <tbody>
          ${list.map((p) => `
            <tr>
              <td><strong>${esc(p.business_name)}</strong></td>
              <td>${esc(p.category)}</td>
              <td>${esc(p.city)}</td>
              <td>${esc(p.owner_name || "—")}</td>
              <td>${p.services_count}</td>
              <td>${p.avg_rating ? `${p.avg_rating} ★ (${p.reviews_count})` : "—"}</td>
              <td>
                <span class="badge ${p.is_published ? "badge-ok" : "badge-warn"}">${p.is_published ? "منشور" : "معطل"}</span>
                ${p.approval_status === "rejected" ? `<span class="badge badge-err">مرفوض</span>` : ""}
              </td>
              <td style="display:flex;gap:5px;flex-wrap:wrap">
                <button type="button" class="btn-sm btn-outline" data-biz-detail="${p.id}">الخدمات والصور</button>
                <button type="button" class="btn-sm btn-gold" data-biz-edit="${p.id}">تعديل</button>
                <button type="button" class="btn-sm" data-biz-pub="${p.id}" data-pub="${p.is_published ? 0 : 1}">${p.is_published ? "إيقاف" : "نشر"}</button>
                <button type="button" class="btn-sm btn-danger" data-biz-reject="${p.id}">رفض</button>
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    `;

    wrap.querySelectorAll("[data-biz-detail]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const data = await apiRequest(`${API.providers}?action=detail&id=${btn.dataset.bizDetail}`);
        const div = document.createElement("div");
        div.innerHTML = `
          <p><strong>العنوان:</strong> ${esc(data.provider.city)} ${esc(data.provider.district || "")} ${esc(data.provider.address || "")} | <strong>الهاتف:</strong> ${esc(data.provider.phone)}</p>
          <h4>معرض الصور (${data.images.length})</h4>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
            ${data.images.length ? data.images.map((img) => `<img src="${esc(img.url)}" style="width:90px;height:70px;object-fit:cover;border-radius:8px;border:1px solid #ddd">`).join("") : "<p>لا توجد صور مرفوعة.</p>"}
          </div>
          <h4>الخدمات (${data.services.length})</h4>
          <div id="adminServicesInsideModal"></div>
        `;
        const svcContainer = div.querySelector("#adminServicesInsideModal");
        if (!data.services.length) {
          svcContainer.innerHTML = "<p>لا توجد خدمات.</p>";
        } else {
          svcContainer.innerHTML = `<table><thead><tr><th>الخدمة</th><th>المدة</th><th>السعر</th><th>الحالة</th><th>تحكم</th></tr></thead><tbody>
            ${data.services.map((s) => `
              <tr>
                <td><input value="${esc(s.name)}" data-svc-name="${s.id}" style="width:130px;padding:4px"></td>
                <td><input type="number" value="${s.duration_minutes}" data-svc-dur="${s.id}" style="width:65px;padding:4px"></td>
                <td><input type="number" value="${s.price}" data-svc-price="${s.id}" style="width:80px;padding:4px"> ${esc(s.currency)}</td>
                <td><select data-svc-act="${s.id}"><option value="1" ${s.is_active ? "selected" : ""}>نشطة</option><option value="0" ${!s.is_active ? "selected" : ""}>معطلة</option></select></td>
                <td>
                  <button type="button" class="btn-sm" data-svc-save="${s.id}">حفظ</button>
                  <button type="button" class="btn-sm btn-danger" data-svc-del="${s.id}">حذف</button>
                </td>
              </tr>
            `).join("")}
          </tbody></table>`;
          svcContainer.querySelectorAll("[data-svc-save]").forEach((sb) => {
            sb.addEventListener("click", async () => {
              const sid = Number(sb.dataset.svcSave);
              await apiRequest(API.providers, {
                method: "POST",
                body: JSON.stringify({
                  action: "update-service",
                  service_id: sid,
                  name: svcContainer.querySelector(`[data-svc-name="${sid}"]`).value,
                  duration_minutes: Number(svcContainer.querySelector(`[data-svc-dur="${sid}"]`).value),
                  price: Number(svcContainer.querySelector(`[data-svc-price="${sid}"]`).value),
                  is_active: Number(svcContainer.querySelector(`[data-svc-act="${sid}"]`).value),
                }),
              });
              alert("تم تحديث الخدمة بنجاح");
              loadBusinesses();
            });
          });
          svcContainer.querySelectorAll("[data-svc-del]").forEach((dbtn) => {
            dbtn.addEventListener("click", async () => {
              if (!confirm("حذف هذه الخدمة نهائيًا؟")) return;
              await apiRequest(API.providers, {
                method: "POST",
                body: JSON.stringify({ action: "delete-service", service_id: Number(dbtn.dataset.svcDel) }),
              });
              btn.click();
              loadBusinesses();
            });
          });
        }
        openModal(`إدارة النشاط: ${data.provider.business_name}`, div);
      });
    });

    wrap.querySelectorAll("[data-biz-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = cachedProviders.find((x) => x.id === Number(btn.dataset.bizEdit));
        if (!p) return;
        const form = document.createElement("form");
        form.innerHTML = `
          <div class="form-grid">
            <div><label>اسم النشاط</label><input name="business_name" value="${esc(p.business_name)}" required></div>
            <div><label>التصنيف</label><input name="category" value="${esc(p.category)}" required></div>
            <div><label>المحافظة / المدينة</label><input name="city" value="${esc(p.city)}" required></div>
            <div><label>المديرية</label><input name="district" value="${esc(p.district || "")}"></div>
            <div><label>العنوان</label><input name="address" value="${esc(p.address || "")}"></div>
            <div><label>الهاتف</label><input name="phone" value="${esc(p.phone || "")}" pattern="7[0-9]{8}" required></div>
          </div>
          <div style="margin-top:10px"><label style="font-size:12px;font-weight:700">الوصف</label><textarea name="description" rows="3" style="width:100%;padding:8px;border:1px solid #d5ceba;border-radius:8px">${esc(p.description || "")}</textarea></div>
          <button type="submit" style="margin-top:12px">حفظ تعديلات النشاط</button>
        `;
        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          await apiRequest(API.providers, {
            method: "POST",
            body: JSON.stringify({
              action: "update",
              provider_id: p.id,
              business_name: form.business_name.value,
              category: form.category.value,
              city: form.city.value,
              district: form.district.value,
              address: form.address.value,
              phone: form.phone.value,
              description: form.description.value,
            }),
          });
          closeModal();
          await loadBusinesses();
        });
        openModal(`تعديل النشاط: ${p.business_name}`, form);
      });
    });

    wrap.querySelectorAll("[data-biz-pub]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await apiRequest(API.providers, {
          method: "POST",
          body: JSON.stringify({ action: "toggle-publish", provider_id: Number(btn.dataset.bizPub), is_published: Number(btn.dataset.pub) }),
        });
        await loadBusinesses();
      });
    });

    wrap.querySelectorAll("[data-biz-reject]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm("هل تريد رفض وإيقاف هذا النشاط؟")) return;
        await apiRequest(API.providers, {
          method: "POST",
          body: JSON.stringify({ action: "approve", provider_id: Number(btn.dataset.bizReject), approval_status: "rejected" }),
        });
        await loadBusinesses();
      });
    });
  }

  // 5. Bookings
  async function loadBookings() {
    const statusEl = document.getElementById("bookingsStatus");
    statusEl.textContent = "جارٍ تحميل الحجوزات...";
    try {
      const data = await apiRequest(API.bookings);
      cachedBookings = data.bookings || [];
      renderBookings();
    } catch (err) {
      statusEl.textContent = err.message;
    }
  }

  function renderBookings() {
    const q = (document.getElementById("filterBookingsText")?.value || "").trim().toLowerCase();
    const dt = document.getElementById("filterBookingsDate")?.value || "";
    const st = document.getElementById("filterBookingsStatus")?.value || "";

    const list = cachedBookings.filter((b) => {
      if (dt && b.appointment_date !== dt) return false;
      if (st && b.status !== st) return false;
      return !q || `#${b.id} ${b.id} ${b.customer_name || ""} ${b.business_name || ""} ${b.service_name || ""}`.toLowerCase().includes(q);
    });

    document.getElementById("bookingsStatus").textContent = `عدد الحجوزات: ${list.length}`;
    const wrap = document.getElementById("bookingsTableWrap");
    if (!list.length) {
      wrap.innerHTML = "<p>لا توجد حجوزات مطابقة.</p>";
      return;
    }

    const stLabels = { pending: "قيد الانتظار", confirmed: "مؤكد", completed: "مكتمل", cancelled: "ملغي", rejected: "مرفوض" };
    const stClass = { pending: "badge-warn", confirmed: "badge-ok", completed: "badge-ok", cancelled: "badge-err", rejected: "badge-err" };

    wrap.innerHTML = `
      <table>
        <thead><tr><th>#</th><th>العميل</th><th>النشاط / المالك</th><th>الخدمة</th><th>الموعد</th><th>السعر</th><th>الحالة</th><th>إجراءات</th></tr></thead>
        <tbody>
          ${list.map((b) => `
            <tr>
              <td><strong>#${b.id}</strong></td>
              <td>${esc(b.customer_name || "—")}<br><small>${esc(b.customer_phone || "")}</small></td>
              <td>${esc(b.business_name || "—")}<br><small>${esc(b.owner_name || "")}</small></td>
              <td>${esc(b.service_name || "—")}</td>
              <td>${esc(b.appointment_date)}<br><small>${esc(b.start_time)}</small></td>
              <td>${b.price ?? "—"} ${esc(b.currency || "")}</td>
              <td><span class="badge ${stClass[b.status] || "badge-muted"}">${stLabels[b.status] || esc(b.status)}</span></td>
              <td><button type="button" class="btn-sm btn-outline" data-bk-detail="${b.id}">تفاصيل وتدخل</button></td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    `;

    wrap.querySelectorAll("[data-bk-detail]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const b = cachedBookings.find((x) => Number(x.id) === Number(btn.dataset.bkDetail));
        if (!b) return;
        const histRes = await apiRequest(`${API.bookings}?action=history&booking_id=${b.id}`);
        const div = document.createElement("div");
        div.innerHTML = `
          <p><strong>العميل:</strong> ${esc(b.customer_name)} (${esc(b.customer_phone || "—")}) | <strong>النشاط:</strong> ${esc(b.business_name)}</p>
          <p><strong>الخدمة:</strong> ${esc(b.service_name)} | <strong>الموعد:</strong> ${esc(b.appointment_date)} (${esc(b.start_time)} - ${esc(b.end_time)})</p>
          <p><strong>ملاحظات العميل:</strong></p><pre style="white-space:pre-wrap;background:#f7f6f0;padding:10px;border-radius:8px;font-family:inherit">${esc(b.customer_notes || "لا توجد")}</pre>
          <h4>سجل تغييرات الحالة</h4>
          ${(histRes.history || []).length ? `<ul>${histRes.history.map((h) => `<li>${esc(h.old_status || "جديد")} ← <strong>${esc(h.new_status)}</strong> (${esc(h.changed_by_name || h.changed_by_role)}) — ${esc(h.note || "")} <small>${esc(h.created_at)}</small></li>`).join("")}</ul>` : "<p>لا يوجد سجل تغييرات بعد.</p>"}
          <hr>
          <h4>تدخل إداري في حالة الحجز</h4>
          <div class="form-grid">
            <div><label>الحالة الجديدة</label><select id="adminBkNewStatus">
              <option value="confirmed">مؤكد</option>
              <option value="completed">مكتمل</option>
              <option value="cancelled">ملغي</option>
              <option value="rejected">مرفوض</option>
              <option value="pending">قيد الانتظار</option>
            </select></div>
            <div><label>سبب أو ملاحظة التدخل</label><input id="adminBkNote" placeholder="مثال: حل نزاع عميل..."></div>
          </div>
          <button type="button" id="adminBkSaveBtn" style="margin-top:12px">اعتماد التغيير</button>
        `;
        div.querySelector("#adminBkNewStatus").value = b.status;
        div.querySelector("#adminBkSaveBtn").addEventListener("click", async () => {
          await apiRequest(API.bookings, {
            method: "POST",
            body: JSON.stringify({
              booking_id: b.id,
              status: div.querySelector("#adminBkNewStatus").value,
              note: div.querySelector("#adminBkNote").value,
            }),
          });
          closeModal();
          await loadBookings();
          await loadStats();
        });
        openModal(`تفاصيل الحجز #${b.id}`, div);
      });
    });
  }


  // Marketplace orders: read and moderate using the dedicated admin endpoint.
  async function loadMarketOrders() {
    const statusEl = document.getElementById("marketOrdersStatus");
    const wrap = document.getElementById("marketOrdersTableWrap");
    if (!statusEl || !wrap) return;
    statusEl.textContent = "جارٍ تحميل طلبات السوق...";
    try {
      const filter = document.getElementById("filterMarketOrdersStatus")?.value || "";
      const query = filter ? `?status=${encodeURIComponent(filter)}` : "";
      const data = await apiRequest(`${API.marketOrders}${query}`);
      cachedMarketOrders = data.orders || [];
      renderMarketOrders();
    } catch (err) {
      statusEl.textContent = err.message;
      wrap.replaceChildren();
    }
  }

  function renderMarketOrders() {
    const statusEl = document.getElementById("marketOrdersStatus");
    const wrap = document.getElementById("marketOrdersTableWrap");
    if (!statusEl || !wrap) return;
    const q = (document.getElementById("filterMarketOrdersText")?.value || "").trim().toLowerCase();
    const rows = cachedMarketOrders.filter((o) =>
      !q || `#${o.id} ${o.buyer_name || ""} ${o.customer_account_name || ""} ${o.product_name || ""} ${o.business_name || ""} ${o.buyer_phone || ""}`.toLowerCase().includes(q)
    );
    const labels = { pending: "قيد المراجعة", accepted: "مقبول", rejected: "مرفوض", completed: "مكتمل", cancelled: "ملغي" };
    const classes = { pending: "badge-warn", accepted: "badge-ok", rejected: "badge-err", completed: "badge-ok", cancelled: "badge-muted" };
    statusEl.textContent = `عدد الطلبات المعروضة: ${rows.length} من ${cachedMarketOrders.length}`;
    if (!rows.length) { wrap.innerHTML = "<p>لا توجد طلبات شراء مطابقة.</p>"; return; }
    wrap.innerHTML = `<table><thead><tr><th>الطلب</th><th>العميل</th><th>المنتج والمتجر</th><th>القيمة</th><th>التوصيل</th><th>الحالة</th><th>الإجراء</th></tr></thead><tbody>${rows.map((o) => {
      const canAccept = o.status === "pending";
      const canComplete = o.status === "accepted";
      const canCancel = o.status === "pending" || o.status === "accepted";
      return `<tr><td><strong>#${o.id}</strong><small style="display:block">${esc((o.created_at || "").slice(0, 16))}</small></td>
        <td>${esc(o.buyer_name)}<small style="display:block">${esc(o.buyer_phone)}</small></td>
        <td><strong>${esc(o.product_name)}</strong><small style="display:block">${esc(o.business_name)}</small></td>
        <td>${Number(o.total_price || 0).toLocaleString("ar")} ${o.currency === "USD" ? "دولار" : "ر.ي"}<small style="display:block">${o.quantity} × ${Number(o.unit_price || 0).toLocaleString("ar")}</small></td>
        <td>${esc(o.delivery_address)}</td>
        <td><span class="badge ${classes[o.status] || "badge-muted"}">${labels[o.status] || esc(o.status)}</span></td>
        <td><div class="admin-product-actions">${canAccept ? `<button type="button" class="btn-gold" data-market-order="${o.id}" data-status="accepted">قبول</button><button type="button" class="btn-danger" data-market-order="${o.id}" data-status="rejected">رفض</button>` : ""}${canComplete ? `<button type="button" data-market-order="${o.id}" data-status="completed">تأكيد الإكمال</button>` : ""}${canCancel ? `<button type="button" class="btn-outline" data-market-order="${o.id}" data-status="cancelled">إلغاء</button>` : ""}</div></td></tr>`;
    }).join("")}</tbody></table>`;
    wrap.querySelectorAll("[data-market-order]").forEach((btn) => btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.marketOrder), nextStatus = btn.dataset.status;
      const promptText = nextStatus === "accepted" ? "هل تعتمد قبول الطلب؟" : nextStatus === "rejected" ? "هل تريد رفض الطلب؟" : nextStatus === "completed" ? "هل تؤكد اكتمال الطلب؟" : "هل تريد إلغاء الطلب؟";
      if (!confirm(promptText)) return;
      const note = nextStatus === "rejected" || nextStatus === "cancelled" ? (window.prompt("ملاحظة للعميل وصاحب المتجر (اختياري):") || "") : "";
      btn.disabled = true;
      try {
        const result = await apiRequest(API.marketOrders, { method: "POST", body: JSON.stringify({ order_id: id, status: nextStatus, note }) });
        statusEl.textContent = result.message;
        await loadMarketOrders();
        await loadLogs();
      } catch (err) { statusEl.textContent = err.message; btn.disabled = false; }
    }));
  }

  // 6. Reviews
  async function loadReviews() {
    const statusEl = document.getElementById("reviewsStatus");
    statusEl.textContent = "جارٍ تحميل التقييمات...";
    try {
      const data = await apiRequest(API.reviews);
      cachedReviews = data.reviews || [];
      const avgs = data.provider_averages || [];

      document.getElementById("providerAveragesWrap").innerHTML = avgs.length
        ? `<table><thead><tr><th>النشاط</th><th>عدد التقييمات</th><th>المتوسط</th></tr></thead><tbody>${avgs.map((a) => `<tr><td>${esc(a.business_name)}</td><td>${a.total_reviews}</td><td><strong>${a.avg_rating} ★</strong></td></tr>`).join("")}</tbody></table>`
        : "<p>لا توجد تقييمات بعد.</p>";

      statusEl.textContent = `إجمالي التقييمات: ${cachedReviews.length}`;
      const wrap = document.getElementById("reviewsTableWrap");
      wrap.innerHTML = cachedReviews.length
        ? `<table><thead><tr><th>العميل</th><th>النشاط</th><th>التقييم</th><th>التعليق</th><th>التاريخ</th><th>إجراء</th></tr></thead><tbody>
            ${cachedReviews.map((r) => `
              <tr>
                <td>${esc(r.customer_name || "—")}</td>
                <td>${esc(r.business_name || "—")}</td>
                <td><strong>${"★".repeat(r.rating)}</strong> (${r.rating})</td>
                <td>${esc(r.comment || "—")}${r.reply_text ? `<br><small style="color:#17633e">رد النشاط: ${esc(r.reply_text)}</small>` : ""}</td>
                <td>${esc((r.created_at || "").slice(0, 10))}</td>
                <td><button type="button" class="btn-sm btn-danger" data-rev-del="${r.id}">حذف</button></td>
              </tr>
            `).join("")}
          </tbody></table>`
        : "<p>لا توجد تقييمات مسجلة.</p>";

      wrap.querySelectorAll("[data-rev-del]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          if (!confirm("هل تريد حذف هذا التقييم المخالف؟")) return;
          await apiRequest(API.reviews, { method: "POST", body: JSON.stringify({ action: "delete", review_id: Number(btn.dataset.revDel) }) });
          await loadReviews();
        });
      });
    } catch (err) {
      statusEl.textContent = err.message;
    }
  }

  // 8. Logs
  async function loadLogs() {
    const statusEl = document.getElementById("logsStatus");
    statusEl.textContent = "جارٍ تحميل سجل العمليات...";
    try {
      const data = await apiRequest(API.logs);
      cachedLogs = data.logs || [];
      statusEl.textContent = `عدد السجلات: ${cachedLogs.length}`;
      const wrap = document.getElementById("logsTableWrap");
      wrap.innerHTML = cachedLogs.length
        ? `<table><thead><tr><th>المسؤول</th><th>العملية</th><th>التفاصيل</th><th>التاريخ</th></tr></thead><tbody>
            ${cachedLogs.map((l) => `
              <tr>
                <td><strong>${esc(l.admin_name)}</strong></td>
                <td><span class="badge badge-muted">${esc(l.action_type)}</span></td>
                <td>${esc(l.details)}</td>
                <td>${esc(l.created_at)}</td>
              </tr>
            `).join("")}
          </tbody></table>`
        : "<p>لا توجد عمليات مسجلة بعد.</p>";
    } catch (err) {
      statusEl.textContent = err.message;
    }
  }

  // Filter listeners
  document.getElementById("filterProviderUsers")?.addEventListener("input", renderProviderUsers);
  document.getElementById("filterCustomersInput")?.addEventListener("input", renderCustomers);
  document.getElementById("filterCustomerState")?.addEventListener("change", renderCustomers);
  document.getElementById("filterBusinessesText")?.addEventListener("input", renderBusinesses);
  document.getElementById("filterBusinessCity")?.addEventListener("change", renderBusinesses);
  document.getElementById("filterBusinessCategory")?.addEventListener("change", renderBusinesses);
  document.getElementById("filterBusinessStatus")?.addEventListener("change", renderBusinesses);
  document.getElementById("filterBookingsText")?.addEventListener("input", renderBookings);
  document.getElementById("filterBookingsDate")?.addEventListener("change", renderBookings);
  document.getElementById("filterBookingsStatus")?.addEventListener("change", renderBookings);
  document.getElementById("filterMarketOrdersText")?.addEventListener("input", renderMarketOrders);
  document.getElementById("filterMarketOrdersStatus")?.addEventListener("change", loadMarketOrders);

  document.getElementById("reloadProviderUsersBtn")?.addEventListener("click", loadUsers);
  document.getElementById("reloadCustomersBtn")?.addEventListener("click", loadUsers);
  document.getElementById("reloadBusinessesBtn")?.addEventListener("click", loadBusinesses);
  document.getElementById("reloadBookingsBtn")?.addEventListener("click", loadBookings);
  document.getElementById("reloadLogsBtn")?.addEventListener("click", loadLogs);
  document.getElementById("reloadMarketOrdersBtn")?.addEventListener("click", loadMarketOrders);
  document.getElementById("runReportBtn")?.addEventListener("click", loadStats);

  refreshBtn.addEventListener("click", async () => {
    refreshBtn.disabled = true;
    await loadStats();
    refreshBtn.disabled = false;
  });

  logoutBtn.addEventListener("click", () => {
    if (!confirm("هل تريد تسجيل الخروج من لوحة الإدارة؟")) return;
    localStorage.removeItem("meead_token");
    localStorage.removeItem("meead_user");
    window.location.replace("index.html");
  });

  loadStats();
});
