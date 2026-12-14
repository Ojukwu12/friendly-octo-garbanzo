const state = {
  categories: [],
  search: "",
  filter: "all", // "all" | "low" | categoryId
  username: null,
  office: null,
  pushSettings: null
};

const $ = (id) => document.getElementById(id);
const TUTORIAL_STORAGE_KEY = "woodstock-tutorial-completed-v2";
const tutorial = {
  active: false,
  index: 0,
  surface: null,
  itemId: null,
  previousSearch: "",
  previousFilter: "all",
  navigating: false,
  transitioning: false,
  previewOpen: false,
  settingsSnapshot: null,
  scrollTarget: null,
  previousScrollMarginTop: ""
};
const tutorialSteps = [
  {
    title: "Welcome to your interactive tour",
    description: "We'll move through the real inventory screens together. Try the controls and sample values; tour mode blocks saving, changing settings, and deleting data.",
    surface: "dashboard",
    selector: null,
    primaryLabel: "Start the tour"
  },
  {
    title: "Your inventory dashboard",
    description: "These totals update as stock changes. Category cards group products, and each item row opens its stock controls and history.",
    surface: "dashboard",
    selector: ".stats-strip"
  },
  {
    title: "Search your inventory",
    description: "Search by category or item name. The tour restores your original search when you finish.",
    surface: "dashboard",
    selector: "#inventory-query"
  },
  {
    title: "Filter the list",
    description: "Use All, Low Stock, or a category chip to narrow the dashboard.",
    surface: "dashboard",
    selector: "#category-chips"
  },
  {
    title: "Open a stock item",
    description: "Open this item to explore stock adjustments, the live total preview, item settings, and its movement history. No change is saved during this tour.",
    surface: "dashboard",
    selector: "#cards-grid .item-row[data-item-id]",
    action: "open-item",
    actionLabel: "Open highlighted item",
    requiresItem: true
  },
  {
    title: "Choose what happened",
    description: "Choose Remove for a sale or Add for incoming stock. You can try either direction; it only changes the unsaved preview.",
    surface: "item",
    selector: "#stock-direction-controls",
    requiresItem: true
  },
  {
    title: "Enter a quantity",
    description: "Enter a number or use a quick amount chip. Try the sample amount to see the next step update.",
    surface: "item",
    selector: "#stock-quantity-controls",
    demo: "quantity",
    requiresItem: true
  },
  {
    title: "Preview before saving",
    description: "The calculated total appears here. Normally Save Stock Update records it and adds a movement to history; tour mode prevents that submission.",
    surface: "item",
    selector: "#stock-preview",
    requiresItem: true
  },
  {
    title: "Add a note to a stock change",
    description: "Notes such as Sale, Restock, or Damaged explain why the quantity changed. Try a sample note; it will not be saved.",
    surface: "item",
    selector: "#stock-note",
    demo: "note",
    requiresItem: true
  },
  {
    title: "Review this item's history",
    description: "Recent updates for this item appear here with quantities, dates, and notes.",
    surface: "item",
    selector: "#item-history",
    requiresItem: true
  },
  {
    title: "Open item settings",
    description: "Edit a variation's name or low-stock threshold from its stock screen.",
    surface: "item",
    selector: "#btn-toggle-edit",
    action: "toggle-item-edit",
    actionLabel: "Open item settings",
    requiresItem: true
  },
  {
    title: "Edit a name or threshold",
    description: "The threshold controls when this item is marked low-stock. Try the sample values, but do not submit; tour mode blocks form changes.",
    surface: "item",
    selector: "#edit-item-form",
    demo: "item-edit",
    requiresItem: true
  },
  {
    title: "Create a category",
    description: "Open the category form to see where you enter a product group and its unit. This is a safe preview; it will not create anything.",
    surface: "dashboard",
    selector: "#btn-add-category",
    action: "open-category",
    actionLabel: "Open category form"
  },
  {
    title: "Name the category and its unit",
    description: "A category groups related products, and the unit is used throughout its stock quantities. Use the sample values or type your own; do not submit the form.",
    surface: "category",
    selector: "#cat-name",
    demo: "category"
  },
  {
    title: "Add a size or variation",
    description: "Items belong to a category. Each one has a name, starting quantity, and low-stock threshold. These sample values are not saved.",
    surface: "item-create",
    selector: "#new-item-details",
    demo: "item",
    requiresCategory: true
  },
  {
    title: "Open inventory-wide history",
    description: "This view combines recent stock movements across all items. Open it to see the actual history screen.",
    surface: "dashboard",
    selector: "#btn-activity",
    action: "open-history",
    actionLabel: "Open update history"
  },
  {
    title: "Recent stock movements",
    description: "History helps you audit what changed and when. It is read-only; close the tour to return to your dashboard.",
    surface: "history",
    selector: "#global-history"
  },
  {
    title: "Open notification settings",
    description: "Settings includes push subscriptions, low-stock alert choices, daily summaries, and administrator credentials. Open it to explore.",
    surface: "dashboard",
    selector: "#btn-settings",
    action: "open-settings",
    actionLabel: "Open settings"
  },
  {
    title: "Low-stock and push alerts",
    description: "Choose whether to receive alerts when stock is low. Settings controls are protected from changes while the tour is active.",
    surface: "settings",
    selector: "#settings-tour-copy"
  },
  {
    title: "Manage device notifications",
    description: "Enable or disable push for this device, send a test, or request a summary. These buttons are shown for orientation; tour mode blocks their actions.",
    surface: "settings",
    selector: "#push-tour-actions"
  },
  {
    title: "Choose a daily summary time",
    description: "The daily summary can be scheduled here. Try the sample time, but don't press Save Time; tour mode never saves it.",
    surface: "settings",
    selector: "#daily-time",
    demo: "time"
  },
  {
    title: "Administrator credentials",
    description: "The credentials section is where an administrator can update the login username or password. We won't edit or submit credentials here.",
    surface: "settings",
    selector: "#credentials-tour-heading"
  },
  {
    title: "Preview item deletion",
    description: "Normally, press and hold an item to review its delete confirmation. Hold the highlighted row or use the preview button; deleting is disabled in this tour.",
    surface: "dashboard",
    selector: "#cards-grid [data-delete-item]",
    previewDelete: "item",
    actionLabel: "Preview safe confirmation",
    requiresItem: true
  },
  {
    title: "Preview category deletion",
    description: "Press and hold a category title to review deleting that category and its items. Try the safe preview; nothing will be removed.",
    surface: "dashboard",
    selector: "#cards-grid [data-delete-category]",
    previewDelete: "category",
    actionLabel: "Preview safe confirmation",
    requiresCategory: true
  },
  {
    title: "You're ready to get started",
    description: "You've explored the dashboard, stock updates, item and category creation, history, settings, and safe deletion previews. Your inventory was not changed.",
    surface: "dashboard",
    selector: null,
    primaryLabel: "Finish tour"
  }
];

function showToast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.add("hidden"), 2600);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatTimeAgo(isoString) {
  if (!isoString) return "Never";
  const date = new Date(isoString);
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return "Just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" });
}

function formatDateTime(isoString) {
  return new Date(isoString).toLocaleString("en-NG", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  });
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (res.status === 401 && !path.startsWith("/api/auth/")) {
    showView("login");
    throw new Error((data && data.detail) || "Session expired. Please sign in.");
  }
  if (!res.ok) {
    const responseDetail = data && data.detail;
    const detail = (responseDetail && responseDetail.message) || responseDetail || `Request failed (${res.status})`;
    const error = new Error(typeof detail === "string" ? detail : `Request failed (${res.status})`);
    error.status = res.status;
    error.data = data;
    throw error;
  }
  return data;
}

function showView(view) {
  $("setup-view").classList.toggle("hidden", view !== "setup");
  $("login-view").classList.toggle("hidden", view !== "login");
  $("office-view").classList.toggle("hidden", view !== "office");
  $("app-view").classList.toggle("hidden", view !== "app");
}

function setNavigationMenuOpen(open) {
  $("topbar-actions").classList.toggle("is-open", open);
  $("btn-menu").setAttribute("aria-expanded", String(open));
  $("btn-menu").setAttribute("aria-label", open ? "Close navigation menu" : "Open navigation menu");
}

