"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const FAVORITES_API = "/.netlify/functions/favorites";
  const REVIEWS_API = "/.netlify/functions/reviews";
  const BOOKINGS_API = "/.netlify/functions/bookings";
  const auth = window.MeeadAuth;

  if (!auth?.isLoggedIn()) return;

  let allBookings = [];
  let currentStatusFilter = "all";

  // 1. Update Welcome Avatar & Logout
  const user = auth.getUser();
  const avatarHolder = document.getElementById("custAvatarHolder");
  if (avatarHolder && user?.avatar_url) {
    const avatarUrl = String(user.avatar_url || "");
    if (/^https:\/\//i.test(avatarUrl)) {
      const avatar = document.createElement("img");
      avatar.src = avatarUrl;
      avatar.alt = "الصورة الشخصية";
      avatar.referrerPolicy = "no-referrer";
      avatar.style.cssText = "width:42px;height:42px;border-radius:50%;object-fit:cover;";
      avatarHolder.replaceChildren(avatar);
    }
  }
  document.getElementById("custLogoutBtn")?.addEventListener("click", () => {
    auth.logout();
    window.location.replace("index.html");
  });

  // 2. Customer Tabs
  const tabBtns = document.querySelectorAll(".cust-tab-btn");
  const tabPanes = document.querySelectorAll(".cust-tab-pane");
  tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.target;
      tabBtns.forEach((b) => {
        b.classList.remove("active");
        b.style.background = "#e8e8df";
        b.style.color = "#123c32";
      });
      btn.classList.add("active");
      btn.style.background = "#123c32";
      btn.style.color = "#fff";
      tabPanes.forEach((p) => { p.hidden = p.id !== target; });
      if (target === "myFavoritesSection") loadFavorites();
      if (target === "myReviewsSection") loadMyReviews();
    });
  });

  // 3. Stats & Filtering on Loaded Bookings
  window.addEventListener("meead:customer-bookings-loaded", (e) => {
    allBookings = Array.isArray(e.detail?.bookings) ? e.detail.bookings : [];
    const today = new Date().toISOString().slice(0, 10);

    const total = allBookings.length;
    const upcoming = allBookings.filter((b) => b.appointment_date >= today && ["pending", "confirmed"].includes(b.status)).length;
    const pending = allBookings.filter((b) => b.status === "pending").length;
    const completed = allBookings.filter((b) => b.status === "completed").length;

    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };
    set("custStatTotal", total);
    set("custStatUpcoming", upcoming);
    set("custStatPending", pending);
    set("custStatCompleted", completed);

    const lastHint = document.getElementById("custLastBookingHint");
    if (lastHint && allBookings[0]) {
      lastHint.textContent = `آخر حجز: ${allBookings[0].business_name} (${allBookings[0].service_name}) بتاريخ ${allBookings[0].appointment_date}`;
    }

    applyBookingFilters();
  });

  function applyBookingFilters() {
    const q = (document.getElementById("custBookingSearch")?.value || "").trim().toLowerCase();
    const dt = document.getElementById("custBookingDate")?.value || "";
    const today = new Date().toISOString().slice(0, 10);
    const cards = document.querySelectorAll("#myBookingsList .customer-booking-card");

    cards.forEach((card) => {
      const st = card.dataset.status || "";
      const cDate = card.dataset.date || "";
      const cSearch = card.dataset.search || "";

      let show = true;
      if (currentStatusFilter === "upcoming") {
        show = cDate >= today && ["pending", "confirmed"].includes(st);
      } else if (currentStatusFilter !== "all") {
        show = st === currentStatusFilter;
      }
      if (show && dt && cDate !== dt) show = false;
      if (show && q && !cSearch.includes(q)) show = false;
      card.style.display = show ? "" : "none";
    });
  }

  document.querySelectorAll(".cust-filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".cust-filter-btn").forEach((b) => {
        b.classList.remove("active");
        b.style.background = "#fff";
        b.style.color = "#123c32";
      });
      btn.classList.add("active");
      btn.style.background = "#123c32";
      btn.style.color = "#fff";
      currentStatusFilter = btn.dataset.status || "all";
      applyBookingFilters();
    });
  });

  document.getElementById("custBookingSearch")?.addEventListener("input", applyBookingFilters);
  document.getElementById("custBookingDate")?.addEventListener("change", applyBookingFilters);

  // 4. Booking Detail Modal
  const detailModal = document.getElementById("bookingDetailModal");
  const detailBody = document.getElementById("bookingDetailBody");
  const detailTitle = document.getElementById("bookingDetailTitle");

  document.getElementById("closeBookingDetailModal")?.addEventListener("click", () => {
    if (detailModal) detailModal.style.display = "none";
  });

  window.addEventListener("meead:open-booking-detail", async (e) => {
    const b = e.detail?.booking;
    if (!b || !detailModal || !detailBody) return;
    detailTitle.textContent = `تفاصيل الحجز #${b.id}`;
    detailBody.innerHTML = `<p>جارٍ تحميل التفاصيل وسجل الحالة...</p>`;
    detailModal.style.display = "flex";

    let historyHtml = "<p>لا يوجد سجل تغييرات بعد.</p>";
    try {
      const res = await fetch(`${BOOKINGS_API}?action=history&booking_id=${b.id}`, {
        headers: { Authorization: `Bearer ${auth.getToken()}` },
      });
      if (res.ok) {
        const hd = await res.json();
        if ((hd.history || []).length) {
          historyHtml = `<ul style="padding-right:18px;font-size:13px;">${hd.history.map((h) => `<li><strong>${h.new_status}</strong> ${h.note ? `(${h.note})` : ""} — <small>${h.created_at}</small></li>`).join("")}</ul>`;
        }
      }
    } catch {}

    detailBody.innerHTML = `
      <div style="line-height:1.8;font-size:14px;">
        <p><strong>النشاط:</strong> ${b.business_name} (${b.provider_city || ""} ${b.provider_address || ""})</p>
        <p><strong>الخدمة:</strong> ${b.service_name} — <strong>${b.price ?? "—"} ${b.currency || ""}</strong></p>
        <p><strong>الموعد:</strong> ${b.appointment_date} الساعة ${b.start_time}</p>
        <p><strong>هاتف النشاط:</strong> ${b.provider_phone || "—"}</p>
        ${b.rejection_reason ? `<p style="color:#a33c36;"><strong>سبب الرفض:</strong> ${b.rejection_reason}</p>` : ""}
        <p><strong>تحديثات حالة الحجز:</strong></p>
        ${historyHtml}
      </div>
    `;
  });

  // 5. Favorites
  async function loadFavorites() {
    const list = document.getElementById("myFavoritesList");
    const status = document.getElementById("myFavoritesStatus");
    if (!list) return;
    if (status) status.textContent = "جارٍ التحميل...";
    try {
      const res = await fetch(FAVORITES_API, {
        headers: { Authorization: `Bearer ${auth.getToken()}` },
      });
      const data = await res.json();
      const favs = data.favorites || [];
      const statFav = document.getElementById("custStatFavorites");
      if (statFav) statFav.textContent = String(favs.length);
      if (status) status.textContent = favs.length ? `عدد الأنشطة المفضلة: ${favs.length}` : "لم تضف أي نشاط إلى المفضلة بعد.";
      list.replaceChildren();

      favs.forEach((f) => {
        const card = document.createElement("article");
        card.style.cssText = "background:#fff;border:1px solid #e8e8df;border-radius:14px;padding:14px;";
        card.innerHTML = `
          <h3 style="margin:0 0 6px;color:#123c32;">${f.business_name}</h3>
          <p style="margin:0 0 8px;font-size:13px;color:#75817b;">${f.category} • ${f.city} ${f.district || ""}</p>
          <p style="margin:0 0 12px;font-size:13px;">⭐ ${f.avg_rating || "جديد"} (${f.reviews_count} تقييم)</p>
        `;
        const row = document.createElement("div");
        row.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;";
        const go = document.createElement("a");
        go.href = `index.html?provider=${f.provider_id}`;
        go.textContent = "فتح النشاط والحجز";
        go.style.cssText = "background:#123c32;color:#fff;padding:7px 12px;border-radius:8px;text-decoration:none;font-size:12px;font-weight:700;";
        const rem = document.createElement("button");
        rem.type = "button";
        rem.textContent = "إزالة";
        rem.style.cssText = "background:#fff5f4;color:#a33c36;border:1px solid #efd6d3;padding:7px 12px;border-radius:8px;cursor:pointer;font-size:12px;font-weight:700;";
        rem.addEventListener("click", async () => {
          await fetch(FAVORITES_API, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${auth.getToken()}` },
            body: JSON.stringify({ provider_id: f.provider_id, action: "remove" }),
          });
          loadFavorites();
        });
        row.append(go, rem);
        card.appendChild(row);
        list.appendChild(card);
      });
    } catch {
      if (status) status.textContent = "تعذر تحميل المفضلة.";
    }
  }

  // 6. My Reviews + Edit
  async function loadMyReviews() {
    const list = document.getElementById("myReviewsList");
    const status = document.getElementById("myReviewsStatus");
    if (!list) return;
    if (status) status.textContent = "جارٍ تحميل تقييماتك...";
    try {
      const res = await fetch(REVIEWS_API, {
        headers: { Authorization: `Bearer ${auth.getToken()}` },
      });
      const data = await res.json();
      const revs = data.reviews || [];
      if (status) status.textContent = revs.length ? `عدد تقييماتك: ${revs.length}` : "لم تقم بإضافة أي تقييم بعد.";
      list.replaceChildren();

      revs.forEach((r) => {
        const card = document.createElement("article");
        card.style.cssText = "background:#fff;border:1px solid #e8e8df;border-radius:12px;padding:14px;margin-bottom:10px;";
        card.innerHTML = `
          <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;">
            <strong style="color:#123c32;">${r.business_name} (${r.service_name || ""})</strong>
            <span style="color:#b48d3a;font-weight:800;">${"★".repeat(r.rating)}${"☆".repeat(5 - r.rating)}</span>
          </div>
          <p style="margin:6px 0;font-size:13px;">${r.comment || "بدون تعليق"}</p>
          ${r.reply_text ? `<div style="background:#f7f6f0;padding:8px 12px;border-radius:8px;font-size:12px;color:#123c32;margin-top:6px;"><strong>رد النشاط:</strong> ${r.reply_text}</div>` : ""}
        `;
        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.textContent = "✏️ تعديل التقييم";
        editBtn.style.cssText = "margin-top:8px;background:#f7f6f0;color:#123c32;border:1px solid #d5ceba;border-radius:8px;padding:5px 10px;font-size:12px;cursor:pointer;font-weight:700;";
        editBtn.addEventListener("click", async () => {
          const newRating = Number(prompt("التقييم من 1 إلى 5:", String(r.rating)));
          if (!Number.isInteger(newRating) || newRating < 1 || newRating > 5) return;
          const newComment = prompt("التعليق:", r.comment || "") || "";
          await fetch(REVIEWS_API, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${auth.getToken()}` },
            body: JSON.stringify({ action: "update", review_id: r.id, rating: newRating, comment: newComment }),
          });
          loadMyReviews();
        });
        card.appendChild(editBtn);
        list.appendChild(card);
      });
    } catch {
      if (status) status.textContent = "تعذر تحميل التقييمات.";
    }
  }

  // Preload favorites count for KPI card
  loadFavorites();
});
