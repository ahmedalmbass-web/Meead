"use strict";

(() => {
  function greetingFor(hour) {
    if (hour >= 4 && hour < 12) return "صباح الخير";
    if (hour >= 12 && hour < 17) return "مساء الخير";
    if (hour >= 17 && hour < 22) return "مساء النور";
    return "أهلًا بك في ميعاد";
  }

  function updateWelcome() {
    const label = document.getElementById("homeGreetingLabel");
    const nameNode = document.getElementById("homeGreetingName");
    const avatar = document.getElementById("homeAvatar");
    const user = window.MeeadAuth?.isLoggedIn() ? window.MeeadAuth.getUser() : null;
    const name = String(user?.name || "").trim();

    if (label) label.textContent = greetingFor(new Date().getHours());
    if (nameNode) nameNode.textContent = name || "اكتشف ما يناسبك اليوم";
    if (avatar) avatar.textContent = name ? ([...name][0] || "م") : "م";
  }

  function updateNotificationDot(event) {
    const dot = document.getElementById("homeNotificationDot");
    if (!dot) return;
    const count = Number(event?.detail?.unread_count ?? window.MeeadNotifications?.getUnreadCount?.() ?? 0);
    dot.hidden = !Number.isFinite(count) || count < 1;
  }

  document.addEventListener("DOMContentLoaded", () => {
    updateWelcome();
    document.getElementById("homeProfileBtn")?.addEventListener("click", () => {
      document.getElementById("loginBtn")?.click();
    });
    window.addEventListener("meead:auth-change", updateWelcome);
    window.addEventListener("meead:notifications-updated", updateNotificationDot);
    updateNotificationDot();
  });
})();