$("btn-menu").addEventListener("click", () => {
  setNavigationMenuOpen($("btn-menu").getAttribute("aria-expanded") !== "true");
});

$("topbar-actions").addEventListener("click", (event) => {
  if (event.target instanceof Element && event.target.closest("button")) {
    setNavigationMenuOpen(false);
  }
});

document.addEventListener("click", (event) => {
  if (event.target instanceof Element && !event.target.closest(".topbar")) {
    setNavigationMenuOpen(false);
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") setNavigationMenuOpen(false);
});

function openModal(html) {
  $("modal-panel").innerHTML = html;
  $("modal-backdrop").classList.remove("hidden");
}

function closeModal() {
  $("modal-backdrop").classList.add("hidden");
  $("modal-panel").innerHTML = "";
  $("modal-panel").classList.remove("audit-panel");
}

function hasCompletedTutorial() {
  try {
    return localStorage.getItem(TUTORIAL_STORAGE_KEY) === "true";
  } catch (err) {
    console.warn("Could not read tutorial progress:", err);
    return false;
  }
}

function finishTutorial() {
  try {
    localStorage.setItem(TUTORIAL_STORAGE_KEY, "true");
  } catch (err) {
    console.warn("Could not save tutorial progress:", err);
  }
  tutorial.active = false;
  tutorial.previewOpen = false;
  tutorial.transitioning = false;
  tutorial.navigating = false;
  tutorial.settingsSnapshot = null;
  if (tutorial.scrollTarget) {
    tutorial.scrollTarget.style.scrollMarginTop = tutorial.previousScrollMarginTop;
    tutorial.scrollTarget = null;
  }
  const search = tutorial.previousSearch;
  const filter = tutorial.previousFilter;
  $("tutorial-overlay")?.remove();
  closeModal();
  state.search = search;
  state.filter = filter;
  $("inventory-query").value = search;
  renderDashboard();
}

function waitForTutorialElement(selector, timeout = 5000) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      if (!tutorial.active) return reject(new Error("Tutorial ended before the screen loaded."));
      const element = document.querySelector(selector);
      if (element) return resolve(element);
      if (Date.now() - startedAt >= timeout) {
        return reject(new Error(`Tutorial could not find ${selector}.`));
      }
      setTimeout(check, 50);
    };
    check();
  });
}

function scrollTutorialTargetIntoView(target) {
  if (tutorial.scrollTarget && tutorial.scrollTarget !== target) {
    tutorial.scrollTarget.style.scrollMarginTop = tutorial.previousScrollMarginTop;
    tutorial.scrollTarget = null;
  }
  if (window.innerHeight < 500 && tutorial.scrollTarget !== target) {
    tutorial.scrollTarget = target;
    tutorial.previousScrollMarginTop = target.style.scrollMarginTop;
    target.style.scrollMarginTop = "84px";
  }
  target.scrollIntoView({
    behavior: "smooth",
    block: window.innerHeight < 500 ? "start" : "center",
    inline: "nearest"
  });
}

function resetTutorialDashboard() {
  if (!state.search && state.filter === "all") return;
  state.search = "";
  state.filter = "all";
  $("inventory-query").value = "";
  renderDashboard();
}

function setTutorialShade(id, left, top, width, height) {
  const shade = $(id);
  if (width <= 0 || height <= 0) {
    shade.style.display = "none";
    return;
  }
  shade.style.display = "block";
  shade.style.left = `${left}px`;
  shade.style.top = `${top}px`;
  shade.style.width = `${width}px`;
  shade.style.height = `${height}px`;
}

function positionTutorialOverlay() {
  if (!tutorial.active || !$("tutorial-overlay")) return;
  const step = tutorialSteps[tutorial.index];
  const target = step.selector ? document.querySelector(step.selector) : null;
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const spotlight = $("tutorial-spotlight");
  const card = $("tutorial-card");

  if (!target || !target.getClientRects().length) {
    setTutorialShade("tutorial-shade-top", 0, 0, viewportWidth, viewportHeight);
    ["tutorial-shade-left", "tutorial-shade-right", "tutorial-shade-bottom"].forEach((id) => {
      $(id).style.display = "none";
    });
    spotlight.style.display = "none";
    card.classList.add("tutorial-card-centered");
    card.style.left = `${Math.max(12, (viewportWidth - card.offsetWidth) / 2)}px`;
    card.style.top = `${Math.max(12, (viewportHeight - card.offsetHeight) / 2)}px`;
    return;
  }

  const rect = target.getBoundingClientRect();
  const pad = 8;
  const left = Math.max(0, rect.left - pad);
  const top = Math.max(0, rect.top - pad);
  const right = Math.min(viewportWidth, rect.right + pad);
  const bottom = Math.min(viewportHeight, rect.bottom + pad);
  setTutorialShade("tutorial-shade-top", 0, 0, viewportWidth, top);
  setTutorialShade("tutorial-shade-left", 0, top, left, bottom - top);
  setTutorialShade("tutorial-shade-right", right, top, viewportWidth - right, bottom - top);
  setTutorialShade("tutorial-shade-bottom", 0, bottom, viewportWidth, viewportHeight - bottom);
  spotlight.style.display = "block";
  spotlight.style.left = `${left}px`;
  spotlight.style.top = `${top}px`;
  spotlight.style.width = `${right - left}px`;
  spotlight.style.height = `${bottom - top}px`;
  card.classList.remove("tutorial-card-centered");

  const cardRect = card.getBoundingClientRect();
  const margin = 12;
  let cardLeft = Math.min(
    viewportWidth - cardRect.width - margin,
    Math.max(margin, rect.left + rect.width / 2 - cardRect.width / 2)
  );
  const belowFits = viewportHeight - rect.bottom >= cardRect.height + margin * 2;
  const aboveFits = rect.top >= cardRect.height + margin * 2;
  let cardTop;
  if (belowFits) {
    cardTop = rect.bottom + margin;
  } else if (aboveFits) {
    cardTop = rect.top - cardRect.height - margin;
  } else if (viewportWidth - rect.right >= cardRect.width + margin * 2) {
    cardLeft = rect.right + margin;
    cardTop = Math.max(margin, (viewportHeight - cardRect.height) / 2);
  } else if (rect.left >= cardRect.width + margin * 2) {
    cardLeft = rect.left - cardRect.width - margin;
    cardTop = Math.max(margin, (viewportHeight - cardRect.height) / 2);
  } else {
    cardTop = Math.max(margin, (viewportHeight - cardRect.height) / 2);
  }
  cardTop = Math.min(viewportHeight - cardRect.height - margin, Math.max(margin, cardTop));
  card.style.left = `${cardLeft}px`;
  card.style.top = `${cardTop}px`;
}

async function prepareTutorialSurface(surface) {
  if (tutorial.surface === surface) return;
  tutorial.navigating = true;
  try {
    closeModal();
    if (surface === "dashboard") {
      tutorial.surface = surface;
      return;
    }
    if (surface === "item") {
      const found = findItem(tutorial.itemId);
      if (!found) throw new Error("There are no stock items available to demonstrate.");
      await openItemModal(found.item.id);
    } else if (surface === "category") {
      $("btn-add-category").click();
    } else if (surface === "item-create") {
      if (!state.categories.length) throw new Error("Create a category before adding an item.");
      const addButton = document.querySelector("[data-add-item-cat]");
      if (!addButton) throw new Error("The category add-item control is unavailable.");
      addButton.click();
    } else if (surface === "history") {
      $("btn-activity").click();
      await waitForTutorialElement("#global-history");
    } else if (surface === "settings") {
      $("btn-settings").click();
      await waitForTutorialElement("#settings-tour-copy");
    }
    tutorial.surface = surface;
  } finally {
    tutorial.navigating = false;
  }
}

function showTutorialFailure(err) {
  console.error("Interactive tutorial could not open a step:", err);
  if (!tutorial.active) return;
  showToast("The tour could not open that screen. It has been safely closed.");
  finishTutorial();
}

