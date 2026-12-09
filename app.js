/* ==========================================================================
   MediSync Client Application
   - Adaptive Popover/Inline Navbar + Scrollspy
   - Accessible Modal Dialog & Form Validation Fallbacks
   - Live Queue Engine, Token Lookup, Appointment Booking & Portal Session
   ========================================================================== */

// 1. Progressive Enhancement Polyfills & Fallbacks
if (!Object.hasOwn(HTMLElement.prototype, "popover")) {
  import("https://unpkg.com/@oddbird/popover-polyfill@latest/dist/popover.min.js").catch(() => {});
}

// Invoker Commands fallback for browsers lacking commandForElement
if (!("commandForElement" in HTMLButtonElement.prototype)) {
  document.addEventListener("click", (event) => {
    const trigger = event.target.closest("button[command][commandfor]");
    if (!trigger) return;
    const target = document.getElementById(trigger.getAttribute("commandfor"));
    if (!target) return;
    const cmd = trigger.getAttribute("command");
    if (cmd === "show-modal" && typeof target.showModal === "function" && !target.open) {
      target.showModal();
    } else if (cmd === "close" && typeof target.close === "function" && target.open) {
      target.close();
    }
  });
}

// Light-dismiss fallback for <dialog closedby="any">
if (!("closedBy" in HTMLDialogElement.prototype)) {
  const isOutsideDialog = (e, dialog) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
    let pressedOutside = false;
    dialog.addEventListener("pointerdown", (e) => {
      pressedOutside = isOutsideDialog(e, dialog);
    });
    dialog.addEventListener("pointerup", (e) => {
      if (pressedOutside && isOutsideDialog(e, dialog)) {
        dialog.close();
      }
      pressedOutside = false;
    });
  }
}

// ==========================================================================
// 2. Adaptive Responsive Navigation Bar (`navbar` pattern)
// ==========================================================================
function initResponsiveNavbar() {
  const header = document.getElementById("site-header");
  const inner = header?.querySelector(".header-inner");
  const menu = document.getElementById("site-menu");
  if (!header || !inner || !menu) return;

  let lastCollapsedWidth = 0;

  const measureLayout = () => {
    const wasWide = header.classList.contains("is-wide");
    const wasOpen = !wasWide && menu.matches(":popover-open");

    if (!wasWide && header.offsetWidth <= lastCollapsedWidth && lastCollapsedWidth > 0) {
      return;
    }

    header.classList.add("is-measuring");
    if (wasOpen) {
      try {
        menu.hidePopover();
      } catch {
        // Ignore if popover not open
      }
    }

    menu.removeAttribute("popover");
    header.classList.add("is-wide");

    const fitsInline = inner.scrollWidth <= inner.clientWidth;

    if (fitsInline) {
      lastCollapsedWidth = 0;
    } else {
      header.classList.remove("is-wide");
      menu.setAttribute("popover", "auto");
      lastCollapsedWidth = header.offsetWidth;
      if (wasOpen) {
        try {
          menu.showPopover();
        } catch {
          // Ignore if polyfill still initializing
        }
      }
    }

    requestAnimationFrame(() => {
      header.classList.remove("is-measuring");
    });
  };

  const observer = new ResizeObserver(() => measureLayout());
  observer.observe(header);
  observer.observe(menu);
  measureLayout();

  // Close mobile popover when clicking any nav item
  menu.addEventListener("click", (event) => {
    if (!header.classList.contains("is-wide") && event.target.closest("a, button")) {
      try {
        if (menu.matches(":popover-open")) {
          menu.hidePopover();
        }
      } catch {
        // Ignore
      }
    }
  });

  // Scrollspy to update aria-current="page" on Home / About / Services
  const navLinks = new Map(
    [...menu.querySelectorAll("a[data-nav-link]")].map((a) => [a.dataset.navLink, a])
  );
  const setCurrentNav = (id) => {
    for (const [key, link] of navLinks) {
      if (key === id) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
  };

  const sections = ["home", "services", "about"]
    .map((id) => document.getElementById(id))
    .filter(Boolean);

  if ("IntersectionObserver" in window && sections.length) {
    const spy = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]) {
          setCurrentNav(visible[0].target.id);
        }
      },
      { rootMargin: "-25% 0px -55% 0px", threshold: [0.1, 0.35, 0.6] }
    );
    sections.forEach((sec) => spy.observe(sec));
  }

  for (const [key, link] of navLinks) {
    link.addEventListener("click", () => setCurrentNav(key));
  }
}

