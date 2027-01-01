"use strict";

(() => {
  const NOTIF_API = "/.netlify/functions/notifications";
  let pollTimer = null;
  let notifications = [];
  let unreadCount = 0;
  let hasLoadedNotifications = false;

  function getToken() {
    if (window.MeeadAuth && typeof window.MeeadAuth.getToken === "function") {
      return window.MeeadAuth.getToken();
    }
    try {
      return localStorage.getItem("meead_token");
    } catch {
      return null;
    }
  }

  function injectStyles() {
    if (document.getElementById("meeadNotifStyles")) return;
    const style = document.createElement("style");
    style.id = "meeadNotifStyles";
    style.textContent = `
      .meead-notif-wrap { position: relative; display: inline-flex; align-items: center; }
      .meead-notif-btn {
        position: relative; background: var(--color-surface, #fff); color: var(--color-primary, #183C32);
        border: 1px solid var(--color-border, #E9E5DC);
        border-radius: 8px; padding: 7px 12px; cursor: pointer; font-family: inherit;
        font-size: 13px; font-weight: 600; display: inline-flex; align-items: center; gap: 6px;
        transition: background-color .2s ease, border-color .2s ease;
      }
      .meead-notif-btn:hover { background: var(--color-background, #F7F6F2); border-color: var(--color-accent, #C5A875); }
      .meead-notif-badge {
        background: var(--color-accent, #C5A875); color: var(--color-primary-dark, #102B24); font-size: 11px; font-weight: 700;
        border-radius: 999px; padding: 1px 6px; min-width: 18px; text-align: center;
      }
      .meead-notif-badge[hidden] { display: none; }
      .meead-notif-dropdown {
        position: absolute; top: calc(100% + 8px); left: 0; width: min(360px, 92vw);
        background: var(--color-surface, #fff); color: var(--color-text, #292C29);
        border: 1px solid var(--color-border, #E9E5DC); border-radius: 14px;
        box-shadow: 0 12px 32px rgba(24, 60, 50, 0.12); z-index: 2500; overflow: hidden;
        text-align: right; direction: rtl;
        animation: dsToastIn 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
      }
      .meead-notif-header {
        display: flex; align-items: center; justify-content: space-between; padding: 12px 14px;
        background: var(--color-primary, #183C32); color: #fff; font-weight: 600; font-size: 14px;
      }
      .meead-notif-mark-all {
        background: transparent; border: 1px solid rgba(197, 168, 117, 0.5); color: var(--color-accent, #C5A875); border-radius: 8px;
        padding: 4px 9px; font-size: 11px; font-weight: 600; cursor: pointer; font-family: inherit;
      }
      .meead-notif-list { max-height: 360px; overflow-y: auto; }
      .meead-notif-item {
        padding: 12px 14px; border-bottom: 1px solid var(--color-border, #E9E5DC); cursor: pointer;
        transition: background-color .15s; display: block; text-decoration: none; color: inherit;
      }
      .meead-notif-item:hover { background: var(--color-background, #F7F6F2); }
      .meead-notif-item.unread { background: #FCFBF7; border-right: 4px solid var(--color-accent, #C5A875); }
      .meead-notif-title { font-weight: 700; font-size: 13px; color: var(--color-primary, #183C32); margin-bottom: 3px; }
      .meead-notif-msg { font-size: 12px; color: var(--color-muted, #85857D); line-height: 1.5; }
      .meead-notif-time { font-size: 11px; color: var(--color-muted, #85857D); margin-top: 4px; }
      .meead-notif-empty { padding: 24px 14px; text-align: center; color: var(--color-muted, #85857D); font-size: 13px; }
    `;
    document.head.appendChild(style);
  }

  function findNavContainer() {
    return (
      document.querySelector(".dashboard-nav") ||
      document.querySelector(".bookings-header-inner") ||
      document.querySelector(".top > div") ||
      document.querySelector("header nav")
    );
  }

  function formatTime(dt) {
    if (!dt) return "";
    try {
      const d = new Date(dt.replace(" ", "T") + (dt.includes("Z") ? "" : "Z"));
      if (Number.isNaN(d.getTime())) return dt;
      return d.toLocaleString("ar", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    } catch {
      return dt;
    }
  }

  function renderDropdown() {
    const badge = document.getElementById("meeadNotifBadge");
    const list = document.getElementById("meeadNotifList");
    if (badge) {
      badge.textContent = unreadCount > 99 ? "99+" : String(unreadCount);
      badge.hidden = unreadCount === 0;
    }
    if (!list) return;
    list.replaceChildren();

    if (!notifications.length) {
      const empty = document.createElement("div");
      empty.className = "meead-notif-empty";
      empty.textContent = "لا توجد إشعارات حتى الآن.";
      list.appendChild(empty);
      return;
    }

    notifications.forEach((n) => {
      const item = document.createElement("div");
      item.className = `meead-notif-item${n.is_read ? "" : " unread"}`;
      item.innerHTML = `
        <div class="meead-notif-title"></div>
        <div class="meead-notif-msg"></div>
        <div class="meead-notif-time"></div>
      `;
      item.querySelector(".meead-notif-title").textContent = n.title;
      item.querySelector(".meead-notif-msg").textContent = n.message;
      item.querySelector(".meead-notif-time").textContent = formatTime(n.created_at);

      item.addEventListener("click", async () => {
        if (!n.is_read) {
          await markRead(n.id);
        }
        if (n.link) {
          const targetPage = n.link.split("#")[0];
          const currentPage = window.location.pathname.split("/").pop() || "index.html";
          if (!targetPage || targetPage === currentPage) {
            const dropdown = document.getElementById("meeadNotifDropdown");
            if (dropdown) dropdown.hidden = true;
            if (n.link.includes("#")) {
              window.location.hash = n.link.split("#")[1];
            }
          } else {
            window.location.href = n.link;
          }
        }
      });

      list.appendChild(item);
    });

    renderNotificationsPage();
  }

  function renderNotificationsPage() {
    const pageList = document.getElementById("notificationsPageList");
    if (!pageList) return;
    const count = document.getElementById("notificationsUnreadCount");
    if (count) count.textContent = String(unreadCount);
    const total = document.getElementById("notificationsTotalCount");
    if (total) total.textContent = String(notifications.length);

    const filter = document.getElementById("notificationsFilter")?.value || "all";
    const visible = filter === "unread" ? notifications.filter((n) => !n.is_read) : notifications;
    pageList.replaceChildren();

    if (!visible.length) {
      const empty = document.createElement("div");
      empty.className = "notif-page-empty";
      empty.innerHTML = '<div class="notif-empty-icon">✓</div><strong>لا توجد إشعارات هنا</strong><p>سنخبرك عندما يصلك تحديث جديد.</p>';
      pageList.appendChild(empty);
      return;
    }

    visible.forEach((n) => {
      const item = document.createElement("article");
      item.className = `notif-page-item${n.is_read ? "" : " unread"}`;
      const icon = document.createElement("span");
      icon.className = "notif-page-icon";
      icon.textContent = n.type === "payment" ? "💳" : n.type === "booking" ? "📅" : n.type === "review" ? "⭐" : n.type === "system" ? "⚙️" : "🔔";
      const content = document.createElement("div");
      content.className = "notif-page-content";
      const title = document.createElement("h3"); title.textContent = n.title || "إشعار جديد";
      const message = document.createElement("p"); message.textContent = n.message || "";
      const time = document.createElement("time"); time.textContent = formatTime(n.created_at);
      content.append(title, message, time);
      const actions = document.createElement("div"); actions.className = "notif-page-actions";
      if (!n.is_read) {
        const unread = document.createElement("span"); unread.className = "notif-unread-dot"; unread.title = "غير مقروء"; actions.appendChild(unread);
      }
      item.append(icon, content, actions);
      item.tabIndex = 0;
      item.setAttribute("role", "button");
      const open = async () => {
        if (!n.is_read) await markRead(n.id);
        if (n.link) window.location.href = n.link;
      };
      item.addEventListener("click", open);
      item.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
      pageList.appendChild(item);
    });
  }

  async function fetchNotifications() {
    const token = getToken();
    const wrap = document.getElementById("meeadNotifWrap");
    if (!token) {
      if (wrap) wrap.hidden = true;
      const pageList = document.getElementById("notificationsPageList");
      if (pageList) pageList.innerHTML = '<div class="notif-page-empty"><div class="notif-empty-icon">↗</div><strong>سجّل الدخول لعرض إشعاراتك</strong><p>الإشعارات مرتبطة بحسابك ولا يمكن عرضها دون تسجيل الدخول.</p><a href="index.html" style="display:inline-block;margin-top:12px;color:#183C32;font-weight:700">العودة لتسجيل الدخول</a></div>';
      return;
    }
    if (wrap) wrap.hidden = false;

    try {
      const res = await fetch(`${NOTIF_API}?limit=100`, {
        headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!res.ok) {
        if (!hasLoadedNotifications) showNotificationsLoadError();
        return;
      }
      const data = await res.json();
      unreadCount = Number(data.unread_count || 0);
      notifications = Array.isArray(data.notifications) ? data.notifications : [];
      hasLoadedNotifications = true;
      renderDropdown();

      // Update any page-specific notification badge/panel if present
      window.dispatchEvent(
        new CustomEvent("meead:notifications-updated", {
          detail: { unread_count: unreadCount, notifications },
        })
      );
    } catch {
      // Keep previously loaded data during polling; show an error on first load.
      if (!hasLoadedNotifications) showNotificationsLoadError();
    }
  }

  function showNotificationsLoadError() {
    const pageList = document.getElementById("notificationsPageList");
    if (!pageList || hasLoadedNotifications) return;
    pageList.replaceChildren();
    const box = document.createElement("div");
    box.className = "notif-page-empty";
    const title = document.createElement("strong");
    title.textContent = "تعذر تحميل الإشعارات";
    const message = document.createElement("p");
    message.textContent = "تحقق من اتصالك بالإنترنت ثم أعد المحاولة.";
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "notif-mark-all";
    retry.style.marginTop = "14px";
    retry.textContent = "إعادة المحاولة";
    retry.addEventListener("click", fetchNotifications);
    box.append(title, message, retry);
    pageList.appendChild(box);
  }

  async function markRead(id) {
    const token = getToken();
    if (!token) return;
    try {
      const response = await fetch(`${NOTIF_API}?action=mark-read`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ id }),
      });
      if (!response.ok) throw new Error("تعذر تحديث حالة الإشعار.");
      notifications = notifications.map((n) => (n.id === id ? { ...n, is_read: true } : n));
      unreadCount = notifications.filter((n) => !n.is_read).length;
      renderDropdown();
      window.dispatchEvent(
        new CustomEvent("meead:notifications-updated", {
          detail: { unread_count: unreadCount, notifications },
        })
      );
    } catch (error) {
      showToast("تعذر تحديث الإشعار", error.message || "حاول مرة أخرى.");
    }
  }

  async function markAllRead() {
    const token = getToken();
    if (!token) return;
    try {
      const response = await fetch(`${NOTIF_API}?action=mark-all-read`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({}),
      });
      if (!response.ok) throw new Error("تعذر تحديث الإشعارات.");
      notifications = notifications.map((n) => ({ ...n, is_read: true }));
      unreadCount = 0;
      renderDropdown();
      window.dispatchEvent(
        new CustomEvent("meead:notifications-updated", {
          detail: { unread_count: unreadCount, notifications },
        })
      );
    } catch (error) {
      showToast("تعذر تحديث الإشعارات", error.message || "حاول مرة أخرى.");
    }
  }

  function mountBell() {
    const container = findNavContainer();
    if (!container || document.getElementById("meeadNotifWrap")) return;
    injectStyles();

    const wrap = document.createElement("div");
    wrap.id = "meeadNotifWrap";
    wrap.className = "meead-notif-wrap";
    wrap.hidden = !getToken();

    wrap.innerHTML = `
      <button type="button" id="meeadNotifBtn" class="meead-notif-btn" aria-label="الإشعارات">
        <span aria-hidden="true">🔔</span>
        <span>الإشعارات</span>
        <span id="meeadNotifBadge" class="meead-notif-badge" hidden>0</span>
      </button>
      <div id="meeadNotifDropdown" class="meead-notif-dropdown" hidden>
        <div class="meead-notif-header">
          <span>الإشعارات</span>
          <button type="button" id="meeadNotifMarkAll" class="meead-notif-mark-all">تحديد الكل كمقروء</button>
        </div>
        <div id="meeadNotifList" class="meead-notif-list"></div>
      </div>
    `;

    container.prepend(wrap);

    const btn = document.getElementById("meeadNotifBtn");
    const dropdown = document.getElementById("meeadNotifDropdown");
    const markAllBtn = document.getElementById("meeadNotifMarkAll");
    const pageMarkAll = document.getElementById("notificationsMarkAll");
    const pageFilter = document.getElementById("notificationsFilter");
    if (pageMarkAll) pageMarkAll.addEventListener("click", markAllRead);
    if (pageFilter) pageFilter.addEventListener("change", renderNotificationsPage);

    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      window.location.href = "notifications.html";
    });

    markAllBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      markAllRead();
    });

    document.addEventListener("click", (e) => {
      if (!wrap.contains(e.target)) {
        dropdown.hidden = true;
      }
    });
  }

  function showToast(title, message) {
    let container = document.getElementById("dsToastContainer");
    if (!container) {
      container = document.createElement("div");
      container.id = "dsToastContainer";
      container.className = "ds-toast-container";
      document.body.appendChild(container);
    }
    const toast = document.createElement("div");
    toast.className = "ds-toast";
    toast.innerHTML = `<div class="ds-toast-title"></div><div></div>`;
    toast.querySelector(".ds-toast-title").textContent = title || "إشعار";
    toast.lastElementChild.textContent = message || "";
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transition = "opacity 200ms ease";
      setTimeout(() => toast.remove(), 220);
    }, 4000);
  }

  window.MeeadNotifications = {
    refresh: fetchNotifications,
    markRead,
    markAllRead,
    toast: showToast,
    getNotifications: () => notifications,
    getUnreadCount: () => unreadCount,
  };

  document.addEventListener("DOMContentLoaded", () => {
    mountBell();
    fetchNotifications();
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(fetchNotifications, 30000);
  });

  window.addEventListener("meead:auth-change", fetchNotifications);
})();