async function showTutorialStep(stepIndex) {
  if (!tutorial.active || stepIndex < 0 || stepIndex >= tutorialSteps.length) return;
  tutorial.index = stepIndex;
  const step = tutorialSteps[stepIndex];
  if (step.requiresItem && !state.categories.some((category) => category.items.length)) {
    return showTutorialStep(stepIndex + 1);
  }
  if (step.requiresCategory && !state.categories.length) {
    return showTutorialStep(stepIndex + 1);
  }
  if (step.surface === "dashboard" && step.selector && step.selector.startsWith("#cards-grid")) {
    resetTutorialDashboard();
  }
  await prepareTutorialSurface(step.surface);
  let target = null;
  if (step.selector) {
    target = await waitForTutorialElement(step.selector);
    scrollTutorialTargetIntoView(target);
    await new Promise((resolve) => setTimeout(resolve, 220));
  }
  if (!tutorial.active || tutorial.index !== stepIndex) return;

  $("tutorial-step-count").textContent = `STEP ${stepIndex + 1} OF ${tutorialSteps.length}`;
  $("tutorial-title").textContent = step.title;
  $("tutorial-description").textContent = step.description;
  $("tutorial-progress").style.width = `${((stepIndex + 1) / tutorialSteps.length) * 100}%`;
  $("tutorial-back").disabled = stepIndex === 0;
  $("tutorial-primary").textContent = step.action
    ? step.actionLabel
    : step.previewDelete
      ? step.actionLabel
      : step.primaryLabel || (stepIndex === tutorialSteps.length - 1 ? "Finish tour" : "Next");
  $("tutorial-demo").classList.toggle("hidden", !step.demo);
  $("tutorial-demo").textContent = step.demo === "quantity"
    ? "Try 5 units"
    : step.demo === "category"
      ? "Fill sample category"
      : step.demo === "item"
        ? "Fill sample item"
      : step.demo === "item-edit"
        ? "Try sample name and threshold"
        : step.demo === "note"
          ? "Use sample note"
        : "Try sample time";

  if (tutorial.surface === "settings" && tutorial.settingsSnapshot === null) {
    tutorial.settingsSnapshot = {};
    document.querySelectorAll(".switch input").forEach((input) => {
      tutorial.settingsSnapshot[input.id] = input.checked;
    });
  }
  $("tutorial-overlay").setAttribute("aria-label", `${step.title}, step ${stepIndex + 1} of ${tutorialSteps.length}`);
  if (target) scrollTutorialTargetIntoView(target);
  positionTutorialOverlay();
  $("tutorial-primary").focus({ preventScroll: true });
}

function goToTutorialStep(stepIndex) {
  showTutorialStep(stepIndex).catch(showTutorialFailure);
}

function createTutorialOverlay() {
  const overlay = document.createElement("div");
  overlay.id = "tutorial-overlay";
  overlay.innerHTML = `
    <div class="tutorial-shade" id="tutorial-shade-top"></div>
    <div class="tutorial-shade" id="tutorial-shade-left"></div>
    <div class="tutorial-shade" id="tutorial-shade-right"></div>
    <div class="tutorial-shade" id="tutorial-shade-bottom"></div>
    <div class="tutorial-spotlight" id="tutorial-spotlight" aria-hidden="true"></div>
    <section class="tutorial-card" id="tutorial-card" role="dialog" aria-modal="false" aria-labelledby="tutorial-title">
      <div class="tutorial-card-top">
        <span class="tutorial-step-count" id="tutorial-step-count"></span>
        <button class="tutorial-skip" id="tutorial-skip" type="button">Skip</button>
      </div>
      <div class="tutorial-progress-track" aria-hidden="true">
        <div class="tutorial-progress" id="tutorial-progress"></div>
      </div>
      <h2 id="tutorial-title"></h2>
      <p id="tutorial-description"></p>
      <button class="btn btn-secondary btn-sm tutorial-demo hidden" id="tutorial-demo" type="button"></button>
      <div class="tutorial-navigation">
        <button class="btn btn-secondary btn-sm" id="tutorial-back" type="button">Back</button>
        <button class="btn btn-primary btn-sm" id="tutorial-primary" type="button">Next</button>
      </div>
    </section>`;
  document.body.appendChild(overlay);
  $("tutorial-skip").addEventListener("click", finishTutorial);
  $("tutorial-back").addEventListener("click", () => goToTutorialStep(tutorial.index - 1));
  $("tutorial-primary").addEventListener("click", () => {
    const step = tutorialSteps[tutorial.index];
    if (step.previewDelete) {
      openTutorialDeletePreview();
    } else if (step.action) {
      const target = document.querySelector(step.selector);
      if (!target) {
        showTutorialFailure(new Error(`Tutorial action target ${step.selector} is missing.`));
        return;
      }
      target.click();
    } else if (tutorial.index === tutorialSteps.length - 1) {
      finishTutorial();
    } else {
      goToTutorialStep(tutorial.index + 1);
    }
  });
  $("tutorial-demo").addEventListener("click", () => {
    const demo = tutorialSteps[tutorial.index].demo;
    if (demo === "quantity" && $("adj-amount")) {
      $("adj-amount").value = "5";
      $("adj-amount").dispatchEvent(new Event("input", { bubbles: true }));
    } else if (demo === "category" && $("cat-name")) {
      $("cat-name").value = "Tutorial Demo";
      $("cat-unit").value = "pcs";
    } else if (demo === "item" && $("new-item-name")) {
      $("new-item-name").value = "Sample Size";
      $("new-item-qty").value = "5";
      $("new-item-thresh").value = "2";
    } else if (demo === "item-edit" && $("edit-item-name")) {
      $("edit-item-name").value = "Sample Variation";
      $("edit-item-thresh").value = "2";
    } else if (demo === "note" && $("stock-note")) {
      $("stock-note").value = "Tour sample";
    } else if (demo === "time" && $("daily-time")) {
      $("daily-time").value = "17:00";
    }
  });
}

function dismissTutorialDeletePreview(skip = false) {
  tutorial.previewOpen = false;
  closeModal();
  if (skip) finishTutorial();
  else {
    $("tutorial-overlay").style.display = "";
    goToTutorialStep(tutorial.index + 1);
  }
}

function openTutorialDeletePreview(target = null) {
  if (!tutorial.active) return;
  const step = tutorialSteps[tutorial.index];
  if (!step.previewDelete) return;
  let title;
  let message;
  if (step.previewDelete === "item") {
    title = "Delete stock item?";
    message = "This would delete the item and its update history.";
    const itemId = target && Number(target.getAttribute("data-delete-item"));
    const found = itemId ? findItem(itemId) : null;
    if (found) message = `This would delete ${found.cat.name} ${found.item.name} and its update history.`;
  } else {
    title = "Delete category?";
    message = "This would delete the category and all its stock items.";
    const categoryId = target && Number(target.getAttribute("data-delete-category"));
    const category = categoryId ? state.categories.find((entry) => entry.id === categoryId) : null;
    if (category) message = `This would delete "${category.name}" and all its stock items.`;
  }
  $("tutorial-overlay").style.display = "none";
  tutorial.previewOpen = true;
  openModal(`
    <div class="modal-header">
      <div>
        <h2 class="modal-title">${escapeHtml(title)}</h2>
        <p class="modal-sub">${escapeHtml(message)}</p>
      </div>
      <button class="close-btn" id="tutorial-preview-close" type="button" aria-label="Continue tour">✕</button>
    </div>
    <div class="tutorial-preview-note">Safe tour preview — nothing will be deleted.</div>
    <div class="confirm-actions">
      <button class="btn btn-secondary" id="tutorial-preview-skip" type="button">Skip tour</button>
      <button class="btn btn-danger" type="button" disabled>Delete (disabled)</button>
      <button class="btn btn-primary" id="tutorial-preview-next" type="button">Continue tour</button>
    </div>
  `);
  $("tutorial-preview-close").addEventListener("click", () => dismissTutorialDeletePreview());
  $("tutorial-preview-skip").addEventListener("click", () => dismissTutorialDeletePreview(true));
  $("tutorial-preview-next").addEventListener("click", () => dismissTutorialDeletePreview());
}

function startTutorial() {
  if (tutorial.active) return;
  $("toast").classList.add("hidden");
  tutorial.active = true;
  tutorial.surface = null;
  tutorial.itemId = state.categories.length && state.categories[0].items.length
    ? state.categories[0].items[0].id
    : null;
  tutorial.previousSearch = state.search;
  tutorial.previousFilter = state.filter;
  tutorial.settingsSnapshot = null;
  state.search = "";
  state.filter = "all";
  $("inventory-query").value = "";
  renderDashboard();
  createTutorialOverlay();
  goToTutorialStep(0);
}