// ==========================================================================
// 3. Accessible Form Validation & ARIA Synchronization
// ==========================================================================
function initFormValidation() {
  const supportsUserInvalid = CSS.supports("selector(:user-invalid)");
  const dirtyState = new WeakMap();
  const flagged = new WeakSet();
  const announced = new WeakSet();

  const announcer = document.createElement("div");
  announcer.setAttribute("aria-live", "polite");
  announcer.classList.add("visually-hidden");
  document.body.append(announcer);

  let announceTimer;
  let announcedField;

  const linkError = (input, shown) => {
    const errorId = input.dataset.error;
    if (!errorId) return;
    const ids = (input.getAttribute("aria-describedby") || "")
      .split(/\s+/)
      .filter((id) => id && id !== errorId);
    if (shown) ids.push(errorId);
    if (ids.length) input.setAttribute("aria-describedby", ids.join(" "));
    else input.removeAttribute("aria-describedby");
  };

  const spokenText = (node) => {
    const copy = node.cloneNode(true);
    copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
    copy.querySelectorAll('[role="img"][aria-label]').forEach((n) =>
      n.replaceWith(`${n.getAttribute("aria-label")}: `)
    );
    return copy.textContent.replace(/\s+/g, " ").trim();
  };

  const announceError = (el) => {
    const error = document.getElementById(el.dataset.error);
    if (!error) return;
    const label = el.labels?.[0] ? `${spokenText(el.labels[0])}: ` : "";
    clearTimeout(announceTimer);
    announcer.textContent = "";
    announcedField = el;
    announceTimer = setTimeout(() => {
      announcer.textContent = label + spokenText(error);
    }, 450);
  };

  const isFieldUserInvalid = (el) => {
    if (supportsUserInvalid) return el.matches(":user-invalid");
    return el.classList.contains("user-invalid-fallback");
  };

  const syncAria = (el, shouldAnnounce = false) => {
    if (!el.matches?.("input, select, textarea")) return;
    const invalid = isFieldUserInvalid(el);
    if (invalid) {
      if (shouldAnnounce && !announced.has(el)) {
        announceError(el);
        announced.add(el);
      }
      el.setAttribute("aria-invalid", "true");
      linkError(el, true);
      flagged.add(el);
    } else if (flagged.has(el) || el.getAttribute("aria-invalid") !== "true") {
      el.setAttribute("aria-invalid", "false");
      linkError(el, false);
      flagged.delete(el);
      announced.delete(el);
      if (announcedField === el) {
        clearTimeout(announceTimer);
        announcer.textContent = "";
      }
    }
  };

  document.querySelectorAll("input, select, textarea").forEach((el) => syncAria(el));

  if (!supportsUserInvalid) {
    const updateFallback = (input) => {
      const valid = input.validity.valid;
      input.classList.toggle("user-invalid-fallback", !valid);
      input.classList.toggle("user-valid-fallback", valid);
      syncAria(input, !valid);
    };

    document.addEventListener(
      "blur",
      (e) => {
        const input = e.target;
        if (!input.checkValidity) return;
        const st = dirtyState.get(input) || { hasInteracted: false, hasBlurred: false };
        st.hasBlurred = true;
        dirtyState.set(input, st);
        if (st.hasInteracted) updateFallback(input);
      },
      true
    );

    document.addEventListener("input", (e) => {
      const input = e.target;
      if (!input.checkValidity) return;
      const st = dirtyState.get(input) || { hasInteracted: false, hasBlurred: false };
      st.hasInteracted = true;
      dirtyState.set(input, st);
      if (st.hasBlurred) updateFallback(input);
    });

    document.addEventListener(
      "invalid",
      (e) => {
        const input = e.target;
        if (!input.checkValidity) return;
        dirtyState.set(input, { hasInteracted: true, hasBlurred: true });
        announced.add(input);
        updateFallback(input);
      },
      true
    );
  } else {
    document.addEventListener("blur", (e) => syncAria(e.target, true), true);
    document.addEventListener("input", (e) => {
      if (e.target.hasAttribute("aria-invalid")) syncAria(e.target);
    });
    document.addEventListener("change", (e) => syncAria(e.target, true), true);
    document.addEventListener(
      "invalid",
      (e) => {
        announced.add(e.target);
        syncAria(e.target);
      },
      true
    );
  }

  document.addEventListener(
    "reset",
    (e) => {
      setTimeout(() => {
        for (const el of e.target.elements) {
          dirtyState.delete(el);
          el.classList.remove("user-invalid-fallback", "user-valid-fallback");
          syncAria(el);
        }
      });
    },
    true
  );

  return {
    validateForm(form) {
      const valid = form.checkValidity();
      if (!valid) {
        for (const el of form.elements) {
          if (el.checkValidity && !el.validity.valid) {
            if (!supportsUserInvalid) {
              dirtyState.set(el, { hasInteracted: true, hasBlurred: true });
              el.classList.add("user-invalid-fallback");
            }
            el.setAttribute("aria-invalid", "true");
            linkError(el, true);
            flagged.add(el);
          }
        }
        const firstInvalid = form.querySelector(":invalid");
        firstInvalid?.focus();
      }
      return valid;
    },
  };
}

// ==========================================================================
// 4. MediSync Queue & Appointment State
// ==========================================================================
const STORAGE_QUEUE_KEY = "medisync_queue_v1";
const STORAGE_SESSION_KEY = "medisync_session_v1";
const STORAGE_PATIENTS_KEY = "medisync_patients_v1";

