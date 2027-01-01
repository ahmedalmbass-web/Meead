"use strict";

document.addEventListener("DOMContentLoaded", async () => {
  const auth = window.MeeadAuth;
  const status = document.getElementById("acStatus");
  const content = document.getElementById("acContent");
  if (!auth || !status || !content) return;

  const byId = (id) => document.getElementById(id);
  const roleLabels = { customer: "عميل", provider: "صاحب نشاط", admin: "إدارة ميعاد" };
  let currentUser = null;

  function showStatus(message, isError = false) {
    status.textContent = message;
    status.classList.toggle("error", isError);
    status.hidden = false;
  }
  function showMessage(id, message, type = "") {
    const node = byId(id);
    if (!node) return;
    node.textContent = message;
    node.className = `ac-form-message ${type}`.trim();
  }
  function formatDate(value) {
    if (!value) return "غير متاح";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value) : new Intl.DateTimeFormat("ar-YE", { year: "numeric", month: "long", day: "numeric" }).format(date);
  }
  function render(user) {
    currentUser = user;
    const name = String(user.name || "مستخدم ميعاد").trim();
    const accountId = /^MYD-[0-9]{8,}$/.test(String(user.account_id || ""))
      ? user.account_id
      : Number.isSafeInteger(Number(user.id)) && Number(user.id) > 0
        ? `MYD-${String(Number(user.id)).padStart(8, "0")}` : "غير متاح";
    byId("acName").textContent = name;
    byId("acRole").textContent = roleLabels[user.role] || "حساب ميعاد";
    byId("acAvatar").textContent = [...name][0] || "م";
    byId("acAccountId").textContent = accountId;
    byId("acAccountState").textContent = Number(user.is_active) === 0 ? "معطّل" : "نشط";
    byId("acProfileName").value = user.name || "";
    byId("acProfilePhone").value = user.phone || "";
    byId("acProfileEmail").value = user.email || "";
    byId("acEmailVerified").textContent = user.email_verified ? "مؤكد" : "غير مؤكد";
    byId("acEmailVerified").style.color = user.email_verified ? "var(--color-success)" : "var(--color-warning)";
    byId("acActiveState").textContent = Number(user.is_active) === 0 ? "غير نشط" : "نشط";
    byId("acRoleDetail").textContent = roleLabels[user.role] || "غير معروف";
    byId("acCreatedAt").textContent = formatDate(user.created_at);
    byId("acProviderLink").hidden = user.role !== "provider";
    byId("acCopyId").disabled = accountId === "غير متاح";
    status.hidden = true;
    content.hidden = false;
  }

  if (!auth.isLoggedIn()) {
    showStatus("يلزم تسجيل الدخول لعرض إعدادات حسابك.", true);
    const loginLink = document.createElement("a");
    loginLink.href = "index.html#account";
    loginLink.className = "ac-actions-link";
    loginLink.textContent = "تسجيل الدخول";
    status.append(" ", loginLink);
    return;
  }

  try {
    const user = await auth.refreshUser();
    render(user);
  } catch (error) {
    showStatus(error.message || "تعذر تحميل الحساب. حاول تسجيل الدخول مجددًا.", true);
    return;
  }

  byId("acCopyId").addEventListener("click", async () => {
    const value = byId("acAccountId").textContent;
    try {
      await navigator.clipboard.writeText(value);
      byId("acCopyId").textContent = "تم النسخ";
    } catch {
      byId("acCopyId").textContent = "انسخ يدويًا";
    }
    window.setTimeout(() => { byId("acCopyId").textContent = "نسخ"; }, 1500);
  });

  byId("acProfileForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = byId("acProfileSave");
    const name = byId("acProfileName").value.trim();
    const phone = byId("acProfilePhone").value.trim();
    const email = byId("acProfileEmail").value.trim();
    if (!/^7[0-9]{8}$/.test(phone)) {
      showMessage("acProfileMessage", "رقم الهاتف يجب أن يتكون من 9 أرقام ويبدأ بالرقم 7.", "error");
      return;
    }
    if (email !== String(currentUser.email || "").toLowerCase()) {
      showMessage("acProfileMessage", "تغيير البريد الإلكتروني غير متاح من هذه الصفحة حاليًا؛ لتجنب تغيير بريد غير مؤكد.", "error");
      return;
    }
    button.disabled = true;
    button.textContent = "جارٍ الحفظ...";
    showMessage("acProfileMessage", "");
    try {
      const result = await auth.updateProfile({ name, phone });
      render(result.user || await auth.refreshUser());
      showMessage("acProfileMessage", "تم حفظ بياناتك بنجاح.", "success");
    } catch (error) {
      showMessage("acProfileMessage", error.message || "تعذر حفظ البيانات.", "error");
    } finally {
      button.disabled = false;
      button.textContent = "حفظ التغييرات";
    }
  });

  byId("acPasswordForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const current = byId("acCurrentPassword").value;
    const next = byId("acNewPassword").value;
    const confirm = byId("acConfirmPassword").value;
    if (next !== confirm) {
      showMessage("acPasswordMessage", "كلمتا المرور الجديدتان غير متطابقتين.", "error");
      return;
    }
    if (next.length < 8) {
      showMessage("acPasswordMessage", "كلمة المرور يجب ألا تقل عن 8 أحرف.", "error");
      return;
    }
    const button = byId("acPasswordSave");
    button.disabled = true;
    button.textContent = "جارٍ التحديث...";
    showMessage("acPasswordMessage", "");
    try {
      const result = await auth.changePassword(current, next);
      showMessage("acPasswordMessage", result.message || "تم تغيير كلمة المرور بنجاح.", "success");
      byId("acPasswordForm").reset();
    } catch (error) {
      showMessage("acPasswordMessage", error.message || "تعذر تغيير كلمة المرور.", "error");
    } finally {
      button.disabled = false;
      button.textContent = "تحديث كلمة المرور";
    }
  });

  byId("acLogout").addEventListener("click", () => {
    auth.logout();
    window.location.replace("index.html");
  });
});
