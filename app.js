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

const DEFAULT_APPOINTMENTS = [
  {
    token: "C-104",
    num: 104,
    department: "Cardiology",
    doctor: "Dr. Ananya Sharma",
    room: "Room 204",
    patient: "Meenakshi Rao",
    phone: "+91 98111 20341",
    date: getLocalPlainDateOffset(0),
    time: "11:30 AM – 12:00 PM",
    priority: "Standard",
    status: "In Consultation",
  },
  {
    token: "C-105",
    num: 105,
    department: "Cardiology",
    doctor: "Dr. Ananya Sharma",
    room: "Room 204",
    patient: "Arjun Kapoor",
    phone: "+91 98204 51290",
    date: getLocalPlainDateOffset(0),
    time: "Immediate Walk-In Queue",
    priority: "Senior Citizen",
    status: "Waiting",
  },
  {
    token: "C-106",
    num: 106,
    department: "Cardiology",
    doctor: "Dr. Ananya Sharma",
    room: "Room 204",
    patient: "Priya Menon",
    phone: "+91 98201 44510",
    date: getLocalPlainDateOffset(0),
    time: "02:00 PM – 02:30 PM",
    priority: "Standard",
    status: "Waiting",
  },
  {
    token: "C-107",
    num: 107,
    department: "Cardiology",
    doctor: "Dr. Kabir Malhotra",
    room: "Room 206",
    patient: "Devansh Joshi",
    phone: "+91 98332 11804",
    date: getLocalPlainDateOffset(0),
    time: "02:00 PM – 02:30 PM",
    priority: "Follow-Up",
    status: "Waiting",
  },
  {
    token: "C-108",
    num: 108,
    department: "Cardiology",
    doctor: "Dr. Ananya Sharma",
    room: "Room 204",
    patient: "Nandini Das",
    phone: "+91 98450 99812",
    date: getLocalPlainDateOffset(0),
    time: "03:30 PM – 04:00 PM",
    priority: "Standard",
    status: "Waiting",
  },
  {
    token: "O-208",
    num: 208,
    department: "Orthopedics",
    doctor: "Dr. Vikram Nair",
    room: "Room 112",
    patient: "Rakesh Gupta",
    phone: "+91 98109 77321",
    date: getLocalPlainDateOffset(0),
    time: "11:30 AM – 12:00 PM",
    priority: "Standard",
    status: "In Consultation",
  },
  {
    token: "O-209",
    num: 209,
    department: "Orthopedics",
    doctor: "Dr. Vikram Nair",
    room: "Room 112",
    patient: "Sneha Kulkarni",
    phone: "+91 98221 33409",
    date: getLocalPlainDateOffset(0),
    time: "02:00 PM – 02:30 PM",
    priority: "Standard",
    status: "Waiting",
  },
  {
    token: "O-210",
    num: 210,
    department: "Orthopedics",
    doctor: "Dr. Neha Kulkarni",
    room: "Room 114",
    patient: "Harish Bhat",
    phone: "+91 98441 66012",
    date: getLocalPlainDateOffset(0),
    time: "03:30 PM – 04:00 PM",
    priority: "Senior Citizen",
    status: "Waiting",
  },
  {
    token: "P-312",
    num: 312,
    department: "Pediatrics",
    doctor: "Dr. Meera Patel",
    room: "Room 105",
    patient: "Aarohi Shah",
    phone: "+91 98980 22314",
    date: getLocalPlainDateOffset(0),
    time: "11:30 AM – 12:00 PM",
    priority: "Standard",
    status: "In Consultation",
  },
  {
    token: "P-313",
    num: 313,
    department: "Pediatrics",
    doctor: "Dr. Meera Patel",
    room: "Room 105",
    patient: "Vihaan Desai",
    phone: "+91 98791 45201",
    date: getLocalPlainDateOffset(0),
    time: "02:00 PM – 02:30 PM",
    priority: "Standard",
    status: "Waiting",
  },
  {
    token: "P-314",
    num: 314,
    department: "Pediatrics",
    doctor: "Dr. Arjun Menon",
    room: "Room 107",
    patient: "Reyansh Nair",
    phone: "+91 98470 55109",
    date: getLocalPlainDateOffset(0),
    time: "02:00 PM – 02:30 PM",
    priority: "Follow-Up",
    status: "Waiting",
  },
  {
    token: "G-519",
    num: 519,
    department: "General Medicine",
    doctor: "Dr. Rohan Verma",
    room: "Room 101",
    patient: "Suresh Iyer",
    phone: "+91 98180 41230",
    date: getLocalPlainDateOffset(0),
    time: "11:30 AM – 12:00 PM",
    priority: "Standard",
    status: "In Consultation",
  },
  {
    token: "G-520",
    num: 520,
    department: "General Medicine",
    doctor: "Dr. Sanya Iyer",
    room: "Room 103",
    patient: "Kavya Nambiar",
    phone: "+91 98455 77102",
    date: getLocalPlainDateOffset(0),
    time: "02:00 PM – 02:30 PM",
    priority: "Standard",
    status: "Waiting",
  },
  {
    token: "D-405",
    num: 405,
    department: "Diagnostics & Lab",
    doctor: "Phlebotomy Bay 03",
    room: "Lab Wing B",
    patient: "Farhan Siddiqui",
    phone: "+91 98310 66284",
    date: getLocalPlainDateOffset(0),
    time: "Immediate Walk-In Queue",
    priority: "Standard",
    status: "In Consultation",
  },
  {
    token: "D-406",
    num: 406,
    department: "Diagnostics & Lab",
    doctor: "Radiology Suite 02",
    room: "Lab Wing B",
    patient: "Anjali Bose",
    phone: "+91 98301 90412",
    date: getLocalPlainDateOffset(0),
    time: "02:00 PM – 02:30 PM",
    priority: "Standard",
    status: "Waiting",
  },
  {
    token: "S-602",
    num: 602,
    department: "Dermatology",
    doctor: "Dr. Kavita Rao",
    room: "Room 308",
    patient: "Tanvi Malhotra",
    phone: "+91 98112 88540",
    date: getLocalPlainDateOffset(0),
    time: "11:30 AM – 12:00 PM",
    priority: "Standard",
    status: "In Consultation",
  },
  {
    token: "S-603",
    num: 603,
    department: "Dermatology",
    doctor: "Dr. Siddharth Bose",
    room: "Room 310",
    patient: "Mohit Chatterjee",
    phone: "+91 98740 12908",
    date: getLocalPlainDateOffset(0),
    time: "03:30 PM – 04:00 PM",
    priority: "Standard",
    status: "Waiting",
  },
];

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_QUEUE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.departments) && typeof parsed.servedToday === "number") {
        if (!Array.isArray(parsed.appointments) || !parsed.appointments.length) {
          parsed.appointments = structuredClone(DEFAULT_APPOINTMENTS);
        }
        return parsed;
      }
    }
  } catch {
    // Fallback to defaults
  }
  return {
    servedToday: 248,
    lastUpdatedText: "just now",
    issuedTokens: DEFAULT_APPOINTMENTS.map((a) => a.token),
    departments: structuredClone(DEFAULT_DEPARTMENTS),
    appointments: structuredClone(DEFAULT_APPOINTMENTS),
  };
}