function maybeStartTutorial() {
  if (!hasCompletedTutorial()) startTutorial();
}

function openDeleteConfirmation(title, message, onConfirm) {
  openModal(`
    <div class="modal-header">
      <div>
        <h2 class="modal-title">${escapeHtml(title)}</h2>
        <p class="modal-sub">${escapeHtml(message)}</p>
      </div>
      <button class="close-btn" id="confirm-close" type="button" aria-label="Close">✕</button>
    </div>
    <div id="confirm-error" class="alert-error hidden"></div>
    <div class="confirm-actions">
      <button class="btn btn-secondary" id="confirm-cancel" type="button">Cancel</button>
      <button class="btn btn-danger" id="confirm-delete" type="button">Delete</button>
    </div>
  `);
  $("confirm-close").addEventListener("click", closeModal);
  $("confirm-cancel").addEventListener("click", closeModal);
  $("confirm-delete").addEventListener("click", async () => {
    const button = $("confirm-delete");
    const error = $("confirm-error");
    button.disabled = true;
    error.classList.add("hidden");
    try {
      await onConfirm();
    } catch (err) {
      error.textContent = err.message;
      error.classList.remove("hidden");
      button.disabled = false;
    }
  });
}

$("modal-backdrop").addEventListener("click", (e) => {
  if (e.target === $("modal-backdrop")) {
    if (tutorial.previewOpen) dismissTutorialDeletePreview();
    else if (tutorial.active) finishTutorial();
    else closeModal();
  }
});

document.addEventListener("click", (e) => {
  if (!tutorial.active || !(e.target instanceof Element)) return;
  if (e.target.closest("#btn-push-device, #btn-push-test, #btn-push-summary, #btn-save-time")) {
    e.preventDefault();
    e.stopImmediatePropagation();
    showToast("Settings and notification actions are protected during the tour.");
    return;
  }
  if (tutorial.navigating || tutorial.transitioning) return;
  const step = tutorialSteps[tutorial.index];
  if (!step.action) return;
  const target = e.target.closest(step.selector);
  if (!target) return;
  if (step.action === "open-item") {
    const row = target.closest("[data-item-id]");
    tutorial.itemId = row ? Number(row.getAttribute("data-item-id")) : tutorial.itemId;
  }
  tutorial.transitioning = true;
  setTimeout(() => {
    if (!tutorial.active) return;
    tutorial.surface = {
      "open-item": "item",
      "toggle-item-edit": "item",
      "open-category": "category",
      "open-history": "history",
      "open-settings": "settings"
    }[step.action];
    tutorial.transitioning = false;
    goToTutorialStep(tutorial.index + 1);
  }, 0);
}, true);

document.addEventListener("submit", (e) => {
  if (!tutorial.active) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  showToast("Safe tour mode: this form was not submitted.");
}, true);

document.addEventListener("change", (e) => {
  if (!tutorial.active || !(e.target instanceof HTMLInputElement) || !e.target.matches(".switch input")) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (tutorial.settingsSnapshot && Object.prototype.hasOwnProperty.call(tutorial.settingsSnapshot, e.target.id)) {
    e.target.checked = tutorial.settingsSnapshot[e.target.id];
  }
  showToast("Settings are protected while the tour is active.");
}, true);

document.addEventListener("scroll", () => {
  if (tutorial.active) positionTutorialOverlay();
}, true);
window.addEventListener("resize", () => {
  if (tutorial.active) positionTutorialOverlay();
});

document.addEventListener("click", (e) => {
  const targetId = e.target.getAttribute("data-toggle-pass");
  if (!targetId) return;
  const input = $(targetId);
  if (!input) return;
  const isPass = input.type === "password";
  input.type = isPass ? "text" : "password";
  e.target.textContent = isPass ? "Hide" : "Show";
});

/* ---------------- Auth ---------------- */
async function initAuth() {
  if ("serviceWorker" in navigator) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    if (hadController) {
      navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), { once: true });
    }
    navigator.serviceWorker.register("/sw.js").then((registration) => registration.update()).catch((err) => {
      console.warn("Service worker registration/update failed:", err);
    });
  }
  const status = await api("/api/auth/status");
  if (status.needs_setup) {
    showView("setup");
    return;
  }
  if (!status.authenticated) {
    showView("login");
    return;
  }
  state.username = status.username;
  state.office = status.office;
  if (!state.office) {
    showView("office");
    return;
  }
  updateOfficeName();
  showView("app");
  await loadCategories();
  maybeStartTutorial();
}

function updateOfficeName() {
  const officeName = state.office === "awka" ? "Awka" : "Onitsha";
  $("office-name").textContent = officeName;
  $("office-name").classList.toggle("hidden", !state.office);
  document.querySelectorAll("[data-office]").forEach((button) => {
    const selected = button.dataset.office === state.office;
    button.classList.toggle("office-choice-selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
}

async function activateOffice(office) {
  $("office-error").classList.add("hidden");
  try {
    const result = await api("/api/auth/select-office", {
      method: "POST",
      body: JSON.stringify({ office })
    });
    state.office = result.office;
    updateOfficeName();
    await loadCategories();
    showView("app");
    maybeStartTutorial();
  } catch (err) {
    showView("office");
    $("office-error").textContent = err.message;
    $("office-error").classList.remove("hidden");
  }
}

$("setup-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("setup-error").classList.add("hidden");
  try {
    const res = await api("/api/auth/setup", {
      method: "POST",
      body: JSON.stringify({
        username: $("setup-username").value.trim(),
        password: $("setup-password").value
      })
    });
    state.username = res.username;
    showView("office");
    showToast("Admin account created");
  } catch (err) {
    $("setup-error").textContent = err.message;
    $("setup-error").classList.remove("hidden");
  }
});

$("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("login-error").classList.add("hidden");
  try {
    const res = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        username: $("login-username").value.trim(),
        password: $("login-password").value
      })
    });
    $("login-password").value = "";
    state.username = res.username;
    showView("office");
  } catch (err) {
    $("login-error").textContent = err.message;
    $("login-error").classList.remove("hidden");
  }
});

$("btn-logout").addEventListener("click", async () => {
  await api("/api/auth/logout", { method: "POST" });
  state.username = null;
  state.office = null;
  updateOfficeName();
  showView("login");
});

$("btn-switch-office").addEventListener("click", () => {
  $("office-error").classList.add("hidden");
  updateOfficeName();
  showView("office");
});

$("office-logout").addEventListener("click", async () => {
  await api("/api/auth/logout", { method: "POST" });
  state.username = null;
  state.office = null;
  updateOfficeName();
  showView("login");
});

document.querySelectorAll("[data-office]").forEach((button) => {
  button.addEventListener("click", () => activateOffice(button.dataset.office));
});

/* ---------------- Inventory Rendering ---------------- */
async function loadCategories() {
  state.categories = await api("/api/categories");
  renderDashboard();
}

function findItem(itemId) {
  for (const cat of state.categories) {
    const found = cat.items.find((i) => i.id === itemId);
    if (found) return { cat, item: found };
  }
  return null;
}

function clearAutofilledUsernameFromSearch() {
  const searchInput = $("inventory-query");
  const username = state.username && state.username.trim().toLowerCase();
  if (
    !username ||
    document.activeElement === searchInput ||
    searchInput.value.trim().toLowerCase() !== username
  ) {
    return false;
  }
  searchInput.value = "";
  state.search = "";
  return true;
}

