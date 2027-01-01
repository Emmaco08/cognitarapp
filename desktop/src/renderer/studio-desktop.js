/* CogniTara Studio: Production Electron Desktop Renderer
   Ported directly from the approved Studio design (studio.js) and wired to the
   real Electron IPC bridge (`window.cognitaraDesktop`), local Flask/Waitress engine,
   and 5-layer Windows licence vault. */
(function () {
  "use strict";

  var bridge = window.cognitaraDesktop || null;
  var REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var win = $("#win");

  var state = {
    mode: "boot",
    theme: localStorage.getItem("ct-theme") || "light",
    server: "stopped",
    startedAt: 0,
    port: 5000,
    hostname: "cognitara",
    ip: "127.0.0.1",
    adapters: [],
    school: {
      school_name: "CogniTara School",
      school_motto: "Knowledge, Discipline, Excellence",
      academic_session: "2026/2027",
      current_term: "First Term"
    },
    logoDataUrl: null,
    license: null,
    telemetry: {},
    liveExams: [],
    attention: [],
    backups: [],
    cloudBackups: [],
    backupReminderDays: 7,
    backupReminderDismissed: false,
    backupDir: "C:\\ProgramData\\CogniTara\\Backups",
    settings: {
      theme: "light",
      startWithWindows: true,
      autoStartServer: false,
      autoUpdate: true,
      port: 5000,
      lanOnly: true,
      backupSchedule: "30m",
      adminFullName: "",
      adminUsername: "superadmin"
    },
    onboardingComplete: false,
    devices: 0,
    writing: 0,
    samples: new Array(120).fill(0),
    stopArmed: false,
    version: "2.28.2",
    activeView: "home",
    cloudAccount: null,
    onlinePortal: null,
    feedbackState: {
      hasRated: false,
      lastPromptAt: 0,
      totalStops: 0,
      stopsSincePrompt: 0,
      lastImproveAt: 0
    },
    updateState: null,
    updatePolicy: null,
    trialPolicy: {
      checked: false,
      allow_trial_activation: false,
      free_trial_days: 0,
      eligible: false,
      already_used: false,
      message: ""
    }
  };

  var themeColors = { accent: "#171614", line: "rgba(23, 22, 20, 0.08)", ok: "#171614" };
  var pulseDims = { w: 0, h: 0, dpr: 1 };

  /* ------------------------------------------------------------------ utils */
  function pad(n) { return String(n).padStart(2, "0"); }
  function nowHM() { var d = new Date(); return pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  function addr() { return "http://" + state.ip + ":" + state.port; }
  function localPortalUrl(path) { return "http://127.0.0.1:" + state.port + path; }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function fmtDateShort(isoOrSec) {
    if (!isoOrSec) return "-";
    var d = typeof isoOrSec === "number" ? new Date(isoOrSec * 1000) : new Date(isoOrSec);
    if (isNaN(d.getTime())) return String(isoOrSec);
    return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  }
  function fmtDateTime(sec) {
    if (!sec) return "-";
    var d = new Date(sec * 1000);
    if (isNaN(d.getTime())) return "-";
    return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) +
      ", " + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }
  function fmtLeft(s) {
    var v = Math.max(0, Math.floor(s || 0));
    return pad(Math.floor(v / 60)) + ":" + pad(v % 60);
  }
  function fmtBytes(b) {
    var v = Math.max(0, Number(b || 0));
    if (v < 1024 * 1024) return (v / 1024).toFixed(0) + " KB";
    return (v / (1024 * 1024)).toFixed(1) + " MB";
  }
  function fmtEta(transferred, total, bytesPerSecond) {
    var bps = Number(bytesPerSecond || 0);
    var rem = Math.max(0, Number(total || 0) - Number(transferred || 0));
    if (!bps || bps < 1024 || !rem) return "";
    var sec = Math.ceil(rem / bps);
    if (sec < 3) return "Almost done";
    if (sec < 60) return sec + "s left";
    var mins = Math.floor(sec / 60);
    var rsec = sec % 60;
    return rsec ? (mins + "m " + rsec + "s left") : (mins + "m left");
  }
  function animate(dur, fn, done) {
    if (REDUCED) { fn(1); if (done) done(); return; }
    var t0 = performance.now();
    function ease(t) { return 1 - Math.pow(1 - t, 4); }
    (function tick(t) {
      var p = Math.min(1, (t - t0) / dur);
      fn(ease(p));
      if (p < 1) requestAnimationFrame(tick); else if (done) done();
    })(t0);
  }
  let toastTimer, toastKey = "";
  function toast(message, kind = "info") {
    const host = $("#toast");
    if (!host || !message) return;
    const key = kind + message;
    if (toastKey === key && host.classList.contains('is-on')) return;
    toastKey = key;
    clearTimeout(toastTimer);
    host.dataset.kind = kind;
    host.querySelector("span").textContent = String(message);
    host.querySelector("use").setAttribute('href', kind === "success" ? "#i-check" : kind === "error" ? "#i-alert" : "#i-activity");
    host.setAttribute("role",kind === "error" ? "alert" : "status");
    const hide = () => {
      host.classList.remove("is-on");
      host.inert = true;
      clearTimeout(toastTimer);
    };
    const schedule = () => {
      clearTimeout(toastTimer);
      toastTimer = setTimeout(hide, kind === "error" ? 8500 : 4900);
    };
    host.onmouseenter = host.onfocusin = () => clearTimeout(toastTimer);
    host.onmouseleave = host.onfocusout = schedule;
    host.querySelector("button").onclick = hide;
    host.inert = false;
    host.classList.add("is-on");
    schedule();
  }
  function renderQr(host, text, draw) {
    if (!host || !window.CogniQR) return;
    try { host.innerHTML = window.CogniQR.toSvg(text); } catch (e) { host.textContent = ""; }
    if (draw && !REDUCED) { host.classList.remove("is-drawing"); void host.offsetWidth; host.classList.add("is-drawing"); }
  }
  function openExternalUrl(url) {
    if (bridge) bridge.openExternal(url).catch(function () {});
    else window.open(url, "_blank", "noopener");
  }

  /* ------------------------------------------------------------------ theme */
  function refreshThemeColors() {
    var css = getComputedStyle(document.documentElement);
    themeColors.accent = css.getPropertyValue("--accent").trim() || "#171614";
    themeColors.line = css.getPropertyValue("--line").trim() || "rgba(23,22,20,0.08)";
    themeColors.ok = css.getPropertyValue("--ok").trim() || "#171614";
  }
  function applyTheme(t, animated, persist) {
    var run = function () {
      state.theme = t;
      document.documentElement.setAttribute("data-theme", t);
      localStorage.setItem("ct-theme", t);
      refreshThemeColors();
      $$("#themeSeg button").forEach(function (b) { b.classList.toggle("is-active", b.dataset.t === t); });
      drawPulse(true);
      drawSpark(true);
      if (persist && bridge) {
        bridge.updateSettings({ theme: t }).catch(function () {});
      }
    };
    if (animated && document.startViewTransition && !REDUCED) document.startViewTransition(run); else run();
  }
  $("#themeBtn").addEventListener("click", function () {
    applyTheme(state.theme === "dark" ? "light" : "dark", true, true);
  });
  $$("#themeSeg button").forEach(function (b) {
    b.addEventListener("click", function () { applyTheme(b.dataset.t, true, true); });
  });

  /* ------------------------------------------------------------------ header */
  function setHeaderStatus(kind, text, sub) {
    var tb = $("#tbState"), txt = $(".tb-status__txt", tb);
    var changed = $("#tbStateText").textContent !== text;
    tb.dataset.state = kind;
    $("#tbStateText").textContent = text;
    $("#tbStateSub").textContent = sub;
    if (changed && !REDUCED) { txt.classList.remove("is-swap"); void txt.offsetWidth; txt.classList.add("is-swap"); }
  }
  function setProgress(frac) {
    var bar = $("#tbProgress");
    if (frac == null) {
      bar.classList.remove("is-on");
      setTimeout(function () { if (!bar.classList.contains("is-on")) bar.style.setProperty("--p", "0"); }, 350);
      return;
    }
    bar.classList.add("is-on");
    bar.style.setProperty("--p", String(Math.max(0, Math.min(1, frac))));
  }
  function playHeaderIn() {
    win.classList.remove("is-entering"); void win.offsetWidth; win.classList.add("is-entering");
    setTimeout(function () { win.classList.remove("is-entering"); }, 900);
  }
  var unread = 0;
  function bumpBell() {
    unread++;
    var b = $("#bellBadge");
    b.hidden = false;
    b.textContent = unread > 9 ? "9+" : String(unread);
    b.classList.remove("is-pop"); void b.offsetWidth; b.classList.add("is-pop");
    var btn = $("#bellBtn");
    btn.classList.remove("is-ring"); void btn.offsetWidth; btn.classList.add("is-ring");
  }
  $("#bellBtn").addEventListener("click", function () {
    unread = 0; $("#bellBadge").hidden = true;
    if (state.mode !== "app") { toast("Notifications appear here once setup is done"); return; }
    showView("activity");
  });
  $("#tbSchoolBtn").addEventListener("click", function () {
    if (state.mode === "onboarding") {
      if (state.cloudAccount && state.cloudAccount.signedIn) goStep(2);
      else goStep(1);
    } else {
      showView("settings");
      settingsPage("School"); var sec = $("#settingsSchoolSection");
      if (sec) sec.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "start" });
      var nameInp = $("#setSchoolName");
      if (nameInp) setTimeout(function () { nameInp.focus(); }, 220);
    }
  });
  function drawSpark(force) {
    if (document.hidden || state.mode !== "app") return;
    if (!force && state.server !== "running") return;
    var c = $("#tbSpark"); if (!c) return;
    var dpr = window.devicePixelRatio || 1, w = 56, h = 20;
    if (c.width !== w * dpr) { c.width = w * dpr; c.height = h * dpr; }
    var ctx = c.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    var data = state.samples.slice(-28), max = Math.max(10, Math.max.apply(null, data) * 1.15);
    ctx.beginPath();
    data.forEach(function (v, i) {
      var x = i * (w / (data.length - 1));
      var y = h - 2 - (v / max) * (h - 4);
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    });
    ctx.strokeStyle = themeColors.ok; ctx.lineWidth = 1.5; ctx.lineJoin = "round"; ctx.stroke();
  }

  /* ------------------------------------------------------------------ modes */
  function setMode(mode) {
    var prev = state.mode;
    state.mode = mode;
    win.dataset.mode = mode;
    win.classList.remove("is-handoff");
    if (bridge) {
      bridge.setWindowMode(mode === "boot" ? "boot" : "studio").catch(function () {});
    }
    if (prev === "boot" && mode !== "boot") {
      playHeaderIn();
      if (!REDUCED) {
        const dest = $(".tb-brand .appicon").getBoundingClientRect();
        const mark = $("#launchMark");
        const size = 92;
        mark.animate([
          {transform:"translate(-50%, -50%)", opacity:1},
          {transform:"translate(-50%, -50%) scale(.94)", offset:.14, opacity:1},
          {transform:"translate(calc(-50% + "+ (dest.x + dest.width/2 - innerWidth/2) +"px), calc(-50% + "+(dest.y + dest.height/2 - innerHeight/2)+"px)) scale("+dest.width/size+")", opacity:0}
        ],{duration:620,easing:"cubic-bezier(.55,0,.18,1)"});
        const panel = mode === 'app' ? $('#app') : mode === 'onboarding' ? $('#onb') : null;
        panel?.animate([{opacity:0,translate:"0 12px"},{opacity:1,translate:"0 0"}],{duration:460,delay:160,fill:"backwards",easing:"ease-out"});
      }
    }
    if (mode !== "onboarding") setProgress(null);
    if (mode === "app" && typeof checkBackupReminder === "function") checkBackupReminder();
    if (typeof renderAutoUpdateBanner === "function" && state.updateState) renderAutoUpdateBanner(state.updateState);
    if (mode === "app" && pendingRecentUpdateSuccess && typeof showRecentUpdateFinishCard === "function") {
      var doneInfo = pendingRecentUpdateSuccess;
      pendingRecentUpdateSuccess = null;
      setTimeout(function () { showRecentUpdateFinishCard(doneInfo); }, REDUCED ? 40 : 320);
    }
  }

  /* ------------------------------------------------------------------ lock mapping */
  function mapLockKind(lic) {
    if (!lic || !lic.lock_state) return null;
    switch (lic.lock_state) {
      case "EXPIRED_LOCK":
      case "LEASE_EXPIRED_LOCK":
      case "DRAINING":
        return "expired";
      case "CLOCK_TAMPER_LOCK":
      case "HWID_MISMATCH_LOCK":
        return "clock";
      case "HQ_REVOKED_LOCK":
        return "revoked";
      default:
        return null;
    }
  }

  /* ------------------------------------------------------------------ boot */
  var bootTimers = [];
  // Gather particles on the actual brand paths, then hand off to the title bar.
  function animateDust() {
    const el = $("#bootDust");
    if (!el || REDUCED) return;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    const w = el.width = 900, h = el.height = 560;
    let start;
    const paths = [$("#ct-c"), $("#ct-star")];
    const lengths = paths.map(path => path.getTotalLength());
    const dots = Array.from({length:660}, (_, i) => {
      const j = i % 5 === 0 ? 1 : 0;
      const dest = paths[j].getPointAtLength(lengths[j] * ((i * .618034) % 1));
      return {x:(dest.x-100)*1.35,y:(dest.y-100)*1.35,a:i*2.39996,r:140+(i%47)*6,lag:(i%29)/115};
    });
    const color = getComputedStyle(el).color;
    function frame(now) {
      if (start === undefined) start = now;
      const t = Math.min(1,(now-start)/1450);
      ctx.clearRect(0,0,w,h);
      ctx.fillStyle = color;
      for (const d of dots) {
        const p = Math.min(1,Math.max(0,(t-d.lag)*2));
        const mix = p*p*(3-2*p), a = d.a+mix*1.8;
        const x = d.x*mix + Math.cos(a)*d.r*(1-mix);
        const y = d.y*mix + Math.sin(a)*d.r*.63*(1-mix);
        ctx.globalAlpha = Math.max(0,Math.min(1,(t-d.lag)*7,(1-t)*3.3))*(.42+.58*mix);
        ctx.beginPath();
        ctx.arc(w/2+x,h/2+y,1.9+.45*mix,0,Math.PI*2);
        ctx.fill();
      }
      if(t < 1 && el.isConnected) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  function playBoot(next) {
    bootTimers.forEach(clearTimeout); bootTimers = [];
    setMode("boot");
    animateDust();
    var boot = $("#boot");
    var word = $(".boot__word");
    var shift = ((word ? word.getBoundingClientRect().width : 160) + 22) / 2;
    $(".boot__symbol").style.setProperty("--shift", shift + "px");
    boot.classList.remove("is-playing"); void boot.offsetWidth; boot.classList.add("is-playing");

    $("#bootText").textContent = "Opening Studio…";
    bootTimers.push(setTimeout(function () {
      $("#bootText").textContent = "Opening school data…";
    }, 2200));

    var bootstrapPromise = bridge
      ? bridge.getBootstrapState().catch(function () { return null; })
      : Promise.resolve(null);

    var minDelay = new Promise(function (resolve) {
      bootTimers.push(setTimeout(resolve, REDUCED ? 0 : 1750));
    });

    Promise.all([bootstrapPromise, minDelay]).then(function (results) {
      bootTimers.forEach(clearTimeout);
      var data = results[0];
      if (data) applyBootstrapPayload(data);
      if (typeof next === "function") {
        next();
        return;
      }
      var lockKind = mapLockKind(state.license);
      if (lockKind) {
        showLock(lockKind, state.license);
      } else if (!state.onboardingComplete) {
        startOnboarding();
      } else {
        enterApp();
      }
    });
  }

  function applyBootstrapPayload(data) {
    if (data.version) {
      state.version = data.version;
      var verEl = $("#aboutVersion");
      if (verEl) verEl.textContent = "CogniTara Studio " + data.version;
    }
    if (data.settings) {
      state.settings = Object.assign({}, state.settings, data.settings);
      state.port = state.settings.port || 5000;
      state.backupDir = data.backupDir || state.settings.backupDir || state.backupDir;
      applyTheme(state.settings.theme || "light", false, false);
      syncSettingsUI();
    }
    if (data.adapters && data.adapters.length) {
      state.adapters = data.adapters;
      state.ip = (data.network && data.network.selectedLanIp) || state.adapters[0].ip;
    }
    if (data.firewall) {
      state.firewall = data.firewall;
    }
    if (data.network && data.network.hostname) {
      state.hostname = data.network.hostname;
    }
    if (data.school) {
      state.school = Object.assign({}, state.school, data.school);
      if (data.school.logo_data_url) {
        state.logoDataUrl = data.school.logo_data_url;
      }
      hydrateSchoolInputs();
      syncSchool();
      if (typeof syncSettingsSchoolUI === "function") syncSettingsSchoolUI();
    }
    if (data.license) {
      state.license = data.license;
      if (state.license.is_licensed) {
        activated = true;
      }
      if (state.license.display_hwid) {
        $("#pcId").textContent = state.license.display_hwid;
        $("#licHwid").textContent = state.license.display_hwid;
      }
    }
    if (data.telemetry) {
      state.telemetry = data.telemetry;
    }
    if (data.live) {
      state.liveExams = data.live.active_exams || [];
      state.attention = data.live.attention || [];
      state.writing = data.live.total_writing || 0;
    }
    if (Array.isArray(data.backups)) {
      state.backups = data.backups;
    }
    state.onboardingComplete = Boolean(data.onboardingComplete);
    if (data.serverStartedAt) state.startedAt = data.serverStartedAt;
    if (data.serverState) state.server = data.serverState;
    if (data.cloudAccount) state.cloudAccount = data.cloudAccount;
    if (data.updatePolicy) state.updatePolicy = data.updatePolicy;
    if (data.updateState) state.updateState = data.updateState;
    if (data.recentUpdateSuccess) pendingRecentUpdateSuccess = data.recentUpdateSuccess;
    if (typeof data.isMaximized === "boolean") syncMaximizedUi(data.isMaximized);

    syncSchool();
    syncAddr(false);
    paintLicence();
    renderBackups();
    renderLive();
    renderAttention();
    paintStats();
    renderCloudAccount(state.cloudAccount);
    if (state.updateState) renderUpdateState(state.updateState);
  }

  /* ------------------------------------------------------------------ onboarding (6 steps incl. Cloud OTP) */
  var step = 0;
  var TOTAL_ONB_STEPS = 6; // steps 0..5, finish = 6
  var activated = false;
  var savingStep = false;
  var nextLabels = ["Get started", "Continue", "Continue", "Continue", "Continue", "Finish setup"];
  var etaText = [
    "About 3 minutes left",
    "About 2 minutes left",
    "About 2 minutes left",
    "About 2 minutes left",
    "About a minute left",
    "Almost done",
    "All done"
  ];

  $$(".kinetic").forEach(function (h) {
    var words = h.textContent.trim().split(/\s+/);
    h.setAttribute("aria-label", h.textContent.trim());
    h.innerHTML = words.map(function (w, i) {
      return "<span class='w' aria-hidden='true'><span style='--w:" + i + "'>" + esc(w) + "</span></span>";
    }).join(" ");
  });
  $$(".pane").forEach(function (p) {
    $$(".rv", p).forEach(function (k, i) { k.style.setProperty("--i", i); });
  });

  $("#schoolForm").addEventListener("submit", function (e) { e.preventDefault(); });
  $("#adminForm").addEventListener("submit", function (e) { e.preventDefault(); });

  // Inline Step 2: CogniTara Cloud Account + Brevo 6-Digit OTP Verification
  var onbPendingOtp = null;
  var onbResendTimer = null;

  function setOnbCloudMsg(errText, okText) {
    if (errText || okText) toast(errText || okText, errText ? "error" : "success");
  }

  function startOtpCountdown(btn, seconds, timerRefSetter) {
    if (!btn) return;
    var left = Math.max(5, Number(seconds || 45));
    btn.disabled = true;
    btn.textContent = "Resend in " + left + "s";
    var id = setInterval(function () {
      left--;
      if (left <= 0) {
        clearInterval(id);
        timerRefSetter(null);
        btn.disabled = false;
        btn.textContent = "Resend code";
      } else {
        btn.textContent = "Resend in " + left + "s";
      }
    }, 1000);
    timerRefSetter(id);
  }

  // Only the existing Cloud sign-in path can establish a session after a reset.
  (function bindRecovery() {
    const dialog = $("#recoverCloud");
    if (!dialog) return;
    const form = $("#recoverForm"), address = $("#recoverEmail"), fields = $("#recoverFields");
    const submit = $("#recoverSubmit"), resend = $("#recoverResend"), change = $("#recoverChange");
    const code = $("#recoverCode"), password = $("#recoverNew"), confirm = $("#recoverAgain");
    const error = $("#recoverError");
    let owner, generation = 0, busy = false, interval, nextSend = 0;
    function update() {
      const seconds = Math.max(0, Math.ceil((nextSend - Date.now()) / 1000));
      resend.textContent = seconds ? "Resend in " + seconds + "s" : "Resend code";
      resend.disabled = busy || seconds > 0;
      change.disabled = submit.disabled = busy;
      submit.textContent = busy ? "Please wait…" : fields.hidden ? "Send code" : "Reset password";
      address.readOnly = busy || !fields.hidden;
      fields.disabled = busy || fields.hidden;
    }
    function stage(verify) {
      fields.hidden = $("#recoverLinks").hidden = !verify;
      password.value = confirm.value = code.value = "";
      $("#recoverInfo").textContent = verify
        ? "If this email matches a school account, check your inbox for a six-digit code."
        : "Enter the email you use for your school’s cloud account.";
      error.hidden = true;
      update();
    }
    function fail(text) {
      error.textContent = text;
      error.hidden = false;
    }
    async function send(verify) {
      if (busy || !address.reportValidity()) return;
      if (verify && password.value !== confirm.value) {
        fail("The two passwords don’t match.");
        confirm.focus();
        return;
      }
      const ticket = ++generation;
      busy = true;
      error.hidden = true;
      const email = address.value.trim();
      update();
      try {
        const result = verify
          ? await bridge.cloudConfirmReset({ email, code: code.value.trim(), new_password: password.value })
          : await bridge.cloudRequestReset(email);
        if (ticket !== generation || !dialog.open) return;
        busy = false;
        update();
        if (!result?.ok) return fail(result?.message || "Couldn’t complete the request. Please try again.");
        if (verify) {
          const prefix = owner;
          dialog.close();
          $("#" + prefix + "Email").value = email;
          const input = $("#" + prefix + "Pass");
          input.value = "";
          (prefix === "oci" ? setOnbCloudMsg : setCloudMsg)("", "Password updated. Sign in with your new password.");
          input.focus();
        } else {
          nextSend = Date.now() + 45000;
          if (fields.hidden) stage(true);
          code.value = "";
          update();
          code.focus();
        }
      } catch {
        if (ticket === generation) fail("Cloud is unavailable. Check your connection and try again.");
      } finally {
        if (ticket === generation) { busy = false; update(); }
      }
    }
    $$("[data-recover]").forEach(button => button.addEventListener("click", () => {
      owner = button.dataset.recover;
      address.value = $("#" + owner + "Email").value.trim();
      busy = false;
      stage(false);
      dialog.showModal();
      address.focus();
      interval = setInterval(update, 1000);
    }));
    form.addEventListener("submit", event => { event.preventDefault(); send(!fields.hidden); });
    resend.onclick = () => send(false);
    change.onclick = () => { stage(false); address.focus(); };
    $("#recoverClose").onclick = () => dialog.close();
    dialog.addEventListener("close", () => {
      generation++;
      clearInterval(interval);
      form.reset();
      stage(false);
    });
  })();

  function switchOnbCloudTab(tab) {
    onbPendingOtp = null;
    if (onbResendTimer) { clearInterval(onbResendTimer); onbResendTimer = null; }
    if ($("#onbCloudTabs")) $("#onbCloudTabs").hidden = false;
    if ($("#onbOtpForm")) $("#onbOtpForm").hidden = true;
    $$("#onbCloudTabs button").forEach(function (b) { b.classList.toggle("is-active", b.dataset.octab === tab); });
    if ($("#onbSignUpForm")) $("#onbSignUpForm").hidden = tab !== "signup";
    if ($("#onbSignInForm")) $("#onbSignInForm").hidden = tab !== "signin";
    setOnbCloudMsg("", "");
  }

  function showOnbOtpStep(email, purpose, msg, challengeToken) {
    onbPendingOtp = { email: email, purpose: purpose || "signup_verify", challenge_token: challengeToken || "" };
    if ($("#onbCloudTabs")) $("#onbCloudTabs").hidden = true;
    if ($("#onbSignUpForm")) $("#onbSignUpForm").hidden = true;
    if ($("#onbSignInForm")) $("#onbSignInForm").hidden = true;
    if ($("#onbOtpForm")) $("#onbOtpForm").hidden = false;
    if ($("#onbOtpEmailLabel")) $("#onbOtpEmailLabel").textContent = email;
    if ($("#onbOtpCode")) {
      $("#onbOtpCode").value = "";
      setTimeout(function () { $("#onbOtpCode").focus(); }, 60);
    }
    setOnbCloudMsg("", msg || ("Enter the 6-digit verification code sent to " + email + "."));
    if (onbResendTimer) clearInterval(onbResendTimer);
    startOtpCountdown($("#onbOtpResendBtn"), 45, function (id) { onbResendTimer = id; });
  }

  var onbSchoolEditing = false;

  function syncOnboardingSchoolNameRow(forceEdit) {
    var row = $("#onbSchoolSyncedRow");
    var nameEl = $("#onbSchoolSyncedName");
    var fieldEl = $("#fSchoolField");
    var inputEl = $("#fSchool");
    if (!row || !fieldEl || !inputEl) return;
    if (forceEdit) onbSchoolEditing = true;
    var cur = inputEl.value.trim();
    var hasAutoName = Boolean(cur && cur !== "CogniTara School");
    var showStrip = hasAutoName && !onbSchoolEditing;
    row.hidden = !showStrip;
    fieldEl.hidden = showStrip;
    if (nameEl) nameEl.textContent = cur || "CogniTara School";
  }

  if ($("#onbSchoolEditBtn")) {
    $("#onbSchoolEditBtn").addEventListener("click", function () {
      syncOnboardingSchoolNameRow(true);
      if ($("#fSchool")) {
        $("#fSchool").focus();
        $("#fSchool").select();
      }
    });
  }

  function syncOnboardingCloudUi() {
    var s = state.cloudAccount;
    var isSignedIn = Boolean(s && s.signedIn && s.user);
    if ($("#onbCloudVerified")) $("#onbCloudVerified").hidden = !isSignedIn;
    if ($("#onbCloudForms")) $("#onbCloudForms").hidden = isSignedIn;
    if (isSignedIn) {
      var okEl = $("#onbCloudOk");
      if (okEl && /6-digit/i.test(okEl.textContent || "")) {
        okEl.hidden = true;
        okEl.textContent = "";
      }
      var schoolName = (s.school && s.school.school_name) || state.school.school_name || "CogniTara School";
      if ($("#onbCvSchool")) $("#onbCvSchool").textContent = schoolName;
      if ($("#onbCvEmail")) $("#onbCvEmail").textContent = (s.user.email || "");
      if ($("#onbCvCode")) $("#onbCvCode").textContent = (s.school && s.school.school_code) || "Assigned on sync";

      // Auto-populate Step 3 school name from Cloud account so the school never has to re-type it
      if ($("#fSchool") && schoolName && !onbSchoolEditing) {
        $("#fSchool").value = schoolName;
        syncSchool();
      }
      syncOnboardingSchoolNameRow(false);
    } else {
      syncOnboardingSchoolNameRow(false);
    }
    // Show 1-click "Use my Cloud licence" button in Step 4 if account already has an active cloud licence
    var cloudBtn = $("#licCloudBtn");
    if (cloudBtn) {
      var hasActiveLic = Boolean(
        isSignedIn &&
        Array.isArray(s.licenses) &&
        s.licenses.some(function (l) { return String(l.status || "").toLowerCase() === "active"; })
      );
      cloudBtn.hidden = !hasActiveLic || activated;
    }
    updateNext();
  }

  $$("#onbCloudTabs button").forEach(function (b) {
    b.addEventListener("click", function () { switchOnbCloudTab(b.dataset.octab); });
  });

  if ($("#onbOtpCode")) {
    $("#onbOtpCode").addEventListener("input", function () {
      this.value = this.value.replace(/\D/g, "").slice(0, 6);
    });
  }

  if ($("#onbSignUpForm")) {
    $("#onbSignUpForm").addEventListener("submit", async function (e) {
      e.preventDefault();
      setOnbCloudMsg("", "");
      var btn = $("#ocuSubmitBtn");
      var schoolVal = ($("#ocuSchool") ? $("#ocuSchool").value : "").trim();
      var emailVal = ($("#ocuEmail") ? $("#ocuEmail").value : "").trim();
      var phoneVal = ($("#ocuPhone") ? $("#ocuPhone").value : "").trim();
      var passVal = $("#ocuPass") ? $("#ocuPass").value : "";
      if (schoolVal && $("#fSchool")) {
        onbSchoolEditing = false;
        $("#fSchool").value = schoolVal;
        syncSchool();
        syncOnboardingSchoolNameRow(false);
      }
      btn.disabled = true;
      btn.textContent = "Creating school account & sending OTP…";
      try {
        var res = bridge
          ? await bridge.cloudSignUp({
              full_name: schoolVal,
              school_name: schoolVal,
              email: emailVal,
              phone: phoneVal,
              password: passVal
            })
          : { ok: false, message: "Cloud IPC requires CogniTara Studio desktop." };

        if (res && res.ok && res.otp_required) {
          showOnbOtpStep(res.email || emailVal, res.purpose || "signup_verify", res.message, res.challenge_token);
        } else if (res && res.ok && res.session) {
          renderCloudAccount(res.session);
          setOnbCloudMsg("", "School account created.");
        } else {
          setOnbCloudMsg((res && res.message) || "Could not create account. Check your details and internet connection.", "");
        }
      } finally {
        btn.disabled = false;
        btn.textContent = "Create account";
      }
    });
  }

  if ($("#onbSignInForm")) {
    $("#onbSignInForm").addEventListener("submit", async function (e) {
      e.preventDefault();
      setOnbCloudMsg("", "");
      var btn = $("#ociSubmitBtn");
      btn.disabled = true;
      btn.textContent = "Signing in…";
      try {
        var res = bridge
          ? await bridge.cloudSignIn({
              email: $("#ociEmail").value.trim(),
              password: $("#ociPass").value
            })
          : { ok: false, message: "Cloud IPC requires CogniTara Studio desktop." };

        if (res && res.ok && res.otp_required) {
          showOnbOtpStep(res.email || $("#ociEmail").value.trim(), res.purpose || "signin_otp", res.message, res.challenge_token);
        } else if (res && res.ok && res.session) {
          renderCloudAccount(res.session);
          setOnbCloudMsg("", "Signed in and cached locally for offline exams.");
          toast("Signed in to CogniTara Cloud");
        } else {
          setOnbCloudMsg((res && res.message) || "Invalid email address or password.", "");
        }
      } finally {
        btn.disabled = false;
        btn.textContent = "Sign in";
      }
    });
  }

  if ($("#onbOtpBackBtn")) {
    $("#onbOtpBackBtn").addEventListener("click", function () {
      switchOnbCloudTab(onbPendingOtp && onbPendingOtp.purpose === "signin_otp" ? "signin" : "signup");
    });
  }

  if ($("#onbOtpResendBtn")) {
    $("#onbOtpResendBtn").addEventListener("click", async function () {
      if (!onbPendingOtp || !bridge) return;
      var btn = $("#onbOtpResendBtn");
      btn.disabled = true;
      btn.textContent = "Sending…";
      var res = await bridge.cloudResendOtp(onbPendingOtp).catch(function () { return null; });
      if (res && res.ok) {
        if (res.challenge_token) onbPendingOtp.challenge_token = res.challenge_token;
        setOnbCloudMsg("", res.message || "Fresh 6-digit verification code sent.");
        startOtpCountdown(btn, 45, function (id) { onbResendTimer = id; });
      } else {
        setOnbCloudMsg((res && res.message) || "Please wait a moment before requesting another code.", "");
        startOtpCountdown(btn, (res && res.retry_after_sec) || 20, function (id) { onbResendTimer = id; });
      }
    });
  }

  if ($("#onbOtpForm")) {
    $("#onbOtpForm").addEventListener("submit", async function (e) {
      e.preventDefault();
      if (!onbPendingOtp) return;
      setOnbCloudMsg("", "");
      var code = ($("#onbOtpCode").value || "").replace(/\D/g, "").slice(0, 6);
      if (code.length !== 6) {
        setOnbCloudMsg("Enter the full 6-digit verification code from your email.", "");
        return;
      }
      var btn = $("#onbOtpVerifyBtn");
      btn.disabled = true;
      btn.textContent = "Verifying…";
      try {
        var res = bridge
          ? await bridge.cloudVerifyOtp({
              email: onbPendingOtp.email,
              purpose: onbPendingOtp.purpose,
              challenge_token: onbPendingOtp.challenge_token,
              code: code
            })
          : { ok: false, message: "Cloud IPC requires CogniTara Studio desktop." };
        if (res && res.ok && res.session) {
          onbPendingOtp = null;
          if (onbResendTimer) { clearInterval(onbResendTimer); onbResendTimer = null; }
          renderCloudAccount(res.session);
          setOnbCloudMsg("", "Email verified. You’re signed in.");
          logEvent("licence", "ok", "i-shield", "<b>Cloud account verified via OTP</b> (" + esc(res.session.user.email) + ")");
        } else {
          setOnbCloudMsg((res && res.message) || "Invalid or expired 6-digit code. Try again or resend.", "");
        }
      } finally {
        btn.disabled = false;
        btn.textContent = "Verify Email & Continue";
      }
    });
  }

  if ($("#onbCloudSwitchBtn")) {
    $("#onbCloudSwitchBtn").addEventListener("click", async function () {
      if (bridge) {
        var res = await bridge.cloudSignOut().catch(function () { return null; });
        if (res && res.session) renderCloudAccount(res.session);
      } else {
        renderCloudAccount({ signedIn: false, offline: false });
      }
      switchOnbCloudTab("signup");
    });
  }

  function startOnboarding(initialStep) {
    setMode("onboarding");
    syncOnboardingCloudUi();
    goStep(typeof initialStep === "number" ? initialStep : 0);
  }
  function goStep(n) {
    var onb = $("#onb");
    onb.dataset.direction = n < step ? "back" : "forward";
    onb.dataset.step = String(n);
    $$(".pane").forEach(function (p, i) {
      p.inert = i !== n;
      if (i === n) p.scrollTop = 0;
      p.classList.toggle("is-active", i === n);
      p.classList.toggle("is-left", i < n);
    });
    $$("#onbSteps li").forEach(function (li, i) {
      if (i === n) li.setAttribute("aria-current","step");
      else li.removeAttribute("aria-current");
      li.classList.toggle("is-current", i === n);
      li.classList.toggle("is-done", i < n);
    });
    if (!REDUCED && step !== n) {
      const active = onb.querySelector(".pane.is-active");
      active?.animate([{opacity:0,translate:(n < step ? "-22px" : "22px")+" 0"},{opacity:1,translate:"0 0"}],
        {duration:390,easing:"cubic-bezier(.2,.78,.2,1)"});
    }
    step = n;
    var items = $$("#onbSteps li"), cur = items[Math.min(n, TOTAL_ONB_STEPS - 1)];
    var fill = n >= TOTAL_ONB_STEPS ? 1 : n / (TOTAL_ONB_STEPS - 1);
    $("#onbRailFill").style.setProperty("--p", String(fill));
    var hl = $("#onbHl");
    hl.style.opacity = n >= TOTAL_ONB_STEPS ? "0" : "1";
    if (cur) hl.style.transform = "translate3d(0, " + cur.offsetTop + "px, 0)";
    $("#onbEta").style.strokeDashoffset = String(100 - (Math.min(n, TOTAL_ONB_STEPS) / TOTAL_ONB_STEPS) * 100);
    $("#onbEtaText").textContent = etaText[n] || "Almost done";
    setProgress(n >= TOTAL_ONB_STEPS ? 1 : (n + 1) / (TOTAL_ONB_STEPS + 1));
    setHeaderStatus(
      "setup",
      n >= TOTAL_ONB_STEPS ? "Setup complete" : "Setting up",
      n >= TOTAL_ONB_STEPS ? "Ready to start" : "Step " + (n + 1) + " of " + TOTAL_ONB_STEPS
    );
    $("#onbBack").style.visibility = n === 0 ? "hidden" : "visible";
    var num = $("#onbCountNum");
    num.textContent = String(Math.min(n + 1, TOTAL_ONB_STEPS));
    num.classList.remove("is-roll"); void num.offsetWidth; num.classList.add("is-roll");
    if (n < TOTAL_ONB_STEPS) $("#onbNextLabel").textContent = nextLabels[n];

    if (n === 1) syncOnboardingCloudUi();
    if (n === 2) syncOnboardingSchoolNameRow(false);
    if (n === 3) {
      syncOnboardingCloudUi();
      refreshOnboardingTrialEligibility();
      if (activated) paintActivatedVerify();
    }
    if (n === 4) scanNetwork();

    if (n === 6) runFinish();
    updateNext();
  }

  var nextWasDisabled = false;
  function updateNext() {
    var ok = !savingStep;
    if (step === 1) ok = ok && Boolean(state.cloudAccount && state.cloudAccount.signedIn && state.cloudAccount.user);
    if (step === 2) ok = ok && $("#fSchool").value.trim().length > 1;
    if (step === 3) ok = ok && activated;
    if (step === 5) ok = ok && $("#fUser").value.trim().length >= 3 && $("#fPass").value.length >= 10 && scorePass($("#fPass").value) >= 3 && $("#recSaved").checked;
    var btn = $("#onbNext");
    if (!btn) return;
    btn.disabled = !ok;
    if (ok && nextWasDisabled && !REDUCED) { btn.classList.remove("is-ready"); void btn.offsetWidth; btn.classList.add("is-ready"); }
    nextWasDisabled = !ok;
  }

  async function handleNextStep() {
    if (savingStep || step >= TOTAL_ONB_STEPS) return;
    if (step === 2 && bridge) {
      savingStep = true;
      updateNext();
      try {
        var res = await bridge.saveSchoolProfile({
          school_name: $("#fSchool").value.trim(),
          school_motto: $("#fMotto").value.trim(),
          academic_session: $("#fSession").value.trim(),
          current_term: $("#fTerm").value,
          logo_data_url: state.logoDataUrl
        });
        if (!res || !res.ok) {
          toast((res && res.error) ? "Could not save school profile: " + res.error : "Could not save school profile");
          return;
        }
      } finally {
        savingStep = false;
        updateNext();
      }
    }
    if (step === 3 && state.onboardingComplete && activated) {
      enterApp();
      toast("Licence verified. CogniTara Studio is ready.");
      return;
    }
    if (step === 5 && bridge) {
      savingStep = true;
      updateNext();
      try {
        var schoolAdminLabel = $("#fSchool").value.trim() || state.school.school_name || "School Super Admin";
        var adminRes = await bridge.saveSuperAdmin({
          full_name: schoolAdminLabel,
          username: $("#fUser").value.trim(),
          password: $("#fPass").value,
          recovery_codes: recCodes
        });
        if (!adminRes || !adminRes.ok) {
          toast((adminRes && adminRes.error) ? "Could not create super admin: " + adminRes.error : "Could not create super admin");
          return;
        }
        state.settings.adminFullName = schoolAdminLabel;
        state.settings.adminUsername = $("#fUser").value.trim();
      } finally {
        savingStep = false;
        updateNext();
      }
    }
    goStep(step + 1);
  }

  $("#onbNext").addEventListener("click", handleNextStep);
  $("#onbBack").addEventListener("click", function () { if (step > 0) goStep(step - 1); });
  $("#onbSteps").addEventListener("click", function (e) {
    var li = e.target.closest("li"); if (!li) return;
    var i = +li.dataset.step; if (i < step) goStep(i);
  });
  document.addEventListener("keydown", function (e) {
    if (state.mode !== "onboarding" || e.target.matches("input, select, textarea")) return;
    if (e.key === "ArrowRight" && !$("#onbNext").disabled && step < TOTAL_ONB_STEPS) handleNextStep();
    if (e.key === "ArrowLeft" && step > 0 && step < TOTAL_ONB_STEPS) goStep(step - 1);
  });

  // Step 1: hall capacity counter
  var hallTimer;
  function runHallCount() {
    clearInterval(hallTimer);
    var el = $("#hallCount"), devs = $$(".dev");
    devs.forEach(function (d) { d.classList.remove("is-on"); });
    setTimeout(function () {
      animate(1600, function (p) { el.textContent = String(Math.round(p * 300)); });
    }, REDUCED ? 0 : 900);
    var k = 0;
    hallTimer = setInterval(function () {
      if (step !== 0 || state.mode !== "onboarding") { clearInterval(hallTimer); return; }
      devs.forEach(function (d) { d.classList.remove("is-on"); });
      devs[k % devs.length].classList.add("is-on");
      devs[(k + 3) % devs.length].classList.add("is-on");
      k++;
    }, 700);
  }

  // Step 2: school profile
  function initials(name) {
    return String(name || "").split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join("").toUpperCase() || "CT";
  }
  function flash(el) { if (REDUCED || !el) return; el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash"); }
  function hydrateSchoolInputs() {
    $("#fSchool").value = state.school.school_name || "CogniTara School";
    $("#fMotto").value = state.school.school_motto || "Knowledge, Discipline, Excellence";
    $("#fSession").value = state.school.academic_session || "2026/2027";
    $("#fTerm").value = state.school.current_term || "First Term";
  }
  function applySchoolCrestEverywhere(logoUrl, schoolName) {
    var ini = initials(schoolName || state.school.school_name || "CogniTara School");
    var mlCrest = $("#mlCrest");
    var tbCrest = $("#tbCrest");
    var mlInit = $("#mlInitials");
    if (logoUrl) {
      [mlCrest, tbCrest].forEach(function (c) {
        if (!c) return;
        c.style.backgroundImage = "url(" + logoUrl + ")";
        c.style.backgroundSize = "cover";
        c.style.backgroundPosition = "center";
      });
      if (mlInit) mlInit.textContent = "";
      if (tbCrest) tbCrest.textContent = "";
    } else {
      [mlCrest, tbCrest].forEach(function (c) {
        if (!c) return;
        c.style.backgroundImage = "";
      });
      if (mlInit) mlInit.textContent = ini;
      if (tbCrest) tbCrest.textContent = ini;
    }
    var setPrev = $("#setSchoolLogoPreview");
    var setImg = $("#setSchoolLogoImg");
    var setInit = $("#setSchoolLogoInitials");
    var setRem = $("#setSchoolLogoRemoveBtn");
    var setBtnTxt = $("#setSchoolLogoBtnText");
    if (setPrev) setPrev.classList.toggle("has-logo", Boolean(logoUrl));
    if (setImg) {
      if (logoUrl) {
        setImg.src = logoUrl;
        setImg.hidden = false;
      } else {
        setImg.removeAttribute("src");
        setImg.hidden = true;
      }
    }
    if (setInit) {
      setInit.textContent = ini;
      setInit.hidden = Boolean(logoUrl);
    }
    if (setRem) setRem.hidden = !logoUrl;
    if (setBtnTxt) setBtnTxt.textContent = logoUrl ? "Change logo" : "Upload logo";
  }

  function syncSchool(e) {
    var name = $("#fSchool").value.trim() || "Your school";
    var term = $("#fTerm").value + ", " + $("#fSession").value;
    state.school.school_name = name;
    state.school.school_motto = $("#fMotto").value.trim();
    state.school.academic_session = $("#fSession").value.trim();
    state.school.current_term = $("#fTerm").value;
    $("#mlSchool").textContent = name;
    $("#mlMotto").textContent = state.school.school_motto;
    $("#mlTerm").textContent = term;
    var ini = initials(name);
    if (!state.logoDataUrl && $("#mlInitials") && $("#mlInitials").textContent !== ini) {
      flash($("#mlCrest"));
    }
    applySchoolCrestEverywhere(state.logoDataUrl, name);
    $("#tbSchool").textContent = name;
    $("#tbTerm").textContent = term;
    $("#greetSchool").textContent = name;
    $("#greetTerm").textContent = term;
    $("#licSchool").textContent = (state.license && state.license.school_name) || name;
    if (e && e.target) {
      var map = { fSchool: "#mlSchool", fMotto: "#mlMotto", fSession: "#mlTerm", fTerm: "#mlTerm" };
      flash($(map[e.target.id]));
    }
    updateNext();
  }
  ["#fSchool", "#fMotto", "#fSession", "#fTerm"].forEach(function (s) { $(s).addEventListener("input", syncSchool); });
  $("#logoDrop").addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("#fLogo").click(); } });
  $("#logoDrop").tabIndex = 0;
  $("#fLogo").addEventListener("change", function () {
    var f = this.files && this.files[0]; if (!f) return;
    var reader = new FileReader();
    reader.onload = function () {
      state.logoDataUrl = typeof reader.result === "string" ? reader.result : null;
      if (state.logoDataUrl) {
        applySchoolCrestEverywhere(state.logoDataUrl, $("#fSchool").value.trim());
        flash($("#mlCrest"));
        $("#logoDrop strong").textContent = f.name;
      }
    };
    reader.readAsDataURL(f);
  });
  (function tilt() {
    var stage = $("#tiltStage"), card = $("#tiltCard");
    if (!stage || REDUCED) return;
    var rect = null, rafId = 0, lastX = 0, lastY = 0;
    stage.addEventListener("mouseenter", function () { rect = stage.getBoundingClientRect(); });
    stage.addEventListener("mousemove", function (e) {
      if (!rect) rect = stage.getBoundingClientRect();
      lastX = (e.clientX - rect.left) / rect.width - 0.5;
      lastY = (e.clientY - rect.top) / rect.height - 0.5;
      if (!rafId) {
        rafId = requestAnimationFrame(function () {
          rafId = 0;
          card.style.setProperty("--ry", (lastX * 14).toFixed(2) + "deg");
          card.style.setProperty("--rx", (-lastY * 10).toFixed(2) + "deg");
        });
      }
    }, { passive: true });
    stage.addEventListener("mouseleave", function () {
      rect = null;
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      card.style.setProperty("--rx", "0deg");
      card.style.setProperty("--ry", "0deg");
    });
  })();

  // Step 3 (extra): Returning school exam.db merge inside Onboarding
  var onbPendingLegacyPath = "";
  function showOnbLegacyErr(msg) {
    var el = $("#onbLegacyErr");
    if (!el) return;
    el.hidden = !msg;
    el.textContent = msg || "";
  }
  function renderOnbLegacyPreview(info) {
    onbPendingLegacyPath = info.file_path || "";
    showOnbLegacyErr("");
    if ($("#onbLegacyDone")) $("#onbLegacyDone").hidden = true;
    var c = info.counts || {};
    if ($("#onbLegSchoolName")) $("#onbLegSchoolName").textContent = info.school_name || "Existing School Database";
    if ($("#onbLegMeta")) $("#onbLegMeta").textContent = (info.file_name || "exam.db") + " · " + fmtBytesCompact(info.file_size_bytes || 0);
    if ($("#onbLegStudents")) $("#onbLegStudents").textContent = String(c.students || 0);
    if ($("#onbLegTeachers")) $("#onbLegTeachers").textContent = String(c.teachers || 0);
    if ($("#onbLegExams")) $("#onbLegExams").textContent = String(c.exams || 0);
    if ($("#onbLegQuestions")) $("#onbLegQuestions").textContent = String(c.questions || 0);
    if ($("#onbLegScores")) $("#onbLegScores").textContent = String(c.scores || 0);
    if ($("#onbLegacyPreview")) {
      $("#onbLegacyPreview").hidden = false;
      setTimeout(function () {
        var el = $("#onbLegacyPreview");
        if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "end" });
      }, 60);
    }
  }
  if ($("#onbLegacyPickBtn")) {
    $("#onbLegacyPickBtn").addEventListener("click", async function () {
      var btn = this;
      showOnbLegacyErr("");
      btn.disabled = true;
      var origHtml = btn.innerHTML;
      btn.textContent = "Inspecting...";
      try {
        var res = bridge && bridge.pickAndInspectLegacyDb
          ? await bridge.pickAndInspectLegacyDb()
          : {
              ok: true,
              file_path: "C:\\CogniTara\\Legacy\\exam.db",
              file_name: "exam.db",
              file_size_bytes: 1843200,
              school_name: "Cedar Hills International Academy",
              academic_session: "2026/2027",
              counts: { students: 486, teachers: 24, exams: 18, questions: 640, scores: 312 }
            };
        if (res && res.canceled) return;
        if (!res || !res.ok) {
          showOnbLegacyErr((res && res.message) || "Selected file is not a valid CogniTara exam.db database.");
          return;
        }
        renderOnbLegacyPreview(res);
      } catch (err) {
        showOnbLegacyErr((err && err.message) || "Could not inspect selected database.");
      } finally {
        btn.disabled = false;
        btn.innerHTML = origHtml;
      }
    });
  }
  if ($("#onbLegacyCancelBtn")) {
    $("#onbLegacyCancelBtn").addEventListener("click", function () {
      onbPendingLegacyPath = "";
      showOnbLegacyErr("");
      if ($("#onbLegacyPreview")) $("#onbLegacyPreview").hidden = true;
    });
  }
  if ($("#onbLegacyImportBtn")) {
    $("#onbLegacyImportBtn").addEventListener("click", async function () {
      if (!onbPendingLegacyPath) return;
      var btn = this;
      showOnbLegacyErr("");
      btn.disabled = true;
      var orig = btn.textContent;
      btn.textContent = "Merging...";
      try {
        var res = bridge && bridge.importLegacyDb
          ? await bridge.importLegacyDb({ file_path: onbPendingLegacyPath, preserve_current_admin: true })
          : {
              ok: true,
              school_name: "Cedar Hills International Academy",
              academic_session: "2026/2027",
              counts: { students: 486, teachers: 24, exams: 18, questions: 640, scores: 312 }
            };
        if (!res || !res.ok) {
          showOnbLegacyErr((res && res.message) || "Could not merge exam.db.");
          return;
        }
        if ($("#onbLegacyPreview")) $("#onbLegacyPreview").hidden = true;
        onbPendingLegacyPath = "";
        if (res.school_name && $("#fSchool")) {
          $("#fSchool").value = res.school_name;
        }
        if (res.academic_session && $("#fSession")) {
          $("#fSession").value = res.academic_session;
        }
        syncSchool();
        syncOnboardingSchoolNameRow(false);
        var c = res.counts || {};
        if ($("#onbLegacyDoneText")) {
          $("#onbLegacyDoneText").textContent =
            "Merged " + (c.students || 0) + " students, " + (c.teachers || 0) + " teachers, " +
            (c.exams || 0) + " exams, and " + (c.questions || 0) + " questions cleanly.";
        }
        if ($("#onbLegacyDone")) $("#onbLegacyDone").hidden = false;
        toast("Existing exam.db merged into this server.");
      } catch (err) {
        showOnbLegacyErr((err && err.message) || "Unexpected error while merging exam.db.");
      } finally {
        btn.disabled = false;
        btn.textContent = orig;
      }
    });
  }

  // Step 4: real licence activation (licence key, admin redeem code, .cgnlic file, HQ-controlled single-use trial)
  var keyInput = $("#keyInput"), segBoxes = $$(".segkey__box"), lastRaw = "";
  function switchOnbLicTab(tab) {
    $$("#onbLicTabs button").forEach(function (b) { b.classList.toggle("is-active", b.dataset.oltab === tab); });
    if ($("#onbLicKeyPane")) $("#onbLicKeyPane").hidden = tab !== "key";
    if ($("#onbLicRedeemPane")) $("#onbLicRedeemPane").hidden = tab !== "redeem";
    if ($("#onbLicTrialPane")) $("#onbLicTrialPane").hidden = tab !== "trial";
  }
  $$("#onbLicTabs button").forEach(function (b) {
    b.addEventListener("click", function () { switchOnbLicTab(b.dataset.oltab); });
  });

  function renderTrialPolicyUi(tp) {
    state.trialPolicy = Object.assign({}, state.trialPolicy, tp || {});
    var tabBtn = $("#onbTrialTabBtn");
    var heading = $("#onbTrialHeading");
    var body = $("#onbTrialBody");
    var startBtn = $("#licTrialBtn");
    var startLbl = $("#licTrialBtnLabel");
    if (!tabBtn) return;

    var allowed = Boolean(state.trialPolicy.allow_trial_activation) && Number(state.trialPolicy.free_trial_days || 0) > 0;
    tabBtn.hidden = !allowed;
    if (!allowed) {
      if ($("#onbLicTrialPane") && !$("#onbLicTrialPane").hidden) {
        switchOnbLicTab("key");
      }
      return;
    }

    var days = Number(state.trialPolicy.free_trial_days || 0);
    tabBtn.textContent = days + "-day trial";
    if (heading) heading.textContent = "One-time " + days + "-day evaluation trial";

    if (state.trialPolicy.already_used || state.trialPolicy.eligible === false) {
      if (body) {
        body.textContent =
          state.trialPolicy.message ||
          "A free trial has already been used on this computer or Cloud account. Enter a licence key or redeem code to continue.";
      }
      if (startBtn) startBtn.disabled = true;
      if (startLbl) startLbl.textContent = "Free trial already used";
    } else {
      if (body) {
        body.textContent =
          "Start a single-use " + days + "-day trial bound permanently to this computer and verified Cloud account. Reinstalling the app will not reset the trial.";
      }
      if (startBtn) startBtn.disabled = activated;
      if (startLbl) startLbl.textContent = "Start " + days + "-day free trial";
    }
  }

  async function refreshOnboardingTrialEligibility() {
    if (!bridge || !bridge.checkTrialEligibility) {
      renderTrialPolicyUi(state.trialPolicy);
      return;
    }
    var res = await bridge.checkTrialEligibility().catch(function () { return null; });
    if (res) {
      renderTrialPolicyUi({
        checked: true,
        allow_trial_activation: Boolean(res.allow_trial_activation),
        free_trial_days: Number(res.free_trial_days || 0),
        eligible: Boolean(res.eligible),
        already_used: Boolean(res.already_used || res.reason === "trial_already_used"),
        message: res.message || ""
      });
    } else {
      // If offline or unreachable, never fall back to a hardcoded trial
      var dir = (state.cloudAccount && state.cloudAccount.directives) || state.updatePolicy || null;
      renderTrialPolicyUi({
        checked: true,
        allow_trial_activation: Boolean(dir && dir.allow_trial_activation && Number(dir.free_trial_days || 0) > 0),
        free_trial_days: Number((dir && dir.free_trial_days) || 0),
        eligible: false,
        already_used: false,
        message: "Connect to the internet to check free trial eligibility with CogniTara HQ."
      });
    }
  }

  function cleanOnboardingKeyRaw(val) {
    var cleaned = String(val || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (cleaned.indexOf("CGNT") === 0 && cleaned.length > 4) {
      cleaned = cleaned.slice(4);
    }
    return cleaned.slice(0, 16);
  }
  function paintKey() {
    var raw = cleanOnboardingKeyRaw(keyInput.value);
    var focused = document.activeElement === keyInput;
    segBoxes.forEach(function (box, i) {
      var part = raw.slice(i * 4, i * 4 + 4), prev = lastRaw.slice(i * 4, i * 4 + 4);
      var html = part.split("").map(function (ch, j) { return j < prev.length && prev[j] === ch ? "<span>" + ch + "</span>" : "<span class='ch'>" + ch + "</span>"; }).join("");
      var activeIdx = Math.min(3, Math.floor(raw.length / 4));
      if (raw.length === 16) activeIdx = -1;
      if (i === activeIdx && focused) html += "<i class='caret'></i>";
      box.innerHTML = html;
      box.classList.toggle("is-active", i === activeIdx);
      var full = part.length === 4;
      if (full && prev.length !== 4) { box.classList.remove("is-full"); void box.offsetWidth; }
      box.classList.toggle("is-full", full);
    });
    lastRaw = raw;
    return raw;
  }
  keyInput.addEventListener("input", function () {
    var raw = cleanOnboardingKeyRaw(keyInput.value);
    keyInput.value = raw.replace(/(.{4})(?=.)/g, "$1-");
    paintKey();
    $("#activateBtn").disabled = raw.length !== 16 || activated;
  });
  keyInput.addEventListener("focus", function () { $("#segkey").classList.add("is-focus"); paintKey(); });
  keyInput.addEventListener("blur", function () { $("#segkey").classList.remove("is-focus"); paintKey(); });
  keyInput.addEventListener("keydown", function (e) { if (e.key === "Enter" && !$("#activateBtn").disabled) $("#activateBtn").click(); });

  function setVerifyResult(html) {
    var r = $("#verifyResult"); r.innerHTML = html;
    if (!REDUCED) { r.classList.remove("is-swap"); void r.offsetWidth; r.classList.add("is-swap"); }
  }

  function fmtPrecisionDuration(totalSeconds) {
    var s = Math.max(0, Math.floor(Number(totalSeconds || 0)));
    if (s >= 86400) {
      var d = Math.floor(s / 86400);
      var remH = Math.floor((s % 86400) / 3600);
      return remH > 0 && d < 7 ? (d + "d " + remH + "h") : (d + " day" + (d === 1 ? "" : "s"));
    }
    if (s >= 3600) {
      var h = Math.floor(s / 3600);
      var m = Math.floor((s % 3600) / 60);
      return h + "h" + (m > 0 ? (" " + m + "m") : "");
    }
    if (s >= 60) {
      var mins = Math.floor(s / 60);
      var secs = s % 60;
      return mins + "m" + (secs > 0 ? (" " + secs + "s") : "");
    }
    return s + "s";
  }

  function planDisplayName(tier) {
    if (tier === "trial") return "Evaluation Trial";
    if (tier === "monthly") return "Monthly";
    if (tier === "termly") return "Termly";
    if (tier === "custom") return "Custom";
    if (tier === "lifetime") return "Lifetime";
    return "Annual";
  }

  function planActivatedLine(tier, licObj) {
    var remSec = licObj && licObj.remaining_seconds != null ? Number(licObj.remaining_seconds) : null;
    if (tier === "trial") {
      return (remSec ? fmtPrecisionDuration(remSec) : "Evaluation") + " single-use trial bound to this PC. Protected by the 5-layer vault.";
    }
    if (tier === "custom" && remSec != null) {
      return "Valid for " + fmtPrecisionDuration(remSec) + ". Bound to this PC and protected by the 5-layer vault.";
    }
    if (tier === "monthly") return "Renews monthly. Works offline for up to 7 days at a time.";
    if (tier === "termly") return "Valid for one school term. Works offline for up to 14 days at a time.";
    if (tier === "lifetime") return "Never expires. Checks in with cognitara.net every 90 days.";
    return "Valid for 12 months. Works offline for up to 30 days at a time.";
  }

  function paintActivatedVerify() {
    var v = $("#verify"), arc = $("#verifyArc"), items = $$(".verify__list li", v);
    v.dataset.state = "done";
    arc.style.strokeDashoffset = "0";
    items.forEach(function (li) { li.className = "is-ok"; });
    $("#segkey").classList.add("is-done");
    var tier = (state.license && state.license.plan_tier) || "annual";
    setVerifyResult("<strong>" + esc(planDisplayName(tier)) + " active</strong><span>" + esc(planActivatedLine(tier, state.license)) + "</span>");
  }

  async function runRealActivation(mode) {
    var v = $("#verify"), arc = $("#verifyArc"), items = $$(".verify__list li", v);
    if ($("#activateBtn")) $("#activateBtn").disabled = true;
    if ($("#onbRedeemBtn")) $("#onbRedeemBtn").disabled = true;
    if ($("#licTrialBtn")) $("#licTrialBtn").disabled = true;
    if ($("#licCloudBtn")) $("#licCloudBtn").disabled = true;
    v.dataset.state = "run";
    items.forEach(function (li) { li.className = ""; });
    items[0].className = "is-run";
    arc.style.strokeDashoffset = "66";
    setVerifyResult(
      mode === "file"
        ? "<span>Verifying signed licence file...</span>"
        : mode === "redeem"
        ? "<span>Redeeming code &amp; sealing Ed25519 licence vault...</span>"
        : mode === "trial"
        ? "<span>Checking single-use eligibility &amp; sealing trial vault...</span>"
        : mode === "cloud"
        ? "<span>Activating licence from your verified Cloud account...</span>"
        : "<span>Contacting cognitara.net...</span>"
    );

    var result;
    if (bridge) {
      try {
        if (mode === "file") {
          result = await bridge.importLicenseFile();
        } else if (mode === "redeem") {
          var codeVal = ($("#onbRedeemInput") ? $("#onbRedeemInput").value : "").trim().toUpperCase();
          if (!codeVal) {
            result = { ok: false, message: "Enter a redeem code first." };
          } else {
            result = await bridge.redeemLicenseCode({
              code: codeVal,
              school_name: $("#fSchool").value.trim(),
              email: (state.cloudAccount && state.cloudAccount.user && state.cloudAccount.user.email) || undefined
            });
          }
        } else if (mode === "trial") {
          result = await bridge.claimHqTrial($("#fSchool").value.trim());
        } else if (mode === "cloud") {
          result = await bridge.activateCloudLicense();
        } else {
          var raw16 = cleanOnboardingKeyRaw(keyInput.value);
          var fullKey = "CGNT-" + raw16.replace(/(.{4})(?=.)/g, "$1-");
          result = await bridge.activateLicenseKey(fullKey);
        }
      } catch (err) {
        result = { ok: false, message: (err && err.message) || "Licence verification failed unexpectedly. Please retry." };
      }
    } else {
      // Interactive browser preview fallback (Playwright walkthrough)
      var nowSec = Math.floor(Date.now() / 1000);
      if (mode === "redeem") {
        var previewCode = ($("#onbRedeemInput") ? $("#onbRedeemInput").value : "").trim().toUpperCase();
        if (!previewCode) {
          result = { ok: false, message: "Enter a redeem code first." };
        } else {
          result = {
            ok: true,
            status: {
              lock_state: "ACTIVE",
              is_licensed: true,
              display_hwid: "CT-HWID-8F4B-7E2C-91A0",
              plan_tier: "custom",
              school_name: $("#fSchool").value.trim() || "Cedar Hills Academy",
              expires_at: new Date((nowSec + 90 * 86400) * 1000).toISOString(),
              days_remaining: 90,
              total_days: 90,
              remaining_seconds: 90 * 86400,
              total_seconds: 90 * 86400,
              now_utc: nowSec,
              lease_remaining_seconds: 30 * 86400
            }
          };
        }
      } else if (mode === "trial") {
        var tDays = Number((state.trialPolicy && state.trialPolicy.free_trial_days) || 7);
        result = {
          ok: true,
          status: {
            lock_state: "ACTIVE",
            is_licensed: true,
            display_hwid: "CT-HWID-8F4B-7E2C-91A0",
            plan_tier: "trial",
            school_name: $("#fSchool").value.trim() || "Cedar Hills Academy",
            expires_at: new Date((nowSec + tDays * 86400) * 1000).toISOString(),
            days_remaining: tDays,
            total_days: tDays,
            remaining_seconds: tDays * 86400,
            total_seconds: tDays * 86400,
            now_utc: nowSec,
            lease_remaining_seconds: tDays * 86400
          }
        };
      } else {
        result = {
          ok: true,
          status: {
            lock_state: "ACTIVE",
            is_licensed: true,
            display_hwid: "CT-HWID-8F4B-7E2C-91A0",
            plan_tier: "annual",
            school_name: $("#fSchool").value.trim() || "Cedar Hills Academy",
            expires_at: new Date((nowSec + 365 * 86400) * 1000).toISOString(),
            days_remaining: 365,
            total_days: 365,
            remaining_seconds: 365 * 86400,
            total_seconds: 365 * 86400,
            now_utc: nowSec,
            lease_remaining_seconds: 30 * 86400
          }
        };
      }
    }

    if (result && result.canceled) {
      v.dataset.state = "idle";
      items.forEach(function (li) { li.className = ""; });
      arc.style.strokeDashoffset = "100";
      setVerifyResult("<span>Waiting for your key or redeem code</span>");
      $("#activateBtn").disabled = paintKey().length !== 16;
      if ($("#onbRedeemBtn")) $("#onbRedeemBtn").disabled = false;
      if ($("#licTrialBtn")) $("#licTrialBtn").disabled = !(state.trialPolicy && state.trialPolicy.eligible);
      if ($("#licCloudBtn")) $("#licCloudBtn").disabled = false;
      return;
    }

    if (result && result.ok && result.status) {
      state.license = result.status;
      activated = true;
      paintActivatedVerify();
      paintLicence();
      syncOnboardingCloudUi();
      updateNext();
      logEvent("licence", "ok", "i-shield", "<b>Licence activated</b> (" + esc(planDisplayName(state.license.plan_tier)) + ")");
      return;
    }

    v.dataset.state = "idle";
    items.forEach(function (li) { li.className = ""; });
    arc.style.strokeDashoffset = "100";
    var errMsg = (result && (result.message || result.error)) || "Activation failed. Check your key, redeem code, or licence file.";
    setVerifyResult("<strong style='color:var(--bad)'>Activation failed</strong><span>" + esc(errMsg) + "</span>");
    $("#activateBtn").disabled = paintKey().length !== 16;
    if ($("#onbRedeemBtn")) $("#onbRedeemBtn").disabled = false;
    if ($("#licTrialBtn")) {
      if (result && result.error === "trial_already_used") {
        renderTrialPolicyUi({ eligible: false, already_used: true, message: errMsg });
      } else {
        $("#licTrialBtn").disabled = !(state.trialPolicy && state.trialPolicy.eligible);
      }
    }
    if ($("#licCloudBtn")) $("#licCloudBtn").disabled = false;
    toast(errMsg);
  }

  $("#activateBtn").addEventListener("click", function () { runRealActivation("key"); });
  if ($("#onbRedeemBtn")) {
    $("#onbRedeemBtn").addEventListener("click", function () {
      if (!activated) runRealActivation("redeem");
    });
  }
  if ($("#onbRedeemInput")) {
    $("#onbRedeemInput").addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        if (!activated) runRealActivation("redeem");
      }
    });
  }
  if ($("#licCloudBtn")) {
    $("#licCloudBtn").addEventListener("click", function () {
      if (!activated) runRealActivation("cloud");
    });
  }
  $("#licFileBtn").addEventListener("click", function () {
    if (!activated) runRealActivation("file");
  });
  if ($("#licTrialBtn")) {
    $("#licTrialBtn").addEventListener("click", function () {
      if (!activated) runRealActivation("trial");
    });
  }

  $$("[data-copy]").forEach(function (b) {
    b.addEventListener("click", function () {
      var el = $(b.dataset.copy); if (!el) return;
      var text = el.tagName === "OL"
        ? $$("li", el).map(function (li) { return li.textContent; }).join("\n")
        : el.textContent.trim();
      if (navigator.clipboard) navigator.clipboard.writeText(text).catch(function () {});
      toast("Copied to clipboard");
    });
  });

  // Step 5: real LAN adapters + QR
  var scanned = false;
  function buildQr(host, text) {
    if (!host || !window.CogniQR) return;
    var m;
    try { m = window.CogniQR.encode(text); } catch (e) { host.textContent = ""; return; }
    var q = 2, size = m.length + q * 2, rects = [];
    var cx = m.length / 2;
    for (var r = 0; r < m.length; r++) for (var c = 0; c < m.length; c++) {
      if (!m[r][c]) continue;
      var d = REDUCED ? 0 : Math.round(Math.hypot(r - cx, c - cx));
      rects.push("<rect class='m' x='" + (c + q) + "' y='" + (r + q) + "' width='1.02' height='1.02' style='--d:" + d + "'/>");
    }
    host.innerHTML = "<svg viewBox='0 0 " + size + " " + size + "' shape-rendering='crispEdges' role='img' aria-label='QR code for " + esc(text) + "'><g fill='currentColor'>" + rects.join("") + "</g></svg>";
  }
  function scanNetwork() {
    var list = $("#netList"), frame = $("#qrFrame");
    if (scanned) return;
    scanned = true;
    frame.dataset.state = "scan";
    list.innerHTML = '<div class="net__scan" id="netScan"><i></i><span>Looking for networks on this computer…</span></div>';
    $("#onbQr").innerHTML = "";
    var adapters = state.adapters.length ? state.adapters : [
      { name: "School network (Wi-Fi / Ethernet)", ip: state.ip, recommended: true, muted: false, note: "Recommended" }
    ];
    adapters.forEach(function (a, i) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "adapter"; b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", a.ip === state.ip ? "true" : "false");
      b.innerHTML = "<i></i><span><strong>" + esc(a.name) + "</strong><code>" + esc(a.ip) + "</code></span><em class='" + (a.muted ? "is-muted" : "") + "'>" + esc(a.note) + "</em>";
      b.addEventListener("click", function () {
        $$(".adapter", list).forEach(function (x) { x.setAttribute("aria-checked", "false"); });
        b.setAttribute("aria-checked", "true");
        state.ip = a.ip;
        syncAddr(true);
        if (bridge) bridge.updateSettings({ selectedLanIp: a.ip }).catch(function () {});
      });
      list.appendChild(b);
      setTimeout(function () { b.classList.add("is-in"); }, REDUCED ? 0 : 600 + i * 180);
    });
    setTimeout(function () {
      var s = $("#netScan");
      if (s) {
        s.classList.add("is-done");
        s.querySelector("span").textContent = adapters.length + (adapters.length === 1 ? " network found" : " networks found");
      }
      frame.dataset.state = "done";
      buildQr($("#onbQr"), addr());
    }, REDUCED ? 0 : 800 + adapters.length * 180);
  }
  function renderHomeNetwork() {
    var netRow = $("#homeNetRow");
    var sel = $("#homeAdapterSelect");
    var warn = $("#homeNetWarn");
    var warnTxt = $("#homeNetWarnText");
    var adapters = Array.isArray(state.adapters) ? state.adapters : [];
    var realAdapters = adapters.filter(function (a) { return !a.muted; });
    var currentAdapter = adapters.find(function (a) { return a.ip === state.ip; }) || null;

    if (sel && netRow) {
      if (adapters.length > 0) {
        var sig = adapters.map(function (a) { return a.ip + "|" + a.name + "|" + (a.muted ? "1" : "0"); }).join(";");
        if (sel.dataset.sig !== sig) {
          sel.dataset.sig = sig;
          sel.innerHTML = adapters.map(function (a) {
            var label = a.name + " (" + a.ip + ")" + (a.muted ? " [Virtual]" : a.recommended ? " [Recommended]" : "");
            return "<option value='" + esc(a.ip) + "'>" + esc(label) + "</option>";
          }).join("");
        }
        sel.value = state.ip;
        netRow.hidden = adapters.length <= 1 && realAdapters.length === 1;
      } else {
        netRow.hidden = true;
      }
    }

    if (warn && warnTxt) {
      if (realAdapters.length === 0) {
        warn.hidden = false;
        warnTxt.textContent = "No Wi-Fi or Hotspot network found (" + state.ip + " only works on this PC). Connect to Wi-Fi or a mobile hotspot, then click Refresh.";
      } else if (currentAdapter && currentAdapter.muted) {
        warn.hidden = false;
        warnTxt.textContent = currentAdapter.ip + " is a virtual adapter that phones/laptops cannot reach. Switch to " + realAdapters[0].name + " (" + realAdapters[0].ip + ") above.";
      } else {
        warn.hidden = true;
      }
    }
  }

  function renderFirewallStatus(fw) {
    var row = $("#homeFwRow");
    var txt = $("#homeFwText");
    var btn = $("#homeAllowFwBtn");
    if (!row || !txt || !btn) return;
    if (!fw || !fw.supported) {
      row.hidden = true;
      return;
    }
    row.hidden = false;
    row.classList.toggle("is-blocked", !fw.allowed);
    txt.textContent = fw.message || (fw.allowed ? "Windows Firewall open for Wi-Fi & Hotspot" : "Windows Firewall may block other devices");
    btn.hidden = Boolean(fw.allowed);
  }

  function syncAddr(draw) {
    $("#onbAddr").textContent = addr();
    $("#homeAddr").textContent = addr();
    $("#homeAltAddr").textContent = "http://" + state.hostname + ":" + state.port;
    if (state.server === "running") {
      setHeaderStatus("running", "Server running", state.ip + ":" + state.port);
    }
    if (draw) { buildQr($("#onbQr"), addr()); flash($("#onbAddr")); }
    renderQr($("#homeQr"), addr(), false);
    renderHomeNetwork();
    renderFirewallStatus(state.firewall);
  }

  var homeAdapterSelectEl = $("#homeAdapterSelect");
  if (homeAdapterSelectEl) {
    homeAdapterSelectEl.addEventListener("change", async function () {
      var nextIp = this.value;
      if (!nextIp) return;
      state.ip = nextIp;
      syncAddr(false);
      flash($("#homeAddr"));
      if (bridge && bridge.selectLanIp) {
        await bridge.selectLanIp(nextIp).catch(function () {});
      } else if (bridge) {
        await bridge.updateSettings({ selectedLanIp: nextIp }).catch(function () {});
      }
      toast("Student address updated to " + addr());
    });
  }

  var homeNetRefreshBtn = $("#homeNetRefreshBtn");
  if (homeNetRefreshBtn) {
    homeNetRefreshBtn.addEventListener("click", async function () {
      if (!bridge || !bridge.refreshNetwork) return;
      homeNetRefreshBtn.disabled = true;
      try {
        var res = await bridge.refreshNetwork();
        if (res && res.ok) {
          if (Array.isArray(res.adapters) && res.adapters.length) state.adapters = res.adapters;
          if (res.selectedLanIp) state.ip = res.selectedLanIp;
          if (res.firewall) state.firewall = res.firewall;
          syncAddr(false);
          flash($("#homeAddr"));
          toast(res.hasRealNetwork ? ("Connected network: " + addr()) : "No Wi-Fi or Hotspot found yet");
        }
      } catch (e) {
        toast("Could not refresh network adapters");
      } finally {
        homeNetRefreshBtn.disabled = false;
      }
    });
  }

  var homeAllowFwBtn = $("#homeAllowFwBtn");
  if (homeAllowFwBtn) {
    homeAllowFwBtn.addEventListener("click", async function () {
      if (!bridge || !bridge.allowWindowsFirewall) return;
      homeAllowFwBtn.disabled = true;
      var oldLabel = homeAllowFwBtn.textContent;
      homeAllowFwBtn.textContent = "Opening...";
      try {
        var res = await bridge.allowWindowsFirewall();
        if (res && res.status) {
          state.firewall = res.status;
          renderFirewallStatus(res.status);
        }
        toast((res && res.message) || (res && res.ok ? "Windows Firewall opened for student devices" : "Could not update Windows Firewall"));
      } catch (e) {
        toast("Could not update Windows Firewall");
      } finally {
        homeAllowFwBtn.disabled = false;
        homeAllowFwBtn.textContent = oldLabel;
      }
    });
  }

  // Step 6: super admin & recovery codes
  function scorePass(p) {
    var s = 0;
    if (p.length >= 10) s++;
    if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s++;
    if (/\d/.test(p)) s++;
    if (/[^A-Za-z0-9]/.test(p) || p.length >= 16) s++;
    if (p.length < 6) return Math.min(s, 1);
    if (p.length < 10) return Math.min(s, 2);
    return s;
  }
  $("#fPass").addEventListener("input", function () {
    var s = scorePass(this.value);
    $("#meter").dataset.score = String(this.value ? Math.max(1, s) : 0);
    $("#meterText").textContent = !this.value
      ? "Enter a password"
      : this.value.length < 10
      ? "Use at least 10 characters"
      : ["Too weak", "Too weak", "Could be stronger", "Strong", "Very strong"][s];
    updateNext();
  });
  $("#fUser").addEventListener("input", updateNext);
  $("#recSaved").addEventListener("change", updateNext);

  var ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", recCodes = [];
  (function makeCodes() {
    var buf = new Uint32Array(64); crypto.getRandomValues(buf);
    for (var c = 0; c < 8; c++) {
      var s = "";
      for (var k = 0; k < 8; k++) { s += ALPHA[buf[c * 8 + k] % ALPHA.length]; if (k === 3) s += "-"; }
      recCodes.push(s);
    }
    $("#recCodes").innerHTML = recCodes.map(function (s) { return "<li>" + s + "</li>"; }).join("");
  })();
  var scrambled = false;
  function scrambleCodes() {
    if (scrambled || REDUCED) return;
    scrambled = true;
    var lis = $$("#recCodes li");
    lis.forEach(function (li, idx) {
      var target = recCodes[idx], frame = 0, settleAt = 14 + idx * 4;
      li.classList.add("is-scramble");
      setTimeout(function () {
        var t = setInterval(function () {
          frame++;
          var out = "";
          for (var k = 0; k < target.length; k++) {
            if (target[k] === "-") { out += "-"; continue; }
            out += frame > settleAt - (target.length - k) ? target[k] : ALPHA[Math.floor(Math.random() * ALPHA.length)];
          }
          li.textContent = out;
          if (frame >= settleAt) { clearInterval(t); li.textContent = target; li.classList.remove("is-scramble"); }
        }, 40);
      }, 450);
    });
  }
  $("#recDownload").addEventListener("click", function () {
    var text = "CogniTara super admin recovery codes\n" + $("#fSchool").value + "\n\n" +
      recCodes.map(function (c, i) { return (i + 1) + ". " + c; }).join("\n");
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    a.download = "cognitara-recovery-codes.txt"; a.click();
    toast("Recovery codes saved");
  });

  function runFinish() {
    var tier = (state.license && state.license.plan_tier) || "annual";
    var cloudEmail = (state.cloudAccount && state.cloudAccount.user && state.cloudAccount.user.email) || "Verified";
    var rows = [
      ["i-home", "School", $("#fSchool").value.trim()],
      ["i-check", "Cloud email", cloudEmail],
      ["i-key", "Licence active", planDisplayName(tier) + " plan"],
      ["i-wifi", "Students connect at", addr()],
      ["i-shield", "Admin login", $("#fUser").value.trim() || "superadmin"]
    ];
    var list = $("#finishList");
    list.innerHTML = rows.map(function (r) {
      return "<li><svg><use href='#" + r[0] + "'/></svg><span><strong>" + esc(r[1]) + "</strong><em>" + esc(r[2]) + "</em></span></li>";
    }).join("");
    $$("li", list).forEach(function (li, i) {
      setTimeout(function () { li.classList.add("is-in"); }, REDUCED ? 0 : 120 + i * 65);
    });
  }
  $("#finishBtn").addEventListener("click", async function () {
    if (bridge) {
      var finRes = await bridge.completeOnboarding({ selectedLanIp: state.ip }).catch(function () { return { ok: false, message: "Could not finish setup." }; });
      if (finRes && finRes.ok === false) {
        toast(finRes.message || "Please verify your CogniTara Cloud account before finishing setup.");
        if (finRes.error === "cloud_account_required") goStep(1);
        return;
      }
    }
    state.onboardingComplete = true;
    win.classList.add("is-handoff");
    setTimeout(function () {
      enterApp();
      playHeaderIn();
      toast("Setup complete. Start the server when you're ready.");
      logEvent("server", "accent", "i-check", "<b>Setup complete</b> for " + esc(state.school.school_name));
    }, REDUCED ? 0 : 600);
  });

  /* ------------------------------------------------------------------ app */
  function enterApp() {
    setMode("app");
    if (state.server === "locked") state.server = "stopped";
    setServer(state.server);
    showView("home");
    startTelemetryPolling();
    checkBackupReminder();
    refreshCloudBackups();
    loadFeedbackState().then(function () { syncHasRatedFromCloud(); });
  }
  var returnFlow = null;
  function clearSubflow() {
    returnFlow = null;
    win.classList.remove("is-subflow");
    if ($("#cloudReturnBtn")) $("#cloudReturnBtn").hidden = true;
  }
  function exitSubflow(fallbackView) {
    var rf = returnFlow;
    clearSubflow();
    if (rf) {
      if (rf.mode === "onboarding") {
        startOnboarding(typeof rf.step === "number" ? rf.step : 3);
        return;
      }
      if (rf.mode === "lock") {
        if (state.license && state.license.is_licensed) {
          if (state.onboardingComplete) enterApp();
          else startOnboarding(state.cloudAccount && state.cloudAccount.signedIn ? 2 : 1);
        } else {
          showLock(rf.lockKind || "expired", state.license);
        }
        return;
      }
    }
    showView(fallbackView || "licence");
  }
  function openFullScreenFlow(viewName) {
    if (state.mode !== "app") {
      if (!returnFlow) {
        returnFlow = {
          mode: state.mode,
          step: step,
          lockKind: ($("#lock") && $("#lock").dataset.kind) || "expired"
        };
      }
      win.classList.add("is-subflow");
      var backLabel = returnFlow.mode === "onboarding" ? "Back to setup" : "Back";
      if ($("#cloudReturnBtn")) {
        $("#cloudReturnBtn").hidden = false;
        if ($("#cloudReturnLabel")) $("#cloudReturnLabel").textContent = backLabel;
      }
      setMode("app");
    } else {
      clearSubflow();
    }
    showView(viewName);
  }
  if ($("#cloudReturnBtn")) $("#cloudReturnBtn").addEventListener("click", function () { exitSubflow("home"); });

  const settingsSections = $$(".settings > section");
  const settingsNav = document.createElement("nav");
  settingsNav.className = "settings-choices";
  settingsNav.setAttribute("aria-label","Settings");
  $(".settings").before(settingsNav);
  function settingsPage(page) {
    settingsSections.forEach((el) => el.classList.toggle("is-away", el.dataset.page !== page));
    Array.from(settingsNav.children).forEach(btn => btn.setAttribute("aria-pressed", String(btn.textContent === page)));
    if (state.activeView === "settings" && state.updateState) renderAutoUpdateBanner(state.updateState);
  }
  const groups = ["School","Preferences","Preferences","Network","Data import","School","Updates","Support"];
  settingsSections.forEach((el,i) => {
    el.dataset.page = groups[i] || "Preferences";
    el.addEventListener("invalid", () => settingsPage(el.dataset.page), true);
  });
  Array.from(new Set(groups)).forEach(page => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = page;
    btn.addEventListener("click", () => settingsPage(page));
    settingsNav.appendChild(btn);
  });
  settingsPage("School");
  function showView(name) {
    state.activeView = name;
    if (name === "settings" && state.updateState && ["downloading", "downloaded"].includes(state.updateState.status)) {
      settingsPage("Updates");
    }
    $$(".view").forEach(function (v) { v.classList.toggle("is-active", v.dataset.view === name); });
    $$("#railNav button").forEach(function (b) { b.classList.toggle("is-active", b.dataset.view === name); b.setAttribute("aria-current",b.dataset.view === name ? "page" : "false"); });
    moveIndicator();
    if (name === "home") { measurePulseCanvas(); drawPulse(true); }
    if (name === "licence") paintLicence();
    if (name === "backups") refreshBackups();
    if (name === "cloud") {
      renderCloudAccount(state.cloudAccount);
      refreshOnlinePortalStatus();
      refreshCloudBackups();
    }
    if (typeof renderAutoUpdateBanner === "function" && state.updateState) {
      renderAutoUpdateBanner(state.updateState);
    }
  }
  function moveIndicator() {
    var act = $("#railNav button.is-active"), ind = $("#railInd");
    if (!act || !ind) return;
    const rail = act.closest(".rail");
    if (!act.offsetWidth) return;
    const box = act.getBoundingClientRect(), base = rail.getBoundingClientRect();
    ind.style.width = box.width + "px";
    ind.style.height = box.height + "px";
    ind.style.transform = "translate(" + (box.x-base.x+rail.scrollLeft) + "px," + (box.y-base.y+rail.scrollTop) + "px)";
    if (box.left < base.left || box.right > base.right) act.scrollIntoView({block:"nearest",inline:"center",behavior:REDUCED?"instant":"smooth"});
  }
  window.addEventListener("resize", moveIndicator);
  if (window.ResizeObserver) new ResizeObserver(moveIndicator).observe($("#railNav"));
  $$("[data-view]").forEach(function (b) {
    if (b.tagName === "BUTTON") b.addEventListener("click", function () { clearSubflow(); showView(b.dataset.view); });
  });

  /* ---- command palette ---- */
  var COMMANDS = [
    { label: "Start or stop the server", icon: "i-power", hint: "Server", run: function () { enterAppIfNeeded(); toggleServer(); } },
    { label: "Go to Server", icon: "i-home", hint: "Page", run: function () { enterAppIfNeeded(); showView("home"); } },
    { label: "Go to Live exams", icon: "i-live", hint: "Page", run: function () { enterAppIfNeeded(); showView("live"); } },
    { label: "Go to Licence (enter or renew licence key)", icon: "i-key", hint: "Page", run: function () { enterAppIfNeeded(); showView("licence"); } },
    { label: "Back up locally now", icon: "i-backup", hint: "Backups", run: function () { if (state.mode !== "app") return; showView("backups"); setTimeout(function () { $("#backupBtn").click(); }, 250); } },
    { label: "Send exam database backup to Cloud", icon: "i-upload", hint: "Backups", run: function () { if (state.mode !== "app") return; showView("backups"); setTimeout(function () { if ($("#cloudBackupBtn")) $("#cloudBackupBtn").click(); }, 250); } },
    { label: "Go to Cloud (online exams & import from Cloud)", icon: "i-cloud", hint: "Cloud", run: function () { openCloudModal(); } },
    { label: "Import cloud changes into this PC", icon: "i-download", hint: "Cloud", run: function () { if (state.mode !== "app") return; showView("cloud"); setTimeout(function () { if ($("#opPullBtn") && !$("#opPullBtn").disabled) $("#opPullBtn").click(); }, 350); } },
    { label: "Go to Activity", icon: "i-activity", hint: "Page", run: function () { enterAppIfNeeded(); showView("activity"); } },
    { label: "Go to Settings", icon: "i-settings", hint: "Page", run: function () { enterAppIfNeeded(); showView("settings"); } },
    { label: "Import former school database (exam.db)", icon: "i-backup", hint: "Migration", run: function () { enterAppIfNeeded(); showView("settings"); settingsPage("Data import"); var s = $("#legacyMigrationSection"); if (s) s.scrollIntoView({ behavior: "smooth", block: "center" }); } },
    { label: "Check for CogniTara Studio updates", icon: "i-restore", hint: "Update", run: function () { enterAppIfNeeded(); showView("settings"); settingsPage("Updates"); $("#setCheckUpdateBtn").click(); } },
    { label: "Copy student address", icon: "i-copy", hint: "Network", run: function () { if (navigator.clipboard) navigator.clipboard.writeText(addr()).catch(function () {}); toast("Copied " + addr()); } },
    { label: "Open admin portal in browser", icon: "i-external", hint: "Portal", run: function () { openPortal("/login"); } },
    { label: "Switch light or dark theme", icon: "i-sun", hint: "Appearance", run: function () { applyTheme(state.theme === "dark" ? "light" : "dark", true, true); } },
    { label: "Check licence with cognitara.net", icon: "i-shield", hint: "Licence", run: function () { enterAppIfNeeded(); showView("licence"); $("#checkInBtn").click(); } },
    { label: "Get a school licence key on cognitara.net", icon: "i-external", hint: "Website", run: function () { openWebLicenseStore(); } }
  ];
  function enterAppIfNeeded() {
    if (state.mode === "onboarding" || state.mode === "lock" || state.mode === "boot") return;
    clearSubflow();
    if (state.mode !== "app") enterApp();
  }
  var palSel = 0, palItems = [];
  function openPalette() {
    if (state.mode !== "app") return;
    $("#palette").hidden = false; $("#palInput").value = ""; filterPalette(); $("#palInput").focus();
  }
  function closePalette() {
    $("#palette").hidden = true;
  }
  function filterPalette() {
    var q = $("#palInput").value.trim().toLowerCase();
    palItems = COMMANDS.filter(function (c) { return !q || c.label.toLowerCase().indexOf(q) > -1 || c.hint.toLowerCase().indexOf(q) > -1; });
    palSel = 0; paintPalette();
  }
  function paintPalette() {
    $("#palList").innerHTML = palItems.length ? palItems.map(function (c, i) {
      return "<li role='option' data-i='" + i + "' class='" + (i === palSel ? "is-sel" : "") + "'><svg><use href='#" + c.icon + "'/></svg>" + esc(c.label) + "<em>" + esc(c.hint) + "</em></li>";
    }).join("") : "<li>No matching commands</li>";
  }
  function runPal(i) { var c = palItems[i]; closePalette(); if (c) c.run(); }
  $("#searchBtn").addEventListener("click", openPalette);
  $("#palInput").addEventListener("input", filterPalette);
  $("#palInput").addEventListener("keydown", function (e) {
    if (e.key === "ArrowDown") { palSel = Math.min(palItems.length - 1, palSel + 1); paintPalette(); e.preventDefault(); }
    if (e.key === "ArrowUp") { palSel = Math.max(0, palSel - 1); paintPalette(); e.preventDefault(); }
    if (e.key === "Enter") runPal(palSel);
  });
  $("#palList").addEventListener("click", function (e) { var li = e.target.closest("[data-i]"); if (li) runPal(+li.dataset.i); });
  $("#palette").addEventListener("mousedown", function (e) { if (e.target.id === "palette") closePalette(); });
  document.addEventListener("keydown", function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); if ($("#palette").hidden) openPalette(); else closePalette(); }
    if (e.key === "Escape" && !$("#palette").hidden) closePalette();
  });

  (function greet() {
    var h = new Date().getHours();
    $("#greetHello").textContent = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  })();

  function openWebLicenseStore() {
    var base = (state.cloudAccount && state.cloudAccount.cloudUrl) || "https://cognitara.net";
    openExternalUrl(base.replace(/\/+$/, "") + "/license");
  }

  /* ---- portal links ---- */
  function openPortal(path) {
    if (state.server !== "running") {
      toast("Start the server first to open the portal");
      return;
    }
    openExternalUrl(localPortalUrl(path));
  }
  $("#portalAdmin").addEventListener("click", function (e) { e.preventDefault(); openPortal("/login"); });
  $("#portalStudent").addEventListener("click", function (e) { e.preventDefault(); openPortal("/login"); });
  $("#portalCe").addEventListener("click", function (e) { e.preventDefault(); openPortal("/ce_login"); });
  $("#supportLink").addEventListener("click", function (e) { e.preventDefault(); openExternalUrl("mailto:support@cognitara.net"); });
  if ($("#buyLicLink")) $("#buyLicLink").addEventListener("click", function (e) { e.preventDefault(); openWebLicenseStore(); });
  if ($("#getKeyWebBtn")) $("#getKeyWebBtn").addEventListener("click", function (e) { e.preventDefault(); openWebLicenseStore(); });
  if ($("#onbCloudLink")) $("#onbCloudLink").addEventListener("click", function (e) { e.preventDefault(); openCloudModal("signup"); });

  /* ---- server lifecycle (real IPC) ---- */
  var core = $("#core");
  function setServer(s) {
    state.server = s;
    syncNetworkLock();
    if (s !== "running") {state.activity = null; state.devices = 0; state.samples.fill(0);}
    core.dataset.state = s;
    var labels = { stopped: "Server stopped", starting: "Starting…", running: "Server running", stopping: "Stopping…", locked: "Locked" };
    var subs = { stopped: "Ready when you are", starting: "Checking licence", running: state.ip + ":" + state.port, stopping: "Saving answers", locked: "See details" };
    if (state.mode === "app" || state.mode === "boot") setHeaderStatus(s, labels[s], subs[s]);
    $("#connect").dataset.state = s === "running" ? "on" : "off";
    var btn = $("#startBtn");
    btn.querySelector("span").textContent = s === "running" ? "Stop server" : s === "starting" ? "Starting…" : s === "stopping" ? "Stopping…" : "Start server";
    btn.disabled = s === "starting" || s === "stopping";
    $("#dial").setAttribute("aria-label", s === "running" ? "Stop server" : "Start server");
    var title = $("#coreTitle"), sub = $("#coreSub");
    if (s === "stopped") { title.textContent = "Server is off"; sub.textContent = "Students can't connect yet. Start the server when you're ready for exams."; $("#coreArc").style.strokeDashoffset = "100"; }
    if (s === "starting") { title.textContent = "Starting the server"; sub.textContent = "Verifying licence and opening exam database…"; }
    if (s === "running") { title.textContent = "Server is running"; sub.textContent = "Students on the school network can sign in now."; $("#coreArc").style.strokeDashoffset = "0"; }
    if (s === "stopping") { title.textContent = "Stopping the server"; sub.textContent = "Saving every open answer first."; }
    paintStats();
    renderLive();
  }

  var serverAnimToken = 0;

  async function startServer() {
    if (state.server !== "stopped") return;
    setServer("starting");
    var token = ++serverAnimToken;
    var arc = $("#coreArc"), stepEl = $("#coreStep");
    var steps = [
      "Checking licence vault…",
      "Opening exam database…",
      "Listening on " + state.ip + ":" + state.port,
      "Ready"
    ];
    var dur = REDUCED ? 120 : 1850;
    var stepTimers = steps.map(function (label, i) {
      return setTimeout(function () {
        if (token === serverAnimToken && state.server === "starting") stepEl.textContent = label;
      }, REDUCED ? 0 : Math.round((dur / steps.length) * i));
    });
    function clearStepTimers() { stepTimers.forEach(clearTimeout); }

    arc.style.strokeDashoffset = "100";
    var sweepDone = new Promise(function (resolve) {
      animate(dur, function (p) {
        if (token !== serverAnimToken) return;
        arc.style.strokeDashoffset = String(Math.max(0, 100 - p * 100));
        setProgress(p);
      }, resolve);
    });

    if (!bridge) {
      await sweepDone;
      clearStepTimers();
      if (token !== serverAnimToken) return;
      setProgress(null);
      state.startedAt = Date.now();
      setServer("running");
      stepEl.textContent = "";
      arc.style.strokeDashoffset = "0";
      logEvent("server", "ok", "i-power", "<b>Server started</b> at " + esc(addr()));
      return;
    }

    var ipcPromise = bridge.startServer().catch(function (err) { return { ok: false, error: String(err) }; });
    var res = await ipcPromise;

    if (res && res.ok) {
      await sweepDone;
      clearStepTimers();
      if (token !== serverAnimToken) return;
      setProgress(null);
      stepEl.textContent = "";
      state.startedAt = Date.now();
      if (res.license) state.license = res.license;
      setServer("running");
      arc.style.strokeDashoffset = "0";
      logEvent("server", "ok", "i-power", "<b>Server started</b> at " + esc(addr()));
      pollTelemetryNow();
      return;
    }

    // Start failed or licence blocked; cancel forward sweep cleanly
    serverAnimToken++;
    clearStepTimers();
    setProgress(null);
    stepEl.textContent = "";
    arc.style.strokeDashoffset = "100";

    if (res && res.license) {
      state.license = res.license;
      var lockKind = mapLockKind(res.license);
      if (lockKind) {
        showLock(lockKind, res.license);
        return;
      }
    }
    setServer("stopped");
    var startErrMsg = (res && (res.message || res.error)) || "unknown error";
    toast("Could not start server: " + startErrMsg);
    logEvent("server", "warn", "i-alert", "<b>Server start blocked</b> (" + esc(startErrMsg) + ")");
  }

  async function stopServer() {
    if (state.server !== "running") return;
    if (state.writing > 0 && !state.stopArmed) {
      state.stopArmed = true;
      $("#coreStep").textContent = state.writing + " students are writing. Click again to stop; their answers are saved and they can resume later.";
      setTimeout(function () { state.stopArmed = false; if (state.server === "running") $("#coreStep").textContent = ""; }, 4500);
      return;
    }
    state.stopArmed = false;
    setServer("stopping");
    var token = ++serverAnimToken;
    var arc = $("#coreArc"), stepEl = $("#coreStep");
    stepEl.textContent = "Saving open answers…";
    var dur = REDUCED ? 100 : 1200;
    var midTimer = setTimeout(function () {
      if (token === serverAnimToken && state.server === "stopping") stepEl.textContent = "Closing school LAN socket…";
    }, REDUCED ? 0 : Math.round(dur * 0.52));

    var unwindDone = new Promise(function (resolve) {
      animate(dur, function (p) {
        if (token !== serverAnimToken) return;
        arc.style.strokeDashoffset = String(Math.min(100, p * 100));
        setProgress(Math.max(0.02, 1 - p));
      }, resolve);
    });

    if (bridge) {
      await Promise.all([
        bridge.stopServer().catch(function () {}),
        unwindDone
      ]);
    } else {
      await unwindDone;
    }
    clearTimeout(midTimer);
    if (token !== serverAnimToken) return;
    setProgress(null);
    arc.style.strokeDashoffset = "100";
    setServer("stopped");
    stepEl.textContent = "";
    state.startedAt = 0;
    state.devices = 0;
    state.writing = 0;
    state.liveExams = [];
    renderLive();
    paintStats();
    logEvent("server", "", "i-power", "<b>Server stopped</b>. All answers were saved.");
    maybePromptPostStopFeedback();
  }

  function toggleServer() {
    if (state.server === "running") stopServer();
    else if (state.server === "stopped" || state.server === "locked") startServer();
  }
  $("#startBtn").addEventListener("click", toggleServer);
  $("#dial").addEventListener("click", toggleServer);

  /* ---- live telemetry polling & 1-second UI tick ---- */
  var pollTimer = null;
  var polling = false;
  $("#retryActivity").onclick = pollTelemetryNow;
  async function pollTelemetryNow() {
    if (!bridge || polling) return;
    polling = true;
    try { await updateTelemetry(); } finally { polling = false; }
  }
  async function updateTelemetry() {
    var res = await bridge.getTelemetry().catch(function () { return null; });
    $("#activityWarning").hidden = Boolean(res && res.ok);
    if (!res || !res.ok) {
      state.activity = null;
      state.samples.fill(0);
      paintStats();
      return;
    }
    $("#backupWarning").hidden = !res.backupWarning;
    state.activity = res.activity && res.activity.ok ? res.activity : null;
    state.devices = state.activity ? state.activity.clients : 0;
    state.samples = new Array(60).fill(0).concat(state.activity ? state.activity.samples : new Array(60).fill(0));
    if (res.serverState && res.serverState !== state.server && state.server !== "starting" && state.server !== "stopping") {
      setServer(res.serverState);
    }
    if (res.serverStartedAt) state.startedAt = res.serverStartedAt;
    if (res.telemetry) state.telemetry = res.telemetry;
    if (Array.isArray(res.adapters) && res.adapters.length) {
      var prevIp = state.ip;
      var prevSig = (state.adapters || []).map(function (a) { return a.ip + ":" + a.muted; }).join(",");
      var nextSig = res.adapters.map(function (a) { return a.ip + ":" + a.muted; }).join(",");
      state.adapters = res.adapters;
      var nextIp = (res.network && res.network.selectedLanIp) || state.ip;
      if (nextIp !== prevIp || nextSig !== prevSig) {
        state.ip = nextIp;
        syncAddr(false);
      }
    }
    if (res.live) {
      state.liveExams = res.live.active_exams || [];
      state.attention = res.live.attention || [];
      state.writing = res.live.total_writing || 0;

    }
    if (res.license) {
      state.license = res.license;
      var lk = mapLockKind(res.license);
      if (lk && state.mode === "app") {
        showLock(lk, res.license);
      }
      if (state.mode === "lock" && res.license.lock_state === "DRAINING") {
        drainLeft = Math.max(0, Number(res.license.drain_remaining_seconds || 0));
        $("#drainCount").textContent = String(res.license.active_exams_count || 0);
      }
    }
    renderLive();
    renderAttention();
    paintStats();
    paintLicence();
  }

  function startTelemetryPolling() {
    if (pollTimer) clearInterval(pollTimer);
    pollTelemetryNow();
    pollTimer = setInterval(pollTelemetryNow, 2500);
  }

  setInterval(function () {
    if (state.server === "running" && state.startedAt > 0) {
      var s = Math.max(0, Math.floor((Date.now() - state.startedAt) / 1000));
      $("#stUptime").textContent = pad(Math.floor(s / 3600)) + ":" + pad(Math.floor(s / 60) % 60) + ":" + pad(s % 60);
      $("#stUptimeSub").textContent = "Since " + new Date(state.startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    }
    if (!bridge) {
      state.samples.push(state.server === "running" ? state.writing * 0.8 : 0);
      state.samples.shift();
    }
    drawPulse();
    drawSpark();
    var perMin = Math.round(state.samples.slice(-60).reduce(function (a, b) { return a + b; }, 0));
    $("#pulseRate").textContent = bridge && !state.activity && state.server === "running" ? "Waiting for activity" : perMin.toLocaleString() + " requests/min";
    core.style.setProperty("--beat", Math.max(900, 2600 - state.writing * 22) + "ms");
    if (drainLeft > 0 && state.mode === "lock") tickDrain();
  }, 1000);

  function paintStats() {
    var waiting = bridge && !state.activity && state.server === "running";
    $("#stDevices").textContent = waiting ? "—" : String(state.devices);
    $("#stDevicesSub").textContent = state.server === "running" ? (waiting ? "Waiting for network data" : "Unique addresses · 60s") : "Server is off";
    var running = state.liveExams.length;
    $("#stExams").textContent = String(running);
    $("#stWriting").textContent = String(state.writing);
    var counts = (state.telemetry && state.telemetry.counts) || {};
    var pub = (counts.exams || 0) + (counts.ce_exams || 0);
    $("#stPublished").textContent = pub + " published";
    $("#stRegistered").textContent = (counts.approved_students || 0) + " registered";
    if (state.server !== "running") {
      $("#stUptime").textContent = "00:00:00";
      $("#stUptimeSub").textContent = "Not started";
    }
    var badge = $("#liveBadge");
    badge.hidden = running === 0;
    badge.textContent = String(running);
  }

  function renderLive() {
    var wrap = $("#liveTable").parentElement;
    var active = state.liveExams || [];
    wrap.classList.toggle("is-empty", active.length === 0);
    $("#liveSub").textContent = state.server !== "running"
      ? "Start the server to see exams in progress."
      : active.length
      ? active.length + " exam" + (active.length > 1 ? "s" : "") + " in progress, " + state.writing + " students writing."
      : "Waiting for students to start.";
    var tb = $("#liveTable tbody");
    var html = active.map(function (e, i) {
      var warnPill = e.warnings ? "<span class='pill pill--warn'>" + e.warnings + "</span>" : "<span class='pill'>0</span>";
      var leftPill = (e.left_seconds || 0) < 300 ? "pill pill--warn" : "pill";
      return "<tr><td><strong>" + esc(e.name) + "</strong><em>" + (e.exam_type === "common_entrance" ? "Common Entrance" : "School exam") + "</em></td>" +
        "<td>" + esc(e.class) + "</td><td class='mono'>" + e.writing + " / " + e.total + "</td>" +
        "<td><div class='prog'><i style='width:" + Number(e.progress || 0).toFixed(1) + "%'></i></div></td>" +
        "<td>" + warnPill + "</td><td><span class='" + leftPill + " mono'>" + fmtLeft(e.left_seconds) + "</span></td>" +
        "<td><div class='row-actions'><button class='btn btn--ghost btn--sm' data-add='" + i + "'><svg><use href='#i-plus'/></svg>5 min</button></div></td></tr>";
    }).join("");
    if (tb.dataset.sig !== html) { tb.innerHTML = html; tb.dataset.sig = html; }
  }

  $("#liveTable").addEventListener("click", async function (e) {
    var b = e.target.closest("[data-add]"); if (!b) return;
    var ex = state.liveExams[+b.dataset.add];
    if (!ex) return;
    if (bridge) {
      var res = await bridge.extendExam(ex.exam_id, ex.exam_type, 5).catch(function () { return null; });
      if (!res || !res.ok) { toast("Could not extend exam time"); return; }
      pollTelemetryNow();
    } else {
      ex.left_seconds = (ex.left_seconds || 0) + 300;
      renderLive();
    }
    toast("Added 5 minutes to " + ex.name);
    logEvent("exam", "accent", "i-clock", "<b>+5 minutes</b> added to " + esc(ex.name));
  });

  $("#pauseAllBtn").addEventListener("click", async function () {
    if (state.server !== "running" || !state.writing) { toast("No exams are running"); return; }
    if (bridge) {
      var res = await bridge.pauseAllExams().catch(function () { return null; });
      if (!res || !res.ok) { toast("Could not pause active exams"); return; }
      pollTelemetryNow();
    }
    toast("All exams paused. Students see a waiting screen.");
    logEvent("exam", "warn", "i-pause", "<b>All exams paused</b> by super admin");
  });

  function renderAttention() {
    var host = $("#attention");
    var items = state.attention || [];
    if (!items.length) {
      host.innerHTML = "<li class='is-empty'>Nothing needs your attention.</li>";
      return;
    }
    host.innerHTML = items.map(function (it, idx) {
      return "<li data-idx='" + idx + "'><svg><use href='#i-alert'/></svg><span><strong>" + esc(it.student_name) + "</strong><em>" + esc(it.detail) + "</em></span>" +
        (it.can_resume
          ? "<button class='btn btn--ghost btn--sm' data-resume='" + idx + "'>Resume</button>"
          : "<button class='btn btn--ghost btn--sm' data-dismiss='" + idx + "'>Dismiss</button>") +
        "</li>";
    }).join("");
  }

  $("#attention").addEventListener("click", async function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.hasAttribute("data-resume")) {
      var item = state.attention[+b.dataset.resume];
      if (item && bridge) {
        await bridge.resumeAttempt(item.attempt_id, item.exam_type).catch(function () {});
        pollTelemetryNow();
      }
      if (item) {
        toast("Exam resumed for " + item.student_name);
        logEvent("exam", "ok", "i-check", "<b>Exam resumed</b> for " + esc(item.student_name));
      }
    } else if (b.hasAttribute("data-dismiss")) {
      var idx = +b.dataset.dismiss;
      state.attention.splice(idx, 1);
      renderAttention();
    }
  });

  /* ---- pulse canvas (60fps: cached dimensions & colors, painted only when visible) ---- */
  function measurePulseCanvas() {
    var c = $("#pulseCanvas"); if (!c) return;
    var w = c.clientWidth, h = c.clientHeight, dpr = window.devicePixelRatio || 1;
    if (w > 0 && h > 0) {
      pulseDims.w = w; pulseDims.h = h; pulseDims.dpr = dpr;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
      }
    }
  }
  function drawPulse(force) {
    if (document.hidden) return;
    if (!force && (state.mode !== "app" || state.activeView !== "home")) return;
    var c = $("#pulseCanvas"); if (!c) return;
    if (!pulseDims.w) measurePulseCanvas();
    var w = pulseDims.w, h = pulseDims.h, dpr = pulseDims.dpr;
    if (!w || !h) return;
    var ctx = c.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    var line = themeColors.accent;
    ctx.strokeStyle = themeColors.line; ctx.lineWidth = 1;
    for (var g = 1; g < 3; g++) {
      ctx.beginPath(); ctx.moveTo(0, Math.round(h * g / 3) + 0.5); ctx.lineTo(w, Math.round(h * g / 3) + 0.5); ctx.stroke();
    }
    var max = Math.max(20, Math.max.apply(null, state.samples) * 1.2);
    var n = state.samples.length, stepX = w / (n - 1);
    ctx.beginPath();
    state.samples.forEach(function (v, i) {
      var x = i * stepX, y = h - 2 - (v / max) * (h - 8);
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    });
    ctx.strokeStyle = line; ctx.lineWidth = 1.6; ctx.lineJoin = "round"; ctx.stroke();
    ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath();
    var grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, line + "33"); grad.addColorStop(1, line + "00");
    ctx.fillStyle = grad; ctx.fill();
  }
  window.addEventListener("resize", function () { measurePulseCanvas(); drawPulse(true); });
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden && state.mode === "app") { drawPulse(true); drawSpark(true); }
  });

  /* ---- events ---- */
  var events = [];
  function logEvent(cat, tone, icon, html) {
    events.unshift({ t: nowHM(), cat: cat, tone: tone, icon: icon, html: html });
    events = events.slice(0, 80);
    renderEvents(true);
    if (tone === "warn" || cat === "backup" || cat === "licence") bumpBell();
  }
  function evHtml(e, isNew) {
    return "<li class='" + (isNew ? "is-new" : "") + "' data-tone='" + e.tone + "' data-cat='" + e.cat + "'><time>" + e.t + "</time><svg><use href='#" + e.icon + "'/></svg><span>" + e.html + "</span></li>";
  }
  var actFilter = "all";
  function renderEvents(fresh) {
    $("#homeEvents").innerHTML = events.slice(0, 4).map(function (e, i) { return evHtml(e, fresh && i === 0); }).join("");
    var list = events.filter(function (e) { return actFilter === "all" || e.cat === actFilter; });
    $("#actList").innerHTML = list.length
      ? list.map(function (e) { return evHtml(e, false); }).join("")
      : "<li><time></time><span></span><span>No activity in this category yet.</span></li>";
  }
  $$("#actFilter button").forEach(function (b) {
    b.addEventListener("click", function () {
      actFilter = b.dataset.f;
      $$("#actFilter button").forEach(function (x) { x.classList.toggle("is-active", x === b); });
      renderEvents(false);
    });
  });
  logEvent("server", "", "i-check", "<b>CogniTara Studio opened</b>");

  /* ---- licence panel ---- */
  function paintLicence() {
    var lic = state.license;
    if (!lic) {
      $("#licPlan").textContent = "Not activated";
      $("#licDays").textContent = "-";
      $("#licDaysLabel").textContent = "no active licence";
      $("#railPlan").textContent = "Unactivated";
      $("#railDays").textContent = "Activate licence";
      $("#railRing").style.strokeDashoffset = "100";
      return;
    }

    var tier = lic.plan_tier || "annual";
    var planName = planDisplayName(tier);
    var isLifetime = tier === "lifetime";
    var days = lic.days_remaining;
    var remSec = lic.remaining_seconds != null ? Number(lic.remaining_seconds) : (days != null ? Number(days) * 86400 : null);
    var totSec = lic.total_seconds != null ? Number(lic.total_seconds) : null;
    var total = lic.total_days || (tier === "trial" ? 14 : tier === "monthly" ? 30 : tier === "termly" ? 120 : 365);
    var frac = isLifetime
      ? 1
      : (remSec != null && totSec && totSec > 0
          ? Math.max(0, Math.min(1, remSec / totSec))
          : (days != null && total > 0 ? Math.max(0, Math.min(1, days / total)) : 0));

    $("#licPlan").textContent = lic.is_licensed ? planName : "Not activated";
    $("#licSchool").textContent = lic.school_name || state.school.school_name;
    $("#licExp").textContent = isLifetime ? "Never" : (remSec != null && remSec < 86400 && lic.expires_at ? new Date(lic.expires_at).toLocaleString() : fmtDateShort(lic.expires_at));
    if (lic.display_hwid) {
      $("#licHwid").textContent = lic.display_hwid;
      $("#pcId").textContent = lic.display_hwid;
    }
    $("#licCheck").textContent = lic.last_heartbeat_utc ? fmtDateTime(lic.last_heartbeat_utc) : "Not yet checked in";

    if (lic.lease_remaining_seconds != null && lic.now_utc) {
      var leaseDue = lic.now_utc + Math.max(0, lic.lease_remaining_seconds);
      var leaseNote = tier === "trial" ? "single-use evaluation bound to this PC"
        : tier === "custom" ? "custom duration bound to this PC"
        : tier === "monthly" ? "works offline for 7 days at a time"
        : tier === "termly" ? "works offline for 14 days at a time"
        : tier === "lifetime" ? "check in every 90 days to stay active"
        : "works offline for 30 days at a time";
      $("#licLease").innerHTML = esc(fmtDateShort(leaseDue)) + " <em>" + esc(leaseNote) + "</em>";
    } else {
      $("#licLease").textContent = "-";
    }

    if (isLifetime) {
      $("#licDays").textContent = "∞";
      $("#licDaysLabel").textContent = "never expires";
      $("#railDays").textContent = "Never expires";
    } else if (remSec != null && remSec < 86400) {
      var shortDur = fmtPrecisionDuration(remSec);
      $("#licDays").textContent = shortDur;
      $("#licDaysLabel").textContent = remSec > 0 ? "remaining on licence" : "licence expired";
      $("#railDays").textContent = remSec > 0 ? (shortDur + " left") : "Expired";
    } else if (days != null) {
      $("#licDays").textContent = String(days);
      $("#licDaysLabel").textContent = "days left of " + total;
      $("#railDays").textContent = days + " days left";
    } else {
      $("#licDays").textContent = "-";
      $("#licDaysLabel").textContent = "no active licence";
      $("#railDays").textContent = "Activate now";
    }

    var arc = $("#licArc");
    if (!arc.dataset.entered && state.activeView === "licence") {
      arc.dataset.entered = "true";
      if (!REDUCED) arc.animate([{strokeDashoffset:"100"},{strokeDashoffset:String(100-frac*100)}], {duration:840,easing:"ease-out"});
    }
    arc.style.strokeDashoffset = String(100 - frac * 100);

    $("#railPlan").textContent = lic.is_licensed ? (tier === "trial" ? "Evaluation Trial" : tier === "custom" ? "Custom Licence" : planName + " plan") : "Unactivated";
    $("#railRing").style.strokeDashoffset = String(100 - frac * 100);

    $("#checkSig").classList.toggle("is-bad", lic.lock_state === "HQ_REVOKED_LOCK");
    $("#checkPc").classList.toggle("is-bad", lic.lock_state === "HWID_MISMATCH_LOCK");
    $("#checkClock").classList.toggle("is-bad", lic.lock_state === "CLOCK_TAMPER_LOCK");
  }

  $("#checkInBtn").addEventListener("click", async function () {
    var btn = this;
    btn.disabled = true;
    try {
      if (!bridge) { toast("Checked in with cognitara.net"); return; }
      var res = await bridge.checkInLicense();
      if (res && res.status) {
        state.license = res.status;
        paintLicence();
      }
      if (res && res.ok) {
        toast("Checked in with cognitara.net. Licence is active.");
        logEvent("licence", "ok", "i-shield", "<b>Licence checked</b> with cognitara.net");
      } else if (res && res.revoked) {
        showLock("revoked", res.status || state.license);
      } else {
        toast("Could not reach cognitara.net. Continuing on offline lease.");
        logEvent("licence", "warn", "i-alert", "<b>Check-in unreachable</b>. Offline lease remains active.");
      }
    } finally {
      btn.disabled = false;
    }
  });

  $("#licImportBtn").addEventListener("click", async function () {
    if (!bridge) return;
    try {
      var res = await bridge.importLicenseFile();
      if (res && res.canceled) return;
      if (res && res.ok && res.status) {
        state.license = res.status;
        activated = Boolean(res.status.is_licensed);
        paintLicence();
        toast("Licence file imported and verified.");
        logEvent("licence", "ok", "i-shield", "<b>Licence file imported</b> and verified");
      } else {
        toast((res && (res.message || res.error)) || "Invalid licence file");
      }
    } catch (_err) {
      toast("Could not import licence file.");
    }
  });

  /* ---- backups (real hot SQLite backups + CogniTara Cloud snapshots) ---- */
  function renderBackups() {
    var latest=state.backups && state.backups.find(b=>b.verified);
    $("#localCopyWhen").textContent=latest ? "Latest verified copy · "+(latest.created_label||latest.filename) : "Create a verified copy of your exam database.";
    $("#bkDirPath").textContent = state.backupDir;
    var tbody = $("#bkTable tbody");
    var verified = state.backups.filter(function(b){return b.verified;}).length;
    $("#copiesStatus").textContent = state.copyError || (state.backups.length ? verified + " verified · " + (state.backups.length - verified) + " failed" : "No copies saved");
    if (state.copyError) { tbody.innerHTML = ""; return; }
    if (!state.backups.length) {
      tbody.innerHTML = "<tr><td colspan='5' style='text-align:center;color:var(--ink-3);padding:24px'>No local backups yet. Click Local backup to create a verified copy.</td></tr>";
      return;
    }
    var filter = $("#copiesFilter").value.trim().toLowerCase();
    tbody.innerHTML = state.backups.map(function (b, i) {
      if (![b.filename,b.created_label,b.type,b.verified?"verified":"failed"].join(" ").toLowerCase().includes(filter)) return "";
      return "<tr><td><strong>" + esc(b.created_label) + "</strong><em class='mono'>" + esc(b.filename) + "</em></td>" +
        "<td>" + esc(b.type) + "</td><td class='mono'>" + esc(b.size_label) + "</td>" +
        "<td><span class='pill " + (b.verified ? "pill--ok" : "failed-copy") + "'>" + (b.verified ? "Verified" : "Failed") + "</span></td>" +
        "<td><div class='row-actions'>" +
        "<button class='btn btn--ghost btn--sm' data-restore='" + i + "'" + (b.verified ? "" : " disabled title='Verification failed'") + "><svg><use href='#i-restore'/></svg>Restore</button>" +
        "<button class='btn btn--ghost btn--sm' data-del-local='" + i + "' style='color:var(--bad)'>Delete</button>" +
        "</div></td></tr>";
    }).join("") || "<tr><td colspan='5'>No matching backups</td></tr>";
  }
  $("#copiesFilter").oninput = renderBackups;
  $("#copiesRefresh").onclick = refreshBackups;
  $("#reviewBackup").onclick = $("#updateCopies").onclick = function(){clearSubflow(); showView("backups");};
  function confirmCopy(entry, restore) {
    var d = $("#copyDialog");
    $("#copyTitle").textContent = restore ? "Restore school records?" : "Delete this backup?";
    $("#copyDescription").textContent = restore
      ? "Studio saves a safety copy, then replaces current records with this backup. Finish all exams first. Anyone connected will need to reconnect."
      : "This permanently removes the selected file from this computer. Your current records stay unchanged.";
    $("#copyDate").textContent = entry.created_label + " · " + entry.size_label;
    $("#copyName").textContent = entry.filename;
    $("#copyConfirm").textContent = restore ? "Restore records" : "Delete backup";
    d.returnValue = "";
    return new Promise(function(resolve) {
      d.onclose = function(){resolve(d.returnValue === "yes");};
      d.showModal();
    });
  }

  function renderCloudBackups() {
    var meta = $("#cloudBkMeta");
    var days = Number(state.backupReminderDays ?? 7);
    var signedIn = Boolean(state.cloudAccount && state.cloudAccount.signedIn);
    if (meta) {
      var lastIso = (state.cloudAccount && state.cloudAccount.school && state.cloudAccount.school.last_cloud_backup_at) ||
        (state.cloudBackups && state.cloudBackups[0] && state.cloudBackups[0].created_at) ||
        null;
      var reminderTxt = days > 0 ? ("Reminder every " + days + " day" + (days === 1 ? "" : "s")) : "Reminders paused";
      if (!signedIn) {
        meta.textContent = "Sign in to save a copy online.";
      } else if (lastIso) {
        meta.textContent = "Last sent " + fmtDateShort(lastIso) + " · " + reminderTxt;
      } else {
        meta.textContent =  "No copies yet · " + reminderTxt;
      }
    }

    var table = $("#cloudBkTable");
    if (!table) return;
    var tbody = table.querySelector("tbody");
    if (!signedIn) {
      tbody.innerHTML = "<tr><td colspan='4' style='text-align:center;color:var(--ink-3);padding:18px'>Sign in to CogniTara Cloud to view stored snapshots.</td></tr>";
      return;
    }
    if (!state.cloudBackups.length) {
      tbody.innerHTML = "<tr><td colspan='4' style='text-align:center;color:var(--ink-3);padding:18px'>No cloud snapshots stored yet. Send a backup from the <b>Backups</b> tab first.</td></tr>";
      return;
    }
    tbody.innerHTML = state.cloudBackups.map(function (b) {
      var stats = b.stats_json || {};
      var exC = b.exams_count != null ? b.exams_count : (stats.exams || 0);
      var qC = b.questions_count != null ? b.questions_count : (stats.questions || 0);
      var stC = b.students_count != null ? b.students_count : (stats.students || 0);
      var statsText = exC + " exams · " + qC + " Qs · " + stC + " students";
      var sizeLabel = fmtBytes(b.compressed_bytes || b.compressed_size_bytes || b.raw_size_bytes || 0);
      var when = b.created_at ? fmtDateShort(b.created_at) : "-";
      return "<tr>" +
        "<td><strong>" + esc(b.label || b.filename) + "</strong><em class='mono'>" + esc(sizeLabel) + "</em></td>" +
        "<td style='font-size:12px;color:var(--ink-2)'>" + esc(statsText) + "</td>" +
        "<td style='font-size:12px;color:var(--ink-2)'>" + esc(when) + "</td>" +
        "<td><div class='row-actions'>" +
        "<button class='btn btn--ghost btn--sm' data-cloud-restore='" + esc(b.id) + "'><svg><use href='#i-download'/></svg>Restore</button>" +
        "<button class='btn btn--ghost btn--sm' data-cloud-del='" + esc(b.id) + "' style='color:var(--bad)'>Delete</button>" +
        "</div></td></tr>";
    }).join("");
  }

  function checkBackupReminder() {
    var banner = $("#homeBackupReminder");
    if (!banner) return;
    if (state.backupReminderDismissed) { banner.hidden = true; return; }
    var s = state.cloudAccount;
    var signedIn = Boolean(s && s.signedIn);
    if (!signedIn || state.mode !== "app") { banner.hidden = true; return; }
    var reminderDays = Number(
      (s && s.directives && s.directives.backup_reminder_days != null)
        ? s.directives.backup_reminder_days
        : state.backupReminderDays
    );
    if (!isFinite(reminderDays)) reminderDays = 7;
    state.backupReminderDays = reminderDays;
    if (reminderDays <= 0) { banner.hidden = true; return; }

    var lastIso = (s && s.school && s.school.last_cloud_backup_at) ||
      (state.cloudBackups && state.cloudBackups[0] && state.cloudBackups[0].created_at) ||
      null;
    var msgEl = $("#homeBackupReminderText");
    if (!lastIso) {
      if (msgEl) msgEl.textContent = "Save your first cloud backup.";
      banner.hidden = false;
      return;
    }
    var lastMs = new Date(lastIso).getTime();
    if (isNaN(lastMs)) { banner.hidden = true; return; }
    var ageDays = Math.floor((Date.now() - lastMs) / 86400000);
    if (ageDays >= reminderDays) {
      if (msgEl) msgEl.textContent = "Your last cloud exam backup was " + ageDays + " day" + (ageDays === 1 ? "" : "s") + " ago.";
      banner.hidden = false;
    } else {
      banner.hidden = true;
    }
  }

  async function refreshCloudBackups() {
    if (!bridge || !bridge.listCloudBackups) { renderCloudBackups(); return; }
    if (!state.cloudAccount || !state.cloudAccount.signedIn) {
      state.cloudBackups = [];
      renderCloudBackups();
      checkBackupReminder();
      return;
    }
    var res = await bridge.listCloudBackups().catch(function () { return null; });
    if (res && res.ok) {
      state.cloudBackups = Array.isArray(res.backups) ? res.backups : [];
      if (res.backup_reminder_days != null) state.backupReminderDays = Number(res.backup_reminder_days);
      renderCloudBackups();
      checkBackupReminder();
    }
  }

  const transfer = $("#transfer");
  let dismissTransfer;
  transfer.addEventListener("cancel", function(e) {
    if (transfer.dataset.phase === "busy") e.preventDefault();
  });
  $("#transferClose").onclick = () => transfer.close();
  function startTransfer(kind,title,stage) {
    if (transfer.open && transfer.dataset.phase === "busy") return false;
    clearTimeout(dismissTransfer);
    transfer.dataset.phase="busy";
    transfer.dataset.kind=kind;
    $("#transferHeading").textContent=title;
    $("#transferStage").textContent=stage;
    $("#transferClose").hidden=true;
    $("#wireStart").setAttribute("href",kind==="receive"?"#i-cloud":"#i-backup");
    $("#wireEnd").setAttribute("href",kind==="send"?"#i-cloud":kind==="receive"?"#i-download":"#i-backup");
    if (!transfer.open) transfer.showModal();
    return true;
  }
  function endTransfer(ok, message) {
    transfer.dataset.phase=ok?"done":"failed";
    $("#wireEnd").setAttribute("href",ok?"#i-check":"#i-restore");
    $("#transferHeading").textContent=ok?"Complete":"Transfer interrupted";
    $("#transferStage").textContent=message;
    $("#transferClose").hidden=!!ok;
    if(ok) dismissTransfer=setTimeout(()=>transfer.close(),1250);
    else $("#transferClose").focus();
  }
  if (bridge && bridge.onBackupStage) bridge.onBackupStage(stage=>{
    if (transfer.open && transfer.dataset.phase==="busy") $("#transferStage").textContent=stage;
  });

  async function runCloudBackupNow(triggerBtn) {
    if (!state.cloudAccount || !state.cloudAccount.signedIn) {
      openCloudModal("signin");
      toast("Sign in to save a copy online.");
      return;
    }
    if (!startTransfer("send","Backing up to Cloud","Preparing a verified snapshot")) return;
    if (triggerBtn) triggerBtn.disabled=true;
    try {
      if (!bridge?.backupToCloudNow) throw new Error("Open the installed Studio app to back up.");
      const res=await bridge.backupToCloudNow();
      if(!res?.ok)throw new Error(res?.message || "Cloud could not confirm this backup. Please retry.");
      endTransfer(true,"Cloud backup verified");
      if (state.cloudAccount?.school) state.cloudAccount.school.last_cloud_backup_at=res.backup?.created_at||new Date().toISOString();
      state.backupReminderDismissed=false;
      checkBackupReminder();
      logEvent("backup","ok","i-upload","<b>Cloud backup</b> saved and verified");
      refreshCloudBackups().catch(() => toast("Refresh to see your saved copy."));
    } catch(err) { endTransfer(false,err.message || "Check your connection and try again."); }
    finally { if(triggerBtn)triggerBtn.disabled=false; }
  }

  function renderOnlinePortalSnapshot(res) {
    var codeEl = $("#opSchoolCode"), metaEl = $("#opSyncMeta"), urlEl = $("#opPortalUrl");
    var mTog = $("#opMasterToggle"), tTog = $("#opTeachersToggle"), sTog = $("#opStudentsToggle");
    var mSt = $("#opMasterState"), tSt = $("#opTeachersState"), sSt = $("#opStudentsState");
    var liveState = $("#opLiveState"), liveText = $("#opLiveStateText");
    var pullBtn = $("#opPullBtn"), pullLabel = $("#opPullBtnLabel");
    var cntExams = $("#cloudCntExams"), cntQs = $("#cloudCntQuestions"), cntRes = $("#cloudCntResults"), cntResSub = $("#cloudCntResultsSub"), cntAcc = $("#cloudCntAccounts");
    var totalsEl = $("#cloudPortalTotals"), listEl = $("#cloudChangesList");
    if (!codeEl) return;

    if (!res || !res.ok || !res.school) {
      var msg = (res && res.message) || "Offline. Connect to the internet to check your cloud exam session.";
      if (metaEl) metaEl.textContent = msg;
      if (listEl) listEl.innerHTML = "<li class='cloud-changes__empty'>" + esc(msg) + "</li>";
      return;
    }

    var sc = res.school, ct = res.counts || {};
    state.onlinePortal = res;
    var code = sc.school_code || "CT-XXXXX";
    codeEl.textContent = code;
    if (urlEl) urlEl.textContent = "portal.cognitara.net/s/" + code;

    var masterOn = Boolean(sc.online_portal_enabled);
    var teachersOn = Boolean(sc.online_teachers_enabled);
    var studentsOn = Boolean(sc.online_students_enabled);
    if (mTog) { mTog.disabled = false; mTog.checked = masterOn; }
    if (tTog) { tTog.disabled = false; tTog.checked = teachersOn; }
    if (sTog) { sTog.disabled = false; sTog.checked = studentsOn; }
    if (mSt) mSt.textContent = masterOn ? "Live" : "Off";
    if (tSt) tSt.textContent = teachersOn ? "Enabled" : "Blocked";
    if (sSt) sSt.textContent = studentsOn ? "Enabled" : "Blocked";
    if (liveState) liveState.dataset.live = masterOn ? "true" : "false";
    if (liveText) liveText.textContent = masterOn ? "Live" : "Off";

    var onlineExams = Number(ct.online_created_exams || 0);
    var onlineQs = Number(ct.online_created_questions || 0);
    var unsyncedSubs = Number(ct.unsynced_submissions || 0);
    var totalOnlineSubs = Number(ct.online_submissions || 0);
    var newAccs = Number(ct.online_created_teachers || 0) + Number(ct.online_created_students || 0);
    var pullableTotal = Number(
      ct.pullable_total != null ? ct.pullable_total : (onlineExams + onlineQs + unsyncedSubs + newAccs)
    );

    if (cntExams) cntExams.textContent = String(onlineExams);
    if (cntQs) cntQs.textContent = String(onlineQs);
    if (cntRes) cntRes.textContent = String(unsyncedSubs);
    if (cntResSub) cntResSub.textContent = totalOnlineSubs + " total submitted";
    if (cntAcc) cntAcc.textContent = String(newAccs);
    if (totalsEl) {
      totalsEl.textContent = (ct.exams || 0) + " exams · " + (ct.questions || 0) + " questions · " + (ct.students || 0) + " students on cloud";
    }

    if (pullBtn) pullBtn.disabled = false;
    if (pullLabel) {
      pullLabel.textContent = pullableTotal > 0
        ? "Import " + pullableTotal + " update" + (pullableTotal === 1 ? "" : "s") + ""
        : "Import now";
    }

    if (listEl) {
      var items = [];
      var recent = Array.isArray(res.recent_changes) ? res.recent_changes : [];
      recent.forEach(function (ex) {
        var qNote = ex.online_questions_count > 0
          ? (ex.online_questions_count + " cloud question" + (ex.online_questions_count === 1 ? "" : "s"))
          : (ex.total_questions_count + " question" + (ex.total_questions_count === 1 ? "" : "s"));
        var cls = ex.exam_class ? (" · " + ex.exam_class) : "";
        var when = ex.updated_at ? (" · " + fmtDateShort(ex.updated_at)) : "";
        items.push(
          "<li class='cloud-changes__item'><strong>" + esc(ex.name || "Online Exam") + esc(cls) + "</strong><span>" + esc(qNote + when) + "</span></li>"
        );
      });
      if (unsyncedSubs > 0) {
        items.push(
          "<li class='cloud-changes__item'><strong>Student submissions on portal.cognitara.net</strong><span>" + unsyncedSubs + " new result" + (unsyncedSubs === 1 ? "" : "s") + " waiting to import</span></li>"
        );
      }
      if (newAccs > 0) {
        items.push(
          "<li class='cloud-changes__item'><strong>Roster updates on Cloud</strong><span>" + newAccs + " teacher/student account" + (newAccs === 1 ? "" : "s") + "</span></li>"
        );
      }
      if (!items.length) {
        listEl.innerHTML = "<li class='cloud-changes__empty'>No new cloud edits detected. When a teacher sets questions online or students sit an exam on portal.cognitara.net, those changes appear here ready to import.</li>";
      } else {
        listEl.innerHTML = items.join("");
      }
    }

    if (metaEl) {
      metaEl.textContent = sc.online_synced_at
        ? "Cloud session synced " + fmtDateShort(sc.online_synced_at) + " · A local safety backup is saved automatically before every import."
        : "Send a backup from the Backups tab once to populate your Online Exam Portal.";
    }
  }

  async function refreshOnlinePortalStatus() {
    var codeEl = $("#opSchoolCode"), metaEl = $("#opSyncMeta");
    var mTog = $("#opMasterToggle"), tTog = $("#opTeachersToggle"), sTog = $("#opStudentsToggle");
    var pullBtn = $("#opPullBtn");
    if (!codeEl) return;
    if (!state.cloudAccount || !state.cloudAccount.signedIn) {
      codeEl.textContent = "Sign in";
      if (metaEl) metaEl.textContent = "Sign in to CogniTara Cloud to manage your online exam session.";
      if (mTog) mTog.disabled = true;
      if (tTog) tTog.disabled = true;
      if (sTog) sTog.disabled = true;
      if (pullBtn) pullBtn.disabled = true;
      return;
    }
    if (!bridge || !bridge.getOnlinePortalStatus) {
      if (state.onlinePortal) renderOnlinePortalSnapshot(state.onlinePortal);
      return;
    }
    var res = await bridge.getOnlinePortalStatus().catch(function () { return null; });
    renderOnlinePortalSnapshot(res);
  }

  async function patchOnlinePortalSwitch(patch) {
    if (!bridge || !bridge.setOnlinePortalToggles) {
      if (state.onlinePortal && state.onlinePortal.school) {
        Object.assign(state.onlinePortal.school, patch);
        renderOnlinePortalSnapshot(state.onlinePortal);
        toast("Online exam session updated.");
      }
      return;
    }
    var res = await bridge.setOnlinePortalToggles(patch).catch(function (err) { return { ok: false, message: String(err) }; });
    if (res && res.ok) {
      toast(res.message || "Online exam session updated.");
      await refreshOnlinePortalStatus();
    } else {
      toast((res && res.message) || "Could not update online session switch.");
      await refreshOnlinePortalStatus();
    }
  }

  async function refreshBackups() {
    if (!bridge) return;
    var seq = state.backupSeq = (state.backupSeq || 0) + 1;
    $("#copiesStatus").textContent = "Checking backups…";
    $("#copiesRefresh").disabled = true;
    var res = await bridge.listBackups().catch(function () { return null; });
    if (state.backupSeq !== seq) return;
    $("#copiesRefresh").disabled = false;
    state.copyError = "";
    if (!res || !res.ok) {
      state.copyError = (res && res.message) || "Could not read backups. Check the folder and retry.";
      state.backups = [];
      renderBackups();
    } else {
      state.backups = res.backups || [];
      if (res.backup_dir) state.backupDir = res.backup_dir;
      renderBackups();
    }
    refreshCloudBackups();
  }

  if ($("#bkGoCloudBtn")) {
    $("#bkGoCloudBtn").addEventListener("click", function () {
      clearSubflow();
      showView("cloud");
      if (state.cloudAccount?.signedIn) requestAnimationFrame(() => {
        $(".cloud-snapshots-card").scrollIntoView({behavior:REDUCED?"instant":"smooth",block:"start"});
      });
    });
  }
  if ($("#cloudGoBackupsBtn")) {
    $("#cloudGoBackupsBtn").addEventListener("click", function () { clearSubflow(); showView("backups"); });
  }
  if ($("#cloudRefreshBtn")) {
    $("#cloudRefreshBtn").addEventListener("click", async function () {
      var btn = this;
      btn.disabled = true;
      try {
        await runCloudSync();
        await Promise.all([refreshOnlinePortalStatus(), refreshCloudBackups()]);
      } finally {
        btn.disabled = false;
      }
    });
  }
  if ($("#opMasterToggle")) {
    $("#opMasterToggle").addEventListener("change", function () {
      patchOnlinePortalSwitch({ online_portal_enabled: Boolean(this.checked) });
    });
  }
  if ($("#opTeachersToggle")) {
    $("#opTeachersToggle").addEventListener("change", function () {
      patchOnlinePortalSwitch({ online_teachers_enabled: Boolean(this.checked) });
    });
  }
  if ($("#opStudentsToggle")) {
    $("#opStudentsToggle").addEventListener("change", function () {
      patchOnlinePortalSwitch({ online_students_enabled: Boolean(this.checked) });
    });
  }
  if ($("#opCopyCodeBtn")) {
    $("#opCopyCodeBtn").addEventListener("click", function () {
      var code = $("#opSchoolCode") ? $("#opSchoolCode").textContent.trim() : "";
      if (code && code !== "Sign in") {
        if (navigator.clipboard) navigator.clipboard.writeText(code).catch(function () {});
        toast("School ID " + code + " copied.");
      }
    });
  }
  if ($("#opCopyLinkBtn")) {
    $("#opCopyLinkBtn").addEventListener("click", function () {
      var code = $("#opSchoolCode") ? $("#opSchoolCode").textContent.trim() : "";
      var url = code && code !== "Sign in"
        ? "https://portal.cognitara.net/s/" + encodeURIComponent(code)
        : "https://portal.cognitara.net";
      if (navigator.clipboard) navigator.clipboard.writeText(url).catch(function () {});
      toast("Copied " + url);
    });
  }
  if ($("#opOpenPortalBtn")) {
    $("#opOpenPortalBtn").addEventListener("click", function () {
      var code = $("#opSchoolCode") ? $("#opSchoolCode").textContent.trim() : "";
      var url = code && code !== "Sign in"
        ? "https://portal.cognitara.net/s/" + encodeURIComponent(code)
        : "https://portal.cognitara.net";
      openExternalUrl(url);
    });
  }
  if ($("#opPullBtn")) {
    $("#opPullBtn").addEventListener("click", async function () {
      var btn = this;
      var lbl = $("#opPullBtnLabel");
      var orig = lbl ? lbl.textContent : btn.textContent;
      var receipt = $("#cloudImportReceipt");
      var receiptTxt = $("#cloudImportReceiptText");
      if(!startTransfer("receive","Importing from Cloud","Receiving changes and saving a local safety copy"))return;
      btn.disabled = true;
      if (lbl) lbl.textContent = "Importing from Cloud…";
      try {
        var res = bridge && bridge.pullOnlinePortalToDesktop
          ? await bridge.pullOnlinePortalToDesktop().catch(function (err) { return { ok: false, message: String(err) }; })
          : {ok:false,message:"Open the installed Studio app to import."};
        var msg = (res && res.message) || (res && res.ok ? "Imported cloud changes into this PC." : "Could not import from Cloud right now.");
        endTransfer(res && res.ok,msg);
        if (res && res.ok) {
          if (receipt && receiptTxt) {
            receiptTxt.textContent = msg + " Local safety backup saved first.";
            receipt.hidden = false;
          }
          logEvent("backup", "ok", "i-download", "<b>Cloud import</b> " + esc(msg));
          await refreshOnlinePortalStatus();
        }
      } finally {
        btn.disabled = false;
        if (lbl && lbl.textContent === "Importing from Cloud…") lbl.textContent = orig;
      }
    });
  }

  if ($("#cloudBackupBtn")) {
    $("#cloudBackupBtn").addEventListener("click", function () { runCloudBackupNow(this); });
  }
  if ($("#homeBackupNowBtn")) {
    $("#homeBackupNowBtn").addEventListener("click", function () { runCloudBackupNow(this); });
  }
  if ($("#homeBackupDismiss")) {
    $("#homeBackupDismiss").addEventListener("click", function () {
      state.backupReminderDismissed = true;
      if ($("#homeBackupReminder")) $("#homeBackupReminder").hidden = true;
    });
  }

  if ($("#cloudBkTable")) {
    $("#cloudBkTable").addEventListener("click", async function (e) {
      var rBtn = e.target.closest("[data-cloud-restore]");
      if (rBtn) {
        var bId = rBtn.dataset.cloudRestore;
        if (!rBtn.dataset.armed) {
          rBtn.dataset.armed = "1";
          rBtn.textContent = "Click to confirm";
          setTimeout(function () {
            if (rBtn.dataset.armed) { delete rBtn.dataset.armed; rBtn.innerHTML = "<svg><use href='#i-download'/></svg>Restore"; }
          }, 4000);
          return;
        }
        delete rBtn.dataset.armed;
        if(!startTransfer("receive","Restoring backup","Downloading cloud copy"))return;
        rBtn.disabled = true;
        rBtn.textContent = "Restoring…";
        try {
          var res = bridge && bridge.restoreCloudBackup
            ? await bridge.restoreCloudBackup(bId).catch(function () { return null; })
            : null;
          if (res && res.ok) {
            endTransfer(true,"Cloud copy restored. A safety copy was saved.");
            logEvent("backup", "warn", "i-download", "<b>Database restored</b> from CogniTara Cloud snapshot");
            await refreshBackups();
          } else {
            endTransfer(false,res?.message || "Could not restore cloud snapshot.");
          }
        } finally {
          rBtn.disabled = false;
          rBtn.innerHTML = "<svg><use href='#i-download'/></svg>Restore";
        }
        return;
      }

      var dBtn = e.target.closest("[data-cloud-del]");
      if (dBtn) {
        var delId = dBtn.dataset.cloudDel;
        if (!dBtn.dataset.armed) {
          dBtn.dataset.armed = "1";
          dBtn.textContent = "Confirm delete";
          setTimeout(function () {
            if (dBtn.dataset.armed) { delete dBtn.dataset.armed; dBtn.textContent = "Delete"; }
          }, 3800);
          return;
        }
        delete dBtn.dataset.armed;
        dBtn.disabled = true;
        dBtn.textContent = "Deleting…";
        try {
          var delRes = bridge && bridge.deleteCloudBackup
            ? await bridge.deleteCloudBackup(delId).catch(function () { return null; })
            : null;
          if (delRes && delRes.ok) {
            toast("Cloud snapshot deleted");
            await refreshCloudBackups();
          } else {
            toast((delRes && (delRes.message || delRes.error)) || "Could not delete cloud snapshot.");
          }
        } finally {
          dBtn.disabled = false;
          dBtn.textContent = "Delete";
        }
      }
    });
  }

  $("#backupBtn").addEventListener("click", async function () {
    if(!startTransfer("local","Creating local backup","Copying and checking exam records"))return;
    const res=await Promise.resolve().then(()=>bridge?.createHotBackup("manual")).catch(err=>({ok:false,message:err.message}));
    endTransfer(!!res?.ok,res?.ok?"Local copy verified":res?.message||"Unable to save a backup on this computer.");
    if (res && res.ok) {
      state.copyError = "";
      if (res.backup) state.backups.unshift(res.backup);
      renderBackups();

      logEvent("backup", "ok", "i-backup", "<b>Manual backup</b> saved (" + esc(res.backup ? res.backup.filename : "exam.db") + ")");
    }
  });

  $("#bkTable").addEventListener("click", async function (e) {
    var delBtn = e.target.closest("[data-del-local]");
    if (delBtn) {
      var delEntry = state.backups[+delBtn.dataset.delLocal];
      if (!delEntry) return;
      if (!await confirmCopy(delEntry,false)) return;
      delBtn.disabled = true;
      delBtn.textContent = "Deleting…";
      if (bridge && bridge.deleteLocalBackup) {
        var delRes = await bridge.deleteLocalBackup(delEntry.filename).catch(function () { return null; });
        if (delRes && delRes.ok) {
          toast("Deleted " + delEntry.filename);
          await refreshBackups();
        } else {
          toast("Delete failed: " + ((delRes && (delRes.message || delRes.error)) || "error"));
        }
      }
      delBtn.disabled = false;
      delBtn.textContent = "Delete";
      return;
    }

    var b = e.target.closest("[data-restore]"); if (!b) return;
    var entry = state.backups[+b.dataset.restore];
    if (!entry || !entry.verified || !await confirmCopy(entry,true)) return;
    b.disabled = true;
    b.textContent = "Restoring…";
    if (bridge) {
      var res = await bridge.restoreBackup(entry.filename).catch(function () { return null; });
      if (res && res.ok) {
        toast(res.restartRequired ? "Restored. Start the exam server again." : "Restored from " + entry.filename + " (safety copy saved).");
        logEvent("backup", "warn", "i-restore", "<b>Database restored</b> from " + esc(entry.filename));
        await refreshBackups();
      } else {
        toast((res && (res.message || res.error)) || "Could not restore this backup.");
      }
    }
    b.disabled = false;
    b.innerHTML = "<svg><use href='#i-restore'/></svg>Restore";
  });

  $("#bkSchedule").addEventListener("change", function () {
    state.settings.backupSchedule = this.value;
    if (bridge) bridge.updateSettings({ backupSchedule: this.value }).catch(function () {});
    toast("Backup schedule updated");
  });

  $("#bkDirBtn").addEventListener("click", async function () {
    if (!bridge) return;
    var res = await bridge.chooseBackupDir().catch(function(){return null;});
    if (!res || (!res.ok && !res.canceled)) {
      toast(res && res.message || "Could not change backup folder.");
      return;
    }
    if (res && res.ok && res.backupDir) {
      state.backupDir = res.backupDir;
      state.backups = [];
      renderBackups();
      await refreshBackups();
      toast("Backup folder updated");
    }
  });

  /* ---- settings ---- */
  var settingsSchoolDraftLogo = undefined; // undefined = unchanged, null = removed, string = new data URL
  function setSettingsSchoolMsg(errText, okText) {
    var eEl = $("#setSchoolErr"), oEl = $("#setSchoolOk");
    if (eEl) { eEl.hidden = !errText; eEl.textContent = errText || ""; }
    if (oEl) { oEl.hidden = !okText; oEl.textContent = okText || ""; }
  }
  function syncSettingsSchoolUI() {
    if ($("#setSchoolName")) $("#setSchoolName").value = state.school.school_name || "";
    if ($("#setSchoolMotto")) $("#setSchoolMotto").value = state.school.school_motto || "";
    if ($("#setSchoolSession")) $("#setSchoolSession").value = state.school.academic_session || "2026/2027";
    if ($("#setSchoolTerm")) $("#setSchoolTerm").value = state.school.current_term || "First Term";
    settingsSchoolDraftLogo = undefined;
    applySchoolCrestEverywhere(state.logoDataUrl, state.school.school_name);
    var pill = $("#setSchoolSyncPill");
    if (pill) {
      var signedIn = Boolean(state.cloudAccount && state.cloudAccount.signedIn);
      pill.textContent = signedIn
        ? (state.cloudAccount.offline ? "Offline cache (syncs when online)" : "Synced with Cloud HQ")
        : "Saved locally";
      pill.className = "cloud-pill " + (signedIn && !state.cloudAccount.offline ? "cloud-pill--ok" : "cloud-pill--guest");
    }
  }
  if ($("#setSchoolLogoFile")) {
    $("#setSchoolLogoFile").addEventListener("change", function () {
      var f = this.files && this.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        if (typeof reader.result === "string") {
          settingsSchoolDraftLogo = reader.result;
          applySchoolCrestEverywhere(settingsSchoolDraftLogo, ($("#setSchoolName") && $("#setSchoolName").value.trim()) || state.school.school_name);
          setSettingsSchoolMsg("", "Logo ready. Click Save school profile to apply everywhere.");
        }
      };
      reader.readAsDataURL(f);
      this.value = "";
    });
  }
  if ($("#setSchoolLogoRemoveBtn")) {
    $("#setSchoolLogoRemoveBtn").addEventListener("click", function () {
      settingsSchoolDraftLogo = null;
      applySchoolCrestEverywhere(null, ($("#setSchoolName") && $("#setSchoolName").value.trim()) || state.school.school_name);
      setSettingsSchoolMsg("", "Logo marked for removal. Click Save school profile to confirm.");
    });
  }
  if ($("#setSchoolSaveBtn")) {
    $("#setSchoolSaveBtn").addEventListener("click", async function () {
      setSettingsSchoolMsg("", "");
      var sName = ($("#setSchoolName") && $("#setSchoolName").value || "").trim();
      var sMotto = ($("#setSchoolMotto") && $("#setSchoolMotto").value || "").trim();
      var sSession = ($("#setSchoolSession") && $("#setSchoolSession").value || "").trim() || "2026/2027";
      var sTerm = ($("#setSchoolTerm") && $("#setSchoolTerm").value || "").trim() || "First Term";
      if (sName.length < 2) {
        setSettingsSchoolMsg("Enter a school name (at least 2 characters).", "");
        return;
      }
      var btn = $("#setSchoolSaveBtn");
      var origLabel = btn.textContent;
      btn.disabled = true;
      btn.textContent = "Saving…";
      try {
        var payload = {
          school_name: sName,
          school_motto: sMotto,
          academic_session: sSession,
          current_term: sTerm,
          remove_logo: settingsSchoolDraftLogo === null
        };
        if (typeof settingsSchoolDraftLogo === "string") {
          payload.logo_data_url = settingsSchoolDraftLogo;
        }
        var res = bridge && bridge.saveSchoolProfile
          ? await bridge.saveSchoolProfile(payload)
          : { ok: true, cloud_synced: true, school: Object.assign({}, payload, { logo_data_url: settingsSchoolDraftLogo === null ? null : (settingsSchoolDraftLogo || state.logoDataUrl) }) };

        if (!res || !res.ok) {
          setSettingsSchoolMsg((res && res.message) || "Could not save school profile right now.", "");
          return;
        }
        state.school.school_name = sName;
        state.school.school_motto = sMotto;
        state.school.academic_session = sSession;
        state.school.current_term = sTerm;
        if (settingsSchoolDraftLogo === null) {
          state.logoDataUrl = null;
        } else if (res.school && res.school.logo_data_url) {
          state.logoDataUrl = res.school.logo_data_url;
        } else if (typeof settingsSchoolDraftLogo === "string") {
          state.logoDataUrl = settingsSchoolDraftLogo;
        }
        settingsSchoolDraftLogo = undefined;
        hydrateSchoolInputs();
        syncSchool();
        syncSettingsSchoolUI();
        var msg = res.cloud_synced
          ? "School profile & logo saved locally and synced to CogniTara Cloud HQ."
          : "School profile & logo saved locally (will sync to Cloud HQ once online).";
        setSettingsSchoolMsg("", msg);
        toast(res.cloud_synced ? "School profile synced with Cloud HQ!" : "School profile saved!");
        logEvent("server", "ok", "i-home", "<b>School profile updated</b> (" + esc(sName) + ")");
      } finally {
        btn.disabled = false;
        btn.textContent = origLabel;
      }
    });
  }

  function syncSettingsUI() {
    $("#setStartWin").checked = Boolean(state.settings.startWithWindows);
    $("#setAutoStart").checked = Boolean(state.settings.autoStartServer);
    if ($("#setAutoUpdate")) $("#setAutoUpdate").checked = state.settings.autoUpdate !== false;
    $("#setPort").value = String(state.settings.port || 5000);
    syncNetworkLock();
    $("#setLanOnly").checked = Boolean(state.settings.lanOnly);
    $("#bkSchedule").value = state.settings.backupSchedule || "30m";
    syncSettingsSchoolUI();
  }

  $("#setStartWin").addEventListener("change", function () {
    state.settings.startWithWindows = this.checked;
    if (bridge) bridge.updateSettings({ startWithWindows: this.checked }).catch(function () {});
  });
  $("#setAutoStart").addEventListener("change", function () {
    state.settings.autoStartServer = this.checked;
    if (bridge) bridge.updateSettings({ autoStartServer: this.checked }).catch(function () {});
  });
  if ($("#setAutoUpdate")) {
    $("#setAutoUpdate").addEventListener("change", function () {
      state.settings.autoUpdate = this.checked;
      if (bridge) bridge.updateSettings({ autoUpdate: this.checked }).catch(function () {});
      toast(this.checked ? "Automatic updates turned on." : "Automatic updates turned off. You will be reminded when updates arrive.");
    });
  }
  function syncNetworkLock() {
    var locked = ["starting","running","stopping"].includes(state.server);
    $("#setPort").disabled = $("#setLanOnly").disabled = locked;
    $("#setPortHint").textContent = locked ? "Stop the server to change network settings." : "Use a port from 1024 to 65535.";
  }
  async function saveNetworkSetting(key,value) {
    var change = {};
    change[key] = value;
    var result = bridge ? await bridge.updateSettings(change).catch(function(){return null;}) : {ok:true};
    if (!result || !result.ok) {
      syncSettingsUI();
      toast((result && result.message) || "Unable to save network settings.");
      return;
    }
    state.settings[key] = value;
    if (key === "port") { state.port = value; syncAddr(false); }
    toast("Network settings saved.");
  }
  $("#setLanOnly").onchange = function(){saveNetworkSetting("lanOnly",this.checked);};
  $("#setPort").onchange = function(){
    var v = Number(this.value);
    if (!/^\d+$/.test(this.value) || !Number.isInteger(v) || v < 1024 || v > 65535) {
      this.value = String(state.port);
      toast("Port must be between 1024 and 65535");
      return;
    }
    saveNetworkSetting("port",v);
  };

  /* ---- Legacy Database (exam.db) Migration Import ---- */
  var pendingLegacyFilePath = "";

  function fmtBytesCompact(bytes) {
    var b = Number(bytes || 0);
    if (b >= 1048576) return (b / 1048576).toFixed(2) + " MB";
    if (b >= 1024) return Math.round(b / 1024) + " KB";
    return b + " B";
  }

  function showLegacyError(msg) {
    var el = $("#legacyErr");
    if (!el) return;
    if (!msg) {
      el.hidden = true;
      el.textContent = "";
      return;
    }
    el.textContent = msg;
    el.hidden = false;
  }

  function renderLegacyInspection(info) {
    pendingLegacyFilePath = info.file_path || "";
    showLegacyError("");
    if ($("#legacyDone")) $("#legacyDone").hidden = true;
    var preview = $("#legacyPreview");
    if (!preview) return;
    $("#legacySchoolName").textContent = info.school_name || "Legacy CogniTara School";
    $("#legacyFileMeta").textContent =
      (info.file_name || "exam.db") +
      " · " +
      fmtBytesCompact(info.file_size_bytes) +
      " · " +
      (info.table_count || 0) +
      " tables · " +
      (info.academic_session || "2026/2027");
    var c = info.counts || {};
    $("#legCntStudents").textContent = String(c.students || 0);
    $("#legCntTeachers").textContent = String(c.teachers || 0);
    $("#legCntExams").textContent = String(c.exams || 0);
    $("#legCntQuestions").textContent = String(c.questions || 0);
    $("#legCntScores").textContent = String(c.scores || 0);
    $("#legCntCe").textContent = String((c.ce_exams || 0) + (c.ce_students || 0) + (c.ce_attempts || 0));

    var notesEl = $("#legacyNotes");
    if (notesEl) {
      notesEl.innerHTML = "";
      var notes = Array.isArray(info.notes) && info.notes.length
        ? info.notes
        : ["SQLite integrity passed. Your current database will be backed up automatically first."];
      notes.forEach(function (line) {
        var li = document.createElement("li");
        li.textContent = String(line);
        notesEl.appendChild(li);
      });
    }
    preview.hidden = false;
    setTimeout(function () {
      try { preview.scrollIntoView({ behavior: "smooth", block: "nearest" }); } catch (_) {}
    }, 40);
  }

  function pluralize(n, singular, plural) {
    var v = Number(n || 0);
    return v + " " + (v === 1 ? singular : plural);
  }

  if ($("#legacyPickBtn")) {
    $("#legacyPickBtn").addEventListener("click", async function () {
      var btn = this;
      showLegacyError("");
      if (!bridge || !bridge.pickAndInspectLegacyDb) {
        showLegacyError("Database import is available inside the installed CogniTara Studio desktop app.");
        return;
      }
      var prev = btn.textContent;
      btn.disabled = true;
      btn.textContent = "Inspecting…";
      try {
        var res = await bridge.pickAndInspectLegacyDb();
        if (res && res.canceled) return;
        if (!res || !res.ok) {
          if ($("#legacyPreview")) $("#legacyPreview").hidden = true;
          showLegacyError((res && res.message) || "Selected file is not a valid CogniTara database.");
          return;
        }
        renderLegacyInspection(res);
      } catch (err) {
        showLegacyError((err && err.message) || "Could not inspect selected file.");
      } finally {
        btn.disabled = false;
        btn.textContent = prev;
      }
    });
  }

  if ($("#legacyCancelBtn")) {
    $("#legacyCancelBtn").addEventListener("click", function () {
      pendingLegacyFilePath = "";
      showLegacyError("");
      if ($("#legacyPreview")) $("#legacyPreview").hidden = true;
    });
  }

  if ($("#legacyImportBtn")) {
    $("#legacyImportBtn").addEventListener("click", async function () {
      var btn = this;
      if (!pendingLegacyFilePath) {
        showLegacyError("Please select an exam.db file first.");
        return;
      }
      if (!bridge || !bridge.importLegacyDb) return;
      showLegacyError("");
      var prev = btn.textContent;
      btn.disabled = true;
      btn.textContent = "Importing & upgrading…";
      try {
        var preserveAdmin = $("#legacyPreserveAdmin") ? Boolean($("#legacyPreserveAdmin").checked) : true;
        var res = await bridge.importLegacyDb({
          file_path: pendingLegacyFilePath,
          preserve_current_admin: preserveAdmin,
        });
        if (!res || !res.ok) {
          showLegacyError((res && res.message) || "Could not import database.");
          return;
        }
        if ($("#legacyPreview")) $("#legacyPreview").hidden = true;
        pendingLegacyFilePath = "";
        var cnt = res.counts || {};
        var doneTitle = $("#legacyDoneTitle");
        var doneMeta = $("#legacyDoneMeta");
        if (doneTitle) doneTitle.textContent = (res.school_name || "Former school database") + " imported";
        if (doneMeta) {
          var parts = [
            pluralize(cnt.students || 0, "student", "students"),
            pluralize(cnt.teachers || 0, "teacher", "teachers"),
            pluralize(cnt.exams || 0, "exam", "exams"),
            pluralize(cnt.questions || 0, "question", "questions"),
          ];
          if (res.passwords_upgraded > 0) {
            parts.push(pluralize(res.passwords_upgraded, "password secured", "passwords secured"));
          }
          if (res.safety_snapshot) {
            parts.push("safety backup saved as " + res.safety_snapshot);
          }
          doneMeta.textContent = parts.join(" · ") + ".";
        }
        var doneEl = $("#legacyDone");
        if (doneEl) {
          doneEl.hidden = false;
          setTimeout(function () {
            try { doneEl.scrollIntoView({ behavior: "smooth", block: "nearest" }); } catch (_) {}
          }, 40);
        }
        if (res.school_name) {
          state.school = Object.assign({}, state.school, { school_name: res.school_name });
          hydrateSchoolInputs();
          syncSchool();
          syncSettingsSchoolUI();
        }
        toast("Former database imported and upgraded cleanly");
        if (typeof refreshBackups === "function") refreshBackups();
        if (typeof pollTelemetryNow === "function") pollTelemetryNow();
      } catch (err) {
        showLegacyError((err && err.message) || "Unexpected error while importing database.");
      } finally {
        btn.disabled = false;
        btn.textContent = prev;
      }
    });
  }

  if ($("#legacyDoneBackupsBtn")) {
    $("#legacyDoneBackupsBtn").addEventListener("click", function () {
      showView("backups");
    });
  }
  if ($("#legacyDoneAdminBtn")) {
    $("#legacyDoneAdminBtn").addEventListener("click", function () {
      if ($("#portalAdmin")) $("#portalAdmin").click();
    });
  }
  /* ------------------------------------------------------------------ direct in-app auto-updater, unified sheet, dock, force gate & portrait install card */
  var remindedUpdateVersion = null;
  var dockDismissedForKey = null;
  var pendingRecentUpdateSuccess = null;
  var uinstDemoTimers = [];
  var UINST_RING_C = 2 * Math.PI * 90;
  var TB_RING_C = 2 * Math.PI * 7;
  var DOCK_RING_C = 2 * Math.PI * 15;

  var uinstState = {
    open: false,
    stage: "installing",
    target: 0,
    shown: 0,
    raf: 0,
    tipIdx: 0,
    tipTimer: 0,
    tipsBuilt: false,
    lastStep: ""
  };

  var UINST_TIPS = [
    {
      icon: "i-lan",
      title: "100% offline exam hosting",
      body: "Students connect over school Wi-Fi or LAN with zero internet required."
    },
    {
      icon: "i-backup",
      title: "Your exam records stay safe",
      body: "Databases, questions, results, and local backups are never touched during updates."
    },
    {
      icon: "i-lock",
      title: "5-layer licence vault",
      body: "Your school activation and offline grace window remain intact across every update."
    },
    {
      icon: "i-dial",
      title: "Built for real exam halls",
      body: "Live monitoring, instant power-outage resume, and automatic time sync."
    },
    {
      icon: "i-restore",
      title: "Fast delta patching",
      body: "Only changed application files are replaced, keeping updates small and fast."
    },
    {
      icon: "i-download",
      title: "Seamless cloud bridge",
      body: "Pull teacher-authored cloud exams and online results straight into this PC."
    }
  ];

  function buildUinstTips() {
    if (uinstState.tipsBuilt) return;
    var stage = $("#uinstTipStage");
    var dots = $("#uinstTipDots");
    if (!stage || !dots) return;
    stage.innerHTML = UINST_TIPS.map(function (t, i) {
      return (
        "<div class='uinst-tip" + (i === 0 ? " on" : "") + "'>" +
        "<span class='uinst-tip__icon' aria-hidden='true'><svg viewBox='0 0 24 24'><use href='#" + t.icon + "'/></svg></span>" +
        "<div class='uinst-tip__copy'>" +
        "<strong class='uinst-tip__title'>" + esc(t.title) + "</strong>" +
        "<span class='uinst-tip__body'>" + esc(t.body) + "</span>" +
        "</div>" +
        "</div>"
      );
    }).join("");
    dots.innerHTML = UINST_TIPS.map(function (_, i) {
      return "<i class='" + (i === 0 ? "on" : "") + "'></i>";
    }).join("");
    uinstState.tipsBuilt = true;
    uinstState.tipIdx = 0;
  }

  function showUinstTip(index) {
    var stage = $("#uinstTipStage");
    var dots = $("#uinstTipDots");
    if (!stage || !dots) return;
    var nodes = $$(".uinst-tip", stage);
    var dotNodes = $$("i", dots);
    if (!nodes.length) return;
    var next = ((index % nodes.length) + nodes.length) % nodes.length;
    var prev = uinstState.tipIdx;
    if (next === prev && nodes[next].classList.contains("on")) return;
    if (nodes[prev]) {
      nodes[prev].classList.remove("on");
      nodes[prev].classList.add("off");
      (function (oldNode) {
        setTimeout(function () { oldNode.classList.remove("off"); }, 500);
      })(nodes[prev]);
    }
    nodes[next].classList.remove("off");
    void nodes[next].offsetWidth;
    nodes[next].classList.add("on");
    dotNodes.forEach(function (d, idx) { d.classList.toggle("on", idx === next); });
    uinstState.tipIdx = next;
  }

  function startUinstTips() {
    buildUinstTips();
    clearInterval(uinstState.tipTimer);
    uinstState.tipTimer = setInterval(function () {
      showUinstTip(uinstState.tipIdx + 1);
    }, 4600);
  }

  function stopUinstTips() {
    clearInterval(uinstState.tipTimer);
    uinstState.tipTimer = 0;
  }

  function applyUinstRing(pct) {
    var v = Math.max(0, Math.min(100, Number(pct || 0)));
    var ringBar = $("#uinstRingBar");
    var ringTip = $("#uinstRingTip");
    var pctNum = $("#uinstPctNum");
    if (ringBar) {
      ringBar.style.strokeDashoffset = (UINST_RING_C * (1 - v / 100)).toFixed(2);
    }
    if (ringTip) {
      ringTip.style.transform = "rotate(" + (v * 3.6).toFixed(2) + "deg)";
    }
    if (pctNum) {
      pctNum.textContent = String(Math.round(v));
    }
  }

  function tickUinstProgress() {
    uinstState.raf = 0;
    if (!uinstState.open || uinstState.stage !== "installing") return;
    var diff = uinstState.target - uinstState.shown;
    if (REDUCED || Math.abs(diff) < 0.25) {
      uinstState.shown = uinstState.target;
      applyUinstRing(uinstState.shown);
      return;
    }
    uinstState.shown += diff * 0.14;
    applyUinstRing(uinstState.shown);
    uinstState.raf = requestAnimationFrame(tickUinstProgress);
  }

  function setUinstTargetPercent(pct, immediate) {
    var clamped = Math.max(0, Math.min(100, Number(pct || 0)));
    uinstState.target = clamped;
    if (immediate || REDUCED) {
      uinstState.shown = clamped;
      applyUinstRing(clamped);
      if (uinstState.raf) { cancelAnimationFrame(uinstState.raf); uinstState.raf = 0; }
      return;
    }
    if (!uinstState.raf) {
      uinstState.raf = requestAnimationFrame(tickUinstProgress);
    }
  }

  function setUinstStep(headline, detail) {
    var stepEl = $("#uinstStepText");
    var detEl = $("#uinstDetailText");
    if (stepEl && headline && headline !== uinstState.lastStep) {
      uinstState.lastStep = headline;
      stepEl.textContent = headline;
      if (!REDUCED) {
        stepEl.classList.remove("is-swap");
        void stepEl.offsetWidth;
        stepEl.classList.add("is-swap");
      }
    }
    if (detEl && detail != null) {
      detEl.textContent = detail;
    }
  }

  function showInstallCardStage(stage) {
    var overlay = $("#updateInstallOverlay");
    var card = $("#uinstCard");
    if (!overlay || !card) return;
    uinstState.open = true;
    uinstState.stage = stage;
    card.dataset.stage = stage;
    overlay.hidden = false;
    ["installing", "finish", "error"].forEach(function (name) {
      var scr = $("#uinstScr" + name.charAt(0).toUpperCase() + name.slice(1));
      if (scr) scr.classList.toggle("is-active", name === stage);
    });
    if (stage === "installing") {
      startUinstTips();
    } else {
      stopUinstTips();
      if (uinstState.raf) { cancelAnimationFrame(uinstState.raf); uinstState.raf = 0; }
    }
  }

  function closeInstallOverlay() {
    uinstDemoTimers.forEach(clearTimeout);
    uinstDemoTimers = [];
    stopUinstTips();
    if (uinstState.raf) { cancelAnimationFrame(uinstState.raf); uinstState.raf = 0; }
    uinstState.open = false;
    uinstState.lastStep = "";
    var overlay = $("#updateInstallOverlay");
    if (overlay) overlay.hidden = true;
    if (state.updateState) {
      renderAutoUpdateBanner(state.updateState);
      renderForceUpdateGate(state.updateState);
    }
  }

  function showRecentUpdateFinishCard(info) {
    if (!info) return;
    closeUpdateReminderModal();
    var toVer = info.toVersion || state.version;
    var fromVer = info.fromVersion || "";
    var isDelta = info.updateMode !== "full";
    var sizeTxt = info.patchSizeBytes ? (" · " + fmtBytes(info.patchSizeBytes)) : "";
    if ($("#uinstTitleLabel")) $("#uinstTitleLabel").textContent = "CogniTara Studio Updated";
    if ($("#uinstVerPill")) {
      $("#uinstVerPill").textContent = fromVer && fromVer !== toVer ? ("v" + fromVer + " → v" + toVer) : ("v" + toVer);
    }
    if ($("#uinstFinishSub")) {
      $("#uinstFinishSub").textContent = fromVer && fromVer !== toVer
        ? ("Updated cleanly from v" + fromVer + " to v" + toVer + ". Everything is ready for exams.")
        : ("Updated to CogniTara Studio v" + toVer + " successfully.");
    }
    if ($("#uinstSumVer")) {
      $("#uinstSumVer").textContent = "v" + toVer + (isDelta ? (" (Fast delta patch" + sizeTxt + ")") : (" (Full package" + sizeTxt + ")"));
    }
    if ($("#uinstSumDir")) {
      $("#uinstSumDir").textContent = info.installDir || "C:\\Program Files\\CogniTara Studio";
    }
    if ($("#uinstSumData")) {
      var dataPath = info.dataDir || "C:\\ProgramData\\CogniTara";
      $("#uinstSumData").textContent = dataPath + " (preserved)";
    }
    showInstallCardStage("finish");
  }

  function cleanRendererUpdateError(raw) {
    var txt = String(raw || "").replace(/#<\s*CLIXML\b/gi, "").replace(/<Objs[\s\S]*?<\/Objs>/gi, "").replace(/<\/?[A-Za-z][A-Za-z0-9:_-]*(?:\s[^>]*)?>/g, " ").replace(/\s+/g, " ").trim();
    return txt || "Windows blocked the background update helper. Click Install via Setup to complete the update.";
  }

  function showInstallErrorCard(errMsg, upd) {
    var fromVer = (upd && upd.currentVersion) || state.version;
    var toVer = (upd && upd.availableVersion) || "";
    if ($("#uinstTitleLabel")) $("#uinstTitleLabel").textContent = "CogniTara Studio Update";
    if ($("#uinstVerPill")) {
      $("#uinstVerPill").textContent = toVer ? ("v" + fromVer + " → v" + toVer) : ("v" + fromVer);
    }
    if ($("#uinstErrDetail")) {
      $("#uinstErrDetail").textContent = cleanRendererUpdateError(errMsg);
    }
    showInstallCardStage("error");
  }

  function renderInstallOverlay(upd, immediateRing) {
    if (!upd) return;
    if (upd.status === "installing") {
      closeUpdateReminderModal();
      var banner = $("#autoUpdateBanner");
      if (banner) banner.hidden = true;
      var gate = $("#updateGateModal");
      if (gate) gate.hidden = true;

      var fromVer = upd.currentVersion || state.version;
      var toVer = upd.availableVersion || "";
      if ($("#uinstTitleLabel")) $("#uinstTitleLabel").textContent = "CogniTara Studio Update";
      if ($("#uinstVerPill")) {
        $("#uinstVerPill").textContent = toVer ? ("v" + fromVer + " → v" + toVer) : ("v" + fromVer);
      }
      var wasInstalling = uinstState.open && uinstState.stage === "installing";
      showInstallCardStage("installing");
      var pct = Math.max(4, Math.min(100, Number(upd.installPercent || 8)));
      if (!wasInstalling && !immediateRing) {
        uinstState.shown = 0;
        applyUinstRing(0);
      }
      setUinstTargetPercent(pct, Boolean(immediateRing));
      setUinstStep(
        upd.installStage || "Preparing update...",
        upd.installDetail || "Updating CogniTara Studio"
      );
      var foot = $("#uinstFootNote");
      if (foot) {
        foot.textContent = (upd.requiresElevation && pct >= 82)
          ? "Approve the Windows administrator prompt if shown. Studio will restart automatically."
          : "Please keep this window open until the update finishes.";
      }
      return;
    }

    if (upd.installError && uinstState.open && uinstState.stage === "installing") {
      showInstallErrorCard(upd.installError, upd);
      return;
    }

    if (uinstState.open && uinstState.stage === "installing") {
      closeInstallOverlay();
    }
  }

  function renderHighlightsList(ulEl, highlights, fallbackNotes) {
    if (!ulEl) return false;
    var items = Array.isArray(highlights) ? highlights.filter(function (x) { return x && x.text; }) : [];
    if (!items.length && fallbackNotes) {
      String(fallbackNotes).split(/\r?\n/).forEach(function (rawLine) {
        var clean = rawLine.replace(/^[-*•\s]+/, "").trim();
        if (!clean || clean.length < 4 || /^#/.test(clean)) return;
        var tag = /\bfix(ed|es)?\b|\bbug\b/i.test(clean) ? "fixed" : /\bnew\b|\badd(ed|s)?\b/i.test(clean) ? "new" : "improved";
        items.push({ tag: tag, text: clean.slice(0, 200) });
      });
    }
    if (!items.length) {
      ulEl.innerHTML = "";
      return false;
    }
    ulEl.innerHTML = items.slice(0, 8).map(function (item) {
      var rawTag = String(item.tag || item.type || item.kind || "").toLowerCase();
      var t = rawTag === "new" ? "new" : (rawTag === "fixed" || rawTag === "fix" || rawTag === "bugfix") ? "fixed" : "improved";
      var lbl = t === "new" ? "New" : t === "fixed" ? "Bug fix" : "Improved";
      return "<li><span class='upd-tag upd-tag--" + t + "'>" + lbl + "</span><span>" + esc(item.text) + "</span></li>";
    }).join("");
    return true;
  }

  function formatSizeBadgeText(upd) {
    if (!upd) return "";
    var sz = upd.patchSizeBytes || upd.total || 0;
    if (upd.updateMode === "delta") {
      return sz ? (fmtBytes(sz) + " fast patch") : "Fast delta patch";
    }
    if (upd.updateMode === "full") {
      return sz ? (fmtBytes(sz) + " full package") : "Full installer";
    }
    return sz ? fmtBytes(sz) : "In-app update";
  }

  function formatDownloadSpeedLine(upd) {
    if (!upd) return "";
    var parts = [];
    if (upd.bytesPerSecond && upd.bytesPerSecond > 0) {
      parts.push(fmtBytes(upd.bytesPerSecond) + "/s");
    }
    var eta = fmtEta(upd.transferred, upd.total, upd.bytesPerSecond);
    if (eta) parts.push(eta);
    return parts.join(" · ") || "Downloading...";
  }

  function closeUpdateReminderModal() {
    var modal = $("#updateReminderModal");
    if (modal) modal.hidden = true;
    if (state.updateState) renderAutoUpdateBanner(state.updateState);
  }

  function syncUpdateSheet(upd) {
    var modal = $("#updateReminderModal");
    if (!modal || !upd) return;
    var cur = upd.currentVersion || state.version;
    var ver = upd.availableVersion || "";
    var isDelta = upd.updateMode === "delta";
    var sizeBadgeTxt = formatSizeBadgeText(upd);

    if ($("#updRemKicker")) {
      $("#updRemKicker").textContent = ver ? ("v" + cur + " → v" + ver) : ("v" + cur);
    }
    if ($("#updRemSizeBadge")) {
      $("#updRemSizeBadge").textContent = sizeBadgeTxt;
      $("#updRemSizeBadge").hidden = !sizeBadgeTxt;
    }
    if ($("#updRemHeading")) {
      if (upd.status === "downloading") {
        $("#updRemHeading").textContent = "Downloading CogniTara Studio v" + ver;
      } else if (upd.status === "downloaded") {
        $("#updRemHeading").textContent = "Download verified · Install v" + ver;
      } else {
        $("#updRemHeading").textContent = upd.releaseTitle || ("CogniTara Studio v" + ver);
      }
    }
    if ($("#updRemSub")) {
      if (upd.status === "downloading") {
        $("#updRemSub").textContent = isDelta
          ? "Only changed app files are being downloaded. You can run this in the background and keep working."
          : "Downloading the verified update package. You can hide this window and keep working.";
      } else if (upd.status === "downloaded") {
        $("#updRemSub").textContent = isDelta
          ? "Delta patch verified with SHA-256. Click Install & restart to apply updated files cleanly without re-downloading the full app."
          : "Update package verified and ready. Click Install & restart to update CogniTara Studio cleanly.";
      } else if (upd.autoUpdateEnabled === false || state.settings.autoUpdate === false) {
        $("#updRemSub").textContent =
          "Automatic updates are turned off. Download now to receive the latest features, fixes, and security improvements.";
      } else {
        $("#updRemSub").textContent = isDelta
          ? "A lightweight delta patch is ready. Only changed files are downloaded and your exam database stays untouched."
          : "A newer version of CogniTara Studio is ready. Your exam records and local backups stay untouched.";
      }
    }

    var hasNotes = renderHighlightsList($("#updRemHighlights"), upd.releaseHighlights, upd.releaseNotes);
    if ($("#updRemHighlightsWrap")) $("#updRemHighlightsWrap").hidden = !hasNotes;
    if ($("#updRemHighlightsTitle") && ver) {
      $("#updRemHighlightsTitle").textContent = "What's new in v" + ver;
    }

    var progWrap = $("#updRemProgWrap");
    var progTitle = $("#updRemProgTitle");
    var progPct = $("#updRemProgPct");
    var bar = $("#updRemBar");
    var bytesStat = $("#updRemBytesStat");
    var speedStat = $("#updRemSpeedStat");
    var errEl = $("#updRemErr");
    var laterBtn = $("#updRemLaterBtn");
    var cancelBtn = $("#updRemCancelBtn");
    var bgBtn = $("#updRemBgBtn");
    var dlBtn = $("#updRemUpdateBtn");
    var dlLbl = $("#updRemUpdateLbl");
    var instBtn = $("#updRemInstallBtn");

    if (errEl) {
      var showErr = Boolean(upd.error && (upd.status === "error" || upd.status === "offline"));
      errEl.hidden = !showErr;
      errEl.textContent = showErr ? upd.error : "";
    }

    if (upd.status === "downloading") {
      var pct = Math.max(0, Math.min(100, Number(upd.percent || 0)));
      if (progWrap) progWrap.hidden = false;
      if (progTitle) progTitle.textContent = isDelta ? "Downloading small delta patch..." : "Downloading update package...";
      if (progPct) progPct.textContent = pct.toFixed(1) + "%";
      if (bar) bar.style.setProperty("--p", String(pct / 100));
      if (bytesStat) {
        bytesStat.textContent = upd.total
          ? (fmtBytes(upd.transferred) + " / " + fmtBytes(upd.total))
          : "Preparing download...";
      }
      if (speedStat) speedStat.textContent = formatDownloadSpeedLine(upd);
      if (laterBtn) laterBtn.hidden = true;
      if (cancelBtn) { cancelBtn.hidden = false; cancelBtn.disabled = false; }
      if (bgBtn) bgBtn.hidden = false;
      if (dlBtn) dlBtn.hidden = true;
      if (instBtn) instBtn.hidden = true;
    } else if (upd.status === "downloaded") {
      var finSz = upd.patchSizeBytes || upd.total || 0;
      if (progWrap) progWrap.hidden = false;
      if (progTitle) progTitle.textContent = "Verified and ready to install";
      if (progPct) progPct.textContent = "100%";
      if (bar) bar.style.setProperty("--p", "1");
      if (bytesStat) bytesStat.textContent = finSz ? (fmtBytes(finSz) + " verified (SHA-256)") : "Package verified";
      if (speedStat) speedStat.textContent = isDelta ? "In-place delta install" : "Ready";
      if (laterBtn) { laterBtn.hidden = false; laterBtn.textContent = "Later"; }
      if (cancelBtn) cancelBtn.hidden = true;
      if (bgBtn) bgBtn.hidden = true;
      if (dlBtn) dlBtn.hidden = true;
      if (instBtn) { instBtn.hidden = false; instBtn.disabled = false; }
    } else {
      if (progWrap) progWrap.hidden = true;
      if (laterBtn) { laterBtn.hidden = false; laterBtn.textContent = "Later"; }
      if (cancelBtn) cancelBtn.hidden = true;
      if (bgBtn) bgBtn.hidden = true;
      if (dlBtn) {
        dlBtn.hidden = false;
        dlBtn.disabled = false;
        if (dlLbl) {
          var btnSz = upd.patchSizeBytes ? (" (" + fmtBytes(upd.patchSizeBytes) + ")") : "";
          dlLbl.textContent = upd.status === "error" ? "Try download again" : ("Download update" + btnSz);
        }
      }
      if (instBtn) instBtn.hidden = true;
    }
  }

  function openUpdateReminderModal(upd) {
    var modal = $("#updateReminderModal");
    var data = upd || state.updateState;
    if (!modal || !data) return;
    if (data.status === "installing") {
      renderInstallOverlay(data);
      return;
    }
    syncUpdateSheet(data);
    modal.hidden = false;
    renderAutoUpdateBanner(data);
  }

  function renderForceUpdateGate(upd) {
    var gate = $("#updateGateModal");
    if (!gate) return;
    var isForced = Boolean(
      upd &&
      upd.forced &&
      upd.status !== "not-available" &&
      upd.status !== "installing" &&
      !uinstState.open
    );
    if (!isForced) {
      gate.hidden = true;
      return;
    }
    gate.hidden = false;
    var ver = upd.availableVersion || upd.minRequiredVersion || "";
    var isDelta = upd.updateMode === "delta";
    if ($("#updGateHeading")) $("#updGateHeading").textContent = "Update to v" + ver + " required";
    if ($("#updGateSizeBadge")) {
      var szTxt = formatSizeBadgeText(upd);
      $("#updGateSizeBadge").textContent = szTxt || "Required patch";
      $("#updGateSizeBadge").hidden = !szTxt;
    }
    if ($("#updGateReason")) {
      $("#updGateReason").textContent =
        upd.forceReason ||
        "CogniTara HQ requires updating to CogniTara Studio v" + ver + " before starting exams or using the server.";
    }
    if ($("#updGateCurVer")) $("#updGateCurVer").textContent = "v" + (upd.currentVersion || state.version);
    if ($("#updGateReqVer")) $("#updGateReqVer").textContent = "v" + ver;

    var hasNotes = renderHighlightsList($("#updGateHighlights"), upd.releaseHighlights, upd.releaseNotes);
    if ($("#updGateHighlightsWrap")) $("#updGateHighlightsWrap").hidden = !hasNotes;

    var progWrap = $("#updGateProgWrap");
    var progLbl = $("#updGateProgLabel");
    var progPct = $("#updGateProgPct");
    var bar = $("#updGateBar");
    var bytesStat = $("#updGateBytesStat");
    var speedStat = $("#updGateSpeedStat");
    var dlBtn = $("#updGateDownloadBtn");
    var dlLbl = $("#updGateDownloadLbl");
    var cancelBtn = $("#updGateCancelBtn");
    var instBtn = $("#updGateInstallBtn");
    var errEl = $("#updGateErr");

    if (errEl) {
      var showErr = Boolean(upd.error && (upd.status === "error" || upd.status === "offline"));
      errEl.hidden = !showErr;
      errEl.textContent = showErr ? upd.error : "";
    }

    if (upd.status === "downloading") {
      var pct = Math.max(0, Math.min(100, Number(upd.percent || 0)));
      if (progWrap) progWrap.hidden = false;
      if (progLbl) progLbl.textContent = isDelta ? ("Downloading delta patch v" + ver + "...") : ("Downloading update v" + ver + "...");
      if (progPct) progPct.textContent = pct.toFixed(1) + "%";
      if (bar) bar.style.setProperty("--p", String(pct / 100));
      if (bytesStat) bytesStat.textContent = upd.total ? (fmtBytes(upd.transferred) + " / " + fmtBytes(upd.total)) : "Connecting...";
      if (speedStat) speedStat.textContent = formatDownloadSpeedLine(upd);
      if (dlBtn) dlBtn.hidden = true;
      if (cancelBtn) { cancelBtn.hidden = false; cancelBtn.disabled = false; }
      if (instBtn) instBtn.hidden = true;
    } else if (upd.status === "downloaded") {
      var doneSize = upd.patchSizeBytes || upd.total || 0;
      if (progWrap) progWrap.hidden = false;
      if (progLbl) progLbl.textContent = "v" + ver + " verified and ready to install";
      if (progPct) progPct.textContent = "100%";
      if (bar) bar.style.setProperty("--p", "1");
      if (bytesStat) bytesStat.textContent = doneSize ? (fmtBytes(doneSize) + " verified") : "Package verified";
      if (speedStat) speedStat.textContent = isDelta ? "Fast delta install" : "Ready";
      if (dlBtn) dlBtn.hidden = true;
      if (cancelBtn) cancelBtn.hidden = true;
      if (instBtn) { instBtn.hidden = false; instBtn.disabled = false; }
    } else {
      if (progWrap) progWrap.hidden = true;
      if (dlBtn) {
        dlBtn.hidden = false;
        dlBtn.disabled = false;
        if (dlLbl) {
          var gSz = upd.patchSizeBytes ? (" (" + fmtBytes(upd.patchSizeBytes) + ")") : "";
          dlLbl.textContent = upd.status === "error" ? "Try download again" : ("Download update" + gSz);
        }
      }
      if (cancelBtn) cancelBtn.hidden = true;
      if (instBtn) instBtn.hidden = true;
    }
  }

  function renderAutoUpdateBanner(upd) {
    var banner = $("#autoUpdateBanner");
    if (!banner) return;
    var sheet = $("#updateReminderModal");
    var sheetOpen = Boolean(sheet && !sheet.hidden);
    var dismissKey = upd ? ((upd.availableVersion || "") + ":" + (upd.status || "")) : "";
    var isDismissed = Boolean(dockDismissedForKey && dockDismissedForKey === dismissKey);
    var inSettings = state.activeView === "settings" && !$("#settingsUpdatesSection").classList.contains("is-away");
    var inAppMode = state.mode === "app";

    var showDock = Boolean(
      upd &&
      inAppMode &&
      !upd.forced &&
      !uinstState.open &&
      !sheetOpen &&
      !inSettings &&
      !isDismissed &&
      (upd.status === "downloading" || upd.status === "downloaded")
    );

    if (!showDock) {
      banner.hidden = true;
      return;
    }

    banner.hidden = false;
    var ver = upd.availableVersion || "";
    var isDone = upd.status === "downloaded";
    var isDelta = upd.updateMode === "delta";
    var pct = isDone ? 100 : Math.max(0, Math.min(100, Number(upd.percent || 0)));

    banner.dataset.ready = isDone ? "1" : "0";
    if ($("#autoUpdVerPill")) $("#autoUpdVerPill").textContent = "v" + ver;

    if (isDone) {
      var readySize = upd.patchSizeBytes || upd.total || 0;
      if ($("#autoUpdTitle")) $("#autoUpdTitle").textContent = "Update ready";
      if ($("#autoUpdPct")) $("#autoUpdPct").textContent = "100%";
      if ($("#autoUpdSub")) {
        $("#autoUpdSub").textContent = isDelta
          ? "Verified delta patch ready. Installs on restart."
          : "Verified update package ready to install.";
      }
      if ($("#autoUpdBar")) $("#autoUpdBar").style.setProperty("--p", "1");
      if ($("#autoUpdMeta")) {
        $("#autoUpdMeta").textContent = readySize ? (fmtBytes(readySize) + " · Verified") : "Verified · Ready";
      }
      if ($("#autoUpdCancelBtn")) $("#autoUpdCancelBtn").hidden = true;
      if ($("#autoUpdDetailsBtn")) $("#autoUpdDetailsBtn").textContent = "Details";
      if ($("#autoUpdInstallBtn")) { $("#autoUpdInstallBtn").hidden = false; $("#autoUpdInstallBtn").disabled = false; }
    } else {
      if ($("#autoUpdTitle")) $("#autoUpdTitle").textContent = "Downloading update";
      if ($("#autoUpdPct")) $("#autoUpdPct").textContent = Math.round(pct) + "%";
      if ($("#autoUpdSub")) {
        $("#autoUpdSub").textContent = isDelta
          ? "Small delta patch downloading in background."
          : "Update package downloading in background.";
      }
      if ($("#autoUpdBar")) $("#autoUpdBar").style.setProperty("--p", String(pct / 100));
      if ($("#autoUpdMeta")) {
        var bytesPart = upd.total ? (fmtBytes(upd.transferred) + " / " + fmtBytes(upd.total)) : "Connecting...";
        var speedOnly = (upd.bytesPerSecond && upd.bytesPerSecond > 0) ? (fmtBytes(upd.bytesPerSecond) + "/s") : "";
        var etaOnly = fmtEta(upd.transferred, upd.total, upd.bytesPerSecond);
        var metaParts = [bytesPart];
        if (speedOnly) metaParts.push(speedOnly);
        if (etaOnly && (metaParts.join(" · ") + " · " + etaOnly).length <= 30) metaParts.push(etaOnly);
        $("#autoUpdMeta").textContent = metaParts.join(" · ");
      }
      if ($("#autoUpdCancelBtn")) { $("#autoUpdCancelBtn").hidden = false; $("#autoUpdCancelBtn").disabled = false; }
      if ($("#autoUpdDetailsBtn")) $("#autoUpdDetailsBtn").textContent = "Details";
      if ($("#autoUpdInstallBtn")) $("#autoUpdInstallBtn").hidden = true;
    }
  }

  function renderUpdateState(upd) {
    if (!upd) return;
    state.updateState = upd;
    $("#settingsUpdatesSection").dataset.phase=upd.status||"idle";
    $("#updateBadge").hidden = !upd.status || upd.status === "idle";
    $("#updateBadge").textContent = ({checking:"Checking…",available:"Available",downloading:"Downloading",downloaded:"Ready to install",installing:"Installing",offline:"Offline",error:"Needs attention","not-available":"Up to date"})[upd.status] || "Studio";
    $("#updateTime").textContent = upd.checkedAt ? "Last check · " + new Date(upd.checkedAt).toLocaleString([], {day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}) : "";
    if (upd.status === "downloading") $("#updTrackWrap").setAttribute("aria-valuenow",Math.round(upd.percent || 0));
    else $("#updTrackWrap").removeAttribute("aria-valuenow");
    var sub = $("#updSubtitle");
    var box = $("#updBox");
    var title = $("#updStateTitle");
    if ($("#updBox")) $("#updBox").dataset.phase = upd.status;
    if (title) title.setAttribute("role","status");
    var verPill = $("#updVersionPill");
    var modeDesc = $("#updModeDesc");
    var meta = $("#updProgressMeta");
    var meterPanel = $("#updMeterPanel");
    var bar = $("#updBar");
    var bytesStat = $("#updBytesStat");
    var speedStat = $("#updSpeedStat");
    var inlineErr = $("#updInlineErr");
    var cancelBtn = $("#updCancelBtn");
    var dlBtn = $("#updDownloadBtn");
    var dlLbl = $("#updDownloadBtnLbl");
    var instBtn = $("#updInstallBtn");
    var notes = $("#updReleaseNotes");
    var checkBtn = $("#setCheckUpdateBtn");
    var tbBtn = $("#tbUpdateBtn");
    var tbLbl = $("#tbUpdateLabel");
    var tbRingBar = $("#tbUpdateRingBar");

    var curVer = upd.currentVersion || state.version;
    var availVer = upd.availableVersion || "";
    var isDelta = upd.updateMode === "delta";

    if (upd.currentVersion) {
      state.version = upd.currentVersion;
      if ($("#aboutVersion")) $("#aboutVersion").textContent = "CogniTara Studio " + upd.currentVersion;
    }

    if (checkBtn) {
      checkBtn.disabled = upd.status === "checking" || upd.status === "downloading" || upd.status === "installing";
    }

    var hasHighlights = renderHighlightsList($("#updHighlightsList"), upd.releaseHighlights, upd.releaseNotes);
    if ($("#updHighlightsWrap")) $("#updHighlightsWrap").hidden = !hasHighlights;
    if ($("#updHighlightsTitle") && availVer) {
      $("#updHighlightsTitle").textContent = "What's new in v" + availVer;
    }

    if (verPill) {
      verPill.textContent = availVer ? ("v" + curVer + " → v" + availVer) : ("v" + curVer);
    }
    if (inlineErr) {
      var hasErrText = Boolean(upd.error && (upd.status === "error" || upd.status === "offline"));
      inlineErr.hidden = !hasErrText && !(upd.status === "downloaded" && upd.installError);
      inlineErr.textContent = hasErrText ? upd.error : upd.installError || "";
    }

    var deltaSizeLabel = upd.patchSizeBytes ? fmtBytes(upd.patchSizeBytes) : "";

    if (upd.status === "checking") {
      if (sub) sub.textContent = "Checking GitHub Releases and CogniTara HQ for updates...";
      if (box) box.hidden = true;
      if (tbBtn) tbBtn.hidden = true;
    } else if (upd.status === "available") {
      if (sub) {
        sub.textContent =
          "Version " + availVer + " is available" +
          (deltaSizeLabel ? (" (" + deltaSizeLabel + " delta patch).") : ".");
      }
      if (box) box.hidden = false;
      if (title) title.textContent = upd.releaseTitle || ("CogniTara Studio " + availVer);
      if (modeDesc) {
        modeDesc.textContent = isDelta
          ? ("Fast delta patch" + (deltaSizeLabel ? (" (" + deltaSizeLabel + ")") : "") + ". Only changed app files are downloaded.")
          : "Verified in-app update package. Your exam records stay untouched.";
      }
      if (meta) {
        meta.dataset.ready = "0";
        meta.textContent = upd.forced
          ? (deltaSizeLabel ? ("Required · " + deltaSizeLabel) : "Required")
          : (deltaSizeLabel ? (deltaSizeLabel + " · Delta") : "Available");
      }
      if (meterPanel) meterPanel.hidden = true;
      if (bar) bar.style.setProperty("--p", "0");
      if (cancelBtn) cancelBtn.hidden = true;
      if (dlBtn) {
        dlBtn.hidden = false;
        dlBtn.disabled = false;
        if (dlLbl) dlLbl.textContent = deltaSizeLabel ? ("Download (" + deltaSizeLabel + ")") : "Download update";
      }
      if (instBtn) instBtn.hidden = true;
      if (notes) notes.textContent = "Your exam database, licence vault, and backups remain untouched.";
      if (tbBtn) {
        tbBtn.hidden = false;
        tbBtn.dataset.state = "available";
        tbBtn.title = "Open CogniTara Studio v" + availVer + " update";
      }
      if (tbLbl) tbLbl.textContent = upd.forced ? ("Required v" + availVer) : ("Update v" + availVer);
    } else if (upd.status === "downloading") {
      var pct = Math.max(0, Math.min(100, Number(upd.percent || 0)));
      if (sub) sub.textContent = (isDelta ? "Downloading changes for v" : "Downloading update for v") + availVer + "...";
      if (box) box.hidden = false;
      if (title) title.textContent = "Downloading CogniTara Studio v" + availVer;
      if (modeDesc) {
        modeDesc.textContent = isDelta
          ? "Only changed app files are being downloaded. You can keep using Studio."
          : "Downloading verified update package in the background.";
      }
      if (meta) {
        meta.dataset.ready = "0";
        meta.textContent = pct.toFixed(1) + "%";
      }
      if (meterPanel) meterPanel.hidden = false;
      if (bar) bar.style.setProperty("--p", String(pct / 100));
      if (bytesStat) {
        bytesStat.textContent = upd.total ? (fmtBytes(upd.transferred) + " / " + fmtBytes(upd.total)) : "Preparing download...";
      }
      if (speedStat) speedStat.textContent = formatDownloadSpeedLine(upd);
      if (cancelBtn) { cancelBtn.hidden = false; cancelBtn.disabled = false; }
      if (dlBtn) dlBtn.hidden = true;
      if (instBtn) instBtn.hidden = true;
      if (notes) notes.textContent = "Single verified download. No full-app re-download after completion.";
      if (tbBtn) {
        tbBtn.hidden = false;
        tbBtn.dataset.state = "downloading";
        tbBtn.title = "Downloading v" + availVer + " (" + Math.round(pct) + "%)";
      }
      if (tbRingBar) tbRingBar.style.strokeDashoffset = (TB_RING_C * (1 - pct / 100)).toFixed(2);
      if (tbLbl) tbLbl.textContent = "Updating " + Math.round(pct) + "%";
    } else if (upd.status === "downloaded") {
      var finBytes = upd.patchSizeBytes || upd.total || 0;
      var finSize = finBytes ? (" (" + fmtBytes(finBytes) + ")") : "";
      if (sub) sub.textContent = "Version " + availVer + finSize + " verified and ready to install.";
      if (box) box.hidden = false;
      if (title) title.textContent = "Download verified · Install v" + availVer;
      if (modeDesc) {
        modeDesc.textContent = isDelta
          ? "SHA-256 verified delta patch. Installs cleanly without re-downloading the app."
          : "Verified update package ready for restart.";
      }
      if (meta) {
        meta.dataset.ready = "1";
        meta.textContent = "Ready";
      }
      if (meterPanel) meterPanel.hidden = false;
      if (bar) bar.style.setProperty("--p", "1");
      if (bytesStat) bytesStat.textContent = finBytes ? (fmtBytes(finBytes) + " / " + fmtBytes(finBytes)) : "Download complete";
      if (speedStat) speedStat.textContent = "Verified (SHA-256)";
      if (cancelBtn) cancelBtn.hidden = true;
      if (dlBtn) dlBtn.hidden = true;
      if (instBtn) { instBtn.hidden = false; instBtn.disabled = false; }
      if (notes) notes.textContent = "Stops the local exam server safely, applies changed files, and relaunches Studio.";
      if (tbBtn) {
        tbBtn.hidden = false;
        tbBtn.dataset.state = "ready";
        tbBtn.title = "CogniTara Studio v" + availVer + " is ready to install";
      }
      if (tbLbl) tbLbl.textContent = "Install v" + availVer;
    } else if (upd.status === "installing") {
      if (sub) sub.textContent = "Installing CogniTara Studio v" + availVer + "...";
      if (box) box.hidden = false;
      if (meta) { meta.dataset.ready = "0"; meta.textContent = Math.round(Number(upd.installPercent || 0)) + "%"; }
      if (cancelBtn) cancelBtn.hidden = true;
      if (dlBtn) dlBtn.hidden = true;
      if (instBtn) instBtn.hidden = true;
      if (tbBtn) {
        tbBtn.hidden = false;
        tbBtn.dataset.state = "downloading";
        if (tbRingBar) tbRingBar.style.strokeDashoffset = (TB_RING_C * (1 - Number(upd.installPercent || 0) / 100)).toFixed(2);
      }
      if (tbLbl) tbLbl.textContent = "Installing " + Math.round(Number(upd.installPercent || 0)) + "%";
    } else if (upd.status === "not-available") {
      if (sub) sub.textContent = "You're up to date (v" + curVer + ").";
      if (box) box.hidden = true;
      if (tbBtn) tbBtn.hidden = true;
    } else if (upd.status === "offline") {
      if (sub) sub.textContent = upd.error || "Offline. Will check automatically when internet returns.";
      if (box) box.hidden = true;
      if (tbBtn) tbBtn.hidden = true;
    } else if (upd.status === "error") {
      if (sub) sub.textContent = "Update unavailable. " + (upd.error || "Unable to reach release feed.");
      if (availVer && box) {
        box.hidden = false;
        if (title) title.textContent = "Could not download v" + availVer;
        if (modeDesc) modeDesc.textContent = "Retry the download below or check your internet connection.";
        if (meta) { meta.dataset.ready = "0"; meta.textContent = "Retry"; }
        if (meterPanel) meterPanel.hidden = true;
        if (cancelBtn) cancelBtn.hidden = true;
        if (dlBtn) {
          dlBtn.hidden = false;
          dlBtn.disabled = false;
          if (dlLbl) dlLbl.textContent = "Try download again";
        }
        if (instBtn) instBtn.hidden = true;
      } else if (box) {
        box.hidden = true;
      }
      if (tbBtn) tbBtn.hidden = !availVer;
    }

    // Keep Portrait Installation Card synced first (closes sheet/dock/gate when installing)
    renderInstallOverlay(upd);

    // If the unified Update Sheet is currently open, update its inline progress/buttons seamlessly
    var modal = $("#updateReminderModal");
    if (modal && !modal.hidden) {
      if (upd.forced || upd.status === "installing" || upd.status === "not-available") {
        modal.hidden = true;
      } else {
        syncUpdateSheet(upd);
      }
    }

    renderAutoUpdateBanner(upd);
    renderForceUpdateGate(upd);

    // Pop up unified Update Sheet for school management if Auto-Update is OFF and update is non-forced
    var autoOff = upd.autoUpdateEnabled === false || state.settings.autoUpdate === false;
    if (!upd.forced && autoOff && upd.status === "available" && availVer && remindedUpdateVersion !== availVer) {
      remindedUpdateVersion = availVer;
      openUpdateReminderModal(upd);
    }
  }

  async function triggerUpdateDownload(btnEl) {
    if (btnEl) btnEl.disabled = true;
    dockDismissedForKey = null;
    if (!bridge) {
      var base = state.updateState || {
        currentVersion: "2.10.3",
        availableVersion: "2.28.2",
        releaseTitle: "CogniTara Studio 2.28.2",
        updateMode: "delta",
        patchSizeBytes: 5.1 * 1024 * 1024
      };
      renderUpdateState(Object.assign({}, base, {
        status: "downloading",
        updateMode: "delta",
        patchSizeBytes: base.patchSizeBytes || (5.1 * 1024 * 1024),
        autoUpdating: true,
        percent: 58.4,
        bytesPerSecond: 2.6 * 1024 * 1024,
        transferred: 3.0 * 1024 * 1024,
        total: base.patchSizeBytes || (5.1 * 1024 * 1024),
        error: undefined
      }));
      return;
    }
    var res = await bridge.downloadUpdate().catch(function () { return null; });
    if (res && res.state) renderUpdateState(res.state);
    else if (btnEl) btnEl.disabled = false;
  }

  async function triggerUpdateCancel() {
    if (!bridge) {
      if (state.updateState) {
        renderUpdateState(Object.assign({}, state.updateState, {
          status: "available",
          percent: 0,
          transferred: 0,
          bytesPerSecond: 0,
          autoUpdating: false
        }));
      }
      toast("Update download canceled");
      return;
    }
    if (bridge.cancelUpdateDownload) {
      var res = await bridge.cancelUpdateDownload().catch(function () { return null; });
      if (res && res.state) renderUpdateState(res.state);
      toast("Update download canceled");
    }
  }

  function runDemoInstallSequence() {
    uinstDemoTimers.forEach(clearTimeout);
    uinstDemoTimers = [];
    var base = Object.assign({
      currentVersion: "2.10.3",
      availableVersion: "2.28.2",
      updateMode: "delta",
      patchSizeBytes: 5.1 * 1024 * 1024
    }, state.updateState || {});
    var timeline = [
      [0, 10, "Preparing update...", "Checking files and verifying backup safety"],
      [550, 24, "Stopping local exam server...", "Closing active connections cleanly"],
      [1150, 42, "Extracting delta patch...", "Unpacking 5.1 MB updated application files"],
      [1850, 68, "Verifying file integrity...", "Checking SHA-256 checksums (24 / 36 files)"],
      [2550, 88, "Applying updated files...", "Updating desktop shell without touching exam data"],
      [3250, 96, "Relaunching CogniTara Studio...", "Starting CogniTara Studio v" + base.availableVersion]
    ];
    timeline.forEach(function (step) {
      uinstDemoTimers.push(setTimeout(function () {
        renderUpdateState(Object.assign({}, base, {
          status: "installing",
          installPercent: step[1],
          installStage: step[2],
          installDetail: step[3]
        }));
      }, REDUCED ? 0 : step[0]));
    });
    uinstDemoTimers.push(setTimeout(function () {
      showRecentUpdateFinishCard({
        fromVersion: base.currentVersion || "2.10.3",
        toVersion: base.availableVersion || "2.28.2",
        installDir: "C:\\Program Files\\CogniTara Studio",
        dataDir: "C:\\ProgramData\\CogniTara",
        updateMode: base.updateMode || "delta",
        patchSizeBytes: base.patchSizeBytes || (5.1 * 1024 * 1024),
        completedAt: Date.now()
      });
    }, REDUCED ? 60 : 3950));
  }

  async function triggerUpdateInstall(btnEl) {
    if (btnEl) btnEl.disabled = true;
    if (!bridge) {
      runDemoInstallSequence();
      return;
    }
    var res = await bridge.installUpdateNow().catch(function (err) {
      return { ok: false, error: err && err.message ? err.message : "Could not start installer" };
    });
    if (res && res.canceled) {
      if (btnEl) btnEl.disabled = false;
      toast("Update postponed while exams are running");
    } else if (!res || !res.ok) {
      if (btnEl) btnEl.disabled = false;
      if (uinstState.open) {
        showInstallErrorCard((res && res.error) || "Could not start the update installer.", state.updateState);
      } else {
        toast((res && res.error) || "Could not start installer yet");
      }
    }
  }

  if ($("#setCheckUpdateBtn")) {
    $("#setCheckUpdateBtn").addEventListener("click", async function () {
      dockDismissedForKey = null;
      if (!bridge) {
        renderUpdateState({
          status: "not-available",
          currentVersion: state.version,
          availableVersion: state.version,
          percent: 0
        });
        toast("You are running the latest version (" + state.version + ")");
        return;
      }
      var st = await bridge.checkForUpdates().catch(function () { return null; });
      if (st) renderUpdateState(st);
      if (st && st.status === "not-available") toast("CogniTara Studio is up to date");
      else if (st && st.status === "available") toast("Update v" + st.availableVersion + " is available");
      else if (st && st.status === "offline") toast("You are offline. Connect to check for updates.");
    });
  }

  if ($("#updDownloadBtn")) $("#updDownloadBtn").addEventListener("click", function () { triggerUpdateDownload(this); });
  if ($("#updCancelBtn")) $("#updCancelBtn").addEventListener("click", function () { triggerUpdateCancel(); });
  if ($("#updInstallBtn")) $("#updInstallBtn").addEventListener("click", function () { triggerUpdateInstall(this); });

  if ($("#autoUpdInstallBtn")) $("#autoUpdInstallBtn").addEventListener("click", function () { triggerUpdateInstall(this); });
  if ($("#autoUpdCancelBtn")) $("#autoUpdCancelBtn").addEventListener("click", function () { triggerUpdateCancel(); });
  if ($("#autoUpdDetailsBtn")) {
    $("#autoUpdDetailsBtn").addEventListener("click", function () {
      openUpdateReminderModal(state.updateState);
    });
  }
  if ($("#autoUpdHideBtn")) {
    $("#autoUpdHideBtn").addEventListener("click", function () {
      if (state.updateState) {
        dockDismissedForKey = (state.updateState.availableVersion || "") + ":" + (state.updateState.status || "");
      }
      renderAutoUpdateBanner(state.updateState);
      toast("Update running in the titlebar");
    });
  }

  if ($("#updRemClose")) $("#updRemClose").addEventListener("click", closeUpdateReminderModal);
  if ($("#updRemLaterBtn")) $("#updRemLaterBtn").addEventListener("click", closeUpdateReminderModal);
  if ($("#updRemBgBtn")) $("#updRemBgBtn").addEventListener("click", function () {
    dockDismissedForKey = null;
    closeUpdateReminderModal();
  });
  if ($("#updRemCancelBtn")) $("#updRemCancelBtn").addEventListener("click", function () { triggerUpdateCancel(); });
  if ($("#updateReminderModal")) {
    $("#updateReminderModal").addEventListener("click", function (e) {
      if (e.target === $("#updateReminderModal")) closeUpdateReminderModal();
    });
  }
  if ($("#updRemUpdateBtn")) {
    $("#updRemUpdateBtn").addEventListener("click", function () {
      triggerUpdateDownload(this);
    });
  }
  if ($("#updRemInstallBtn")) {
    $("#updRemInstallBtn").addEventListener("click", function () {
      triggerUpdateInstall(this);
    });
  }

  if ($("#updGateDownloadBtn")) $("#updGateDownloadBtn").addEventListener("click", function () { triggerUpdateDownload(this); });
  if ($("#updGateCancelBtn")) $("#updGateCancelBtn").addEventListener("click", function () { triggerUpdateCancel(); });
  if ($("#updGateInstallBtn")) $("#updGateInstallBtn").addEventListener("click", function () { triggerUpdateInstall(this); });
  if ($("#updGateManualLink")) {
    $("#updGateManualLink").addEventListener("click", function (e) {
      e.preventDefault();
      var url = (state.updateState && state.updateState.downloadUrl) || "https://cognitara.net/download";
      openExternalUrl(url);
    });
  }

  if ($("#tbUpdateBtn")) {
    $("#tbUpdateBtn").addEventListener("click", function () {
      dockDismissedForKey = null;
      if (state.updateState && state.updateState.status === "installing") {
        renderInstallOverlay(state.updateState);
        return;
      }
      openUpdateReminderModal(state.updateState);
    });
  }

  if ($("#uinstTips")) {
    $("#uinstTips").addEventListener("click", function () {
      showUinstTip(uinstState.tipIdx + 1);
      startUinstTips();
    });
  }
  if ($("#uinstFinishContinueBtn")) {
    $("#uinstFinishContinueBtn").addEventListener("click", closeInstallOverlay);
  }
  if ($("#uinstFinishNotesBtn")) {
    $("#uinstFinishNotesBtn").addEventListener("click", function () {
      openExternalUrl("https://cognitara.net/changelogs");
    });
  }
  async function triggerInstallViaSetup(btnEl) {
    if (btnEl) btnEl.disabled = true;
    if (!bridge || typeof bridge.installViaSetup !== "function") {
      var fallbackUrl = (state.updateState && state.updateState.downloadUrl) || "https://cognitara.net/download";
      openExternalUrl(fallbackUrl);
      if (btnEl) btnEl.disabled = false;
      return;
    }
    var res = await bridge.installViaSetup().catch(function (err) {
      return { ok: false, error: err && err.message ? err.message : "Could not download Setup installer" };
    });
    if (btnEl) btnEl.disabled = false;
    if (res && res.canceled) {
      toast("Update postponed while exams are running");
    } else if (!res || !res.ok) {
      showInstallErrorCard((res && res.error) || "Could not launch CogniTara Studio Setup.", state.updateState);
    }
  }

  if ($("#uinstErrCloseBtn")) {
    $("#uinstErrCloseBtn").addEventListener("click", closeInstallOverlay);
  }
  if ($("#uinstErrSetupBtn")) {
    $("#uinstErrSetupBtn").addEventListener("click", function () {
      triggerInstallViaSetup(this);
    });
  }
  if ($("#uinstErrRetryBtn")) {
    $("#uinstErrRetryBtn").addEventListener("click", function () {
      triggerUpdateInstall(this);
    });
  }
  if ($("#uinstErrCopyBtn")) {
    $("#uinstErrCopyBtn").addEventListener("click", function () {
      var txt = ($("#uinstErrDetail") && $("#uinstErrDetail").textContent) || "";
      if (txt && navigator.clipboard) {
        navigator.clipboard.writeText(txt).then(function () { toast("Error details copied"); }).catch(function () {});
      }
    });
  }

  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    var rem = $("#updateReminderModal");
    if (rem && !rem.hidden) {
      closeUpdateReminderModal();
      return;
    }
    if (uinstState.open && uinstState.stage !== "installing") {
      closeInstallOverlay();
    }
  });

  /* ------------------------------------------------------------------ Settings: Report an Error -> CogniTara HQ */
  const reportText = $("#errReportDesc");
  reportText.addEventListener("input", () => {
    $("#reportLength").textContent = reportText.value.length + " / 3000";
  });
  if ($("#errReportForm")) {
    $("#errReportForm").addEventListener("submit", async function (e) {
      e.preventDefault();
      var errEl = $("#errReportErr"), okEl = $("#errReportOk");
      if (errEl) { errEl.hidden = true; errEl.textContent = ""; }
      if (okEl) { okEl.hidden = true; okEl.textContent = ""; }

      var subject = ($("#errReportSubject") ? $("#errReportSubject").value : "").trim();
      var desc = ($("#errReportDesc") ? $("#errReportDesc").value : "").trim();
      var cat = $("#errReportCat") ? $("#errReportCat").value : "bug";
      var includeDiag = $("#errReportDiag") ? Boolean($("#errReportDiag").checked) : true;

      if (subject.length < 3 || desc.length < 8) {
        if (errEl) {
          errEl.textContent = "Please enter a short subject and describe what happened (at least 8 characters).";
          errEl.hidden = false;
        }
        return;
      }

      var btn = $("#errReportSubmitBtn");
      var orig = btn.textContent;
      btn.disabled = true;
      btn.textContent = "Sending report...";
      try {
        var res = bridge && bridge.submitErrorReport
          ? await bridge.submitErrorReport({
              category: cat,
              subject: subject,
              description: desc,
              include_diagnostics: includeDiag
            })
          : { ok: true, report_id: "ERR-290-DEMO", message: "Error report received by CogniTara HQ." };

        if (res && res.ok) {
          if ($("#errReportSubject")) $("#errReportSubject").value = "";
          if ($("#errReportDesc")) $("#errReportDesc").value = "";
          $("#reportLength").textContent = "0 / 3000";
          toast("Report sent" + (res.report_id ? " · " + res.report_id : ""), "success");
          logEvent("server", "ok", "i-alert", "<b>Error report submitted</b> to CogniTara HQ");
        } else {
          if (errEl) {
            errEl.textContent = (res && (res.message || res.error)) || "Could not send error report. Check your internet connection.";
            errEl.hidden = false;
          }
        }
      } finally {
        btn.disabled = false;
        btn.textContent = orig;
      }
    });
  }

  /* ------------------------------------------------------------------ CogniTara Cloud Account */
  function setCloudMsg(errText, okText) {
    if (errText || okText) toast(errText || okText, errText ? "error" : "success");
  }

  var lastRenderedCloudKey = null;
  function renderCloudAccount(session) {
    state.cloudAccount = session || { signedIn: false, offline: false, cloudUrl: "https://cognitara.net" };
    var s = state.cloudAccount;
    var nextKey = s.signedIn && s.user ? String(s.user.id || s.user.email || "") + "|" + String((s.school && s.school.id) || "") : "";
    if (!s.signedIn || (lastRenderedCloudKey !== null && lastRenderedCloudKey !== nextKey)) {
      state.cloudBackups = [];
      state.onlinePortal = null;
      if ($("#opSchoolCode") && !s.signedIn) {
        $("#opSchoolCode").textContent = "—";
      }
    }
    lastRenderedCloudKey = nextKey;
    var title = $("#cloudStatusTitle");
    var sub = $("#cloudStatusSub");
    var openBtn = $("#cloudOpenBtn");
    var syncBtn = $("#cloudSyncBtn");

    if (s.signedIn && s.user) {
      var pillClass = s.offline ? "cloud-pill cloud-pill--offline" : "cloud-pill cloud-pill--online";
      var pillText = s.offline ? "Offline · Cached" : "Online · Synced";
      var schoolLabel = (s.school && s.school.school_name) || state.school.school_name;
      if (title) title.innerHTML = esc(schoolLabel) + " <span class='" + pillClass + "' id='cloudStatusPill'>" + pillText + "</span>";
      if (sub) sub.textContent = (s.user.email || "") + " · Synced with CogniTara Cloud";
      if (openBtn) { openBtn.textContent = "Manage account"; openBtn.className = "btn btn--ghost btn--sm"; }
      if (syncBtn) syncBtn.hidden = false;

      if ($("#cloudSignedInPane")) $("#cloudSignedInPane").hidden = false;
      if ($("#cloudAuthPane")) $("#cloudAuthPane").hidden = true;
      if ($("#cloudHeaderActions")) $("#cloudHeaderActions").hidden = false;
      if ($("#cmCrest")) $("#cmCrest").textContent = initials(schoolLabel);
      if ($("#cmSchool")) $("#cmSchool").textContent = schoolLabel;
      if ($("#cmUserMeta")) {
        var syncLabel = s.offline
          ? "Offline cache"
          : ("Synced " + (s.lastSyncedAt ? fmtDateTime(Math.floor(s.lastSyncedAt / 1000)) : "just now"));
        $("#cmUserMeta").textContent = (s.user.email || "") + " · " + syncLabel;
      }
      if ($("#cmLicCount")) {
        var activeCount = Array.isArray(s.licenses)
          ? s.licenses.filter(function (l) { return String(l.status || "").toLowerCase() === "active"; }).length
          : 0;
        $("#cmLicCount").textContent = activeCount > 0 ? (activeCount + " active licence" + (activeCount === 1 ? "" : "s")) : "Licence";
      }
      if ($("#opSchoolCode") && s.school && s.school.school_code && !state.onlinePortal) {
        $("#opSchoolCode").textContent = s.school.school_code;
      }
      if ($("#fbRevName") && !$("#fbRevName").value.trim() && schoolLabel) {
        $("#fbRevName").value = schoolLabel;
      }
    } else {
      if (title) title.innerHTML = "Not signed in <span class='cloud-pill cloud-pill--guest' id='cloudStatusPill'>Offline only</span>";
      if (sub) sub.textContent = "Sign up or sign in to sync your school profile & licences with Neon Cloud (caches locally for offline exams).";
      if (openBtn) { openBtn.textContent = "Sign in / Sign up"; openBtn.className = "btn btn--primary btn--sm"; }
      if (syncBtn) syncBtn.hidden = true;

      if ($("#cloudSignedInPane")) $("#cloudSignedInPane").hidden = true;
      if ($("#cloudAuthPane")) $("#cloudAuthPane").hidden = false;
      if ($("#cloudHeaderActions")) $("#cloudHeaderActions").hidden = true;
    }
    renderHqDirectives(s && s.directives ? s.directives : null);
    syncOnboardingCloudUi();
    renderCloudBackups();
    checkBackupReminder();
  }

  function renderHqDirectives(d) {
    if (d && d.backup_reminder_days != null) {
      state.backupReminderDays = Number(d.backup_reminder_days);
      checkBackupReminder();
    }
    var banner = $("#hqNoticeBanner");
    if (!banner) return;
    if (!d) { banner.hidden = true; return; }
    var text = "";
    var label = "CogniTara HQ Notice";
    var level = "info";
    if (d.maintenance_mode) {
      label = "Maintenance Notice";
      text = d.maintenance_message || "CogniTara Cloud is undergoing scheduled maintenance. Offline exams remain unaffected.";
      level = "warning";
    } else if (d.school_notice) {
      label = "Direct Message from CogniTara HQ";
      text = d.school_notice;
      level = d.school_notice_level || "info";
    } else if (d.global_announcement) {
      label = "CogniTara Announcement";
      text = d.global_announcement;
      level = d.global_announcement_level || "info";
    }
    if (!text) {
      banner.hidden = true;
      return;
    }
    banner.dataset.level = level;
    $("#hqNoticeLabel").textContent = label;
    $("#hqNoticeText").textContent = text;
    banner.hidden = false;
  }
  if ($("#hqNoticeDismiss")) {
    $("#hqNoticeDismiss").addEventListener("click", function () { $("#hqNoticeBanner").hidden = true; });
  }

  var pendingCloudOtp = null;
  var modalOtpResendTimer = null;
  function showCloudOtpStep(email, purpose, msg, challengeToken) {
    pendingCloudOtp = { email: email, purpose: purpose || "signup_verify", challenge_token: challengeToken || "" };
    if ($("#cloudTabs")) $("#cloudTabs").hidden = true;
    if ($("#cloudSignInForm")) $("#cloudSignInForm").hidden = true;
    if ($("#cloudSignUpForm")) $("#cloudSignUpForm").hidden = true;
    if ($("#cloudOtpForm")) $("#cloudOtpForm").hidden = false;
    if ($("#coEmailLabel")) $("#coEmailLabel").textContent = email;
    if ($("#coCode")) $("#coCode").value = "";
    setCloudMsg("", "Verification code sent.");
    if (modalOtpResendTimer) clearInterval(modalOtpResendTimer);
    startOtpCountdown($("#coResendBtn"), 45, function (id) { modalOtpResendTimer = id; });
    setTimeout(function () { if ($("#coCode")) $("#coCode").focus(); }, 60);
  }

  function switchCloudTab(tab) {
    pendingCloudOtp = null;
    if (modalOtpResendTimer) { clearInterval(modalOtpResendTimer); modalOtpResendTimer = null; }
    if ($("#coResendBtn")) { $("#coResendBtn").disabled = false; $("#coResendBtn").textContent = "Resend code"; }
    if ($("#cloudTabs")) $("#cloudTabs").hidden = false;
    if ($("#cloudOtpForm")) $("#cloudOtpForm").hidden = true;
    $$("#cloudTabs button").forEach(function (b) { b.classList.toggle("is-active", b.dataset.ctab === tab); });
    if ($("#cloudSignInForm")) $("#cloudSignInForm").hidden = tab !== "signin";
    if ($("#cloudSignUpForm")) $("#cloudSignUpForm").hidden = tab !== "signup";
    setCloudMsg("", "");
  }

  function openCloudModal(initialTab) {
    setCloudMsg("", "");
    renderCloudAccount(state.cloudAccount);
    if (!state.cloudAccount || !state.cloudAccount.signedIn) {
      switchCloudTab(initialTab || "signin");
      if ($("#cuSchool") && !$("#cuSchool").value && state.school.school_name && state.school.school_name !== "CogniTara School") {
        $("#cuSchool").value = state.school.school_name;
      }
    }
    openFullScreenFlow("cloud");
  }

  function closeCloudModal() {
    exitSubflow("home");
  }

  if ($("#cloudOpenBtn")) $("#cloudOpenBtn").addEventListener("click", function () { openCloudModal(); });
  $$("#cloudTabs button").forEach(function (b) {
    b.addEventListener("click", function () { switchCloudTab(b.dataset.ctab); });
  });

  if ($("#coCode")) {
    $("#coCode").addEventListener("input", function () {
      this.value = this.value.replace(/\D/g, "").slice(0, 6);
    });
  }

  if ($("#cloudSignInForm")) {
    $("#cloudSignInForm").addEventListener("submit", async function (e) {
      e.preventDefault();
      setCloudMsg("", "");
      var btn = $("#ciSubmitBtn");
      btn.disabled = true;
      btn.textContent = "Signing in…";
      try {
        var res = bridge
          ? await bridge.cloudSignIn({ email: $("#ciEmail").value.trim(), password: $("#ciPass").value })
          : { ok: false, message: "Cloud IPC requires CogniTara Studio desktop." };
        if (res && res.ok && res.otp_required) {
          showCloudOtpStep(res.email || $("#ciEmail").value.trim(), res.purpose || "signin_otp", res.message, res.challenge_token);
        } else if (res && res.ok && res.session) {
          renderCloudAccount(res.session);
          setCloudMsg("", "Signed in.");
          toast("Signed in to CogniTara Cloud");
          logEvent("licence", "ok", "i-shield", "<b>Cloud account synced</b> (" + esc(res.session.user.email) + ")");
          refreshOnlinePortalStatus();
          refreshCloudBackups();
          syncHasRatedFromCloud();
        } else {
          setCloudMsg((res && res.message) || "Invalid email address or password.", "");
        }
      } finally {
        btn.disabled = false;
        btn.textContent = "Sign in";
      }
    });
  }

  if ($("#cloudSignUpForm")) {
    $("#cloudSignUpForm").addEventListener("submit", async function (e) {
      e.preventDefault();
      setCloudMsg("", "");
      var btn = $("#cuSubmitBtn");
      var schoolVal = ($("#cuSchool") ? $("#cuSchool").value : "").trim();
      btn.disabled = true;
      btn.textContent = "Creating school account…";
      try {
        var res = bridge
          ? await bridge.cloudSignUp({
              full_name: schoolVal,
              school_name: schoolVal,
              email: $("#cuEmail").value.trim(),
              phone: $("#cuPhone").value.trim(),
              password: $("#cuPass").value
            })
          : { ok: false, message: "Cloud IPC requires CogniTara Studio desktop." };
        if (res && res.ok && res.otp_required) {
          showCloudOtpStep(res.email || $("#cuEmail").value.trim(), res.purpose || "signup_verify", res.message, res.challenge_token);
        } else if (res && res.ok && res.session) {
          renderCloudAccount(res.session);
          setCloudMsg("", "School account created.");
          toast("CogniTara Cloud account created!");
          logEvent("licence", "ok", "i-shield", "<b>Cloud school registered</b> (" + esc(res.session.school ? res.session.school.school_name : res.session.user.email) + ")");
          refreshOnlinePortalStatus();
          refreshCloudBackups();
          syncHasRatedFromCloud();
        } else {
          setCloudMsg((res && res.message) || "Could not create account.", "");
        }
      } finally {
        btn.disabled = false;
        btn.textContent = "Create account";
      }
    });
  }

  if ($("#coBackBtn")) {
    $("#coBackBtn").addEventListener("click", function () {
      switchCloudTab(pendingCloudOtp && pendingCloudOtp.purpose === "signup_verify" ? "signup" : "signin");
    });
  }
  if ($("#coResendBtn")) {
    $("#coResendBtn").addEventListener("click", async function () {
      if (!pendingCloudOtp || !bridge) return;
      var btn = $("#coResendBtn");
      btn.disabled = true;
      btn.textContent = "Sending…";
      var res = await bridge.cloudResendOtp(pendingCloudOtp).catch(function () { return null; });
      if (res && res.ok) {
        if (res.challenge_token) pendingCloudOtp.challenge_token = res.challenge_token;
        setCloudMsg("", res.message || "Fresh 6-digit code sent.");
        startOtpCountdown(btn, 45, function (id) { modalOtpResendTimer = id; });
      } else {
        setCloudMsg((res && res.message) || "Wait a moment before resending.", "");
        startOtpCountdown(btn, (res && res.retry_after_sec) || 20, function (id) { modalOtpResendTimer = id; });
      }
    });
  }
  if ($("#cloudOtpForm")) {
    $("#cloudOtpForm").addEventListener("submit", async function (e) {
      e.preventDefault();
      if (!pendingCloudOtp) return;
      setCloudMsg("", "");
      var code = ($("#coCode").value || "").replace(/\D/g, "").slice(0, 6);
      if (code.length !== 6) {
        setCloudMsg("Enter all 6 digits from your verification email.", "");
        return;
      }
      var btn = $("#coSubmitBtn");
      btn.disabled = true;
      btn.textContent = "Verifying…";
      try {
        var res = bridge
          ? await bridge.cloudVerifyOtp({
              email: pendingCloudOtp.email,
              purpose: pendingCloudOtp.purpose,
              challenge_token: pendingCloudOtp.challenge_token,
              code: code
            })
          : { ok: false, message: "Cloud IPC requires CogniTara Studio desktop." };
        if (res && res.ok && res.session) {
          pendingCloudOtp = null;
          if (modalOtpResendTimer) { clearInterval(modalOtpResendTimer); modalOtpResendTimer = null; }
          if ($("#cloudTabs")) $("#cloudTabs").hidden = false;
          if ($("#cloudOtpForm")) $("#cloudOtpForm").hidden = true;
          renderCloudAccount(res.session);
          setCloudMsg("", "Email verified. You’re signed in.");
          toast("Email verified. Signed in to CogniTara Cloud.");
          logEvent("licence", "ok", "i-shield", "<b>Cloud account verified via OTP</b> (" + esc(res.session.user.email) + ")");
          refreshOnlinePortalStatus();
          refreshCloudBackups();
          syncHasRatedFromCloud();
        } else {
          setCloudMsg((res && res.message) || "Invalid or expired 6-digit code.", "");
        }
      } finally {
        btn.disabled = false;
        btn.textContent = "Verify & continue";
      }
    });
  }

  async function runCloudSync() {
    if (!bridge) { toast("Cloud profile is up to date"); return; }
    var res = await bridge.cloudSync().catch(function () { return null; });
    if (res && res.session) renderCloudAccount(res.session);
    if (res && res.ok) {
      toast(res.offline ? "Offline. Using cached profile." : "CogniTara Cloud profile synced");
    } else {
      toast((res && res.message) || "Could not sync cloud profile");
    }
  }
  if ($("#cloudSyncBtn")) $("#cloudSyncBtn").addEventListener("click", runCloudSync);
  if ($("#cmLicenceBtn")) {
    $("#cmLicenceBtn").addEventListener("click", function () { clearSubflow(); showView("licence"); });
  }
  if ($("#cmSignOutBtn")) {
    $("#cmSignOutBtn").addEventListener("click", async function () {
      if (bridge) {
        var res = await bridge.cloudSignOut().catch(function () { return null; });
        if (res && res.session) renderCloudAccount(res.session);
      } else {
        renderCloudAccount({ signedIn: false, offline: false });
      }
      state.onlinePortal = null;
      toast("Signed out of CogniTara Cloud");
    });
  }

  /* ---- Random Post-Stop Rating & Improvement Feedback Modal ---- */
  var selectedFeedbackStars = 5;
  var selectedFeedbackCat = "general";
  var RATING_LABELS = {
    1: "1 / 5 · Needs work",
    2: "2 / 5 · Fair",
    3: "3 / 5 · Good",
    4: "4 / 5 · Very good",
    5: "5 / 5 · Outstanding"
  };

  function paintFeedbackStars(activeVal) {
    var v = Math.max(1, Math.min(5, Number(activeVal || selectedFeedbackStars || 5)));
    $$("#fbStars .star-btn").forEach(function (btn) {
      var n = Number(btn.dataset.star || 0);
      btn.classList.toggle("is-lit", n <= v);
      btn.setAttribute("aria-checked", n === selectedFeedbackStars ? "true" : "false");
    });
    if ($("#fbRatingLabel")) $("#fbRatingLabel").textContent = RATING_LABELS[v] || (v + " / 5");
  }

  async function loadFeedbackState() {
    if (bridge && bridge.getFeedbackState) {
      var res = await bridge.getFeedbackState().catch(function () { return null; });
      if (res && res.ok && res.state) {
        state.feedbackState = Object.assign({}, state.feedbackState, res.state);
        return state.feedbackState;
      }
    }
    try {
      var saved = JSON.parse(localStorage.getItem("ct-feedback-state") || "null");
      if (saved && typeof saved === "object") {
        state.feedbackState = Object.assign({}, state.feedbackState, saved);
      }
    } catch (_e) {}
    return state.feedbackState;
  }

  async function persistFeedbackState(patch) {
    state.feedbackState = Object.assign({}, state.feedbackState, patch || {});
    if (bridge && bridge.updateFeedbackState) {
      await bridge.updateFeedbackState(patch || {}).catch(function () {});
    } else {
      try { localStorage.setItem("ct-feedback-state", JSON.stringify(state.feedbackState)); } catch (_e) {}
    }
    return state.feedbackState;
  }

  async function syncHasRatedFromCloud() {
    if (state.feedbackState && state.feedbackState.hasRated) return true;
    if (!state.cloudAccount || !state.cloudAccount.signedIn) return false;
    if (!bridge || !bridge.getMySchoolReview) return false;
    var res = await bridge.getMySchoolReview().catch(function () { return null; });
    if (res && res.ok && res.review) {
      await persistFeedbackState({ hasRated: true });
      return true;
    }
    return false;
  }

  function setFeedbackMsg(elId, text, isErr) {
    var el = $(elId);
    if (!el) return;
    el.hidden = !text;
    el.textContent = text || "";
    el.classList.toggle("is-err", Boolean(isErr));
  }

  function openFeedbackModal(mode) {
    var modal = $("#feedbackModal");
    var ratePane = $("#fbRatePane");
    var impPane = $("#fbImprovePane");
    if (!modal || !ratePane || !impPane) return;
    var isImprove = mode === "improve";
    ratePane.hidden = isImprove;
    impPane.hidden = !isImprove;
    setFeedbackMsg("#fbRateMsg", "", false);
    setFeedbackMsg("#fbImproveMsg", "", false);

    if (!isImprove) {
      selectedFeedbackStars = 5;
      paintFeedbackStars(5);
      if ($("#fbRevName") && !$("#fbRevName").value.trim()) {
        var nm = (state.school && state.school.school_name) || "";
        if (nm && nm !== "CogniTara School") $("#fbRevName").value = nm;
      }
      if ($("#fbRevBody")) $("#fbRevBody").value = "";
      if ($("#fbRevHeadline")) $("#fbRevHeadline").value = "";
      if ($("#fbRevCharCount")) $("#fbRevCharCount").textContent = "0 / 600";
    } else {
      selectedFeedbackCat = "general";
      $$("#fbTopics .fb-topic").forEach(function (b) { b.classList.toggle("is-active", b.dataset.cat === "general"); });
      if ($("#fbImproveBody")) $("#fbImproveBody").value = "";
      if ($("#fbImproveCharCount")) $("#fbImproveCharCount").textContent = "0 / 1200";
    }

    modal.hidden = false;
    setTimeout(function () {
      var target = isImprove ? $("#fbImproveBody") : $("#fbRevBody");
      if (target) target.focus();
    }, 80);
  }

  function closeFeedbackModal() {
    var modal = $("#feedbackModal");
    if (modal) modal.hidden = true;
  }

  async function maybePromptPostStopFeedback() {
    if (state.mode !== "app") return;
    var fb = await loadFeedbackState();
    var nextTotal = Number(fb.totalStops || 0) + 1;
    var nextSince = Number(fb.stopsSincePrompt || 0) + 1;
    await persistFeedbackState({ totalStops: nextTotal, stopsSincePrompt: nextSince });

    // If not yet marked as rated locally, check cloud silently so we never re-ask schools that already rated
    if (!state.feedbackState.hasRated && state.cloudAccount && state.cloudAccount.signedIn) {
      await syncHasRatedFromCloud();
    }

    var hasRated = Boolean(state.feedbackState.hasRated);
    var signedIn = Boolean(state.cloudAccount && state.cloudAccount.signedIn);
    var now = Date.now();
    var hoursSincePrompt = state.feedbackState.lastPromptAt
      ? (now - state.feedbackState.lastPromptAt) / 3600000
      : 9999;

    // Rate popup requires Cloud sign-in (verified school review); once rated, always ask for app improvements
    var showMode = hasRated ? "improve" : (signedIn ? "rate" : "improve");

    var shouldShow = false;
    if (showMode === "rate") {
      if (hoursSincePrompt >= 18 || nextSince >= 4) {
        shouldShow = nextSince >= 3 || Math.random() < 0.45;
      }
    } else {
      var hoursSinceImprove = state.feedbackState.lastImproveAt
        ? (now - state.feedbackState.lastImproveAt) / 3600000
        : 9999;
      if ((hoursSincePrompt >= 24 && hoursSinceImprove >= 48) || nextSince >= 5) {
        shouldShow = nextSince >= 5 || Math.random() < 0.35;
      }
    }

    if (!shouldShow) return;
    await persistFeedbackState({ lastPromptAt: now, stopsSincePrompt: 0 });
    setTimeout(function () {
      if (state.mode === "app" && state.server === "stopped") {
        openFeedbackModal(showMode);
      }
    }, REDUCED ? 120 : 700);
  }

  $$("#fbStars .star-btn").forEach(function (btn) {
    btn.addEventListener("mouseenter", function () { paintFeedbackStars(Number(btn.dataset.star)); });
    btn.addEventListener("click", function () {
      selectedFeedbackStars = Number(btn.dataset.star || 5);
      paintFeedbackStars(selectedFeedbackStars);
    });
  });
  if ($("#fbStars")) {
    $("#fbStars").addEventListener("mouseleave", function () { paintFeedbackStars(selectedFeedbackStars); });
  }
  if ($("#fbRevBody")) {
    $("#fbRevBody").addEventListener("input", function () {
      if ($("#fbRevCharCount")) $("#fbRevCharCount").textContent = this.value.length + " / 600";
    });
  }
  $$("#fbTopics .fb-topic").forEach(function (btn) {
    btn.addEventListener("click", function () {
      selectedFeedbackCat = btn.dataset.cat || "general";
      $$("#fbTopics .fb-topic").forEach(function (b) { b.classList.toggle("is-active", b === btn); });
    });
  });
  if ($("#fbImproveBody")) {
    $("#fbImproveBody").addEventListener("input", function () {
      if ($("#fbImproveCharCount")) $("#fbImproveCharCount").textContent = this.value.length + " / 1200";
    });
  }
  if ($("#fbModalClose")) $("#fbModalClose").addEventListener("click", closeFeedbackModal);
  if ($("#fbRateLaterBtn")) $("#fbRateLaterBtn").addEventListener("click", closeFeedbackModal);
  if ($("#fbImproveLaterBtn")) $("#fbImproveLaterBtn").addEventListener("click", closeFeedbackModal);
  if ($("#feedbackModal")) {
    $("#feedbackModal").addEventListener("click", function (e) {
      if (e.target === $("#feedbackModal")) closeFeedbackModal();
    });
  }
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && $("#feedbackModal") && !$("#feedbackModal").hidden) {
      closeFeedbackModal();
    }
  });

  if ($("#fbRateForm")) {
    $("#fbRateForm").addEventListener("submit", async function (e) {
      e.preventDefault();
      setFeedbackMsg("#fbRateMsg", "", false);
      var body = ($("#fbRevBody").value || "").trim();
      if (body.length < 12) {
        setFeedbackMsg("#fbRateMsg", "Please write at least 12 characters about your session.", true);
        return;
      }
      var btn = $("#fbRateSubmitBtn");
      btn.disabled = true;
      btn.textContent = "Sending…";
      try {
        var payload = {
          rating: selectedFeedbackStars,
          author_name: ($("#fbRevName").value || "").trim(),
          author_role: ($("#fbRevRole").value || "").trim(),
          headline: ($("#fbRevHeadline").value || "").trim(),
          body: body
        };
        var res = bridge && bridge.submitSchoolReview
          ? await bridge.submitSchoolReview(payload).catch(function () { return null; })
          : { ok: true, message: "Thank you. Your rating has been sent to CogniTara HQ." };
        if (res && res.ok) {
          await persistFeedbackState({ hasRated: true, lastPromptAt: Date.now(), stopsSincePrompt: 0 });
          closeFeedbackModal();
          toast("Thank you. Your rating has been sent to CogniTara HQ.");
          logEvent("licence", "ok", "i-star", "<b>School rating submitted</b> (" + selectedFeedbackStars + "/5 stars)");
        } else {
          setFeedbackMsg("#fbRateMsg", (res && res.message) || "Could not send rating right now. Check your internet connection.", true);
        }
      } finally {
        btn.disabled = false;
        btn.textContent = "Send rating";
      }
    });
  }

  if ($("#fbImproveForm")) {
    $("#fbImproveForm").addEventListener("submit", async function (e) {
      e.preventDefault();
      setFeedbackMsg("#fbImproveMsg", "", false);
      var body = ($("#fbImproveBody").value || "").trim();
      if (body.length < 5) {
        setFeedbackMsg("#fbImproveMsg", "Please write at least 5 characters so we know what to improve.", true);
        return;
      }
      var btn = $("#fbImproveSubmitBtn");
      btn.disabled = true;
      btn.textContent = "Sending…";
      try {
        var payload = {
          category: selectedFeedbackCat,
          message: body,
          school_name: (state.school && state.school.school_name) || "",
          author_name: (state.school && state.school.school_name) || "",
          author_email: (state.cloudAccount && state.cloudAccount.user && state.cloudAccount.user.email) || ""
        };
        var res = bridge && bridge.submitAppFeedback
          ? await bridge.submitAppFeedback(payload).catch(function () { return null; })
          : { ok: true, message: "Thank you. Your suggestion has been sent to the CogniTara team." };
        if (res && res.ok) {
          await persistFeedbackState({ lastImproveAt: Date.now(), lastPromptAt: Date.now(), stopsSincePrompt: 0 });
          closeFeedbackModal();
          toast("Thank you. Your improvement note has been sent.");
        } else {
          setFeedbackMsg("#fbImproveMsg", (res && res.message) || "Could not send suggestion right now. Check your internet connection.", true);
        }
      } finally {
        btn.disabled = false;
        btn.textContent = "Send suggestion";
      }
    });
  }

  window.__previewFeedbackModal = openFeedbackModal;

  /* ------------------------------------------------------------------ Website-Only Licensing (Key Renewal Only) */
  async function refreshLicenceFromEngine() {
    if (!bridge) return;
    try {
      var licRes = await bridge.getLicenseStatus();
      var lic = (licRes && licRes.license) || licRes;
      if (lic && lic.lock_state) {
        state.license = lic;
        paintLicence();
        if (lic.is_licensed) {
          activated = true;
          paintActivatedVerify();
          syncOnboardingCloudUi();
          updateNext();
        }
        if (lic.is_licensed && state.mode === "lock") {
          if (state.onboardingComplete) enterApp();
          else startOnboarding(state.cloudAccount && state.cloudAccount.signedIn ? 2 : 1);
        }
      }
    } catch (_e) {}
  }

  function normalizeLicenceKeyInput(raw) {
    var clean = String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (clean.indexOf("CGNT") === 0) clean = clean.slice(4);
    clean = clean.slice(0, 16);
    var parts = clean.match(/.{1,4}/g) || [];
    return parts.length ? "CGNT-" + parts.join("-") : "";
  }

  function showInlineRenewFeedback(el, msg, isOk) {
    if (!el) return;
    if (!msg) {
      el.hidden = true;
      el.textContent = "";
      el.classList.remove("is-ok", "is-err");
      return;
    }
    el.hidden = false;
    el.textContent = msg;
    el.classList.toggle("is-ok", Boolean(isOk));
    el.classList.toggle("is-err", !isOk);
  }

  async function submitInlineLicenceKey(inputEl, btnEl, msgEl, fromLock) {
    var key = normalizeLicenceKeyInput(inputEl ? inputEl.value : "");
    if (inputEl && key) inputEl.value = key;
    if (!/^CGNT-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(key)) {
      showInlineRenewFeedback(msgEl, "Enter a complete 20-character licence key (CGNT-XXXX-XXXX-XXXX-XXXX).", false);
      return;
    }
    showInlineRenewFeedback(msgEl, "", false);
    if (btnEl) btnEl.disabled = true;
    var span = btnEl && btnEl.querySelector("span");
    var origLabel = span ? span.textContent : (btnEl ? btnEl.textContent : "");
    if (span) span.textContent = "Activating…";
    try {
      var res = bridge
        ? await bridge.activateLicenseKey(key)
        : { ok: true, status: Object.assign({}, state.license, { is_licensed: true, lock_state: "ACTIVE", plan_tier: "annual", days_remaining: 365, total_days: 365, license_key: key }) };
      if (res && res.ok) {
        if (res.status) {
          state.license = res.status;
          activated = Boolean(res.status.is_licensed);
          paintLicence();
        } else {
          await refreshLicenceFromEngine();
        }
        if (inputEl) inputEl.value = "";
        showInlineRenewFeedback(msgEl, "Licence key verified and bound to this computer!", true);
        toast("School licence activated!");
        logEvent("licence", "ok", "i-key", "<b>Licence key activated</b> (" + esc(key) + ")");
        if (fromLock || state.mode === "lock") {
          if (state.onboardingComplete) enterApp();
          else startOnboarding(state.cloudAccount && state.cloudAccount.signedIn ? 2 : 1);
        }
      } else {
        showInlineRenewFeedback(msgEl, (res && (res.message || res.error)) || "Could not verify that licence key. Check the key and internet connection.", false);
      }
    } catch (_err) {
      showInlineRenewFeedback(msgEl, "Could not reach cognitara.net to verify your licence key. Check your internet connection.", false);
    } finally {
      if (btnEl) btnEl.disabled = false;
      if (span) span.textContent = origLabel;
    }
  }

  ["#licRenewKeyInput", "#lockKeyInput"].forEach(function (sel) {
    var inp = $(sel);
    if (!inp) return;
    inp.addEventListener("input", function () {
      var raw = inp.value;
      if (!raw.trim()) return;
      var cleaned = raw.toUpperCase().replace(/[^A-Z0-9-]/g, "");
      if (cleaned.replace(/-/g, "").length >= 8) {
        inp.value = normalizeLicenceKeyInput(cleaned);
      } else {
        inp.value = cleaned;
      }
    });
  });

  if ($("#licRenewTabs")) {
    $$("#licRenewTabs button").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var tab = btn.dataset.lrtab || "key";
        $$("#licRenewTabs button").forEach(function (b) { b.classList.toggle("is-active", b === btn); });
        if ($("#licRenewForm")) $("#licRenewForm").hidden = tab !== "key";
        if ($("#licRedeemForm")) $("#licRedeemForm").hidden = tab !== "redeem";
        showInlineRenewFeedback($("#licRenewMsg"), "", false);
      });
    });
  }

  if ($("#licRenewForm")) {
    $("#licRenewForm").addEventListener("submit", function (e) {
      e.preventDefault();
      void submitInlineLicenceKey($("#licRenewKeyInput"), $("#licRenewSubmitBtn"), $("#licRenewMsg"), false);
    });
  }

  if ($("#licRedeemForm")) {
    $("#licRedeemForm").addEventListener("submit", async function (e) {
      e.preventDefault();
      var inputEl = $("#licRedeemCodeInput");
      var btnEl = $("#licRedeemSubmitBtn");
      var msgEl = $("#licRenewMsg");
      var code = String((inputEl && inputEl.value) || "").trim().toUpperCase();
      if (!code || code.length < 4) {
        showInlineRenewFeedback(msgEl, "Enter a valid redeem code issued by CogniTara HQ.", false);
        return;
      }
      showInlineRenewFeedback(msgEl, "", false);
      if (btnEl) btnEl.disabled = true;
      var span = btnEl && btnEl.querySelector("span");
      var origLabel = span ? span.textContent : "";
      if (span) span.textContent = "Redeeming...";
      try {
        var res = bridge && bridge.redeemLicenseCode
          ? await bridge.redeemLicenseCode({
              code: code,
              school_name: (state.school && state.school.school_name) || (state.cloudAccount && state.cloudAccount.school && state.cloudAccount.school.school_name) || undefined,
              email: (state.cloudAccount && state.cloudAccount.user && state.cloudAccount.user.email) || undefined
            })
          : {
              ok: true,
              message: "Code redeemed and licence bound to this computer.",
              status: Object.assign({}, state.license, {
                is_licensed: true,
                lock_state: "ACTIVE",
                plan_tier: "custom",
                days_remaining: 30,
                total_days: 30,
                remaining_seconds: 30 * 86400,
                total_seconds: 30 * 86400,
                license_key: "CGNT-REDM-2026-CODE-9001"
              })
            };
        if (res && res.ok) {
          if (res.status) {
            state.license = res.status;
            activated = Boolean(res.status.is_licensed);
            paintLicence();
          } else {
            await refreshLicenceFromEngine();
          }
          if (inputEl) inputEl.value = "";
          showInlineRenewFeedback(msgEl, res.message || "Redeem code verified and licence activated on this PC!", true);
          toast("Redeem code activated!");
          logEvent("licence", "ok", "i-key", "<b>Redeem code activated</b> (" + esc(code) + ")");
        } else {
          showInlineRenewFeedback(msgEl, (res && (res.message || res.error)) || "Could not redeem that code. Check the code and your internet connection.", false);
        }
      } catch (_err) {
        showInlineRenewFeedback(msgEl, "Could not reach cognitara.net to redeem your code. Check your internet connection.", false);
      } finally {
        if (btnEl) btnEl.disabled = false;
        if (span) span.textContent = origLabel;
      }
    });
  }

  if ($("#lockKeyForm")) {
    $("#lockKeyForm").addEventListener("submit", function (e) {
      e.preventDefault();
      void submitInlineLicenceKey($("#lockKeyInput"), $("#lockKeySubmitBtn"), $("#lockKeyMsg"), true);
    });
  }

  /* ------------------------------------------------------------------ lock screens */
  var drainLeft = 0;
  function showLock(kind, lic) {
    var lock = $("#lock");
    lock.dataset.kind = kind;
    var L = lic || state.license || {};
    var keyForm = $("#lockKeyForm");
    showInlineRenewFeedback($("#lockKeyMsg"), "", false);
    if (keyForm) keyForm.hidden = true;

    if (kind === "expired") {
      var isLease = L.lock_state === "LEASE_EXPIRED_LOCK";
      $("#lockTitle").textContent = isLease ? "Online check-in required" : "Your licence has ended";
      $("#lockBody").textContent = isLease
        ? "This computer has been offline longer than your plan's check-in window. Connect to the internet and check in, or enter a new licence key from cognitara.net."
        : "The server has stopped accepting new exams. Your exams, questions and results are safe. Enter a new licence key from cognitara.net below to unlock immediately.";
      $("#lockMeta").textContent = L.expires_at ? ("Licence ended " + fmtDateShort(L.expires_at)) : "Your local database is safe and intact.";
      if (keyForm) keyForm.hidden = false;
      $("#lockActions").innerHTML =
        (isLease ? "<button type='button' class='btn btn--primary' data-lock-act='checkin'>Check in now</button>" : "") +
        "<button type='button' class='btn btn--ghost' data-lock-act='import'>Import .cgnlic file</button>" +
        "<button type='button' class='btn btn--ghost' data-lock-act='web_license'>Get licence key on cognitara.net ↗</button>";

      var draining = L.lock_state === "DRAINING" || (L.is_draining && Number(L.drain_remaining_seconds || 0) > 0);
      if (draining) {
        drainLeft = Math.max(1, Number(L.drain_remaining_seconds || 900));
        $("#drainCount").textContent = String(L.active_exams_count || 1);
        lock.classList.remove("no-drain");
        tickDrain();
      } else {
        drainLeft = 0;
        lock.classList.add("no-drain");
      }
      setHeaderStatus("locked", draining ? "Finishing exams" : "Locked", draining ? "New exams blocked" : "Licence expired");
    } else if (kind === "clock") {
      var isHwid = L.lock_state === "HWID_MISMATCH_LOCK";
      var isActualClockRollback = Boolean(
        L.is_clock_rollback === true ||
        (L.tamper_reason === "clock_rollback_detected" &&
          Number(L.max_seen_utc || 0) > 0 &&
          Number(L.now_utc || 0) < Number(L.max_seen_utc || 0) - 300)
      );

      if (isActualClockRollback) {
        $("#lockTitle").textContent = "This computer's date and time look wrong";
        $("#lockBody").textContent =
          "The Windows clock is set earlier than the last time CogniTara ran, so the server is paused to protect your licence. Set the correct date and time in Windows, then check again.";
        $("#lockMeta").textContent =
          "Last trusted time: " + fmtDateTime(L.max_seen_utc) + ". Current clock: " + fmtDateTime(L.now_utc);
        $("#lockActions").innerHTML =
          "<button type='button' class='btn btn--primary' data-lock-act='datesettings'>Open Windows date settings</button>" +
          "<button type='button' class='btn btn--ghost' data-lock-act='recheck'>Check again</button>";
        setHeaderStatus("locked", "Locked", "Clock changed");
      } else if (isHwid) {
        $("#lockTitle").textContent = "This licence belongs to another computer";
        $("#lockBody").textContent =
          "CogniTara detected hardware changes that don't match this licence. Enter a licence key issued for this PC or reset the local vault to re-activate.";
        $("#lockMeta").textContent =
          "Computer ID: " + (L.display_hwid || "Unknown") + (L.tamper_reason ? (" · Detail: " + L.tamper_reason) : "");
        if (keyForm) keyForm.hidden = false;
        $("#lockActions").innerHTML =
          "<button type='button' class='btn btn--primary' data-lock-act='repair'>Reset &amp; Re-activate on This PC</button>" +
          "<button type='button' class='btn btn--ghost' data-lock-act='import'>Import .cgnlic file</button>" +
          "<button type='button' class='btn btn--ghost' data-lock-act='web_license'>cognitara.net/license ↗</button>";
        setHeaderStatus("locked", "Locked", "Hardware mismatch");
      } else {
        $("#lockTitle").textContent = "Licence verification needed";
        $("#lockBody").textContent =
          "Your Windows clock looks accurate, so this is not a clock error. Refresh this computer's local licence vault or enter your school licence key below.";
        $("#lockMeta").textContent =
          "Computer ID: " + (L.display_hwid || "Unknown") +
          (L.tamper_reason ? (" · Code: " + L.tamper_reason) : "") +
          " · Clock: " + fmtDateTime(L.now_utc);
        if (keyForm) keyForm.hidden = false;
        $("#lockActions").innerHTML =
          "<button type='button' class='btn btn--primary' data-lock-act='repair'>Reset &amp; Re-activate on This PC</button>" +
          "<button type='button' class='btn btn--ghost' data-lock-act='import'>Import .cgnlic file</button>" +
          "<button type='button' class='btn btn--ghost' data-lock-act='recheck'>Check again</button>";
        setHeaderStatus("locked", "Verification needed", "Refresh local vault");
      }
      drainLeft = 0;
      lock.classList.add("no-drain");
    } else {
      var ref = (L.tombstone && L.tombstone.tombstone_id) || "TMB-HQ-REVOKED";
      $("#lockTitle").textContent = "This licence has been revoked";
      $("#lockBody").textContent = "CogniTara HQ has turned off this licence. Exams can't be started on this computer. Your data stays on this PC and is not deleted. Enter a replacement licence key below if you have one.";
      $("#lockMeta").innerHTML = "Reference <code>" + esc(ref) + "</code>. Email support@cognitara.net with this reference.";
      if (keyForm) keyForm.hidden = false;
      $("#lockActions").innerHTML =
        "<button type='button' class='btn btn--primary' data-lock-act='support'>Contact support</button>" +
        "<button type='button' class='btn btn--ghost' data-lock-act='web_license'>Get licence key on cognitara.net ↗</button>" +
        "<button type='button' class='btn btn--ghost' data-lock-act='export'>Export my data</button>";
      drainLeft = 0;
      lock.classList.add("no-drain");
      setHeaderStatus("locked", "Locked", "Licence revoked");
    }

    setMode("lock");
  }

  function tickDrain() {
    drainLeft = Math.max(0, drainLeft - 1);
    $("#drainTime").textContent = fmtLeft(drainLeft);
    if (drainLeft === 0) $("#lock").classList.add("no-drain");
  }

  $("#lockActions").addEventListener("click", async function (e) {
    var b = e.target.closest("[data-lock-act]"); if (!b) return;
    var act = b.dataset.lockAct;
    if (act === "web_license") openWebLicenseStore();
    if (act === "support") openExternalUrl("mailto:support@cognitara.net?subject=CogniTara%20Licence%20Support");
    if (act === "datesettings" && bridge) bridge.openWindowsDateSettings().catch(function () {});
    if (act === "export" && bridge) {
      var exp = await bridge.exportDataBackup().catch(function () { return null; });
      toast(exp && exp.ok ? "Backup exported and folder opened" : "Could not export backup");
    }
    if (act === "repair" && bridge) {
      b.disabled = true;
      var origTxt = b.textContent;
      b.textContent = "Resetting vault…";
      try {
        var rep = await bridge.repairCorruptVault().catch(function () { return null; });
        if (rep && rep.ok && rep.status) {
          state.license = rep.status;
          activated = Boolean(rep.status.is_licensed);
          paintLicence();
          if (rep.status.is_licensed) {
            enterApp();
            toast("Licence vault verified and active!");
          } else {
            toast("Vault refreshed cleanly. Verify your Cloud account or activate a licence.");
            startOnboarding(state.cloudAccount && state.cloudAccount.signedIn ? 3 : 1);
          }
        } else {
          toast((rep && (rep.message || rep.error)) || "Could not reset vault. Check your Windows clock.");
        }
      } finally {
        b.disabled = false;
        b.textContent = origTxt;
      }
    }
    if (act === "import" && bridge) {
      try {
        var imp = await bridge.importLicenseFile();
        if (imp && imp.ok && imp.status && imp.status.lock_state === "ACTIVE") {
          state.license = imp.status;
          activated = true;
          paintLicence();
          if (state.onboardingComplete) enterApp();
          else startOnboarding(state.cloudAccount && state.cloudAccount.signedIn ? 4 : 1);
          toast("Licence restored. You can start the server now.");
        } else if (imp && !imp.canceled) {
          toast((imp && (imp.message || imp.error)) || "Invalid licence file");
        }
      } catch (_err) {
        toast("Could not import licence file.");
      }
    }
    if (act === "checkin" && bridge) {
      try {
        var chk = await bridge.checkInLicense();
        if (chk && chk.ok && chk.status && chk.status.lock_state === "ACTIVE") {
          state.license = chk.status;
          activated = true;
          paintLicence();
          if (state.onboardingComplete) enterApp();
          else startOnboarding(state.cloudAccount && state.cloudAccount.signedIn ? 4 : 1);
          toast("Online check-in succeeded.");
        } else {
          toast("Could not check in yet. Check your internet connection.");
        }
      } catch (_err) {
        toast("Could not reach cognitara.net to check in.");
      }
    }
    if (act === "recheck" && bridge) {
      try {
        var rec = await bridge.recheckLicense();
        if (rec && rec.license) {
          state.license = rec.license;
          var nextLock = mapLockKind(rec.license);
          if (!nextLock) {
            activated = Boolean(rec.license.is_licensed);
            paintLicence();
            if (state.onboardingComplete) enterApp();
            else startOnboarding(state.cloudAccount && state.cloudAccount.signedIn ? 3 : 1);
            toast("Licence verified.");
          } else {
            showLock(nextLock, rec.license);
            toast(
              rec.license.is_clock_rollback
                ? "Windows clock is still behind the last trusted timestamp."
                : "Vault mismatch still present. Click Reset & Re-activate on This PC."
            );
          }
        }
      } catch (_err) {
        toast("Could not recheck licence right now.");
      }
    }
  });

  /* ------------------------------------------------------------------ native window chrome */
  function syncMaximizedUi(isMax) {
    var maxed = Boolean(isMax);
    win.classList.toggle("is-maximized", maxed);
    var maxBtn = $("#maxBtn");
    if (maxBtn) {
      maxBtn.title = maxed ? "Restore down" : "Maximise";
      maxBtn.setAttribute("aria-label", maxed ? "Restore down" : "Maximise");
    }
    setTimeout(function () { measurePulseCanvas(); drawPulse(true); moveIndicator(); }, 180);
  }

  $("#minBtn").addEventListener("click", function (e) {
    e.preventDefault();
    e.stopPropagation();
    if (bridge) bridge.windowAction("minimize").catch(function () {});
  });
  $("#maxBtn").addEventListener("click", async function (e) {
    e.preventDefault();
    e.stopPropagation();
    if (!bridge) {
      syncMaximizedUi(!win.classList.contains("is-maximized"));
      return;
    }
    var res = await bridge.windowAction("maximize").catch(function () { return null; });
    if (res && typeof res.maximized === "boolean") syncMaximizedUi(res.maximized);
  });
  $("#closeBtn").addEventListener("click", function (e) {
    e.preventDefault();
    e.stopPropagation();
    if (bridge) bridge.windowAction("close").catch(function () {});
  });
  $$(".titlebar__drag").forEach(function (dragEl) {
    dragEl.addEventListener("dblclick", function () {
      if (state.mode === "boot") return;
      // Inside Electron, native Windows HTCAPTION handles drag-bar double-click maximize/restore.
      // Only toggle manually in standalone browser preview.
      if (!bridge) {
        syncMaximizedUi(!win.classList.contains("is-maximized"));
      }
    });
  });

  /* ------------------------------------------------------------------ main-process push events */
  var lastDownloadedNotifiedVersion = null;
  if (bridge) {
    bridge.onServerStateChanged(function (nextState) {
      if (nextState !== state.server) {
        setServer(nextState);
        if (nextState === "running") pollTelemetryNow();
      }
    });
    bridge.onLicenseLockTriggered(function (lic) {
      state.license = lic;
      var kind = mapLockKind(lic);
      if (kind) showLock(kind, lic);
    });
    if (bridge.onUpdateStatusChanged) {
      bridge.onUpdateStatusChanged(function (upd) {
        renderUpdateState(upd);
        if (upd && upd.status === "downloaded" && !upd.installError && upd.availableVersion) {
          if (lastDownloadedNotifiedVersion !== upd.availableVersion) {
            lastDownloadedNotifiedVersion = upd.availableVersion;
            toast("CogniTara Studio v" + upd.availableVersion + " is ready to install");
            logEvent("server", "accent", "i-restore", "<b>Update v" + esc(upd.availableVersion) + "</b> downloaded and ready");
          }
        }
      });
    }
    if (bridge.onCloudSessionChanged) {
      bridge.onCloudSessionChanged(function (session) {
        renderCloudAccount(session);
      });
    }
    if (bridge.onWindowMaximizedChanged) {
      bridge.onWindowMaximizedChanged(function (maximized) {
        syncMaximizedUi(maximized);
      });
    }
  }

  /* ------------------------------------------------------------------ init */
  var params = new URLSearchParams(location.search);
  var themeParam = params.get("theme");
  if (themeParam === "light" || themeParam === "dark") state.theme = themeParam;
  applyTheme(state.theme, false, false);
  setServer("stopped");
  syncAddr(false);
  syncSchool();
  paintLicence();
  renderLive();
  renderBackups();
  renderCloudAccount(state.cloudAccount);

  // Direct screen jump for Playwright visual QA when running without Electron bridge
  var screenParam = params.get("screen");
  if (!bridge && screenParam) {
    state.school = {
      school_name: "Cedar Hills International Academy",
      school_motto: "Knowledge, Discipline, Excellence",
      academic_session: "2026/2027",
      current_term: "First Term"
    };
    state.ip = "192.168.10.24";
    state.port = 5000;
    state.hostname = "exam-server-01";
    state.license = {
      lock_state: "ACTIVE",
      is_licensed: true,
      display_hwid: "CT-HWID-8F4B-7E2C-91A0",
      plan_tier: "annual",
      school_name: "Cedar Hills International Academy",
      expires_at: "2027-09-01T00:00:00Z",
      days_remaining: 287,
      total_days: 365,
      now_utc: Math.floor(Date.now() / 1000),
      max_seen_utc: Math.floor(Date.now() / 1000) - 2400,
      lease_remaining_seconds: 86400 * 28,
      last_heartbeat_utc: Math.floor(Date.now() / 1000) - 900,
      active_exams_count: 2,
      drain_remaining_seconds: 894,
      is_draining: true,
      tombstone: { tombstone_id: "TMB-01JXZ99887766" }
    };
    state.cloudAccount = {
      signedIn: params.get("guest") !== "1",
      offline: false,
      cloudUrl: "https://cognitara.net",
      lastSyncedAt: Date.now() - 120000,
      user: { id: "u1", email: "principal@cedarhills.edu.ng", full_name: "Cedar Hills International Academy", role: "school_owner", status: "active", email_verified: true },
      school: {
        id: "s1",
        school_code: "CT-84920",
        school_name: "Cedar Hills International Academy",
        country_code: "NG",
        status: "active",
        last_cloud_backup_at: new Date(Date.now() - 3600 * 1000 * 18).toISOString()
      },
      licenses: [{ id: "l1", status: "active", plan_tier: "annual" }]
    };
    state.cloudBackups = [
      {
        id: "cb1",
        label: "Exam Backup (Nov 27)",
        filename: "exam_cloud_20261127.db.gz",
        compressed_bytes: 318400,
        exams_count: 14,
        questions_count: 420,
        students_count: 486,
        created_at: new Date(Date.now() - 3600 * 1000 * 18).toISOString()
      },
      {
        id: "cb2",
        label: "Pre-Midterm Snapshot",
        filename: "exam_cloud_20261120.db.gz",
        compressed_bytes: 294100,
        exams_count: 12,
        questions_count: 372,
        students_count: 480,
        created_at: new Date(Date.now() - 86400 * 1000 * 7).toISOString()
      }
    ];
    state.onlinePortal = {
      ok: true,
      school: {
        school_code: "CT-84920",
        online_portal_enabled: true,
        online_teachers_enabled: true,
        online_students_enabled: false,
        online_synced_at: new Date(Date.now() - 3600 * 1000 * 5).toISOString()
      },
      counts: {
        exams: 16,
        questions: 468,
        students: 489,
        online_submissions: 38,
        unsynced_submissions: 14,
        online_created_exams: 2,
        online_created_questions: 48,
        online_created_teachers: 1,
        online_created_students: 3,
        pullable_total: 68
      },
      recent_changes: [
        {
          local_id: 100012,
          name: "First Term Physics Theory & Objective",
          exam_class: "SS 2",
          online_questions_count: 30,
          total_questions_count: 30,
          updated_at: new Date(Date.now() - 1800 * 1000).toISOString()
        },
        {
          local_id: 14,
          name: "JSS 2 Mathematics CBT (updated online)",
          exam_class: "JSS 2",
          online_questions_count: 18,
          total_questions_count: 48,
          updated_at: new Date(Date.now() - 7200 * 1000).toISOString()
        }
      ]
    };
    state.telemetry = { counts: { exams: 14, ce_exams: 3, approved_students: 486 } };
    state.backups = [
      { filename: "exam_auto_20261119_084000.db", type: "Automatic", size_label: "742 KB", created_label: "19 Nov 2026, 08:40", verified: true },
      { filename: "exam_manual_20261118_160500.db", type: "Manual", size_label: "739 KB", created_label: "18 Nov 2026, 16:05", verified: true }
    ];
    state.liveExams = [
      { exam_id: 1, exam_type: "regular", name: "First Term Mathematics CBT", class: "JSS 2", writing: 31, total: 34, progress: 64.5, warnings: 1, left_seconds: 1420 },
      { exam_id: 2, exam_type: "common_entrance", name: "2026/2027 Common Entrance", class: "Entrance", writing: 48, total: 50, progress: 42.0, warnings: 0, left_seconds: 2180 }
    ];
    state.attention = [
      { attempt_id: 11, exam_type: "regular", student_name: "Chiamaka Eze", detail: "JSS 2 · Lost connection 40s ago, paused automatically", can_resume: true }
    ];
    state.writing = 79;
    state.devices = 82;
    state.samples = state.samples.map(function (_, i) { return i > 80 ? 28 + Math.sin(i * 0.4) * 12 : 12 + (i % 7); });
    if (params.get("license") === "unlicensed") {
      state.license = Object.assign({}, state.license, {
        is_licensed: false,
        lock_state: "UNACTIVATED",
        plan_tier: "none",
        days_remaining: 0,
        total_days: 0,
        remaining_seconds: 0,
        total_seconds: 0,
        license_key: ""
      });
      activated = false;
    }

    var trialParam = params.get("trial");
    if (trialParam === "off") {
      state.trialPolicy = {
        checked: true,
        allow_trial_activation: false,
        free_trial_days: 0,
        eligible: false,
        already_used: false,
        message: "Free trials are currently turned off by CogniTara HQ."
      };
    } else if (trialParam === "used") {
      state.trialPolicy = {
        checked: true,
        allow_trial_activation: true,
        free_trial_days: 7,
        eligible: false,
        already_used: true,
        message: "A free trial has already been claimed on this computer or Cloud account. Enter a licence key or redeem code to continue."
      };
    } else if (trialParam === "on" || screenParam === "onboarding") {
      state.trialPolicy = {
        checked: true,
        allow_trial_activation: true,
        free_trial_days: 7,
        eligible: true,
        already_used: false,
        message: ""
      };
    }

    hydrateSchoolInputs();
    syncSchool();
    syncAddr(false);
    paintLicence();
    renderBackups();
    renderLive();
    renderAttention();
    paintStats();
    renderCloudAccount(state.cloudAccount);
    renderOnlinePortalSnapshot(state.onlinePortal);
    renderTrialPolicyUi(state.trialPolicy);

    var sampleHighlights = [
      { tag: "fixed", text: "Single-download delta updater with SHA-256 cache reuse (never re-downloads the full 113 MB app after a small patch)" },
      { tag: "new", text: "Beloved portrait Installation Card UI with live circular progress ring, rotating tips, and Finish celebration screen on restart" },
      { tag: "improved", text: "Redesigned Update Pop-up Sheet, floating bottom-right Auto-Update Dock, and titlebar circular progress indicator" },
      { tag: "fixed", text: "Minimise and Maximise titlebar buttons now work reliably across all Windows 10 and Windows 11 DPI scales" }
    ];

    function applyPreviewUpdateParam() {
      var updParam = params.get("update");
      if (!updParam) return;
      var customPct = parseFloat(params.get("pct") || "");
      var baseDelta = {
        currentVersion: "2.10.3",
        availableVersion: "2.28.2",
        releaseTitle: "CogniTara Studio 2.28.2",
        releaseHighlights: sampleHighlights,
        updateMode: "delta",
        patchSizeBytes: 5.1 * 1024 * 1024,
        forced: false
      };
      if (updParam === "downloading") {
        renderUpdateState(Object.assign({}, baseDelta, {
          status: "downloading",
          autoUpdateEnabled: true,
          percent: isNaN(customPct) ? 68.4 : customPct,
          bytesPerSecond: 2.4 * 1024 * 1024,
          transferred: 3.5 * 1024 * 1024,
          total: 5.1 * 1024 * 1024
        }));
      } else if (updParam === "autoupdating") {
        state.settings.autoUpdate = true;
        renderUpdateState(Object.assign({}, baseDelta, {
          status: "downloading",
          autoUpdateEnabled: true,
          autoUpdating: true,
          percent: isNaN(customPct) ? 58.0 : customPct,
          bytesPerSecond: 2.2 * 1024 * 1024,
          transferred: 3.0 * 1024 * 1024,
          total: 5.1 * 1024 * 1024
        }));
      } else if (updParam === "reminder") {
        state.settings.autoUpdate = false;
        renderUpdateState(Object.assign({}, baseDelta, {
          status: "available",
          autoUpdateEnabled: false,
          autoUpdating: false
        }));
      } else if (updParam === "sheet-downloading") {
        state.settings.autoUpdate = false;
        var dlState = Object.assign({}, baseDelta, {
          status: "downloading",
          autoUpdateEnabled: false,
          percent: isNaN(customPct) ? 64.2 : customPct,
          bytesPerSecond: 2.5 * 1024 * 1024,
          transferred: 3.3 * 1024 * 1024,
          total: 5.1 * 1024 * 1024
        });
        renderUpdateState(dlState);
        openUpdateReminderModal(dlState);
      } else if (updParam === "sheet-ready") {
        var rdyState = Object.assign({}, baseDelta, {
          status: "downloaded",
          autoUpdateEnabled: false,
          transferred: 5.1 * 1024 * 1024,
          total: 5.1 * 1024 * 1024,
          percent: 100
        });
        renderUpdateState(rdyState);
        openUpdateReminderModal(rdyState);
      } else if (updParam === "forced" || updParam === "forced-downloading") {
        var isForcedDl = updParam === "forced-downloading";
        renderUpdateState(Object.assign({}, baseDelta, {
          status: isForcedDl ? "downloading" : "available",
          minRequiredVersion: "2.28.2",
          releaseTitle: "CogniTara Studio 2.28.2 Delta Update",
          forced: true,
          forceReason: "Mandatory v2.28.2 update required by CogniTara HQ before hosting exams.",
          percent: isForcedDl ? (isNaN(customPct) ? 52.5 : customPct) : 0,
          bytesPerSecond: isForcedDl ? 2.1 * 1024 * 1024 : 0,
          transferred: isForcedDl ? 2.7 * 1024 * 1024 : 0,
          total: isForcedDl ? 5.1 * 1024 * 1024 : 0
        }));
      } else if (updParam === "available") {
        state.settings.autoUpdate = true;
        renderUpdateState(Object.assign({}, baseDelta, {
          status: "available",
          autoUpdateEnabled: true
        }));
      } else if (updParam === "downloaded") {
        renderUpdateState(Object.assign({}, baseDelta, {
          status: "downloaded",
          autoUpdateEnabled: true,
          autoUpdating: true,
          transferred: 5.1 * 1024 * 1024,
          total: 5.1 * 1024 * 1024,
          percent: 100
        }));
      } else if (updParam === "installing" || updParam === "installing-elevated") {
        var isElev = updParam === "installing-elevated";
        var instPct = isNaN(customPct) ? (isElev ? 86 : 48) : customPct;
        var instState = Object.assign({}, baseDelta, {
          status: "installing",
          installPercent: instPct,
          installStage: isElev ? "Waiting for administrator approval..." : "Verifying file integrity...",
          installDetail: isElev ? "Approve the Windows prompt to update C:\\Program Files\\CogniTara Studio" : "Checking SHA-256 checksums (18 / 36 files)",
          requiresElevation: isElev
        });
        state.updateState = instState;
        renderUpdateState(instState);
        renderInstallOverlay(instState, true);
      } else if (updParam === "install-finish") {
        showRecentUpdateFinishCard({
          fromVersion: "2.10.3",
          toVersion: "2.28.2",
          installDir: "C:\\Program Files\\CogniTara Studio",
          dataDir: "C:\\ProgramData\\CogniTara",
          updateMode: "delta",
          patchSizeBytes: 5.1 * 1024 * 1024,
          completedAt: Date.now()
        });
      } else if (updParam === "install-error") {
        showInstallErrorCard(
          "Windows User Account Control (UAC) prompt was canceled before files could be copied into C:\\Program Files\\CogniTara Studio.",
          baseDelta
        );
      }
    }

    window.__studioPreview = {
      goStep: goStep,
      switchOnbLicTab: switchOnbLicTab,
      renderTrialPolicyUi: renderTrialPolicyUi,
      renderUpdateState: renderUpdateState,
      openUpdateSheet: openUpdateReminderModal,
      renderInstallOverlay: renderInstallOverlay,
      showRecentUpdateFinishCard: showRecentUpdateFinishCard,
      showInstallErrorCard: showInstallErrorCard,
      closeInstallOverlay: closeInstallOverlay,
      renderCloudAccount: renderCloudAccount,
      showView: showView,
      showOnbOtpStep: showOnbOtpStep,
      setTheme: function (t) { applyTheme(t, false, false); }
    };

    if (screenParam === "boot") {
      playBoot(function () {});
    } else if (screenParam === "onboarding") {
      var st = parseInt(params.get("step") || "0", 10);
      startOnboarding(isNaN(st) ? 0 : st);
      if (params.get("otp") === "1") showOnbOtpStep("principal@cedarhills.edu.ng", "signup_verify", "Verification code sent to principal@cedarhills.edu.ng");
      var onbLicTab = params.get("lictab");
      if (onbLicTab) switchOnbLicTab(onbLicTab);
      applyPreviewUpdateParam();
    } else if (screenParam === "app") {
      if (params.get("running") === "1") {
        state.startedAt = Date.now() - 4920 * 1000;
        state.server = "running";
      }
      setMode("app");
      setServer(state.server);
      var targetView = params.get("view") || "home";
      if (targetView === "billing") targetView = "licence";
      if (params.get("guest") === "1") renderCloudAccount({ signedIn: false, offline: false });
      showView(targetView);
      if (targetView === "settings") syncSettingsUI();
      measurePulseCanvas();
      drawPulse(true);
      drawSpark(true);
      if (targetView === "cloud" && params.get("guest") === "1") {
        switchCloudTab(params.get("tab") || "signup");
      }
      var fbParam = params.get("feedback");
      if (fbParam === "rate" || fbParam === "improve") {
        openFeedbackModal(fbParam);
      }
      applyPreviewUpdateParam();
    } else if (screenParam === "expired") {
      state.license.lock_state = "DRAINING";
      showLock("expired", state.license);
    } else if (screenParam === "clock") {
      state.license.lock_state = "CLOCK_TAMPER_LOCK";
      state.license.tamper_reason = params.get("rollback") === "1" ? "clock_rollback_detected" : "anchor_a_hmac_mismatch";
      state.license.is_clock_rollback = params.get("rollback") === "1";
      showLock("clock", state.license);
    } else if (screenParam === "revoked") {
      state.license.lock_state = "HQ_REVOKED_LOCK";
      showLock("revoked", state.license);
    }
  } else if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () { playBoot(); });
  } else {
    playBoot();
  }
})();