function issueUniqueToken(state, dept) {
  state.issuedTokens = Array.isArray(state.issuedTokens) ? state.issuedTokens : [];
  const used = new Set(state.issuedTokens);
  for (const d of state.departments) {
    if (d.customTokens) {
      for (const k of Object.keys(d.customTokens)) used.add(k);
    }
  }

  let candidateNum = dept.lastIssuedNum + 1;
  let candidateToken = `${dept.prefix}-${candidateNum}`;
  while (used.has(candidateToken)) {
    candidateNum += 1;
    candidateToken = `${dept.prefix}-${candidateNum}`;
  }

  dept.lastIssuedNum = candidateNum;
  state.issuedTokens.push(candidateToken);
  return {
    token: candidateToken,
    num: candidateNum,
    currentToken: `${dept.prefix}-${dept.currentNum}`,
    position: Math.max(0, candidateNum - dept.currentNum),
  };
}

function getQueuePositionDetails(dept, tokenNum) {
  const diff = tokenNum - dept.currentNum;
  if (diff < 0) {
    return {
      diff,
      ahead: 0,
      estWait: 0,
      positionText: "Completed",
      subtext: "Consultation already completed",
    };
  }
  if (diff === 0) {
    return {
      diff,
      ahead: 0,
      estWait: 0,
      positionText: "Now Serving",
      subtext: `Your turn now · Proceed to ${dept.room}`,
    };
  }
  const estWait = diff * dept.avgMinutesPerPatient;
  return {
    diff,
    ahead: diff,
    estWait,
    positionText: `#${diff} in Queue`,
    subtext: `${diff} ${diff === 1 ? "patient" : "patients"} ahead · Est. ~${estWait} min`,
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
  const queueSyncStatusEl = document.getElementById("queue-sync-status");
  const deptFilterEl = document.getElementById("dept-filter");
  const staffColHeaderEl = document.getElementById("staff-col-header");
  const autoSyncBtn = document.getElementById("auto-sync-btn");
  const simulateAdvanceBtn = document.getElementById("simulate-advance-btn");

  const doctorLockedCard = document.getElementById("doctor-locked-card");
  const doctorWorkspace = document.getElementById("doctor-workspace");
  const demoDoctorBtn = document.getElementById("demo-doctor-btn");
  const openStaffLoginBtn = document.getElementById("open-staff-login-btn");
  const sessionDoctorLink = document.getElementById("session-doctor-link");

  const docKpiTotal = document.getElementById("doc-kpi-total");
  const docKpiWaiting = document.getElementById("doc-kpi-waiting");
  const docKpiServing = document.getElementById("doc-kpi-serving");
  const docKpiCompleted = document.getElementById("doc-kpi-completed");

  const docCallDeptSelect = document.getElementById("doc-call-dept");
  const docCallNextBtn = document.getElementById("doc-call-next-btn");
  const docCallStatusEl = document.getElementById("doc-call-status");

  const docSearchInput = document.getElementById("doc-search-input");
  const docFilterDeptSelect = document.getElementById("doc-filter-dept");
  const docFilterStatusSelect = document.getElementById("doc-filter-status");
  const docTableBodyEl = document.getElementById("doctor-table-body");

  const rescheduleDialog = document.getElementById("reschedule-dialog");
  const rescheduleForm = document.getElementById("reschedule-form");
  const rescheduleSummaryEl = document.getElementById("reschedule-summary");
  const rescheduleTokenInput = document.getElementById("reschedule-token");
  const rescheduleDoctorSelect = document.getElementById("reschedule-doctor");
  const rescheduleDateInput = document.getElementById("reschedule-date");
  const rescheduleTimeSelect = document.getElementById("reschedule-time");

  const quickTokenForm = document.getElementById("quick-token-form");
  const quickTokenDeptSelect = document.getElementById("quick-token-dept");
  const dtsGeneratedNote = document.getElementById("dts-generated-note");
  const dtsCurrentTokenEl = document.getElementById("dts-current-token");
  const dtsCurrentDeptEl = document.getElementById("dts-current-dept");
  const dtsQueuePositionEl = document.getElementById("dts-queue-position");
  const dtsYourTokenEl = document.getElementById("dts-your-token");
  const dtsPositionMetaEl = document.getElementById("dts-position-meta");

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

  function getWaitingAppointments(deptId) {
    return (state.appointments || [])
      .filter((a) => a.department === deptId && a.status === "Waiting")
      .sort((a, b) => a.num - b.num);
  }

  function renderQueueTable() {
    const filter = deptFilterEl.value;
    const isStaff = session?.role === "staff";
    staffColHeaderEl.hidden = !isStaff;

    queueBodyEl.replaceChildren();

    const rows = state.departments.filter((d) => filter === "all" || d.id === filter);
    for (const dept of rows) {
      const tr = document.createElement("tr");
      const waitingAppts = getWaitingAppointments(dept.id);
      const waitingCount = waitingAppts.length > 0
        ? waitingAppts.length
        : Math.max(0, dept.lastIssuedNum - dept.currentNum);
      const nextToken = waitingAppts.length > 0
        ? waitingAppts[0].token
        : waitingCount > 0
          ? formatToken(dept.prefix, dept.currentNum + 1)
          : "—";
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

      // Waiting (count + waiting tokens preview)
      const tdWaiting = document.createElement("td");
      tdWaiting.dataset.label = "Waiting";
      const waitMain = document.createElement("span");
      waitMain.textContent = `${waitingCount} ${waitingCount === 1 ? "patient" : "patients"}`;
      tdWaiting.append(waitMain);
      if (waitingAppts.length > 0) {
        const waitTokens = document.createElement("span");
        waitTokens.className = "dept-subtext";
        const previewList = waitingAppts.slice(0, 3).map((a) => a.token).join(", ");
        waitTokens.textContent = waitingAppts.length > 3 ? `${previewList}…` : previewList;
        tdWaiting.append(waitTokens);
      }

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

    const apptRecord = (state.appointments || []).find((a) => a.token === code);
    const pos = getQueuePositionDetails(dept, num);
    const diff = pos.diff;
    let statusLabel = "Waiting in Queue";
    let statusCls = "status-wait";
    let stepIndex = 1; // 0: Checked In, 1: Vitals, 2: Next Up, 3: With Doctor

    if (apptRecord?.status === "Cancelled" || apptRecord?.status === "No-Show") {
      statusLabel = apptRecord.status;
      statusCls = "status-urgent";
      stepIndex = 0;
    } else if (apptRecord?.status === "Completed" || diff < 0) {
      statusLabel = "Consultation Completed";
      statusCls = "status-ready";
      stepIndex = 4;
    } else if (apptRecord?.status === "In Consultation" || diff === 0) {
      statusLabel = "Now Serving · Proceed to Room";
      statusCls = "status-ready";
      stepIndex = 3;
    } else if (diff === 1) {
      statusLabel = "Next in Line · Be Ready";
      statusCls = "status-next";
      stepIndex = 2;
    }

    renderDigitalTokenStrip(dept, code, num);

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
    const assignedDoctor = apptRecord?.doctor || customInfo?.doctor || dept.doctor;
    const assignedRoom = apptRecord?.room || customInfo?.room || dept.room;
    const metaItems = [
      ["Current Token", formatToken(dept.prefix, dept.currentNum)],
      ["Queue Position", pos.positionText],
      ["Department", dept.id],
      ["Doctor & Room", `${assignedDoctor} · ${assignedRoom}`],
      ["Patients Ahead", String(pos.ahead)],
      ["Estimated Wait", pos.ahead === 0 ? "0 min" : `~${pos.estWait} min`],
    ];
    if (apptRecord) {
      metaItems.push(
        ["Patient", apptRecord.patient],
        ["Appointment", `${formatPlainDateForDisplay(apptRecord.date)} · ${apptRecord.time}`]
      );
    } else if (customInfo) {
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

  function advanceDepartment(deptId, { allowSynthesize = false } = {}) {
    const dept = state.departments.find((d) => d.id === deptId);
    if (!dept) return null;

    // Mark currently serving appointment as Completed
    for (const appt of state.appointments) {
      if (appt.department === deptId && appt.status === "In Consultation") {
        appt.status = "Completed";
      }
    }

    const waitingList = getWaitingAppointments(deptId);
    let calledAppt = waitingList[0] || null;

    if (calledAppt) {
      dept.currentNum = Math.max(dept.currentNum + 1, calledAppt.num);
      calledAppt.status = "In Consultation";
    } else if (dept.currentNum < dept.lastIssuedNum) {
      dept.currentNum += 1;
    } else if (allowSynthesize) {
      const issued = issueUniqueToken(state, dept);
      dept.currentNum = issued.num;
      calledAppt = {
        token: issued.token,
        num: issued.num,
        department: dept.id,
        doctor: dept.doctor,
        room: dept.room,
        patient: "Walk-In Patient",
        phone: "+91 98000 00000",
        date: getLocalPlainDateOffset(0),
        time: "Immediate Walk-In Queue",
        priority: "Standard",
        status: "In Consultation",
      };
      state.appointments.push(calledAppt);
    } else {
      return { empty: true, department: dept.id };
    }

    state.servedToday += 1;
    state.lastUpdatedText = `at ${formatTimeNow()}`;
    saveState(state);
    renderAll();

    return {
      empty: false,
      department: dept.id,
      token: calledAppt ? calledAppt.token : formatToken(dept.prefix, dept.currentNum),
      patient: calledAppt?.patient || "Next Token",
      room: calledAppt?.room || dept.room,
    };
  }

  function advanceAllActiveSample() {
    let advanced = 0;
    for (const dept of state.departments) {
      const hasWaiting = getWaitingAppointments(dept.id).length > 0 || dept.currentNum < dept.lastIssuedNum;
      if (hasWaiting) {
        const res = advanceDepartment(dept.id);
        if (res && !res.empty) {
          advanced += 1;
          if (advanced >= 1) break;
        }
      }
    }
    if (advanced === 0) {
      advanceDepartment(state.departments[0].id, { allowSynthesize: true });
    }
  }

  function openRescheduleModal(appt) {
    if (!rescheduleDialog) return;
    rescheduleTokenInput.value = appt.token;
    rescheduleSummaryEl.textContent = `${appt.token} · ${appt.patient} (${appt.department})`;

    rescheduleDoctorSelect.replaceChildren();
    const docs = DEPARTMENT_DOCTORS[appt.department] || [];
    for (const doc of docs) {
      const opt = document.createElement("option");
      opt.value = doc.name;
      opt.textContent = `${doc.name} (${doc.specialty} · ${doc.room})`;
      if (doc.name === appt.doctor) opt.selected = true;
      rescheduleDoctorSelect.append(opt);
    }

    rescheduleDateInput.min = getLocalPlainDateOffset(0);
    rescheduleDateInput.max = getLocalPlainDateOffset(30);
    rescheduleDateInput.value = appt.date || getLocalPlainDateOffset(0);
    rescheduleTimeSelect.value = appt.time || "Immediate Walk-In Queue";

    if (!rescheduleDialog.open) rescheduleDialog.showModal();
  }

  function renderDoctorDashboard() {
    const isStaff = session?.role === "staff";
    if (doctorLockedCard) doctorLockedCard.hidden = isStaff;
    if (doctorWorkspace) doctorWorkspace.hidden = !isStaff;
    if (sessionDoctorLink) sessionDoctorLink.hidden = !isStaff;
    if (!isStaff || !docTableBodyEl) return;

    const all = state.appointments || [];
    docKpiTotal.textContent = String(all.length);
    docKpiWaiting.textContent = String(all.filter((a) => a.status === "Waiting").length);
    docKpiServing.textContent = String(all.filter((a) => a.status === "In Consultation").length);
    docKpiCompleted.textContent = String(all.filter((a) => a.status === "Completed").length);

    const searchQ = (docSearchInput?.value || "").trim().toLowerCase();
    const deptFilter = docFilterDeptSelect?.value || "all";
    const statusFilter = docFilterStatusSelect?.value || "all";

    const filtered = all
      .filter((a) => deptFilter === "all" || a.department === deptFilter)
      .filter((a) => statusFilter === "all" || a.status === statusFilter)
      .filter((a) => {
        if (!searchQ) return true;
        return (
          a.token.toLowerCase().includes(searchQ) ||
          a.patient.toLowerCase().includes(searchQ) ||
          a.doctor.toLowerCase().includes(searchQ)
        );
      })
      .sort((a, b) => {
        const rank = { "In Consultation": 0, Waiting: 1, Completed: 2, "No-Show": 3, Cancelled: 4 };
        const diffRank = (rank[a.status] ?? 5) - (rank[b.status] ?? 5);
        return diffRank !== 0 ? diffRank : a.num - b.num;
      });

    docTableBodyEl.replaceChildren();

    if (filtered.length === 0) {
      const emptyTr = document.createElement("tr");
      const emptyTd = document.createElement("td");
      emptyTd.colSpan = 6;
      emptyTd.textContent = "No patient appointments match the selected filters.";
      emptyTr.append(emptyTd);
      docTableBodyEl.append(emptyTr);
      return;
    }

    const statusOptions = ["Waiting", "In Consultation", "Completed", "No-Show", "Cancelled"];

    for (const appt of filtered) {
      const tr = document.createElement("tr");

      // Token (sticky row header)
      const thToken = document.createElement("th");
      thToken.scope = "row";
      const tokPill = document.createElement("span");
      tokPill.className = "token-pill";
      tokPill.textContent = appt.token;
      thToken.append(tokPill);

      // Patient
      const tdPatient = document.createElement("td");
      tdPatient.dataset.label = "Patient";
      const patName = document.createElement("strong");
      patName.textContent = appt.patient;
      const patPhone = document.createElement("span");
      patPhone.className = "dept-subtext";
      patPhone.textContent = appt.phone || "Registered";
      tdPatient.append(patName, patPhone);
      if (appt.priority && appt.priority !== "Standard") {
        const prio = document.createElement("span");
        prio.className = "priority-tag";
        prio.textContent = appt.priority;
        tdPatient.append(prio);
      }

      // Department & Doctor
      const tdDept = document.createElement("td");
      tdDept.dataset.label = "Department & Doctor";
      tdDept.textContent = appt.department;
      const docSub = document.createElement("span");
      docSub.className = "dept-subtext";
      docSub.textContent = `${appt.doctor} · ${appt.room}`;
      tdDept.append(docSub);

      // Date & Slot
      const tdSlot = document.createElement("td");
      tdSlot.dataset.label = "Date & Slot";
      tdSlot.textContent = formatPlainDateForDisplay(appt.date);
      const timeSub = document.createElement("span");
      timeSub.className = "dept-subtext";
      timeSub.textContent = appt.time;
      tdSlot.append(timeSub);

      // Update Status inline select
      const tdStatus = document.createElement("td");
      tdStatus.dataset.label = "Update Status";
      const sel = document.createElement("select");
      sel.className = "status-select";
      sel.setAttribute("aria-label", `Status for ${appt.token} ${appt.patient}`);
      for (const optLabel of statusOptions) {
        const opt = document.createElement("option");
        opt.value = optLabel;
        opt.textContent = optLabel;
        if (appt.status === optLabel) opt.selected = true;
        sel.append(opt);
      }
      sel.addEventListener("change", () => {
        const newStatus = sel.value;
        const dept = state.departments.find((d) => d.id === appt.department);
        if (newStatus === "In Consultation" && dept) {
          for (const other of state.appointments) {
            if (other.department === appt.department && other.token !== appt.token && other.status === "In Consultation") {
              other.status = "Completed";
            }
          }
          dept.currentNum = appt.num;
        }
        if (newStatus === "Completed" && appt.status !== "Completed") {
          state.servedToday += 1;
        }
        appt.status = newStatus;
        state.lastUpdatedText = `at ${formatTimeNow()}`;
        saveState(state);
        if (docCallStatusEl) {
          docCallStatusEl.textContent = `Updated ${appt.token} (${appt.patient}) status to ${newStatus}.`;
        }
        renderAll();
      });
      tdStatus.append(sel);

      // Manage Actions
      const tdManage = document.createElement("td");
      tdManage.dataset.label = "Manage";
      const actionsWrap = document.createElement("div");
      actionsWrap.className = "doctor-row-actions";

      if (appt.status === "Waiting") {
        const callOneBtn = document.createElement("button");
        callOneBtn.type = "button";
        callOneBtn.className = "btn btn-primary btn-sm";
        callOneBtn.textContent = "Call";
        callOneBtn.addEventListener("click", () => {
          const dept = state.departments.find((d) => d.id === appt.department);
          if (dept) {
            for (const other of state.appointments) {
              if (other.department === appt.department && other.status === "In Consultation") {
                other.status = "Completed";
              }
            }
            dept.currentNum = appt.num;
          }
          appt.status = "In Consultation";
          state.servedToday += 1;
          state.lastUpdatedText = `at ${formatTimeNow()}`;
          saveState(state);
          if (docCallStatusEl) {
            docCallStatusEl.textContent = `Now calling ${appt.token} (${appt.patient}) to ${appt.room}.`;
          }
          renderAll();
        });
        actionsWrap.append(callOneBtn);
      }

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "btn btn-secondary btn-sm";
      editBtn.textContent = "Manage";
      editBtn.addEventListener("click", () => openRescheduleModal(appt));
      actionsWrap.append(editBtn);

      if (appt.status !== "Cancelled" && appt.status !== "Completed") {
        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "btn btn-ghost btn-sm";
        cancelBtn.textContent = "Cancel";
        cancelBtn.addEventListener("click", () => {
          appt.status = "Cancelled";
          state.lastUpdatedText = `at ${formatTimeNow()}`;
          saveState(state);
          if (docCallStatusEl) {
            docCallStatusEl.textContent = `Cancelled appointment ${appt.token} (${appt.patient}).`;
          }
          renderAll();
        });
        actionsWrap.append(cancelBtn);
      }

      tdManage.append(actionsWrap);
      tr.append(thToken, tdPatient, tdDept, tdSlot, tdStatus, tdManage);
      docTableBodyEl.append(tr);
    }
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
    renderDoctorDashboard();
  }

  function renderDigitalTokenStrip(dept, tokenCode, tokenNum) {
    if (!dept || !dtsCurrentTokenEl) return;
    const pos = getQueuePositionDetails(dept, tokenNum);
    dtsCurrentTokenEl.textContent = formatToken(dept.prefix, dept.currentNum);
    dtsCurrentDeptEl.textContent = `Now serving · ${dept.id} (${dept.room})`;
    dtsYourTokenEl.textContent = tokenCode;
    dtsQueuePositionEl.textContent = pos.positionText;
    dtsPositionMetaEl.textContent = pos.subtext;
  }

  function renderAll() {
    renderHeroPreview();
    renderQueueTable();
    renderDoctorDashboard();
    if (activeLookupToken) {
      lookupToken(activeLookupToken);
    }
  }

  // Automatic Live Queue Sync (every 12s, toggleable)
  let autoSyncEnabled = true;
  let syncCountdown = 12;

  function updateAutoSyncStatusText() {
    if (!queueSyncStatusEl) return;
    if (autoSyncEnabled) {
      queueSyncStatusEl.textContent = `Auto-updating every 12s · Next sync in ${syncCountdown}s · Last synced ${state.lastUpdatedText}`;
    } else {
      queueSyncStatusEl.textContent = `Auto-update paused · Last synced ${state.lastUpdatedText}`;
    }
  }

  if (autoSyncBtn) {
    autoSyncBtn.addEventListener("click", () => {
      autoSyncEnabled = !autoSyncEnabled;
      autoSyncBtn.setAttribute("aria-pressed", String(autoSyncEnabled));
      const labelSpan = autoSyncBtn.querySelector("span:last-child");
      if (labelSpan) {
        labelSpan.textContent = autoSyncEnabled ? "Auto-Update: ON" : "Auto-Update: PAUSED";
      }
      if (autoSyncEnabled) syncCountdown = 12;
      updateAutoSyncStatusText();
    });
  }

  setInterval(() => {
    if (!autoSyncEnabled) return;
    syncCountdown -= 1;
    if (syncCountdown <= 0) {
      syncCountdown = 12;
      advanceAllActiveSample();
    }
    updateAutoSyncStatusText();
  }, 1000);

  // Doctor Dashboard Event Listeners
  demoDoctorBtn?.addEventListener("click", () => {
    session = {
      email: "dr.sharma@medisync.health",
      name: "Dr. Ananya Sharma",
      role: "staff",
    };
    saveSession(session);
    renderSessionUI();
    renderDoctorDashboard();
    if (docCallStatusEl) {
      docCallStatusEl.textContent = "Signed in as Dr. Ananya Sharma (Demo Doctor Session).";
    }
  });

  openStaffLoginBtn?.addEventListener("click", () => {
    switchAuthTab("signin");
    const staffRadio = loginForm.querySelector('input[name="role"][value="staff"]');
    if (staffRadio) staffRadio.checked = true;
    if (!loginDialog.open) loginDialog.showModal();
    loginEmailInput?.focus();
  });

  docCallNextBtn?.addEventListener("click", () => {
    const targetDept = docCallDeptSelect?.value || "Cardiology";
    const result = advanceDepartment(targetDept);
    if (docCallStatusEl) {
      if (!result || result.empty) {
        docCallStatusEl.textContent = `No waiting patients remaining in ${targetDept}.`;
      } else {
        docCallStatusEl.textContent = `Now calling ${result.token} (${result.patient}) to ${result.room}.`;
      }
    }
  });

  docSearchInput?.addEventListener("input", renderDoctorDashboard);
  docFilterDeptSelect?.addEventListener("change", renderDoctorDashboard);
  docFilterStatusSelect?.addEventListener("change", renderDoctorDashboard);
  document.getElementById("doctor-filter-form")?.addEventListener("submit", (e) => e.preventDefault());

  rescheduleForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!validator.validateForm(rescheduleForm)) return;

    const data = new FormData(rescheduleForm);
    const token = String(data.get("token") || "");
    const doctorName = String(data.get("doctor") || "");
    const dateVal = String(data.get("date") || "");
    const timeVal = String(data.get("time") || "");

    const appt = (state.appointments || []).find((a) => a.token === token);
    if (!appt) return;

    const docObj = (DEPARTMENT_DOCTORS[appt.department] || []).find((d) => d.name === doctorName);
    appt.doctor = docObj?.name || doctorName;
    appt.room = docObj?.room || appt.room;
    appt.date = dateVal;
    appt.time = timeVal;

    const dept = state.departments.find((d) => d.id === appt.department);
    if (dept?.customTokens?.[token]) {
      dept.customTokens[token].doctor = appt.doctor;
      dept.customTokens[token].room = appt.room;
      dept.customTokens[token].date = dateVal;
      dept.customTokens[token].time = timeVal;
      dept.customTokens[token].slot = `${formatPlainDateForDisplay(dateVal)} · ${timeVal}`;
    }

    state.lastUpdatedText = `at ${formatTimeNow()}`;
    saveState(state);
    rescheduleDialog.close("saved");
    if (docCallStatusEl) {
      docCallStatusEl.textContent = `Updated appointment ${appt.token} (${appt.patient}): ${appt.doctor}, ${formatPlainDateForDisplay(dateVal)} · ${timeVal}.`;
    }
    renderAll();
  });

  // Event Listeners
  deptFilterEl.addEventListener("change", renderQueueTable);
  simulateAdvanceBtn.addEventListener("click", () => {
    syncCountdown = 12;
    advanceAllActiveSample();
    updateAutoSyncStatusText();
  });

  quickTokenForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    const departmentName = quickTokenDeptSelect?.value || "Cardiology";
    const dept = state.departments.find((d) => d.id === departmentName);
    if (!dept) return;

    const issued = issueUniqueToken(state, dept);
    const todayIso = getLocalPlainDateOffset(0);
    const walkInRecord = {
      token: issued.token,
      num: issued.num,
      department: dept.id,
      doctor: dept.doctor,
      room: dept.room,
      patient: session?.name || "Walk-In Patient",
      phone: session?.phone || "Walk-In",
      date: todayIso,
      time: "Immediate Walk-In Queue",
      priority: "Standard",
      status: "Waiting",
    };
    state.appointments.push(walkInRecord);
    dept.customTokens = dept.customTokens || {};
    dept.customTokens[issued.token] = {
      patient: walkInRecord.patient,
      doctor: dept.doctor,
      room: dept.room,
      date: todayIso,
      time: "Immediate Walk-In Queue",
      slot: `${formatPlainDateForDisplay(todayIso)} · Walk-In Queue`,
      priority: "Standard",
    };
    state.lastUpdatedText = `at ${formatTimeNow()}`;
    saveState(state);

    activeLookupToken = issued.token;
    tokenQueryInput.value = issued.token;
    if (dtsGeneratedNote) {
      dtsGeneratedNote.textContent = `Issued unique token ${issued.token} for ${dept.id}`;
    }
    renderAll();
  });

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

    const issued = issueUniqueToken(state, dept);
    const newToken = issued.token;
    const bookingPhone = String(formData.get("patientPhone") || "").trim();
    state.appointments.push({
      token: newToken,
      num: issued.num,
      department: dept.id,
      doctor: assignedDoctor,
      room: assignedRoom,
      patient: patientName,
      phone: bookingPhone || "Registered",
      date: appointmentDate,
      time: appointmentTime,
      priority,
      status: "Waiting",
    });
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

    const pos = getQueuePositionDetails(dept, issued.num);
    activeLookupToken = newToken;
    tokenQueryInput.value = newToken;
    if (dtsGeneratedNote) {
      dtsGeneratedNote.textContent = `Issued unique token ${newToken} for ${dept.id}`;
    }

    bookingConfirmationEl.hidden = false;
    bookingConfirmationEl.replaceChildren();

    const heading = document.createElement("div");
    heading.style.fontWeight = "700";
    heading.textContent = "Appointment Confirmed · Digital Token Issued";

    const codeEl = document.createElement("div");
    codeEl.className = "token-pass-code";
    codeEl.textContent = newToken;

    const passMetrics = document.createElement("div");
    passMetrics.className = "token-pass-metrics";
    const metricPairs = [
      ["Current Token", issued.currentToken],
      ["Queue Position", pos.positionText],
      ["Est. Wait", pos.ahead === 0 ? "0 min" : `~${pos.estWait} min`],
    ];
    for (const [label, val] of metricPairs) {
      const span = document.createElement("span");
      span.textContent = `${label}: `;
      const strong = document.createElement("strong");
      strong.textContent = val;
      span.append(strong);
      passMetrics.append(span);
    }

    const details = document.createElement("p");
    details.style.margin = "0 0 0.75rem";
    details.style.fontSize = "var(--text-sm)";
    details.textContent = `${patientName} · ${dept.id} (${assignedDoctor}, ${assignedRoom}) · ${slotSummary}.`;

    const trackBtn = document.createElement("button");
    trackBtn.type = "button";
    trackBtn.className = "btn btn-primary btn-sm";
    trackBtn.textContent = `Track ${newToken} in Live Lookup`;
    trackBtn.addEventListener("click", () => {
      tokenQueryInput.value = newToken;
      lookupToken(newToken);
      document.getElementById("live-queue")?.scrollIntoView({ behavior: "smooth" });
    });

    bookingConfirmationEl.append(heading, codeEl, passMetrics, details, trackBtn);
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

  rescheduleDialog?.addEventListener("close", () => {
    rescheduleDialog.returnValue = "";
  });

  // Initial render
  tokenQueryInput.value = activeLookupToken;
  renderSessionUI();
  renderAll();
  updateAutoSyncStatusText();
});