function renderDashboard() {
  clearAutofilledUsernameFromSearch();
  const allItems = state.categories.flatMap((c) => c.items);
  const lowCount = allItems.filter((i) => i.is_low_stock).length;

  $("val-categories").textContent = state.categories.length;
  $("val-items").textContent = allItems.length;
  $("val-low").textContent = lowCount;
  $("stat-low").classList.toggle("low-active", state.filter === "low");

  // Chips
  const chips = [
    { key: "all", label: "All" },
    { key: "low", label: `Low Stock (${lowCount})` },
    ...state.categories.map((c) => ({ key: String(c.id), label: c.name }))
  ];
  $("category-chips").innerHTML = chips
    .map(
      (ch) =>
        `<button class="chip ${String(state.filter) === ch.key ? "active" : ""}" data-chip="${escapeHtml(ch.key)}">${escapeHtml(ch.label)}</button>`
    )
    .join("");

  const q = state.search.trim().toLowerCase();
  const visibleCategories = state.categories
    .filter((cat) => state.filter === "all" || state.filter === "low" || String(cat.id) === String(state.filter))
    .map((cat) => {
      const catMatches = cat.name.toLowerCase().includes(q);
      const filteredItems = cat.items.filter((it) => {
        if (state.filter === "low" && !it.is_low_stock) return false;
        if (!q) return true;
        return catMatches || it.name.toLowerCase().includes(q);
      });
      return { ...cat, items: filteredItems };
    })
    .filter((cat) => {
      if (state.filter === "low" || q) return cat.items.length > 0;
      return true;
    });

  if (visibleCategories.length === 0) {
    $("cards-grid").innerHTML = `<div class="empty-state">No matching items found.</div>`;
    return;
  }

  $("cards-grid").innerHTML = visibleCategories
    .map((cat) => {
      const rows = cat.items.length
        ? cat.items
            .map((item) => {
              const pillClass = item.quantity === 0 ? "qty-zero" : item.is_low_stock ? "qty-low" : "qty-ok";
              return `
                <button class="item-row hold-delete-target" data-item-id="${item.id}" data-delete-item="${item.id}" type="button">
                  <div>
                    <div class="item-name-line">
                      <span>${escapeHtml(item.name)}</span>
                      ${item.is_low_stock ? `<span class="low-tag">Low</span>` : ""}
                    </div>
                    <div class="item-updated">Updated ${escapeHtml(formatTimeAgo(item.updated_at))}</div>
                  </div>
                  <div class="qty-pill ${pillClass}">${item.quantity}</div>
                </button>`;
            })
            .join("")
        : `<div class="item-row" style="cursor:default;color:var(--muted);">No items yet. Tap + Add.</div>`;

      return `
        <article class="cat-card">
          <div class="cat-header">
            <div class="cat-title-wrap hold-delete-target" data-delete-category="${cat.id}">
              <div class="cat-title-line">
                <h2 class="cat-title">${escapeHtml(cat.name)}</h2>
                <span class="cat-unit">${escapeHtml(cat.unit)}</span>
              </div>
              <span class="hold-delete-hint">Hold title to delete</span>
            </div>
            <button class="btn btn-secondary btn-sm" data-add-item-cat="${cat.id}" type="button">+ Add</button>
          </div>
          <div class="items-list">${rows}</div>
        </article>`;
    })
    .join("");
}

$("inventory-query").addEventListener("input", (e) => {
  state.search = e.target.value;
  renderDashboard();
});

$("inventory-query").addEventListener("blur", () => {
  if (clearAutofilledUsernameFromSearch()) renderDashboard();
});

$("stat-low").addEventListener("click", () => {
  state.filter = state.filter === "low" ? "all" : "low";
  renderDashboard();
});

$("stat-categories").addEventListener("click", () => {
  state.filter = "all";
  renderDashboard();
});

$("stat-items").addEventListener("click", () => {
  state.filter = "all";
  renderDashboard();
});

$("category-chips").addEventListener("click", (e) => {
  const chip = e.target.closest("[data-chip]");
  if (!chip) return;
  state.filter = chip.getAttribute("data-chip");
  renderDashboard();
});

$("cards-grid").addEventListener("click", (e) => {
  if (suppressLongPressClick) {
    suppressLongPressClick = false;
    return;
  }
  const addCatBtn = e.target.closest("[data-add-item-cat]");
  if (addCatBtn) {
    openAddItemModal(Number(addCatBtn.getAttribute("data-add-item-cat")));
    return;
  }
  const row = e.target.closest("[data-item-id]");
  if (row) {
    openItemModal(Number(row.getAttribute("data-item-id")));
  }
});

let holdTimer = null;
let holdStart = null;
let suppressLongPressClick = false;
let suppressClickTimeout = null;

function clearHoldTimer() {
  clearTimeout(holdTimer);
  holdTimer = null;
  holdStart = null;
}

$("cards-grid").addEventListener("pointerdown", (e) => {
  const target = e.target.closest("[data-delete-item], [data-delete-category]");
  if (!target || (e.pointerType === "mouse" && e.button !== 0)) return;
  clearHoldTimer();
  holdStart = { x: e.clientX, y: e.clientY };
  holdTimer = setTimeout(() => {
    holdTimer = null;
    suppressLongPressClick = true;
    clearTimeout(suppressClickTimeout);
    suppressClickTimeout = setTimeout(() => {
      suppressLongPressClick = false;
    }, 1000);
    if (tutorial.active) {
      const step = tutorialSteps[tutorial.index];
      if (step.previewDelete && target.matches(step.selector)) {
        openTutorialDeletePreview(target);
      }
      return;
    }
    const itemId = target.getAttribute("data-delete-item");
    if (itemId) {
      const found = findItem(Number(itemId));
      if (!found) return;
      const { cat, item } = found;
      openDeleteConfirmation(
        "Delete stock item?",
        `Delete ${cat.name} ${item.name} and its update history?`,
        async () => {
          await api(`/api/items/${item.id}`, { method: "DELETE" });
          await loadCategories();
          closeModal();
          showToast("Item deleted");
        }
      );
      return;
    }

    const categoryId = Number(target.getAttribute("data-delete-category"));
    const category = state.categories.find((entry) => entry.id === categoryId);
    if (!category) return;
    openDeleteConfirmation(
      "Delete category?",
      `Delete "${category.name}" and all its stock items?`,
      async () => {
        await api(`/api/categories/${category.id}`, { method: "DELETE" });
        await loadCategories();
        closeModal();
        showToast(`Deleted "${category.name}"`);
      }
    );
  }, 650);
});

document.addEventListener("click", (e) => {
  if (suppressLongPressClick && !e.target.closest("#cards-grid")) {
    suppressLongPressClick = false;
    clearTimeout(suppressClickTimeout);
  }
}, true);

$("cards-grid").addEventListener("pointermove", (e) => {
  if (!holdStart) return;
  if (Math.hypot(e.clientX - holdStart.x, e.clientY - holdStart.y) > 12) clearHoldTimer();
});

["pointerup", "pointerleave", "pointercancel"].forEach((eventName) => {
  $("cards-grid").addEventListener(eventName, clearHoldTimer);
});

