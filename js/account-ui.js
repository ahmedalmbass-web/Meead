"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const auth = window.MeeadAuth;
  const modal = document.getElementById("account");

  if (!auth || !modal) {
    console.error("Meead: Account interface is not ready.");
    return;
  }

  const isProviderDashboard =
    window.location.pathname.endsWith("provider-dashboard.html");

  const loginBtn = document.getElementById("loginBtn");
  const registerBtn = document.getElementById("registerBtn");
  const providerEntryBtns = document.querySelectorAll("#providerEntryBtn, .provider-entry-trigger");
  const registerRole = document.getElementById("registerRole");
  const bookingsBtn = document.getElementById("myBookingsBtn");
  const logoutBtn = document.getElementById("logoutBtn");
  const manageActivityBtn = document.getElementById("manageActivityBtn");

  const closeBtn = document.getElementById("closeAccount");
  const loginForm = document.getElementById("loginForm");
  const registerForm = document.getElementById("registerForm");
  const showLoginBtn = document.getElementById("showLogin");
  const showRegisterBtn = document.getElementById("showRegister");

  const status = document.getElementById("accountStatus");
  const title = document.getElementById("accountTitle");
  const message = document.getElementById("accountMessage");

  const panel = modal.querySelector(".account-panel");
  const tabs = modal.querySelector(".account-tabs");

  // ───────── شاشة إدخال كود التحقق (تُبنى هنا حتى لا نعدّل كل صفحة) ─────────

  let pendingEmail = "";
  let cooldownTimer = null;

  const verifyForm = document.createElement("form");
  verifyForm.id = "verifyForm";
  verifyForm.hidden = true;

  const verifyHint = document.createElement("p");
  verifyHint.id = "verifyHint";

  const verifyLabel = document.createElement("label");
  verifyLabel.htmlFor = "verifyCode";
  verifyLabel.textContent = "كود التحقق (6 أرقام)";

  const verifyInput = document.createElement("input");
  verifyInput.id = "verifyCode";
  verifyInput.type = "text";
  verifyInput.inputMode = "numeric";
  verifyInput.maxLength = 6;
  verifyInput.pattern = "[0-9]{6}";
  verifyInput.autocomplete = "one-time-code";
  verifyInput.required = true;
  verifyInput.dir = "ltr";
  verifyInput.style.textAlign = "center";
  verifyInput.style.letterSpacing = "6px";
  verifyInput.style.fontSize = "20px";

  const verifySubmit = document.createElement("button");
  verifySubmit.type = "submit";
  verifySubmit.textContent = "تأكيد الحساب";

  const resendButton = document.createElement("button");
  resendButton.type = "button";
  resendButton.textContent = "إعادة إرسال الكود";
  resendButton.style.background = "#eee";
  resendButton.style.color = "#123c32";

  verifyForm.append(
    verifyHint,
    verifyLabel,
    verifyInput,
    verifySubmit,
    resendButton
  );

  if (panel) {
    panel.insertBefore(verifyForm, status || null);
  }

  // ───────── شاشات استعادة كلمة المرور (طلب الكود + تعيين كلمة المرور) ─────────
  let pendingResetEmail = "";

  const forgotForm = document.createElement("form");
  forgotForm.id = "forgotForm";
  forgotForm.hidden = true;

  const forgotLabel = document.createElement("label");
  forgotLabel.htmlFor = "forgotEmail";
  forgotLabel.textContent = "البريد الإلكتروني المسجل";

  const forgotInput = document.createElement("input");
  forgotInput.id = "forgotEmail";
  forgotInput.type = "email";
  forgotInput.autocomplete = "email";
  forgotInput.required = true;
  forgotInput.placeholder = "name@example.com";

  const forgotSubmit = document.createElement("button");
  forgotSubmit.type = "submit";
  forgotSubmit.textContent = "إرسال رمز الاستعادة";

  const backFromForgot = document.createElement("button");
  backFromForgot.type = "button";
  backFromForgot.className = "btn-auth-back";
  backFromForgot.innerHTML = "<span>←</span> <span>العودة لتسجيل الدخول</span>";

  forgotForm.append(forgotLabel, forgotInput, forgotSubmit, backFromForgot);

  const resetPasswordForm = document.createElement("form");
  resetPasswordForm.id = "resetPasswordForm";
  resetPasswordForm.hidden = true;

  const resetCodeLabel = document.createElement("label");
  resetCodeLabel.className = "otp-heading";
  resetCodeLabel.htmlFor = "resetCodeInput";
  resetCodeLabel.textContent = "رمز التحقق";

  const otpWrap = document.createElement("div");
  otpWrap.className = "meead-otp";
  otpWrap.setAttribute("dir", "ltr");
  otpWrap.setAttribute("role", "group");
  otpWrap.setAttribute("aria-label", "رمز التحقق المكون من ستة أرقام");
  const otpCells = [];
  for (let i = 0; i < 6; i++) {
    const cell = document.createElement("span");
    cell.className = "meead-otp-cell";
    cell.setAttribute("aria-hidden", "true");
    otpWrap.appendChild(cell);
    otpCells.push(cell);
  }
  const resetCodeInput = document.createElement("input");
  resetCodeInput.id = "resetCodeInput";
  resetCodeInput.className = "meead-otp-input";
  resetCodeInput.type = "text";
  resetCodeInput.inputMode = "numeric";
  resetCodeInput.autocomplete = "one-time-code";
  resetCodeInput.maxLength = 6;
  resetCodeInput.pattern = "[0-9]{6}";
  resetCodeInput.required = true;
  resetCodeInput.dir = "ltr";
  resetCodeInput.setAttribute("aria-label", "أدخل رمز التحقق المكون من ستة أرقام");
  otpWrap.appendChild(resetCodeInput);

  const otpFeedback = document.createElement("p");
  otpFeedback.className = "meead-otp-feedback";
  otpFeedback.setAttribute("role", "status");
  otpFeedback.setAttribute("aria-live", "polite");
  otpWrap.setAttribute("aria-describedby", "resetOtpFeedback");
  otpFeedback.id = "resetOtpFeedback";
  const resetVerifySubmit = document.createElement("button");
  resetVerifySubmit.type = "submit";
  resetVerifySubmit.textContent = "التحقق والمتابعة";
  resetVerifySubmit.disabled = true;
  const resetResendButton = document.createElement("button");
  resetResendButton.type = "button";
  resetResendButton.className = "meead-resend";
  resetResendButton.textContent = "إعادة إرسال الرمز";
  const resetBackButton = document.createElement("button");
  resetBackButton.type = "button";
  resetBackButton.className = "btn-auth-back";
  resetBackButton.innerHTML = "<span>←</span> <span>تغيير البريد الإلكتروني</span>";
  resetPasswordForm.append(resetCodeLabel, otpWrap, otpFeedback, resetVerifySubmit, resetResendButton, resetBackButton);

  const resetNewForm = document.createElement("form");
  resetNewForm.id = "resetNewForm";
  resetNewForm.hidden = true;
  const resetPassLabel = document.createElement("label");
  resetPassLabel.htmlFor = "resetNewPass";
  resetPassLabel.textContent = "كلمة المرور الجديدة";
  const resetPassInput = document.createElement("input");
  resetPassInput.id = "resetNewPass";
  resetPassInput.type = "password";
  resetPassInput.required = true;
  resetPassInput.minLength = 8;
  resetPassInput.maxLength = 72;
  resetPassInput.autocomplete = "new-password";
  resetPassInput.placeholder = "8 أحرف على الأقل";
  const resetPassConfirmLabel = document.createElement("label");
  resetPassConfirmLabel.htmlFor = "resetNewPassConfirm";
  resetPassConfirmLabel.textContent = "تأكيد كلمة المرور";
  const resetPassConfirm = document.createElement("input");
  resetPassConfirm.id = "resetNewPassConfirm";
  resetPassConfirm.type = "password";
  resetPassConfirm.required = true;
  resetPassConfirm.minLength = 8;
  resetPassConfirm.autocomplete = "new-password";
  resetPassConfirm.placeholder = "أعد كتابة كلمة المرور";
  const resetNewSubmit = document.createElement("button");
  resetNewSubmit.type = "submit";
  resetNewSubmit.textContent = "حفظ كلمة المرور الجديدة";
  const resetNewBack = document.createElement("button");
  resetNewBack.type = "button";
  resetNewBack.className = "btn-auth-back";
  resetNewBack.innerHTML = "<span>←</span> <span>العودة إلى رمز التحقق</span>";
  resetNewForm.append(resetPassLabel, resetPassInput, resetPassConfirmLabel, resetPassConfirm, resetNewSubmit, resetNewBack);

  if (panel) {
    panel.insertBefore(forgotForm, status || null);
    panel.insertBefore(resetPasswordForm, status || null);
    panel.insertBefore(resetNewForm, status || null);
  }

  // إضافة / ربط رابط "نسيت كلمة المرور؟" أسفل حقل كلمة المرور مباشرة
  let forgotBtn = document.getElementById("forgotPasswordBtn");
  if (!forgotBtn) {
    const wrap = document.createElement("div");
    wrap.className = "forgot-pass-container";
    forgotBtn = document.createElement("button");
    forgotBtn.type = "button";
    forgotBtn.id = "forgotPasswordBtn";
    forgotBtn.className = "forgot-password-link";
    forgotBtn.textContent = "نسيت كلمة المرور؟";
    wrap.appendChild(forgotBtn);

    if (loginForm) {
      const loginSubmitBtn = loginForm.querySelector("button[type='submit']");
      if (loginSubmitBtn) {
        loginForm.insertBefore(wrap, loginSubmitBtn);
      } else {
        loginForm.appendChild(wrap);
      }
    }
  } else {
    forgotBtn.className = "forgot-password-link";
  }

  function renderResetOtp(state = "") {
    const digits = resetCodeInput.value;
    otpCells.forEach((cell, index) => {
      cell.textContent = digits[index] || "";
      cell.classList.toggle("is-current", index === digits.length && digits.length < 6 && state !== "error" && state !== "success");
      cell.classList.toggle("is-filled", Boolean(digits[index]));
      cell.classList.toggle("is-error", state === "error");
      cell.classList.toggle("is-success", state === "success");
    });
    otpWrap.classList.toggle("is-error", state === "error");
    otpWrap.classList.toggle("is-success", state === "success");
    resetVerifySubmit.disabled = digits.length !== 6;
  }
  resetCodeInput.addEventListener("input", () => {
    resetCodeInput.value = resetCodeInput.value.replace(/\D/g, "").slice(0, 6);
    otpFeedback.textContent = "";
    renderResetOtp();
  });
  resetCodeInput.addEventListener("paste", (event) => {
    event.preventDefault();
    const pasted = (event.clipboardData || window.clipboardData).getData("text").replace(/\D/g, "").slice(0, 6);
    resetCodeInput.value = pasted;
    renderResetOtp();
  });
  resetCodeInput.addEventListener("keydown", (event) => {
    if (event.key === "Escape") resetCodeInput.blur();
  });
  otpWrap.addEventListener("click", () => resetCodeInput.focus());
  renderResetOtp();

  function stopCooldown() {
    if (cooldownTimer) {
      clearInterval(cooldownTimer);
      cooldownTimer = null;
    }

    resendButton.disabled = false;
    resendButton.textContent = "إعادة إرسال الكود";
  }

  function startCooldown(seconds) {
    stopCooldown();

    let remaining = seconds;
    resendButton.disabled = true;
    resendButton.textContent = `إعادة الإرسال بعد ${remaining} ثانية`;

    cooldownTimer = setInterval(() => {
      remaining -= 1;

      if (remaining <= 0) {
        stopCooldown();
        return;
      }

      resendButton.textContent = `إعادة الإرسال بعد ${remaining} ثانية`;
    }, 1000);
  }

  function openVerify(email, emailSent) {
    pendingEmail = email;
    switchMode("verify");

    verifyHint.textContent = emailSent
      ? `أرسلنا كودًا من 6 أرقام إلى ${email}. صلاحيته 10 دقائق.`
      : `تعذر إرسال الكود إلى ${email}. اضغط إعادة الإرسال.`;

    verifyInput.value = "";
    verifyInput.focus();

    if (emailSent) {
      startCooldown(60);
    } else {
      stopCooldown();
    }
  }

  // ───────── الدخول عبر Google وApple + شاشة إكمال البيانات ─────────

  let currentMode = "login";
  let socialAvailable = false;
  let googleRendered = false;
  let socialSignupToken = "";

  const socialBox = document.createElement("div");
  socialBox.id = "socialLogin";
  socialBox.style.display = "none";

  const googleHolder = document.createElement("div");
  googleHolder.style.cssText =
    "display:flex;justify-content:center;margin-top:14px;min-height:44px";
  googleHolder.hidden = true;

  const appleButton = document.createElement("button");
  appleButton.type = "button";
  appleButton.textContent = "المتابعة باستخدام Apple";
  appleButton.style.cssText =
    "width:100%;background:#000;color:#fff;border:1px solid #000;border-radius:9px;padding:11px;margin-top:10px;font-weight:700;cursor:pointer";
  appleButton.hidden = true;

  const divider = document.createElement("div");
  divider.style.cssText =
    "display:flex;align-items:center;gap:10px;margin:16px 0 4px;color:#75817b;font-size:13px";

  const line1 = document.createElement("span");
  line1.style.cssText = "flex:1;height:1px;background:#e8e8df";

  const dividerText = document.createElement("span");
  dividerText.textContent = "أو بالبريد الإلكتروني";

  const line2 = document.createElement("span");
  line2.style.cssText = "flex:1;height:1px;background:#e8e8df";

  divider.append(line1, dividerText, line2);
  socialBox.append(googleHolder, appleButton, divider);

  if (panel && loginForm) {
    panel.insertBefore(socialBox, loginForm);
  }

  const profileForm = document.createElement("form");
  profileForm.id = "profileForm";
  profileForm.hidden = true;

  const profileHint = document.createElement("p");

  const profileNameLabel = document.createElement("label");
  profileNameLabel.htmlFor = "profileName";
  profileNameLabel.textContent = "الاسم الكامل";

  const profileName = document.createElement("input");
  profileName.id = "profileName";
  profileName.required = true;
  profileName.minLength = 2;
  profileName.maxLength = 100;
  profileName.autocomplete = "name";

  const profilePhoneLabel = document.createElement("label");
  profilePhoneLabel.htmlFor = "profilePhone";
  profilePhoneLabel.textContent = "رقم الهاتف";

  const profilePhone = document.createElement("input");
  profilePhone.id = "profilePhone";
  profilePhone.type = "tel";
  profilePhone.inputMode = "numeric";
  profilePhone.autocomplete = "tel";
  profilePhone.minLength = 9;
  profilePhone.maxLength = 9;
  profilePhone.pattern = "7[0-9]{8}";
  profilePhone.placeholder = "712345678";
  profilePhone.required = true;

  const profileRoleLabel = document.createElement("label");
  profileRoleLabel.htmlFor = "profileRole";
  profileRoleLabel.textContent = "نوع الحساب";

  const profileRole = document.createElement("select");
  profileRole.id = "profileRole";
  profileRole.required = true;

  [
    ["customer", "عميل — أريد حجز موعد"],
    ["provider", "صاحب نشاط — أريد عرض خدماتي"]
  ].forEach(([value, label]) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    profileRole.appendChild(option);
  });

  const profileSubmit = document.createElement("button");
  profileSubmit.type = "submit";
  profileSubmit.textContent = "إنشاء الحساب";

  profileForm.append(
    profileHint,
    profileNameLabel,
    profileName,
    profilePhoneLabel,
    profilePhone,
    profileRoleLabel,
    profileRole,
    profileSubmit
  );

  if (panel) {
    panel.insertBefore(profileForm, status || null);
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }

  function ensureGoogleButton() {
    if (googleRendered || !window.google?.accounts?.id) return;

    googleHolder.hidden = false;

    window.google.accounts.id.renderButton(googleHolder, {
      type: "standard",
      theme: "outline",
      size: "large",
      text: "continue_with",
      shape: "rectangular",
      locale: "ar",
      width: Math.min(300, Math.max(200, window.innerWidth - 110))
    });

    googleRendered = true;
  }

  function applySocialVisibility() {
    const visible =
      socialAvailable &&
      (currentMode === "login" || currentMode === "register");

    socialBox.style.display = visible ? "" : "none";

    if (visible && !modal.hidden) ensureGoogleButton();
  }

  function openProfile(result) {
    socialSignupToken = result.signupToken;

    profileHint.textContent = `أهلًا بك! أكمل بياناتك لإنشاء حسابك بالبريد ${result.email}`;
    profileName.value = result.name || "";
    profilePhone.value = "";
    profileRole.value = registerRole?.value === "provider" ? "provider" : "customer";

    switchMode("profile");
    (profileName.value ? profilePhone : profileName).focus();
  }

  async function handleSocialCredential(provider, credential, name = "") {
    setStatus("جارٍ التحقق من حسابك...");

    try {
      const result = await auth.socialLogin(provider, credential, name);

      if (result.needsProfile) {
        openProfile(result);
        return;
      }

      finishAuthentication();
    } catch (error) {
      if (error.code === "EMAIL_NOT_VERIFIED") {
        setStatus("فعّل بريدك الإلكتروني أولًا من نموذج الدخول بالبريد.");
        return;
      }

      setStatus(error.message || "تعذر تسجيل الدخول. حاول مجددًا.");
    }
  }

  appleButton.addEventListener("click", async () => {
    if (!window.AppleID?.auth) return;

    try {
      const response = await window.AppleID.auth.signIn();
      const idToken = response?.authorization?.id_token;
      const appleName = response?.user?.name;

      const fullName = appleName
        ? [appleName.firstName, appleName.lastName].filter(Boolean).join(" ")
        : "";

      if (idToken) {
        await handleSocialCredential("apple", idToken, fullName);
      }
    } catch (error) {
      // إغلاق المستخدم للنافذة ليس خطأ
      if (error && error.error === "popup_closed_by_user") return;

      setStatus("تعذر تسجيل الدخول عبر Apple. حاول مجددًا.");
    }
  });

  profileForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    profileSubmit.disabled = true;
    setStatus("جارٍ إنشاء الحساب...");

    try {
      await auth.socialSignup(socialSignupToken, {
        name: profileName.value.trim(),
        phone: profilePhone.value.trim(),
        role: profileRole.value
      });

      const redirected = finishAuthentication();

      if (!redirected && auth.getUser()?.role === "customer") {
        alert("تم إنشاء حسابك بنجاح.");
      }
    } catch (error) {
      setStatus(error.message || "تعذر إنشاء الحساب. حاول مجددًا.");
    } finally {
      profileSubmit.disabled = false;
    }
  });

  async function setupSocial() {
    const config = await auth.getSocialConfig();

    if (config.google?.clientId) {
      try {
        await loadScript("https://accounts.google.com/gsi/client");

        window.google.accounts.id.initialize({
          client_id: config.google.clientId,
          callback: (response) =>
            handleSocialCredential("google", response.credential)
        });

        socialAvailable = true;
      } catch (error) {
        console.error("Meead: Google sign-in unavailable.", error);
      }
    }

    if (config.apple?.clientId && config.apple?.redirectUri) {
      try {
        await loadScript(
          "https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js"
        );

        window.AppleID.auth.init({
          clientId: config.apple.clientId,
          scope: "name email",
          redirectURI: config.apple.redirectUri,
          usePopup: true
        });

        appleButton.hidden = false;
        socialAvailable = true;
      } catch (error) {
        console.error("Meead: Apple sign-in unavailable.", error);
      }
    }

    applySocialVisibility();
  }

  setupSocial();

  // ───────── الواجهة العامة ─────────

  function getReturnPage() {
    const params = new URLSearchParams(window.location.search);

    return params.get("return") === "my-bookings.html"
      ? "my-bookings.html"
      : "";
  }

  function setStatus(text, type = "") {
    if (status) {
      status.textContent = text;
      status.className = type;
    }
  }

  function openModal(mode = "login") {
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    switchMode(mode);

    const firstInput =
      mode === "register"
        ? document.getElementById("registerName")
        : document.getElementById("loginEmail");

    firstInput?.focus();
  }

  function closeModal() {
    modal.hidden = true;
    document.body.style.overflow = "";
    setStatus("");
    if (window.location.search.includes("auth=required")) {
      const cleanUrl = window.location.pathname;
      window.history.replaceState({}, document.title, cleanUrl);
    }
  }

  function switchMode(mode) {
    currentMode = mode;

    const registering = mode === "register";
    const verifying = mode === "verify";
    const profiling = mode === "profile";
    const forgotting = mode === "forgot";
    const resetting = mode === "reset";
    const resettingNew = mode === "reset-new";

    if (loginForm) loginForm.hidden = registering || verifying || profiling || forgotting || resetting || resettingNew;
    if (registerForm) registerForm.hidden = !registering;
    verifyForm.hidden = !verifying;
    profileForm.hidden = !profiling;
    forgotForm.hidden = !forgotting;
    resetPasswordForm.hidden = !resetting;
    resetNewForm.hidden = !resettingNew;

    if (tabs) tabs.style.display = verifying || profiling || forgotting || resetting || resettingNew ? "none" : "";
    if (showLoginBtn) showLoginBtn.classList.toggle("active", !registering);
    if (showRegisterBtn) showRegisterBtn.classList.toggle("active", registering);

    if (title) {
      title.textContent = verifying
        ? "تأكيد البريد الإلكتروني"
        : profiling
          ? "إكمال إنشاء الحساب"
          : forgotting
            ? "استعادة كلمة المرور"
            : resetting
              ? "تحقق من بريدك الإلكتروني"
              : resettingNew
                ? "أنشئ كلمة مرور جديدة"
                : registering
                ? "إنشاء حساب جديد"
                : "مرحبًا بك في ميعاد";
    }

    if (message) {
      message.textContent = verifying
        ? "أدخل الكود الذي وصلك على بريدك لتفعيل الحساب."
        : profiling
          ? "بقيت خطوة واحدة."
          : forgotting
            ? "أدخل بريدك الإلكتروني المسجل لنرسل لك رمز الاستعادة."
            : resetting
              ? "أدخل الرمز المكوّن من 6 أرقام الذي أرسلناه إلى بريدك الإلكتروني."
              : resettingNew
                ? "اختر كلمة مرور قوية لا تقل عن 8 أحرف لحماية حسابك."
                : registering
                ? "أنشئ حسابك للبدء في استخدام المنصة."
                : "سجّل دخولك للمتابعة.";
    }

    applySocialVisibility();
    setStatus("");
  }

  function updateNavigation() {
    const user = auth.getUser();
    const loggedIn = auth.isLoggedIn();
    const summary = document.getElementById("meeAccountSummary");
    const summaryName = document.getElementById("meeAccountName");
    const summaryRole = document.getElementById("meeAccountRole");
    const summaryAvatar = document.getElementById("meeAccountAvatar");
    const summaryId = document.getElementById("meeAccountId");
    const copyIdButton = document.getElementById("meeCopyAccountId");

    if (summary) summary.hidden = !loggedIn;
    if (loggedIn && user) {
      const name = String(user.name || "مستخدم ميعاد").trim();
      const numericId = Number(user.id);
      const generatedId = Number.isSafeInteger(numericId) && numericId > 0
        ? `MYD-${String(numericId).padStart(8, "0")}`
        : "";
      // Prefer the server-issued value; fallback supports sessions cached before this update.
      const accountId = /^MYD-[0-9]{8,}$/.test(String(user.account_id || ""))
        ? user.account_id
        : generatedId || "سيُعرض بعد مزامنة الحساب";
      if (summaryName) summaryName.textContent = name;
      if (summaryRole) summaryRole.textContent = user.role === "provider" ? "صاحب نشاط" : user.role === "admin" ? "إدارة ميعاد" : "عميل ميعاد";
      if (summaryAvatar) summaryAvatar.textContent = [...name][0] || "م";
      if (summaryId) summaryId.textContent = accountId;
      if (copyIdButton) {
        copyIdButton.disabled = !accountId.startsWith("MYD-");
        copyIdButton.onclick = async () => {
          try {
            await navigator.clipboard.writeText(accountId);
            copyIdButton.textContent = "تم النسخ";
            window.setTimeout(() => { copyIdButton.textContent = "نسخ المعرّف"; }, 1600);
          } catch {
            copyIdButton.textContent = "تعذر النسخ";
          }
        };
      }
    }

    const isProvider = loggedIn && user?.role === "provider";
    const isCustomer = loggedIn && user?.role === "customer";
    const bottomAccountBtn = document.getElementById("bottomAccountBtn");
    if (bottomAccountBtn) bottomAccountBtn.href = loggedIn ? "account.html" : "#account";

    if (loginBtn) loginBtn.hidden = loggedIn;
    if (registerBtn) registerBtn.hidden = loggedIn;
    if (logoutBtn) logoutBtn.hidden = !loggedIn;

    providerEntryBtns.forEach((button) => {
      button.hidden = loggedIn;
    });

    if (manageActivityBtn) {
      manageActivityBtn.hidden = !isProvider;
      manageActivityBtn.href = "provider-dashboard.html";
    }

    if (bookingsBtn) {
      bookingsBtn.hidden = !isCustomer;
      bookingsBtn.href = "my-bookings.html";
    }

    if (loggedIn && user && message) {
      message.textContent = `مرحبًا ${user.name || ""}، تم تسجيل دخولك.`;
    }
  }

  function protectProviderDashboard() {
    if (!isProviderDashboard) return;

    if (!auth.isLoggedIn()) {
      window.location.replace("index.html");
      return;
    }

    const user = auth.getUser();

    if (user?.role !== "provider") {
      window.location.replace("index.html");
    }
  }

  function finishAuthentication() {
    updateNavigation();
    closeModal();

    const user = auth.getUser();

    if (user?.role === "provider" && !isProviderDashboard) {
      window.location.replace("provider-dashboard.html");
      return true;
    }

    if (user?.role === "customer" && isProviderDashboard) {
      window.location.replace("index.html");
      return true;
    }

    if (user?.role === "customer") {
      const returnPage = getReturnPage();

      if (returnPage) {
        window.location.replace(returnPage);
        return true;
      }
    }

    if (window.location.search.includes("auth=required")) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }

    window.dispatchEvent(new Event("meead:auth-change"));
    return false;
  }

  loginBtn?.addEventListener("click", (event) => {
    event.preventDefault();
    openModal("login");
  });

  registerBtn?.addEventListener("click", (event) => {
    event.preventDefault();

    if (registerRole) registerRole.value = "customer";

    openModal("register");
  });

  function handleProviderEntry(event) {
    event.preventDefault();

    if (auth.isLoggedIn()) {
      const user = auth.getUser();
      if (user?.role === "provider") {
        window.location.href = "provider-dashboard.html";
      }
      return;
    }

    if (registerRole) registerRole.value = "provider";
    openModal("register");
  }

  providerEntryBtns.forEach((button) => {
    button.addEventListener("click", handleProviderEntry);
  });

  showLoginBtn?.addEventListener("click", () => {
    switchMode("login");
  });

  showRegisterBtn?.addEventListener("click", () => {
    if (registerRole && !auth.isLoggedIn()) {
      registerRole.value = "customer";
    }

    switchMode("register");
  });

  // أحداث استعادة كلمة المرور
  forgotBtn.addEventListener("click", () => {
    switchMode("forgot");
    forgotInput.value = document.getElementById("loginEmail")?.value || "";
    forgotInput.focus();
  });

  backFromForgot.addEventListener("click", () => {
    switchMode("login");
  });

  forgotForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = forgotInput.value.trim();
    if (!email) return;

    forgotSubmit.disabled = true;
    forgotSubmit.textContent = "جارٍ إرسال الرمز...";
    setStatus("");

    try {
      const res = await auth.forgotPassword(email);
      if (res.email_sent !== true) {
        setStatus(
          res.message || "إذا كان البريد مرتبطًا بحساب، فسيصلك رمز الاستعادة. إذا لم تصلك رسالة، تحقق من البريد وحاول مجددًا.",
          "error"
        );
        return;
      }

      pendingResetEmail = email;
      switchMode("reset");
      resetCodeInput.value = "";
      otpFeedback.textContent = `أرسلنا رمزًا من 6 أرقام إلى ${email}. صالح لمدة 15 دقيقة.`;
      renderResetOtp();
      startResetCooldown(60);
      resetCodeInput.focus();
    } catch (err) {
      setStatus(err.message || "تعذر إرسال الرمز.");
    } finally {
      forgotSubmit.disabled = false;
      forgotSubmit.textContent = "إرسال رمز الاستعادة";
    }
  });

  resetPasswordForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const code = resetCodeInput.value.trim();
    if (!pendingResetEmail || !/^\d{6}$/.test(code)) return;

    resetVerifySubmit.disabled = true;
    resetVerifySubmit.textContent = "جارٍ التحقق...";
    otpFeedback.textContent = "نتحقق من الرمز...";
    otpFeedback.className = "meead-otp-feedback";
    try {
      await auth.verifyResetCode(pendingResetEmail, code);
      renderResetOtp("success");
      otpFeedback.textContent = "تم التحقق بنجاح. يمكنك الآن تعيين كلمة مرور جديدة.";
      otpFeedback.classList.add("success");
      window.setTimeout(() => {
        switchMode("reset-new");
        resetPassInput.focus();
      }, 420);
    } catch (err) {
      renderResetOtp("error");
      otpFeedback.textContent = err.message || "الرمز غير صحيح. تحقق من الأرقام وحاول مجدداً.";
      otpFeedback.classList.add("error");
      resetCodeInput.value = "";
      window.setTimeout(() => { renderResetOtp(); resetCodeInput.focus(); }, 650);
    } finally {
      resetVerifySubmit.textContent = "التحقق والمتابعة";
      resetVerifySubmit.disabled = resetCodeInput.value.length !== 6;
    }
  });

  let resetCooldownTimer = null;
  function startResetCooldown(seconds = 60) {
    if (resetCooldownTimer) clearInterval(resetCooldownTimer);
    let left = seconds;
    resetResendButton.disabled = true;
    resetResendButton.textContent = `إعادة الإرسال بعد ${left} ثانية`;
    resetCooldownTimer = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        clearInterval(resetCooldownTimer);
        resetCooldownTimer = null;
        resetResendButton.disabled = false;
        resetResendButton.textContent = "إعادة إرسال الرمز";
      } else {
        resetResendButton.textContent = `إعادة الإرسال بعد ${left} ثانية`;
      }
    }, 1000);
  }
  resetResendButton.addEventListener("click", async () => {
    if (!pendingResetEmail || resetResendButton.disabled) return;
    resetResendButton.disabled = true;
    resetResendButton.textContent = "جارٍ الإرسال...";
    try {
      const result = await auth.forgotPassword(pendingResetEmail);
      if (result.email_sent !== true) {
        otpFeedback.textContent = "تعذر إرسال رمز جديد الآن. حاول مرة أخرى بعد قليل.";
        resetResendButton.disabled = false;
        resetResendButton.textContent = "إعادة إرسال الرمز";
        return;
      }
      resetCodeInput.value = "";
      otpFeedback.textContent = "أرسلنا رمزًا جديدًا إلى بريدك الإلكتروني.";
      renderResetOtp();
      startResetCooldown(60);
    } catch (err) {
      otpFeedback.textContent = err.message || "تعذر إرسال الرمز الآن.";
      resetResendButton.disabled = false;
      resetResendButton.textContent = "إعادة إرسال الرمز";
    }
  });
  resetBackButton.addEventListener("click", () => {
    switchMode("forgot");
    forgotInput.value = pendingResetEmail;
  });
  resetNewBack.addEventListener("click", () => switchMode("reset"));

  resetNewForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const code = resetCodeInput.value.trim();
    const newPassword = resetPassInput.value;
    if (!pendingResetEmail || !/^\d{6}$/.test(code)) {
      setStatus("انتهت جلسة التحقق. اطلب رمزاً جديداً.", "error");
      switchMode("forgot");
      return;
    }
    if (newPassword !== resetPassConfirm.value) {
      setStatus("كلمتا المرور غير متطابقتين.", "error");
      resetPassConfirm.focus();
      return;
    }
    resetNewSubmit.disabled = true;
    resetNewSubmit.textContent = "جارٍ حفظ كلمة المرور...";
    setStatus("");
    try {
      const res = await auth.resetPassword(pendingResetEmail, code, newPassword);
      const emailForLogin = pendingResetEmail;
      switchMode("login");
      const loginEmailInput = document.getElementById("loginEmail");
      if (loginEmailInput) loginEmailInput.value = emailForLogin;
      setStatus(res.message || "تم تغيير كلمة المرور بنجاح. يمكنك تسجيل الدخول الآن.", "success");
      resetNewForm.reset();
      resetPasswordForm.reset();
      pendingResetEmail = "";
      document.getElementById("loginPassword")?.focus();
    } catch (err) {
      setStatus(err.message || "تعذر إعادة تعيين كلمة المرور.", "error");
      if (/الرمز|منتهي/.test(err.message || "")) switchMode("reset");
    } finally {
      resetNewSubmit.disabled = false;
      resetNewSubmit.textContent = "حفظ كلمة المرور الجديدة";
    }
  });

  closeBtn?.addEventListener("click", closeModal);

  modal.addEventListener("click", (event) => {
    if (event.target === modal) closeModal();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !modal.hidden) {
      closeModal();
    }
  });

  loginForm?.addEventListener("submit", async (event) => {
    event.preventDefault();

    const submitButton = loginForm.querySelector('[type="submit"]');

    if (submitButton) submitButton.disabled = true;

    setStatus("جارٍ تسجيل الدخول...");

    const email = document.getElementById("loginEmail").value.trim();

    try {
      const password = document.getElementById("loginPassword").value;

      await auth.login(email, password);
      finishAuthentication();
    } catch (error) {
      if (error.code === "EMAIL_NOT_VERIFIED") {
        // الحساب موجود لكن البريد غير مؤكد: نرسل كودًا جديدًا ونفتح شاشة الإدخال
        const targetEmail = error.email || email;

        try {
          await auth.resendCode(targetEmail);
          openVerify(targetEmail, true);
          setStatus("لحماية حسابك، يجب تأكيد بريدك الإلكتروني قبل المتابعة.");
        } catch (resendError) {
          openVerify(targetEmail, false);
          setStatus(resendError.message || "تعذر إرسال الكود.");
        }
      } else {
        switchMode("login");
        setStatus(error.message || "تعذر تسجيل الدخول. حاول مجددًا.", "error");
      }
    } finally {
      if (submitButton) submitButton.disabled = false;
    }
  });

  registerForm?.addEventListener("submit", async (event) => {
    event.preventDefault();

    const submitButton = registerForm.querySelector('[type="submit"]');

    if (submitButton) submitButton.disabled = true;

    setStatus("جارٍ إنشاء الحساب...");

    try {
      const details = {
        name: document.getElementById("registerName").value.trim(),
        email: document.getElementById("registerEmail").value.trim(),
        phone: document.getElementById("registerPhone").value.trim(),
        password: document.getElementById("registerPassword").value,
        role: document.getElementById("registerRole").value
      };

      const result = await auth.register(details);

      const emailSent = result.email_sent !== false;

      openVerify(result.email || details.email, emailSent);

      if (!emailSent && result.message) {
        setStatus(result.message);
      }
    } catch (error) {
      setStatus(error.message || "تعذر إنشاء الحساب. حاول مجددًا.");
    } finally {
      if (submitButton) submitButton.disabled = false;
    }
  });

  verifyForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    verifySubmit.disabled = true;
    setStatus("جارٍ التحقق من الكود...");

    try {
      await auth.verifyEmail(pendingEmail, verifyInput.value.trim());

      stopCooldown();

      const redirected = finishAuthentication();

      if (!redirected && auth.getUser()?.role === "customer") {
        alert("تم تفعيل حسابك بنجاح.");
      }
    } catch (error) {
      setStatus(error.message || "تعذر تأكيد الكود. حاول مجددًا.");
    } finally {
      verifySubmit.disabled = false;
    }
  });

  resendButton.addEventListener("click", async () => {
    if (!pendingEmail) return;

    resendButton.disabled = true;
    setStatus("جارٍ إرسال الكود...");

    try {
      await auth.resendCode(pendingEmail);
      setStatus("أرسلنا كودًا جديدًا إلى بريدك.");
      startCooldown(60);
    } catch (error) {
      setStatus(error.message || "تعذر إرسال الكود. حاول لاحقًا.");
      startCooldown(30);
    }
  });

  logoutBtn?.addEventListener("click", () => {
    auth.logout();
    updateNavigation();
    closeModal();

    if (isProviderDashboard) {
      window.location.replace("index.html");
    }
  });

  window.addEventListener("meead:auth-change", updateNavigation);

  updateNavigation();
  protectProviderDashboard();

  const params = new URLSearchParams(window.location.search);
  const requiresAuthentication = params.get("auth") === "required";

  if (requiresAuthentication) {
    // نمسح الجلسة القديمة عند العودة بسبب رفض الخادم لها.
    auth.logout();
    openModal("login");
  }
});