const DEFAULT_PATIENTS = [
  {
    name: "Ananya Verma",
    phone: "+91 98765 43210",
    email: "ananya.patient@medisync.health",
    password: "MediSync2026!",
  },
];

const DEPARTMENT_DOCTORS = {
  Cardiology: [
    { name: "Dr. Ananya Sharma", specialty: "Senior Cardiologist", room: "Room 204" },
    { name: "Dr. Kabir Malhotra", specialty: "Interventional Cardiology", room: "Room 206" },
  ],
  Orthopedics: [
    { name: "Dr. Vikram Nair", specialty: "Joint & Trauma", room: "Room 112" },
    { name: "Dr. Neha Kulkarni", specialty: "Sports Orthopedics", room: "Room 114" },
  ],
  Pediatrics: [
    { name: "Dr. Meera Patel", specialty: "Child Specialist", room: "Room 105" },
    { name: "Dr. Arjun Menon", specialty: "Neonatology", room: "Room 107" },
  ],
  "General Medicine": [
    { name: "Dr. Rohan Verma", specialty: "Internal Medicine", room: "Room 101" },
    { name: "Dr. Sanya Iyer", specialty: "Family Physician", room: "Room 103" },
  ],
  "Diagnostics & Lab": [
    { name: "Phlebotomy Bay 03", specialty: "Blood & Pathology", room: "Lab Wing B" },
    { name: "Radiology Suite 02", specialty: "Imaging & ECG", room: "Lab Wing B" },
  ],
  Dermatology: [
    { name: "Dr. Kavita Rao", specialty: "Clinical Dermatology", room: "Room 308" },
    { name: "Dr. Siddharth Bose", specialty: "Skin & Allergy", room: "Room 310" },
  ],
};

function getLocalPlainDateOffset(days = 0) {
  if (typeof Temporal !== "undefined") {
    return Temporal.Now.plainDateISO().add({ days }).toString();
  }
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatPlainDateForDisplay(isoDate) {
  if (!isoDate) return "";
  if (typeof Temporal !== "undefined") {
    return Temporal.PlainDate.from(isoDate).toLocaleString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

const DEFAULT_DEPARTMENTS = [
  {
    id: "Cardiology",
    prefix: "C",
    doctor: "Dr. Ananya Sharma",
    room: "Room 204",
    avgMinutesPerPatient: 9,
    currentNum: 104,
    lastIssuedNum: 108,
    status: "Active",
    customTokens: {
      "C-106": { patient: "Priya Menon", slot: "Today · 01:00 PM", priority: "Standard" },
    },
  },
  {
    id: "Orthopedics",
    prefix: "O",
    doctor: "Dr. Vikram Nair",
    room: "Room 112",
    avgMinutesPerPatient: 11,
    currentNum: 208,
    lastIssuedNum: 213,
    status: "Active",
    customTokens: {},
  },
  {
    id: "Pediatrics",
    prefix: "P",
    doctor: "Dr. Meera Patel",
    room: "Room 105",
    avgMinutesPerPatient: 8,
    currentNum: 312,
    lastIssuedNum: 316,
    status: "Active",
    customTokens: {},
  },
  {
    id: "General Medicine",
    prefix: "G",
    doctor: "Dr. Rohan Verma",
    room: "Room 101",
    avgMinutesPerPatient: 7,
    currentNum: 519,
    lastIssuedNum: 526,
    status: "Busy",
    customTokens: {},
  },
  {
    id: "Diagnostics & Lab",
    prefix: "D",
    doctor: "Phlebotomy Bay 03",
    room: "Lab Wing B",
    avgMinutesPerPatient: 5,
    currentNum: 405,
    lastIssuedNum: 409,
    status: "Active",
    customTokens: {},
  },
  {
    id: "Dermatology",
    prefix: "S",
    doctor: "Dr. Kavita Rao",
    room: "Room 308",
    avgMinutesPerPatient: 10,
    currentNum: 602,
    lastIssuedNum: 604,
    status: "Active",
    customTokens: {},
  },
];

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_QUEUE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.departments) && typeof parsed.servedToday === "number") {
        return parsed;
      }
    }
  } catch {
    // Fallback to defaults
  }
  return {
    servedToday: 248,
    lastUpdatedText: "Synced just now",
    departments: structuredClone(DEFAULT_DEPARTMENTS),
  };
}