/* ---------------- Stock Update + Item Modal ---------------- */
async function openItemModal(itemId) {
  const found = findItem(itemId);
  if (!found) return;
  const { cat, item } = found;

  let direction = -1; // -1 remove, +1 add

  openModal(`
    <div class="modal-header">
      <div>
        <h2 class="modal-title">${escapeHtml(cat.name)} — ${escapeHtml(item.name)}</h2>
        <p class="modal-sub">Current: <strong>${item.quantity} ${escapeHtml(cat.unit)}</strong> · Low alert at ≤ ${item.low_stock_threshold}</p>
      </div>
      <button class="close-btn" id="m-close" type="button">✕</button>
    </div>

    <div id="stock-error" class="alert-error hidden"></div>
    <div id="stock-confirmation" class="password-confirmation hidden">
      <p class="modal-sub" id="stock-confirmation-message"></p>
      <div class="field">
        <label for="stock-confirmation-password">Confirm with your login password</label>
        <input id="stock-confirmation-password" type="password" autocomplete="current-password" />
      </div>
    </div>

    <form id="stock-form">
      <div class="dir-toggle" id="stock-direction-controls">
        <button type="button" class="dir-btn active-sub" id="dir-sub">- Remove (Sold)</button>
        <button type="button" class="dir-btn" id="dir-add">+ Add (Restock)</button>
      </div>
      <div id="stock-quantity-controls">
        <div class="field">
          <label for="adj-amount">Quantity (${escapeHtml(cat.unit)})</label>
          <input id="adj-amount" type="number" step="any" min="0.01" placeholder="Enter amount e.g. 5" />
        </div>
        <div class="quick-chips">
          ${[1, 5, 10, 20, 50].map((n) => `<button type="button" class="quick-chip" data-qval="${n}">${n}</button>`).join("")}
        </div>
      </div>

      <div class="preview-bar">
        <span>After update:</span>
        <span id="stock-preview">${item.quantity} ${escapeHtml(cat.unit)}</span>
      </div>

      <div class="field">
        <label for="stock-note">Note (optional)</label>
        <input id="stock-note" type="text" maxlength="200" placeholder="e.g. Sale, Restock, Damaged" />
        <div class="quick-chips" style="margin-bottom:0;">
          ${["Sale", "Restock", "Damaged", "Stock Count"].map((n) => `<button type="button" class="quick-chip" data-qnote="${n}">${n}</button>`).join("")}
        </div>
      </div>

      <button type="submit" class="btn btn-primary btn-block">Save Stock Update</button>
    </form>

    <div class="section-divider">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <strong>Item Settings</strong>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-toggle-edit">Edit / Threshold</button>
      </div>
      <form id="edit-item-form" class="hidden" style="margin-bottom:14px;">
        <div class="field">
          <label for="edit-item-name">Variation Name</label>
          <input id="edit-item-name" type="text" value="${escapeHtml(item.name)}" required />
        </div>
        <div class="field">
          <label for="edit-item-thresh">Low Stock Alert Threshold</label>
          <input id="edit-item-thresh" type="number" step="any" min="0" value="${item.low_stock_threshold}" required />
        </div>
        <button type="submit" class="btn btn-primary btn-sm btn-block">Update Item</button>
      </form>
    </div>

    <div class="section-divider">
      <strong>Recent Update History</strong>
      <div id="item-history" class="history-list" style="margin-top:8px;">Loading history...</div>
    </div>
  `);

  $("m-close").addEventListener("click", closeModal);

  const updatePreview = () => {
    let nextVal = item.quantity;
    const raw = parseFloat($("adj-amount").value);
    if (!isNaN(raw) && raw > 0) {
      nextVal = Math.round((item.quantity + direction * raw) * 100) / 100;
    }
    $("stock-preview").textContent = `${item.quantity} → ${nextVal} ${cat.unit}`;
    $("stock-preview").style.color = nextVal < 0 ? "var(--danger-text)" : "var(--text)";
  };

  $("dir-sub").addEventListener("click", () => {
    direction = -1;
    $("dir-sub").classList.add("active-sub");
    $("dir-add").classList.remove("active-add");
    updatePreview();
  });

  $("dir-add").addEventListener("click", () => {
    direction = 1;
    $("dir-add").classList.add("active-add");
    $("dir-sub").classList.remove("active-sub");
    updatePreview();
  });

  $("adj-amount").addEventListener("input", updatePreview);

  $("modal-panel").querySelectorAll("[data-qval]").forEach((btn) => {
    btn.addEventListener("click", () => {
      $("adj-amount").value = btn.getAttribute("data-qval");
      updatePreview();
    });
  });

  $("modal-panel").querySelectorAll("[data-qnote]").forEach((btn) => {
    btn.addEventListener("click", () => {
      $("stock-note").value = btn.getAttribute("data-qnote");
    });
  });

  $("stock-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("stock-error").classList.add("hidden");
    try {
      const raw = parseFloat($("adj-amount").value);
      if (isNaN(raw) || raw <= 0) throw new Error("Please enter a quantity greater than 0.");
      const confirmationPassword = $("stock-confirmation-password").value;
      await api(`/api/items/${item.id}/stock`, {
        method: "POST",
        body: JSON.stringify({
          mode: "adjust",
          amount: direction * raw,
          note: $("stock-note").value.trim() || null,
          confirmation_password: confirmationPassword || null
        })
      });
      await loadCategories();
      closeModal();
      showToast(`${cat.name} ${item.name} updated`);
    } catch (err) {
      if (
        err.status === 428 &&
        err.data &&
        err.data.detail &&
        err.data.detail.code === "password_confirmation_required"
      ) {
        $("stock-confirmation-message").textContent = err.data.detail.message;
        $("stock-confirmation").classList.remove("hidden");
        $("stock-confirmation-password").focus();
        return;
      }
      if ($("stock-confirmation-password")) $("stock-confirmation-password").value = "";
      $("stock-error").textContent = err.message;
      $("stock-error").classList.remove("hidden");
    }
  });

  $("btn-toggle-edit").addEventListener("click", () => {
    $("edit-item-form").classList.toggle("hidden");
  });

  $("edit-item-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("stock-error").classList.add("hidden");
    try {
      await api(`/api/items/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: $("edit-item-name").value.trim(),
          low_stock_threshold: parseFloat($("edit-item-thresh").value)
        })
      });
      await loadCategories();
      closeModal();
      showToast("Item settings saved");
    } catch (err) {
      $("stock-error").textContent = err.message;
      $("stock-error").classList.remove("hidden");
    }
  });

  // Load history
  try {
    const movements = await api(`/api/items/${item.id}/movements?limit=25`);
    const listEl = $("item-history");
    if (!listEl) return;
    if (movements.length === 0) {
      listEl.innerHTML = `<div style="color:var(--muted);font-size:0.85rem;">No updates recorded yet.</div>`;
    } else {
      listEl.innerHTML = movements.map((m) => renderMovementHtml(m, false)).join("");
    }
  } catch {
    if ($("item-history")) $("item-history").textContent = "Failed to load history.";
  }
}

function renderMovementHtml(m, includeItemName) {
  const sign = m.delta > 0 ? "+" : "";
  const deltaClass = m.delta >= 0 ? "delta-pos" : "delta-neg";
  const label = includeItemName ? `${escapeHtml(m.category_name)} ${escapeHtml(m.item_name)} · ` : "";
  return `
    <div class="history-item">
      <div class="history-top">
        <span>${label}${m.previous_qty} → ${m.new_qty} ${escapeHtml(m.unit)}</span>
        <span class="${deltaClass}">${sign}${m.delta}</span>
      </div>
      <div class="history-meta">
        ${escapeHtml(formatDateTime(m.created_at))}${m.note ? ` · ${escapeHtml(m.note)}` : ""}
      </div>
    </div>`;
}

/* ---------------- Add Category / Add Item ---------------- */
$("btn-add-category").addEventListener("click", () => {
  openModal(`
    <div class="modal-header">
      <div>
        <h2 class="modal-title">New Category</h2>
        <p class="modal-sub">Add nails, wood paint, gum, or another product type</p>
      </div>
      <button class="close-btn" id="m-close" type="button">✕</button>
    </div>
    <div id="cat-error" class="alert-error hidden"></div>
    <form id="cat-form">
      <div class="field">
        <label for="cat-name">Category Name</label>
        <input id="cat-name" type="text" placeholder="e.g. Nails, Wood Paint, Gum" required />
      </div>
      <div class="field">
        <label for="cat-unit">Unit</label>
        <input id="cat-unit" type="text" value="pcs" placeholder="e.g. sheets, kg, litres, tins, packets" required />
        <div class="quick-chips" style="margin-bottom:0;">
          ${["sheets", "pcs", "kg", "packets", "litres", "tins"].map((u) => `<button type="button" class="quick-chip" data-qunit="${u}">${u}</button>`).join("")}
        </div>
      </div>
      <button type="submit" class="btn btn-primary btn-block">Create Category</button>
    </form>
  `);
  $("m-close").addEventListener("click", closeModal);
  $("modal-panel").querySelectorAll("[data-qunit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      $("cat-unit").value = btn.getAttribute("data-qunit");
    });
  });
  $("cat-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("cat-error").classList.add("hidden");
    try {
      const created = await api("/api/categories", {
        method: "POST",
        body: JSON.stringify({
          name: $("cat-name").value.trim(),
          unit: $("cat-unit").value.trim()
        })
      });
      await loadCategories();
      closeModal();
      showToast(`Category "${created.name}" created`);
      openAddItemModal(created.id);
    } catch (err) {
      $("cat-error").textContent = err.message;
      $("cat-error").classList.remove("hidden");
    }
  });
});

function openAddItemModal(categoryId) {
  const cat = state.categories.find((c) => c.id === categoryId);
  if (!cat) return;
  openModal(`
    <div class="modal-header">
      <div>
        <h2 class="modal-title">Add Item to ${escapeHtml(cat.name)}</h2>
        <p class="modal-sub">Track a new size or variation in ${escapeHtml(cat.unit)}</p>
      </div>
      <button class="close-btn" id="m-close" type="button">✕</button>
    </div>
    <div id="item-err" class="alert-error hidden"></div>
    <form id="add-item-form">
      <div id="new-item-details">
        <div class="field">
          <label for="new-item-name">Variation / Size Name</label>
          <input id="new-item-name" type="text" placeholder="e.g. 6mm, 3 inch, Gloss White 4L" required />
        </div>
        <div class="field">
          <label for="new-item-qty">Starting Quantity (${escapeHtml(cat.unit)})</label>
          <input id="new-item-qty" type="number" step="any" min="0" value="0" required />
        </div>
        <div class="field">
          <label for="new-item-thresh">Low Stock Alert Threshold</label>
          <input id="new-item-thresh" type="number" step="any" min="0" value="10" required />
        </div>
      </div>
      <button type="submit" class="btn btn-primary btn-block">Add Item</button>
    </form>
  `);
  $("m-close").addEventListener("click", closeModal);
  $("add-item-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("item-err").classList.add("hidden");
    try {
      await api("/api/items", {
        method: "POST",
        body: JSON.stringify({
          category_id: categoryId,
          name: $("new-item-name").value.trim(),
          quantity: parseFloat($("new-item-qty").value) || 0,
          low_stock_threshold: parseFloat($("new-item-thresh").value) || 0
        })
      });
      await loadCategories();
      closeModal();
      showToast("Item added");
    } catch (err) {
      $("item-err").textContent = err.message;
      $("item-err").classList.remove("hidden");
    }
  });
}

/* ---------------- Global History Modal ---------------- */
$("btn-activity").addEventListener("click", async () => {
  openModal(`
    <div class="modal-header">
      <div>
        <h2 class="modal-title">Recent Update History</h2>
        <p class="modal-sub">Latest stock changes across all items</p>
      </div>
      <button class="close-btn" id="m-close" type="button">✕</button>
    </div>
    <div id="global-history" class="history-list">Loading...</div>
  `);
  $("m-close").addEventListener("click", closeModal);
  try {
    const moves = await api("/api/movements?limit=50");
    const el = $("global-history");
    el.innerHTML = moves.length
      ? moves.map((m) => renderMovementHtml(m, true)).join("")
      : `<div style="color:var(--muted);">No updates recorded yet.</div>`;
  } catch (err) {
    $("global-history").textContent = err.message;
  }
});

/* ---------------- Settings & Web Push ---------------- */
function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

async function getCurrentPushSubscription() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

async function savePushSubscription(subscription) {
  const jsonSub = subscription.toJSON();
  if (!jsonSub.endpoint || !jsonSub.keys || !jsonSub.keys.p256dh || !jsonSub.keys.auth) {
    throw new Error("This device's push subscription is incomplete. Disable and enable notifications again.");
  }
  return api("/api/push/subscribe", {
    method: "POST",
    body: JSON.stringify({ endpoint: jsonSub.endpoint, keys: jsonSub.keys })
  });
}

const AUDIT_PAGE_SIZE = 100;

function formatAuditTimestamp(value) {
  return new Date(value).toLocaleString("en-NG", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

async function openAuditPasswordGate(errorMessage = "") {
  openModal(`
    <div class="modal-header">
      <div>
        <h2 class="modal-title">Protected Stock Audit</h2>
        <p class="modal-sub">Enter your login password to view ${state.office === "awka" ? "Awka" : "Onitsha"} stock records.</p>
      </div>
      <button class="close-btn" id="m-close" type="button">✕</button>
    </div>
    <div id="audit-password-error" class="alert-error ${errorMessage ? "" : "hidden"}">${escapeHtml(errorMessage)}</div>
    <form id="audit-password-form">
      <div class="field">
        <label for="audit-password">Login password</label>
        <input id="audit-password" type="password" autocomplete="current-password" required />
      </div>
      <div class="confirm-actions">
        <button type="button" class="btn btn-secondary" id="audit-password-back">Back to Settings</button>
        <button type="submit" class="btn btn-primary">View Audit</button>
      </div>
    </form>
  `);
  $("m-close").addEventListener("click", closeModal);
  $("audit-password-back").addEventListener("click", () => $("btn-settings").click());
  $("audit-password-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const password = $("audit-password").value;
    try {
      await loadAuditPage(0, password);
    } catch (err) {
      $("audit-password-error").textContent = err.message;
      $("audit-password-error").classList.remove("hidden");
      $("audit-password").value = "";
      $("audit-password").focus();
    }
  });
}

async function loadAuditPage(offset, password) {
  const page = await api("/api/audit/stock-movements", {
    method: "POST",
    body: JSON.stringify({ password, offset })
  });
  const rows = page.items.map((row) => {
    const deltaClass = row.delta < 0 ? "delta-neg" : "delta-pos";
    const delta = row.delta > 0 ? `+${row.delta}` : row.delta;
    return `
      <tr>
        <td>${escapeHtml(formatAuditTimestamp(row.created_at))}</td>
        <td>${escapeHtml(row.category_name)}</td>
        <td>${escapeHtml(row.item_name)}</td>
        <td>${escapeHtml(row.mode)}</td>
        <td>${row.previous_qty}</td>
        <td class="${deltaClass}">${delta}</td>
        <td>${row.new_qty}</td>
        <td>${escapeHtml(row.unit)}</td>
        <td>${escapeHtml(row.note || "")}</td>
        <td>${escapeHtml(row.actor)}</td>
      </tr>
    `;
  }).join("");
  const firstRecord = page.total === 0 ? 0 : page.offset + 1;
  const lastRecord = Math.min(page.offset + page.limit, page.total);

  openModal(`
    <div class="modal-header audit-header">
      <div>
        <h2 class="modal-title">${state.office === "awka" ? "Awka" : "Onitsha"} Stock Audit</h2>
        <p class="modal-sub">Detailed stock movement history · ${page.total} record(s)</p>
      </div>
      <div class="audit-header-actions">
        <button class="btn btn-secondary btn-sm" id="btn-audit-back" type="button">← Back to Settings</button>
        <button class="close-btn" id="m-close" type="button">✕</button>
      </div>
    </div>
    <div class="audit-table-wrap">
      <table class="audit-table">
        <thead>
          <tr>
            <th>Date & time</th><th>Category</th><th>Item</th><th>Mode</th>
            <th>Previous</th><th>Change</th><th>New stock</th><th>Unit</th>
            <th>Note</th><th>Recorded by</th>
          </tr>
        </thead>
        <tbody>
          ${rows || `<tr><td class="audit-empty" colspan="10">No stock changes recorded for this office yet.</td></tr>`}
        </tbody>
      </table>
    </div>
    <div class="audit-pagination">
      <span>Showing ${firstRecord}–${lastRecord} of ${page.total}</span>
      <div class="confirm-actions">
        <button class="btn btn-secondary btn-sm" id="btn-audit-previous" type="button" ${page.offset === 0 ? "disabled" : ""}>Previous</button>
        <button class="btn btn-secondary btn-sm" id="btn-audit-next" type="button" ${page.offset + page.limit >= page.total ? "disabled" : ""}>Next</button>
      </div>
    </div>
  `);
  $("modal-panel").classList.add("audit-panel");
  $("m-close").addEventListener("click", closeModal);
  $("btn-audit-back").addEventListener("click", () => $("btn-settings").click());
  $("btn-audit-previous").addEventListener("click", () => {
    loadAuditPage(Math.max(0, page.offset - page.limit), password)
      .catch((err) => showToast(`Could not load audit records: ${err.message}`));
  });
  $("btn-audit-next").addEventListener("click", () => {
    loadAuditPage(page.offset + page.limit, password)
      .catch((err) => showToast(`Could not load audit records: ${err.message}`));
  });
}

$("btn-settings").addEventListener("click", async () => {
  openModal(`<div style="padding:20px;text-align:center;">Loading settings...</div>`);
  try {
    const sub = await getCurrentPushSubscription();
    if (sub) await savePushSubscription(sub);
    const prefs = await api("/api/push/settings");
    const pushSupported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

    openModal(`
      <div class="modal-header">
        <div>
          <h2 class="modal-title">Settings</h2>
          <p class="modal-sub">Notifications, categories & admin security</p>
        </div>
        <button class="close-btn" id="m-close" type="button">✕</button>
      </div>

      <div class="tutorial-replay">
        <div>
          <strong>Need a walkthrough?</strong>
          <div class="brand-sub">Explore the app with guided actions.</div>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-replay-tutorial">Replay interactive tour</button>
      </div>

      <div>
        <strong>Web Push Notifications</strong>
        <p class="modal-sub" id="push-status-text" style="margin-bottom:10px;">
          ${
            !pushSupported
              ? "Web Push requires a modern browser (on iPhone, Add to Home Screen first)."
              : sub
              ? `Enabled on this device (${prefs.subscription_count} device(s) subscribed)`
              : `Not enabled on this device (${prefs.subscription_count} device(s) subscribed)`
          }
        </p>
        <div id="push-tour-actions" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
          ${
            pushSupported
              ? `<button type="button" class="btn btn-primary btn-sm" id="btn-push-device">
                   ${sub ? "Disable on This Device" : "Enable on This Device"}
                 </button>
                 <button type="button" class="btn btn-secondary btn-sm" id="btn-push-test">Test Push</button>
                 <button type="button" class="btn btn-secondary btn-sm" id="btn-push-summary">Send Summary Now</button>`
              : `<span class="brand-sub">Web Push is not available in this browser.</span>`
          }
        </div>

        <div class="toggle-row">
          <div id="settings-tour-copy">
            <strong>Low Stock Alerts</strong>
            <div class="brand-sub">Alert when an item drops to or below its threshold</div>
          </div>
          <label class="switch">
            <input type="checkbox" id="tog-low" ${prefs.low_stock_enabled ? "checked" : ""} />
            <span class="slider"></span>
          </label>
        </div>

        <div class="toggle-row">
          <div>
            <strong>Stock Update Alerts</strong>
            <div class="brand-sub">Notify whenever any stock quantity changes</div>
          </div>
          <label class="switch">
            <input type="checkbox" id="tog-change" ${prefs.stock_change_enabled ? "checked" : ""} />
            <span class="slider"></span>
          </label>
        </div>

        <div class="toggle-row">
          <div>
            <strong>Daily Summary (${escapeHtml(prefs.timezone)})</strong>
            <div class="brand-sub">End-of-day stock recap</div>
          </div>
          <label class="switch">
            <input type="checkbox" id="tog-daily" ${prefs.daily_summary_enabled ? "checked" : ""} />
            <span class="slider"></span>
          </label>
        </div>

        <div class="field" style="margin-top:10px;">
          <label for="daily-time">Daily Summary Time</label>
          <div style="display:flex;gap:8px;">
            <input id="daily-time" type="time" value="${escapeHtml(prefs.daily_summary_time)}" />
            <button type="button" class="btn btn-secondary" id="btn-save-time">Save Time</button>
          </div>
        </div>
      </div>

      <div class="section-divider audit-settings-section">
        <strong>Stock Audit History</strong>
        <p class="modal-sub" style="margin-top:4px;">Review detailed stock changes for this office. Password confirmation is required.</p>
        <button type="button" class="btn btn-secondary btn-sm audit-settings-entry" id="btn-audit-history" style="margin-top:8px;">View Stock Audit</button>
      </div>

      <div class="section-divider">
        <strong>Manage Categories</strong>
        <p class="modal-sub" style="margin-top:4px;">Hold a category title on the dashboard to delete it.</p>
        <div style="margin-top:8px;display:flex;flex-direction:column;gap:8px;">
          ${state.categories
            .map(
              (c) => `
              <div style="padding:8px 10px;border:1px solid var(--border);border-radius:10px;">
                <strong>${escapeHtml(c.name)}</strong> <span style="color:var(--muted);">(${escapeHtml(c.unit)})</span>
              </div>`
            )
            .join("")}
        </div>
      </div>

      <div class="section-divider">
        <strong id="credentials-tour-heading">Admin Login Credentials</strong>
        <div id="cred-error" class="alert-error hidden" style="margin-top:8px;"></div>
        <form id="cred-form" style="margin-top:8px;">
          <div class="field">
            <label for="cred-current">Current Password</label>
            <input id="cred-current" type="password" required />
          </div>
          <div class="field">
            <label for="cred-user">New Username (optional)</label>
            <input id="cred-user" type="text" placeholder="${escapeHtml(state.username || "admin")}" />
          </div>
          <div class="field">
            <label for="cred-pass">New Password (optional, min 4 chars)</label>
            <input id="cred-pass" type="password" minlength="4" />
          </div>
          <button type="submit" class="btn btn-primary btn-block">Update Credentials</button>
        </form>
      </div>
    `);

    $("m-close").addEventListener("click", closeModal);
    $("btn-replay-tutorial").addEventListener("click", startTutorial);
    $("btn-audit-history").addEventListener("click", () => openAuditPasswordGate());

    const saveToggles = async () => {
      await api("/api/push/settings", {
        method: "PATCH",
        body: JSON.stringify({
          low_stock_enabled: $("tog-low").checked,
          stock_change_enabled: $("tog-change").checked,
          daily_summary_enabled: $("tog-daily").checked
        })
      });
      showToast("Notification settings updated");
    };

    $("tog-low").addEventListener("change", saveToggles);
    $("tog-change").addEventListener("change", saveToggles);
    $("tog-daily").addEventListener("change", saveToggles);

    $("btn-save-time").addEventListener("click", async () => {
      await api("/api/push/settings", {
        method: "PATCH",
        body: JSON.stringify({ daily_summary_time: $("daily-time").value })
      });
      showToast("Daily summary time saved");
    });

    if ($("btn-push-device")) {
      $("btn-push-device").addEventListener("click", async () => {
        try {
          const existing = await getCurrentPushSubscription();
          if (existing) {
            await api("/api/push/unsubscribe", {
              method: "POST",
              body: JSON.stringify({ endpoint: existing.endpoint })
            });
            await existing.unsubscribe();
            showToast("Push disabled on this device");
          } else {
            const perm = await Notification.requestPermission();
            if (perm !== "granted") {
              showToast("Notification permission was not granted");
              return;
            }
            const { publicKey } = await api("/api/push/vapid-public-key");
            const reg = await navigator.serviceWorker.ready;
            const newSub = await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(publicKey)
            });
            await savePushSubscription(newSub);
            showToast("Push notifications enabled!");
          }
          $("btn-settings").click();
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    if ($("btn-push-test")) {
      $("btn-push-test").addEventListener("click", async () => {
        try {
          const res = await api("/api/push/test", { method: "POST" });
          if (res.sent > 0) {
            showToast(`Sent to ${res.sent} device(s)`);
          } else if (res.subscription_count === 0) {
            showToast("No devices are registered. Enable notifications on this device.");
          } else {
            showToast(`Could not deliver to ${res.subscription_count} registered device(s). Check server logs.`);
          }
        } catch (err) {
          showToast(`Test push failed: ${err.message}`);
        }
      });
    }

    if ($("btn-push-summary")) {
      $("btn-push-summary").addEventListener("click", async () => {
        try {
          const res = await api("/api/push/daily-summary-now", { method: "POST" });
          showToast(`Summary sent (${res.updates_today} updates today)`);
        } catch (err) {
          showToast(`Summary failed: ${err.message}`);
        }
      });
    }

    $("cred-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      $("cred-error").classList.add("hidden");
      try {
        const payload = { current_password: $("cred-current").value };
        const newUser = $("cred-user").value.trim();
        const newPass = $("cred-pass").value;
        if (newUser) payload.new_username = newUser;
        if (newPass) payload.new_password = newPass;
        const res = await api("/api/auth/change-credentials", {
          method: "POST",
          body: JSON.stringify(payload)
        });
        state.username = res.username;
        closeModal();
        showToast("Admin credentials updated");
      } catch (err) {
        $("cred-error").textContent = err.message;
        $("cred-error").classList.remove("hidden");
      }
    });
  } catch (err) {
    closeModal();
    showToast(err.message);
  }
});

initAuth();
