"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const STATS_API = "/.netlify/functions/provider-stats";
  const CUSTOMERS_API = "/.netlify/functions/provider-customers";
  const REVIEWS_API = "/.netlify/functions/provider-reviews";
  const AVAIL_API = "/.netlify/functions/availability";

  const auth = window.MeeadAuth;
  let bookingsChart = null;
  let cachedCustomers = [];

  const weekdays = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

  async function api(url, options = {}) {
    const token = auth?.getToken();
    const res = await fetch(url, {
      ...options,
      cache: "no-store",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || "تعذر تنفيذ الطلب");
    return data;
  }

  function currentProviderId() {
    const sel = document.getElementById("availabilityProviderSelect") || document.getElementById("serviceProviderSelect");
    const id = Number(sel?.value);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  }

  // 1. Provider KPIs & Chart
  async function loadProviderStats() {
    if (!auth?.isLoggedIn() || auth.getUser()?.role !== "provider") return;
    try {
      const data = await api(STATS_API);
      const s = data.stats || {};
      const map = {
        statTotalBookings: s.total,
        statTodayBookings: s.today,
        statUpcomingBookings: s.upcoming,
        statPendingBookings: s.pending,
        statConfirmedBookings: s.confirmed,
        statCompletedBookings: s.completed,
        statCancelledBookings: s.cancelled,
        statCustomersCount: s.customers,
      };
      for (const [id, val] of Object.entries(map)) {
        const el = document.getElementById(id);
        if (el) el.textContent = String(Number(val || 0));
      }
      const avgEl = document.getElementById("statAvgRating");
      if (avgEl) avgEl.textContent = `${Number(s.avg_rating || 0).toFixed(1)} (${s.total_reviews || 0})`;
      const revEl = document.getElementById("statRevenue");
      if (revEl) revEl.textContent = `${Number(s.revenue || 0).toLocaleString("ar-YE")} ر.ي`;

      const canvas = document.getElementById("providerBookingsChart");
      if (canvas && typeof Chart !== "undefined" && Array.isArray(s.daily_chart)) {
        if (bookingsChart) bookingsChart.destroy();
        bookingsChart = new Chart(canvas, {
          type: "line",
          data: {
            labels: s.daily_chart.map((d) => d.label),
            datasets: [{
              label: "الحجوزات اليومية",
              data: s.daily_chart.map((d) => d.count),
              borderColor: "#123c32",
              backgroundColor: "rgba(18, 60, 50, 0.12)",
              fill: true,
              tension: 0.3,
            }],
          },
          options: { responsive: true, plugins: { legend: { display: false } } },
        });
      }
    } catch {}
  }

  // 2. Breaks & Days Off
  async function loadBreaksAndDaysOff() {
    const pid = currentProviderId();
    const breaksList = document.getElementById("breaksList");
    const daysOffList = document.getElementById("daysOffList");
    if (!pid || !breaksList || !daysOffList) return;

    try {
      const data = await api(`${AVAIL_API}?providerId=${pid}`);
      const breaks = data.breaks || [];
      const daysOff = data.days_off || [];

      breaksList.replaceChildren();
      if (!breaks.length) {
        breaksList.innerHTML = `<p style="color:#75817b;font-size:13px;">لا توجد أوقات استراحة مسجلة.</p>`;
      } else {
        breaks.forEach((b, idx) => {
          const row = document.createElement("div");
          row.style.cssText = "display:flex;justify-content:space-between;align-items:center;padding:8px 12px;background:#fff;border:1px solid #e8e8df;border-radius:8px;margin-bottom:6px;font-size:13px;";
          row.innerHTML = `<span><strong>${weekdays[b.weekday] || ""}</strong>: من ${b.start_time} إلى ${b.end_time}</span>`;
          const del = document.createElement("button");
          del.type = "button";
          del.textContent = "حذف";
          del.style.cssText = "background:#fff5f4;color:#a33c36;border:1px solid #efd6d3;border-radius:6px;padding:4px 10px;cursor:pointer;font-size:12px;";
          del.addEventListener("click", async () => {
            const next = breaks.filter((_, i) => i !== idx);
            await api(AVAIL_API, {
              method: "POST",
              body: JSON.stringify({ action: "save_breaks", provider_id: pid, breaks: next }),
            });
            loadBreaksAndDaysOff();
          });
          row.appendChild(del);
          breaksList.appendChild(row);
        });
      }

      daysOffList.replaceChildren();
      if (!daysOff.length) {
        daysOffList.innerHTML = `<p style="color:#75817b;font-size:13px;">لا توجد إجازات أو استثناءات قادمة.</p>`;
      } else {
        daysOff.forEach((d) => {
          const row = document.createElement("div");
          row.style.cssText = "display:flex;justify-content:space-between;align-items:center;padding:8px 12px;background:#fff;border:1px solid #e8e8df;border-radius:8px;margin-bottom:6px;font-size:13px;";
          row.innerHTML = `<span>📅 <strong>${d.off_date}</strong> ${d.reason ? `— ${d.reason}` : "(مغلق طوال اليوم)"}</span>`;
          const del = document.createElement("button");
          del.type = "button";
          del.textContent = "إزالة";
          del.style.cssText = "background:#fff5f4;color:#a33c36;border:1px solid #efd6d3;border-radius:6px;padding:4px 10px;cursor:pointer;font-size:12px;";
          del.addEventListener("click", async () => {
            await api(AVAIL_API, {
              method: "POST",
              body: JSON.stringify({ action: "remove_day_off", provider_id: pid, id: d.id }),
            });
            loadBreaksAndDaysOff();
          });
          row.appendChild(del);
          daysOffList.appendChild(row);
        });
      }
    } catch {}
  }

  document.getElementById("addBreakBtn")?.addEventListener("click", async () => {
    const pid = currentProviderId();
    const status = document.getElementById("breaksStatus");
    if (!pid) {
      if (status) status.textContent = "اختر النشاط أولًا.";
      return;
    }
    const weekday = Number(document.getElementById("breakWeekday").value);
    const start_time = document.getElementById("breakStart").value;
    const end_time = document.getElementById("breakEnd").value;
    try {
      const existing = await api(`${AVAIL_API}?providerId=${pid}`);
      const next = [...(existing.breaks || []), { weekday, start_time, end_time }];
      const res = await api(AVAIL_API, {
        method: "POST",
        body: JSON.stringify({ action: "save_breaks", provider_id: pid, breaks: next }),
      });
      if (status) status.textContent = res.message || "تمت إضافة الاستراحة";
      loadBreaksAndDaysOff();
    } catch (err) {
      if (status) status.textContent = err.message;
    }
  });

  document.getElementById("addDayOffBtn")?.addEventListener("click", async () => {
    const pid = currentProviderId();
    const status = document.getElementById("daysOffStatus");
    if (!pid) {
      if (status) status.textContent = "اختر النشاط أولًا.";
      return;
    }
    const off_date = document.getElementById("dayOffDate").value;
    const reason = document.getElementById("dayOffReason").value.trim();
    if (!off_date) {
      if (status) status.textContent = "حدد تاريخ الإجازة.";
      return;
    }
    try {
      const res = await api(AVAIL_API, {
        method: "POST",
        body: JSON.stringify({ action: "add_day_off", provider_id: pid, off_date, reason, is_full_day: true }),
      });
      if (status) status.textContent = res.message || "تمت إضافة الإجازة";
      document.getElementById("dayOffReason").value = "";
      loadBreaksAndDaysOff();
    } catch (err) {
      if (status) status.textContent = err.message;
    }
  });

  // 3. Customers CRM
  async function loadProviderCustomers() {
    const listEl = document.getElementById("providerCustomersList");
    const statusEl = document.getElementById("providerCustomersStatus");
    if (!listEl || !statusEl) return;
    statusEl.textContent = "جارٍ تحميل سجل العملاء...";
    try {
      const data = await api(CUSTOMERS_API);
      cachedCustomers = data.customers || [];
      renderCustomers();
    } catch (err) {
      statusEl.textContent = err.message;
    }
  }

  function renderCustomers() {
    const listEl = document.getElementById("providerCustomersList");
    const statusEl = document.getElementById("providerCustomersStatus");
    const q = (document.getElementById("providerCustomerSearch")?.value || "").trim().toLowerCase();
    const filtered = cachedCustomers.filter((c) => !q || `${c.name} ${c.phone} ${c.business_name}`.toLowerCase().includes(q));
    statusEl.textContent = `عدد العملاء: ${filtered.length}`;
    listEl.replaceChildren();

    if (!filtered.length) {
      listEl.innerHTML = `<p style="color:#75817b;">لا يوجد عملاء مطابقون حتى الآن.</p>`;
      return;
    }

    filtered.forEach((c) => {
      const card = document.createElement("article");
      card.style.cssText = "border:1px solid #e2e1d7;border-radius:12px;padding:14px;margin-bottom:12px;background:#fff;";
      card.innerHTML = `
        <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;">
          <strong style="color:#123c32;font-size:16px;">${c.name}</strong>
          <span style="font-size:12px;background:#f7f6f0;padding:4px 10px;border-radius:8px;">${c.bookings_count} حجوزات • آخر زيارة: ${c.last_visit || "—"}</span>
        </div>
        <p style="margin:6px 0;font-size:13px;color:#555;">📞 ${c.phone || "—"} • النشاط: ${c.business_name}</p>
      `;

      const noteWrap = document.createElement("div");
      noteWrap.style.cssText = "display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;";
      const input = document.createElement("input");
      input.type = "text";
      input.placeholder = "ملاحظة خاصة عن العميل (تظهر لك فقط)...";
      input.value = c.internal_note || "";
      input.style.cssText = "flex:1;min-width:200px;min-height:38px;";
      const saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.className = "dashboard-button";
      saveBtn.style.cssText = "margin:0;padding:7px 14px;font-size:12px;";
      saveBtn.textContent = "حفظ الملاحظة";
      saveBtn.addEventListener("click", async () => {
        saveBtn.disabled = true;
        try {
          await api(CUSTOMERS_API, {
            method: "POST",
            body: JSON.stringify({ provider_id: c.provider_id, customer_user_id: c.customer_user_id, note: input.value }),
          });
          c.internal_note = input.value;
          saveBtn.textContent = "✓ تم الحفظ";
          setTimeout(() => { saveBtn.textContent = "حفظ الملاحظة"; }, 2000);
        } catch (err) {
          alert(err.message);
        } finally {
          saveBtn.disabled = false;
        }
      });
      noteWrap.append(input, saveBtn);
      card.appendChild(noteWrap);
      listEl.appendChild(card);
    });
  }

  document.getElementById("providerCustomerSearch")?.addEventListener("input", renderCustomers);

  // 4. Reviews & Replies
  async function loadProviderReviews() {
    const listEl = document.getElementById("providerReviewsList");
    const sumEl = document.getElementById("providerReviewsSummary");
    const statusEl = document.getElementById("providerReviewsStatus");
    if (!listEl || !statusEl) return;
    statusEl.textContent = "جارٍ تحميل التقييمات...";
    try {
      const data = await api(REVIEWS_API);
      sumEl.textContent = `متوسط التقييم: ${Number(data.avg_rating || 0).toFixed(1)} ★ | إجمالي التقييمات: ${data.total_reviews || 0}`;
      const reviews = data.reviews || [];
      statusEl.textContent = "";
      listEl.replaceChildren();
      if (!reviews.length) {
        listEl.innerHTML = `<p style="color:#75817b;">لا توجد تقييمات على أنشطتك حتى الآن.</p>`;
        return;
      }

      reviews.forEach((r) => {
        const card = document.createElement("article");
        card.style.cssText = "border:1px solid #e2e1d7;border-radius:12px;padding:14px;margin-bottom:12px;background:#fff;";
        card.innerHTML = `
          <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;">
            <strong>${r.customer_name || "عميل"} — ${r.business_name}</strong>
            <span style="color:#b48d3a;font-weight:800;">${"★".repeat(r.rating)}${"☆".repeat(5 - r.rating)}</span>
          </div>
          <p style="margin:6px 0;font-size:13px;color:#333;">${r.comment || "بدون تعليق نصي"}</p>
          <small style="color:#75817b;">الخدمة: ${r.service_name || "—"} • ${(r.created_at || "").slice(0, 10)}</small>
        `;

        const replyWrap = document.createElement("div");
        replyWrap.style.cssText = "display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;";
        const replyInput = document.createElement("input");
        replyInput.type = "text";
        replyInput.placeholder = "اكتب ردك على تقييم العميل...";
        replyInput.value = r.reply_text || "";
        replyInput.style.cssText = "flex:1;min-width:200px;min-height:38px;";
        const replyBtn = document.createElement("button");
        replyBtn.type = "button";
        replyBtn.className = "dashboard-button";
        replyBtn.style.cssText = "margin:0;padding:7px 14px;font-size:12px;";
        replyBtn.textContent = r.reply_text ? "تحديث الرد" : "إرسال الرد";
        replyBtn.addEventListener("click", async () => {
          if (!replyInput.value.trim()) return;
          replyBtn.disabled = true;
          try {
            await api(REVIEWS_API, {
              method: "POST",
              body: JSON.stringify({ review_id: r.id, reply_text: replyInput.value.trim() }),
            });
            replyBtn.textContent = "✓ تم الحفظ";
            setTimeout(() => { replyBtn.textContent = "تحديث الرد"; }, 2000);
          } catch (err) {
            alert(err.message);
          } finally {
            replyBtn.disabled = false;
          }
        });
        replyWrap.append(replyInput, replyBtn);
        card.appendChild(replyWrap);
        listEl.appendChild(card);
      });
    } catch (err) {
      statusEl.textContent = err.message;
    }
  }

  window.addEventListener("meead:provider-tab-change", (e) => {
    const targetId = e.detail?.targetId;
    if (targetId === "availabilityManagement") loadBreaksAndDaysOff();
    else if (targetId === "providerCustomersSection") loadProviderCustomers();
    else if (targetId === "providerReviewsSection") loadProviderReviews();
  });

  document.getElementById("availabilityProviderSelect")?.addEventListener("change", loadBreaksAndDaysOff);
  document.getElementById("serviceProviderSelect")?.addEventListener("change", loadBreaksAndDaysOff);

  loadProviderStats();
  window.addEventListener("meead:auth-change", loadProviderStats);
});