function saveState(state) {
  try {
    localStorage.setItem(STORAGE_QUEUE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

function loadSession() {
  try {
    const raw = localStorage.getItem(STORAGE_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveSession(session) {
  try {
    if (session) localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(STORAGE_SESSION_KEY);
  } catch {
    // Ignore
  }
}

function loadPatients() {
  try {
    const raw = localStorage.getItem(STORAGE_PATIENTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length) return parsed;
    }
  } catch {
    // Fallback to defaults
  }
  return structuredClone(DEFAULT_PATIENTS);
}

function savePatients(patients) {
  try {
    localStorage.setItem(STORAGE_PATIENTS_KEY, JSON.stringify(patients));
  } catch {
    // Ignore storage quota errors
  }
}

function setupPasswordToggle(button, input) {
  if (!button || !input) return;
  button.addEventListener("click", () => {
    const showing = input.type === "text";
    input.type = showing ? "password" : "text";
    button.setAttribute("aria-pressed", String(!showing));
    button.setAttribute("aria-label", showing ? "Show password" : "Hide password");
    button.textContent = showing ? "Show" : "Hide";
  });
}

const formatToken = (prefix, num) => `${prefix}-${num}`;

function getStatusBadgeInfo(dept) {
  const waiting = Math.max(0, dept.lastIssuedNum - dept.currentNum);
  if (waiting === 0) return { label: "Open · No Wait", cls: "status-ready" };
  if (waiting >= 6 || dept.status === "Busy") return { label: "High Volume", cls: "status-next" };
  return { label: "On Schedule", cls: "status-ready" };
}

// ==========================================================================
// 5. Render & Interactive Bindings
// ==========================================================================
document.addEventListener("DOMContentLoaded", () => {
  initResponsiveNavbar();
  const validator = initFormValidation();

  const state = loadState();
  const patients = loadPatients();
  let session = loadSession();
  let activeLookupToken = "C-106";

  // Elements
  const heroServedEl = document.getElementById("hero-served-count");
  const heroUpdatedEl = document.getElementById("hero-last-updated");
  const spotlightTokenEl = document.getElementById("spotlight-token");
  const spotlightMetaEl = document.getElementById("spotlight-meta");
  const spotlightWaitEl = document.getElementById("spotlight-wait");
  const heroMiniListEl = document.getElementById("hero-mini-list");

  const queueBodyEl = document.getElementById("queue-table-body");
  const deptFilterEl = document.getElementById("dept-filter");
  const staffColHeaderEl = document.getElementById("staff-col-header");
  const simulateAdvanceBtn = document.getElementById("simulate-advance-btn");

  const tokenSearchForm = document.getElementById("token-search-form");
  const tokenQueryInput = document.getElementById("token-query");
  const tokenResultEl = document.getElementById("token-result");

  const bookingForm = document.getElementById("booking-form");
  const bookingDeptSelect = document.getElementById("booking-dept");
  const bookingDoctorSelect = document.getElementById("booking-doctor");
  const bookingDateInput = document.getElementById("booking-date");
  const bookingPatientNameInput = document.getElementById("patient-name");
  const bookingPatientPhoneInput = document.getElementById("patient-phone");
  const bookingConfirmationEl = document.getElementById("booking-confirmation");
  const openRegisterBtn = document.getElementById("open-register-btn");

  const loginDialog = document.getElementById("login-dialog");
  const loginDialogTitle = document.getElementById("login-dialog-title");
  const tabSignin = document.getElementById("tab-signin");
  const tabRegister = document.getElementById("tab-register");
  const panelSignin = document.getElementById("panel-signin");
  const panelRegister = document.getElementById("panel-register");
  const switchToRegisterBtn = document.getElementById("switch-to-register-btn");
  const switchToSigninBtn = document.getElementById("switch-to-signin-btn");

  const loginForm = document.getElementById("login-form");
  const loginAuthAlert = document.getElementById("login-auth-alert");
  const navLoginBtn = document.getElementById("nav-login-btn");
  const fillDemoBtn = document.getElementById("fill-demo-btn");
  const togglePwBtn = document.getElementById("toggle-password-btn");
  const loginPwInput = document.getElementById("login-password");
  const loginEmailInput = document.getElementById("login-email");

  const registerForm = document.getElementById("register-form");
  const registerAuthAlert = document.getElementById("register-auth-alert");
  const regNameInput = document.getElementById("reg-name");
  const regTogglePwBtn = document.getElementById("reg-toggle-password-btn");
  const regPwInput = document.getElementById("reg-password");

  const sessionBanner = document.getElementById("session-banner");
  const sessionRoleBadge = document.getElementById("session-role-badge");
  const sessionUserText = document.getElementById("session-user-text");
  const logoutBtn = document.getElementById("logout-btn");

  const formatTimeNow = () => {
    return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  };

  function renderHeroPreview() {
    const cardio = state.departments[0];
    const waitingCardio = Math.max(0, cardio.lastIssuedNum - cardio.currentNum);
    heroServedEl.textContent = String(state.servedToday);
    heroUpdatedEl.textContent = `Synced ${state.lastUpdatedText} · Wing A & B`;
    spotlightTokenEl.textContent = formatToken(cardio.prefix, cardio.currentNum);
    spotlightMetaEl.textContent = `${cardio.doctor} · ${cardio.room}`;
    spotlightWaitEl.textContent = `${Math.max(5, waitingCardio * cardio.avgMinutesPerPatient)} min`;

    heroMiniListEl.replaceChildren();
    for (const dept of state.departments.slice(1, 4)) {
      const li = document.createElement("li");
      li.className = "mini-queue-item";

      const infoDiv = document.createElement("div");
      const deptSpan = document.createElement("span");
      deptSpan.className = "mini-queue-dept";
      deptSpan.textContent = dept.id;

      const docSpan = document.createElement("span");
      docSpan.className = "mini-queue-doc";
      docSpan.textContent = `${dept.doctor} · ${dept.room}`;
      infoDiv.append(deptSpan, docSpan);

      const tokSpan = document.createElement("span");
      tokSpan.className = "mini-queue-token";
      tokSpan.textContent = formatToken(dept.prefix, dept.currentNum);

      li.append(infoDiv, tokSpan);
      heroMiniListEl.append(li);
    }
  }

  function renderQueueTable() {
    const filter = deptFilterEl.value;
    const isStaff = session?.role === "staff";
    staffColHeaderEl.hidden = !isStaff;

    queueBodyEl.replaceChildren();

    const rows = state.departments.filter((d) => filter === "all" || d.id === filter);
    for (const dept of rows) {
      const tr = document.createElement("tr");
      const waitingCount = Math.max(0, dept.lastIssuedNum - dept.currentNum);
      const nextToken = waitingCount > 0 ? formatToken(dept.prefix, dept.currentNum + 1) : "—";
      const estWait = waitingCount * dept.avgMinutesPerPatient;
      const badge = getStatusBadgeInfo(dept);

      // Department header cell (sticky row header)
      const th = document.createElement("th");
      th.scope = "row";
      th.textContent = dept.id;
      const sub = document.createElement("span");
      sub.className = "dept-subtext";
      sub.textContent = `${dept.doctor} · ${dept.room}`;
      th.append(sub);

      // Now Serving
      const tdServing = document.createElement("td");
      tdServing.dataset.label = "Now Serving";
      const servingPill = document.createElement("span");
      servingPill.className = "token-pill";
      servingPill.textContent = formatToken(dept.prefix, dept.currentNum);
      tdServing.append(servingPill);

      // Next Token
      const tdNext = document.createElement("td");
      tdNext.dataset.label = "Next Token";
      tdNext.textContent = nextToken;

      // Waiting
      const tdWaiting = document.createElement("td");
      tdWaiting.dataset.label = "Waiting";
      tdWaiting.textContent = `${waitingCount} ${waitingCount === 1 ? "patient" : "patients"}`;

      // Est. Wait
      const tdWait = document.createElement("td");
      tdWait.dataset.label = "Est. Wait";
      tdWait.textContent = waitingCount === 0 ? "Immediate" : `~${estWait} min`;

      // Status
      const tdStatus = document.createElement("td");
      tdStatus.dataset.label = "Status";
      const statusBadge = document.createElement("span");
      statusBadge.className = `status-badge ${badge.cls}`;
      statusBadge.textContent = badge.label;
      tdStatus.append(statusBadge);

      tr.append(th, tdServing, tdNext, tdWaiting, tdWait, tdStatus);

      if (isStaff) {
        const tdAction = document.createElement("td");
        tdAction.dataset.label = "Staff Action";
        const callBtn = document.createElement("button");
        callBtn.type = "button";
        callBtn.className = "btn btn-primary btn-sm";
        callBtn.textContent = "Call Next";
        callBtn.disabled = waitingCount === 0;
        callBtn.addEventListener("click", () => advanceDepartment(dept.id));
        tdAction.append(callBtn);
        tr.append(tdAction);
      }

      queueBodyEl.append(tr);
    }
  }

  function lookupToken(rawCode) {
    const code = rawCode.trim().toUpperCase();
    activeLookupToken = code;
    tokenResultEl.replaceChildren();

    const match = /^([A-Z])-(\d+)$/.exec(code);
    if (!match) {
      const msg = document.createElement("p");
      msg.style.margin = "0";
      msg.textContent = `Token "${code}" was not recognized. Use a prefix and number like C-106 or O-209.`;
      tokenResultEl.append(msg);
      return;
    }

    const [, prefix, numStr] = match;
    const num = Number.parseInt(numStr, 10);
    const dept = state.departments.find((d) => d.prefix === prefix);

    if (!dept || num < dept.currentNum - 15 || num > dept.lastIssuedNum) {
      const msg = document.createElement("p");
      msg.style.margin = "0";
      msg.textContent = `No active appointment found for token ${code}. Try a sample token above or book a new slot.`;
      tokenResultEl.append(msg);
      return;
    }

    const diff = num - dept.currentNum;
    let statusLabel = "Waiting in Queue";
    let statusCls = "status-wait";
    let stepIndex = 1; // 0: Checked In, 1: Vitals, 2: Next Up, 3: With Doctor

    if (diff < 0) {
      statusLabel = "Consultation Completed";
      statusCls = "status-ready";
      stepIndex = 4;
    } else if (diff === 0) {
      statusLabel = "Now Serving · Proceed to Room";
      statusCls = "status-ready";
      stepIndex = 3;
    } else if (diff === 1) {
      statusLabel = "Next in Line · Be Ready";
      statusCls = "status-next";
      stepIndex = 2;
    }

    const topRow = document.createElement("div");
    topRow.className = "token-result-top";

    const idEl = document.createElement("div");
    idEl.className = "token-result-id";
    idEl.textContent = code;

    const badgeEl = document.createElement("span");
    badgeEl.className = `status-badge ${statusCls}`;
    badgeEl.textContent = statusLabel;
    topRow.append(idEl, badgeEl);

    const metaGrid = document.createElement("div");
    metaGrid.className = "token-result-meta";

    const customInfo = dept.customTokens?.[code];
    const assignedDoctor = customInfo?.doctor || dept.doctor;
    const assignedRoom = customInfo?.room || dept.room;
    const metaItems = [
      ["Department", dept.id],
      ["Doctor & Room", `${assignedDoctor} · ${assignedRoom}`],
      ["Patients Ahead", diff <= 0 ? "0" : String(diff)],
      ["Estimated Wait", diff <= 0 ? "0 min" : `~${diff * dept.avgMinutesPerPatient} min`],
    ];
    if (customInfo) {
      metaItems.push(["Patient", customInfo.patient], ["Appointment", customInfo.slot]);
    }

    for (const [k, v] of metaItems) {
      const cell = document.createElement("div");
      const lbl = document.createElement("span");
      lbl.className = "token-meta-label";
      lbl.textContent = k;
      const val = document.createElement("span");
      val.className = "token-meta-val";
      val.textContent = v;
      cell.append(lbl, val);
      metaGrid.append(cell);
    }

    const stepper = document.createElement("ol");
    stepper.className = "token-stepper";
    stepper.setAttribute("aria-label", "Consultation progress");
    const steps = ["Checked In", "Vitals", "Next Up", "With Doctor"];
    steps.forEach((label, idx) => {
      const li = document.createElement("li");
      li.className = "token-step";
      if (idx < stepIndex) li.classList.add("is-done");
      else if (idx === stepIndex) li.classList.add("is-current");
      li.textContent = label;
      stepper.append(li);
    });

    tokenResultEl.append(topRow, metaGrid, stepper);
  }

  function advanceDepartment(deptId) {
    const dept = state.departments.find((d) => d.id === deptId);
    if (!dept) return;
    if (dept.currentNum < dept.lastIssuedNum) {
      dept.currentNum += 1;
    } else {
      dept.currentNum += 1;
      dept.lastIssuedNum += 2;
    }
    state.servedToday += 1;
    state.lastUpdatedText = `at ${formatTimeNow()}`;
    saveState(state);
    renderAll();
  }

  function advanceAllActiveSample() {
    // Advance first two departments that have waiting patients (or rotate one)
    let advanced = 0;
    for (const dept of state.departments) {
      if (dept.currentNum < dept.lastIssuedNum) {
        dept.currentNum += 1;
        state.servedToday += 1;
        advanced += 1;
        if (advanced >= 2) break;
      }
    }
    if (advanced === 0) {
      state.departments[0].lastIssuedNum += 3;
      state.departments[0].currentNum += 1;
      state.servedToday += 1;
    }
    state.lastUpdatedText = `at ${formatTimeNow()}`;
    saveState(state);
    renderAll();
  }

  function prefillBookingFromSession() {
    if (session?.role === "patient") {
      if (session.name && !bookingPatientNameInput.value.trim()) {
        bookingPatientNameInput.value = session.name;
      }
      if (session.phone && !bookingPatientPhoneInput.value.trim()) {
        bookingPatientPhoneInput.value = session.phone;
      }
    }
  }

  function renderSessionUI() {
    if (session) {
      sessionBanner.hidden = false;
      sessionRoleBadge.textContent =
        session.role === "staff" ? "Hospital Staff / Doctor" : "Patient Portal";
      sessionUserText.textContent = session.name
        ? `Signed in as ${session.name} (${session.email})`
        : `Signed in as ${session.email}`;
      navLoginBtn.textContent = session.role === "staff" ? "Staff Portal" : "My Account";
      prefillBookingFromSession();
    } else {
      sessionBanner.hidden = true;
      navLoginBtn.textContent = "Login";
    }
    renderQueueTable();
  }

  function renderAll() {
    renderHeroPreview();
    renderQueueTable();
    if (activeLookupToken) {
      lookupToken(activeLookupToken);
    }
  }

  // Event Listeners
  deptFilterEl.addEventListener("change", renderQueueTable);
  simulateAdvanceBtn.addEventListener("click", advanceAllActiveSample);

  tokenSearchForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!validator.validateForm(tokenSearchForm)) return;
    lookupToken(tokenQueryInput.value);
  });

  document.querySelectorAll("[data-sample-token]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const code = btn.dataset.sampleToken;
      tokenQueryInput.value = code;
      lookupToken(code);
    });
  });

  // Dynamic Department -> Doctor Selector & Date Bounds
  function initBookingDateBounds() {
    const todayIso = getLocalPlainDateOffset(0);
    const maxIso = getLocalPlainDateOffset(30);
    bookingDateInput.min = todayIso;
    bookingDateInput.max = maxIso;
    if (!bookingDateInput.value) {
      bookingDateInput.value = todayIso;
    }
  }

  function populateDoctorsForDepartment(departmentName) {
    const doctors = DEPARTMENT_DOCTORS[departmentName] || [];
    bookingDoctorSelect.replaceChildren();

    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.disabled = true;
    placeholder.selected = true;
    placeholder.textContent = doctors.length ? "Choose a doctor" : "Select department first";
    bookingDoctorSelect.append(placeholder);

    for (const doc of doctors) {
      const opt = document.createElement("option");
      opt.value = doc.name;
      opt.textContent = `${doc.name} (${doc.specialty} · ${doc.room})`;
      bookingDoctorSelect.append(opt);
    }

    bookingDoctorSelect.disabled = doctors.length === 0;
    bookingDoctorSelect.setAttribute("aria-invalid", "false");
  }

  bookingDeptSelect?.addEventListener("change", () => {
    populateDoctorsForDepartment(bookingDeptSelect.value);
  });

  initBookingDateBounds();
  populateDoctorsForDepartment("");

  // Appointment Booking & Token Generation
  bookingForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!validator.validateForm(bookingForm)) return;

    const formData = new FormData(bookingForm);
    const patientName = String(formData.get("patientName") || "").trim();
    const departmentName = String(formData.get("department") || "");
    const doctorName = String(formData.get("doctor") || "");
    const appointmentDate = String(formData.get("appointmentDate") || "");
    const appointmentTime = String(formData.get("appointmentTime") || "");
    const priority = String(formData.get("priority") || "Standard");

    const dept = state.departments.find((d) => d.id === departmentName);
    if (!dept) return;

    const selectedDocObj = (DEPARTMENT_DOCTORS[departmentName] || []).find(
      (d) => d.name === doctorName
    );
    const assignedDoctor = selectedDocObj?.name || dept.doctor;
    const assignedRoom = selectedDocObj?.room || dept.room;
    const formattedDate = formatPlainDateForDisplay(appointmentDate);
    const slotSummary = `${formattedDate} · ${appointmentTime}`;

    dept.lastIssuedNum += 1;
    const newToken = formatToken(dept.prefix, dept.lastIssuedNum);
    dept.customTokens = dept.customTokens || {};
    dept.customTokens[newToken] = {
      patient: patientName,
      doctor: assignedDoctor,
      room: assignedRoom,
      date: appointmentDate,
      time: appointmentTime,
      slot: slotSummary,
      priority,
    };
    state.lastUpdatedText = `at ${formatTimeNow()}`;
    saveState(state);

    const ahead = Math.max(0, dept.lastIssuedNum - dept.currentNum);
    const estWait = ahead * dept.avgMinutesPerPatient;

    bookingConfirmationEl.hidden = false;
    bookingConfirmationEl.replaceChildren();

    const heading = document.createElement("div");
    heading.style.fontWeight = "700";
    heading.textContent = "Appointment Confirmed · Digital Token Issued";

    const codeEl = document.createElement("div");
    codeEl.className = "token-pass-code";
    codeEl.textContent = newToken;

    const details = document.createElement("p");
    details.style.margin = "0.25rem 0 0.75rem";
    details.style.fontSize = "var(--text-sm)";
    details.textContent = `${patientName} · ${dept.id} (${assignedDoctor}, ${assignedRoom}) · ${slotSummary} · Est. wait ~${estWait} min.`;

    const trackBtn = document.createElement("button");
    trackBtn.type = "button";
    trackBtn.className = "btn btn-primary btn-sm";
    trackBtn.textContent = `Track ${newToken} in Live Lookup`;
    trackBtn.addEventListener("click", () => {
      tokenQueryInput.value = newToken;
      lookupToken(newToken);
      document.getElementById("live-queue")?.scrollIntoView({ behavior: "smooth" });
    });

    bookingConfirmationEl.append(heading, codeEl, details, trackBtn);
    bookingForm.reset();
    initBookingDateBounds();
    populateDoctorsForDepartment("");
    prefillBookingFromSession();
    renderAll();
  });

  // Auth Dialog Tabs & Account Flows
  const setAuthAlert = (el, msg) => {
    if (!el) return;
    if (msg) {
      el.textContent = msg;
      el.hidden = false;
    } else {
      el.textContent = "";
      el.hidden = true;
    }
  };

  function switchAuthTab(mode, { focusField = false } = {}) {
    const isRegister = mode === "register";
    tabSignin.setAttribute("aria-selected", String(!isRegister));
    tabSignin.tabIndex = isRegister ? -1 : 0;
    tabRegister.setAttribute("aria-selected", String(isRegister));
    tabRegister.tabIndex = isRegister ? 0 : -1;

    panelSignin.hidden = isRegister;
    panelRegister.hidden = !isRegister;
    loginDialogTitle.textContent = isRegister ? "Patient Registration" : "Sign in to MediSync";
    setAuthAlert(loginAuthAlert, "");
    setAuthAlert(registerAuthAlert, "");

    if (focusField) {
      (isRegister ? regNameInput : loginEmailInput)?.focus();
    }
  }

  tabSignin?.addEventListener("click", () => switchAuthTab("signin"));
  tabRegister?.addEventListener("click", () => switchAuthTab("register"));
  switchToRegisterBtn?.addEventListener("click", () => switchAuthTab("register", { focusField: true }));
  switchToSigninBtn?.addEventListener("click", () => switchAuthTab("signin", { focusField: true }));

  const authTabs = [tabSignin, tabRegister].filter(Boolean);
  authTabs.forEach((tab, idx) => {
    tab.addEventListener("keydown", (e) => {
      let nextIdx = null;
      if (e.key === "ArrowRight") nextIdx = (idx + 1) % authTabs.length;
      else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + authTabs.length) % authTabs.length;
      else if (e.key === "Home") nextIdx = 0;
      else if (e.key === "End") nextIdx = authTabs.length - 1;
      if (nextIdx !== null) {
        e.preventDefault();
        const nextTab = authTabs[nextIdx];
        switchAuthTab(nextTab === tabRegister ? "register" : "signin");
        nextTab.focus();
      }
    });
  });

  openRegisterBtn?.addEventListener("click", () => {
    switchAuthTab("register");
    if (!loginDialog.open) loginDialog.showModal();
    regNameInput?.focus();
  });

  navLoginBtn?.addEventListener("click", () => switchAuthTab("signin"));
  document.getElementById("footer-login-btn")?.addEventListener("click", () => switchAuthTab("signin"));

  setupPasswordToggle(togglePwBtn, loginPwInput);
  setupPasswordToggle(regTogglePwBtn, regPwInput);

  fillDemoBtn.addEventListener("click", () => {
    setAuthAlert(loginAuthAlert, "");
    const selectedRole =
      loginForm.querySelector('input[name="role"]:checked')?.value || "patient";
    loginEmailInput.value =
      selectedRole === "staff" ? "dr.sharma@medisync.health" : "ananya.patient@medisync.health";
    loginPwInput.value = "MediSync2026!";
    loginEmailInput.dispatchEvent(new Event("input", { bubbles: true }));
    loginPwInput.dispatchEvent(new Event("input", { bubbles: true }));
  });

  loginForm.addEventListener("submit", (event) => {
    event.preventDefault();
    setAuthAlert(loginAuthAlert, "");
    if (!validator.validateForm(loginForm)) return;

    const data = new FormData(loginForm);
    const email = String(data.get("email") || "").trim().toLowerCase();
    const password = String(data.get("password") || "");
    const role = String(data.get("role") || "patient");

    if (role === "patient") {
      const account = patients.find((p) => p.email.toLowerCase() === email);
      if (!account) {
        setAuthAlert(
          loginAuthAlert,
          "No patient account found for this email. Switch to Patient Register to create one, or use Demo Credentials."
        );
        loginEmailInput.focus();
        return;
      }
      if (account.password !== password) {
        setAuthAlert(
          loginAuthAlert,
          "Incorrect password for this patient account. Please try again or use Demo Credentials."
        );
        loginPwInput.focus();
        return;
      }
      session = { email: account.email, name: account.name, phone: account.phone, role: "patient" };
    } else {
      session = { email, name: "Dr. Ananya Sharma", role: "staff" };
    }

    saveSession(session);
    renderSessionUI();
    loginDialog.close("signed-in");
    loginForm.reset();
  });

  registerForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    setAuthAlert(registerAuthAlert, "");
    if (!validator.validateForm(registerForm)) return;

    const data = new FormData(registerForm);
    const name = String(data.get("fullName") || "").trim();
    const phone = String(data.get("phone") || "").trim();
    const email = String(data.get("email") || "").trim().toLowerCase();
    const password = String(data.get("password") || "");

    const exists = patients.some((p) => p.email.toLowerCase() === email);
    if (exists) {
      setAuthAlert(
        registerAuthAlert,
        "A patient account with this email already exists. Please sign in instead."
      );
      return;
    }

    const newPatient = { name, phone, email, password };
    patients.push(newPatient);
    savePatients(patients);

    session = { email, name, phone, role: "patient" };
    saveSession(session);
    renderSessionUI();
    loginDialog.close("registered");
    registerForm.reset();
  });

  loginDialog.addEventListener("close", () => {
    loginDialog.returnValue = "";
    setAuthAlert(loginAuthAlert, "");
    setAuthAlert(registerAuthAlert, "");
  });

  logoutBtn.addEventListener("click", () => {
    session = null;
    saveSession(null);
    renderSessionUI();
  });

  // Initial render
  tokenQueryInput.value = activeLookupToken;
  renderSessionUI();
  renderAll();
});
