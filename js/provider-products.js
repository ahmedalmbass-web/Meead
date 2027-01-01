"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("marketProductForm");
  const status = document.getElementById("marketProductStatus");
  if (!form || !status) return;
  let activeProviderId = null;
  const auth = window.MeeadAuth;
  window.addEventListener("meead:provider-tab-change", (event) => {
    if (event.detail?.targetId === "providerProductsSection") {
      activeProviderId = Number(event.detail.providerId) || null;
      if (!activeProviderId) status.textContent = "اختر نشاطًا منشورًا أولًا حتى تتمكن من إضافة منتجاته.";
      else status.textContent = "سيُرسل المنتج إلى الإدارة للمراجعة، ثم يظهر في السوق بعد الموافقة.";
    }
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!activeProviderId) { status.textContent = "تعذر تحديد النشاط. افتح تبويب منتجات السوق بعد اختيار نشاطك."; return; }
    const token = auth?.getToken?.();
    if (!token) { status.textContent = "انتهت الجلسة. سجّل الدخول مجددًا."; return; }
    const data = new FormData(form);
    const payload = {
      provider_id: activeProviderId,
      name: String(data.get("name") || "").trim(),
      category: String(data.get("category") || "").trim(),
      price: Number(data.get("price")),
      currency: data.get("currency"),
      city: String(data.get("city") || "").trim(),
      image_url: String(data.get("image_url") || "").trim(),
      description: String(data.get("description") || "").trim(),
      is_negotiable: data.get("is_negotiable") === "on"
    };
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    status.textContent = "جارٍ إرسال المنتج للمراجعة...";
    try {
      const response = await fetch("/.netlify/functions/products", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "تعذر نشر المنتج");
      status.textContent = result.message || "تم إرسال المنتج للمراجعة.";
      form.reset();
    } catch (error) {
      status.textContent = error.message || "حدث خطأ، حاول مجددًا.";
    } finally { button.disabled = false; }
  });
});
