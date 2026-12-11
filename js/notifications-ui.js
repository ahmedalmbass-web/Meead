"use strict";

(() => {
  const NOTIF_API = "/.netlify/functions/notifications";
  let pollTimer = null;
  let notifications = [];
  let unreadCount = 0;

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
        position: relative; background: #ffffff1a; color: #fff; border: 1px solid #ffffff35;
        border-radius: 10px; padding: 7px 12px; cursor: pointer; font-family: inherit;
        font-size: 14px; font-weight: 700; display: inline-flex; align-items: center; gap: 6px;
        transition: background .2s ease;
      }
      .meead-notif-btn:hover { background: #ffffff2e; }
      .meead-notif-badge {
        background: #d8bd7c; color: #123c32; font-size: 11px; font-weight: 800;
        border-radius: 999px; padding: 1px 6px; min-width: 18px; text-align: center;
      }
      .meead-notif-badge[hidden] { display: none; }
      .meead-notif-dropdown {
        position: absolute; top: calc(100% + 8px); left: 0; width: min(360px, 92vw);
        background: #fff; color: #1b2b26; border: 1px solid #e4e2d8; border-radius: 14px;
        box-shadow: 0 12px 32px rgba(18, 60, 50, 0.18); z-index: 2500; overflow: hidden;
        text-align: right; direction: rtl;
      }
      .meead-notif-header {
        display: flex; align-items: center; justify-content: space-between; padding: 12px 14px;
        background: #123c32; color: #fff; font-weight: 700; font-size: 14px;
      }
      .meead-notif-mark-all {
        background: transparent; border: 1px solid #d8bd7c80; color: #d8bd7c; border-radius: 8px;
        padding: 4px 9px; font-size: 11px; font-weight: 700; cursor: pointer; font-family: inherit;
      }
      .meead-notif-list { max-height: 360px; overflow-y: auto; }
      .meead-notif-item {
        padding: 12px 14px; border-bottom: 1px solid #f0eee4; cursor: pointer;
        transition: background .15s; display: block; text-decoration: none; color: inherit;
      }
      .meead-notif-item:hover { background: #f7f6f0; }
      .meead-notif-item.unread { background: #fcfbf5; border-right: 4px solid #d8bd7c; }
      .meead-notif-title { font-weight: 800; font-size: 13px; color: #123c32; margin-bottom: 3px; }
      .meead-notif-msg { font-size: 12px; color: #52615b; line-height: 1.5; }
      .meead-notif-time { font-size: 11px; color: #8c9691; margin-top: 4px; }
      .meead-notif-empty { padding: 24px 14px; text-align: center; color: #75817b; font-size: 13px; }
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
  }

  async function fetchNotifications() {
    const token = getToken();
    const wrap = document.getElementById("meeadNotifWrap");
    if (!token) {
      if (wrap) wrap.hidden = true;
      return;
    }
    if (wrap) wrap.hidden = false;

    try {
      const res = await fetch(NOTIF_API, {
        headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      unreadCount = Number(data.unread_count || 0);
      notifications = Array.isArray(data.notifications) ? data.notifications : [];
      renderDropdown();

      // Update any page-specific notification badge/panel if present
      window.dispatchEvent(
        new CustomEvent("meead:notifications-updated", {
          detail: { unread_count: unreadCount, notifications },
        })
      );
    } catch {
      // ignore transient network errors during polling
    }
  }

  async function markRead(id) {
    const token = getToken();
    if (!token) return;
    try {
      await fetch(`${NOTIF_API}?action=mark-read`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ id }),
      });
      notifications = notifications.map((n) => (n.id === id ? { ...n, is_read: true } : n));
      unreadCount = notifications.filter((n) => !n.is_read).length;
      renderDropdown();
      window.dispatchEvent(
        new CustomEvent("meead:notifications-updated", {
          detail: { unread_count: unreadCount, notifications },
        })
      );
    } catch {}
  }

  async function markAllRead() {
    const token = getToken();
    if (!token) return;
    try {
      await fetch(`${NOTIF_API}?action=mark-all-read`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({}),
      });
      notifications = notifications.map((n) => ({ ...n, is_read: true }));
      unreadCount = 0;
      renderDropdown();
      window.dispatchEvent(
        new CustomEvent("meead:notifications-updated", {
          detail: { unread_count: unreadCount, notifications },
        })
      );
    } catch {}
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

    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      dropdown.hidden = !dropdown.hidden;
      if (!dropdown.hidden) fetchNotifications();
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

  window.MeeadNotifications = {
    refresh: fetchNotifications,
    markRead,
    markAllRead,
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
