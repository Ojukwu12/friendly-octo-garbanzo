const state = {
  categories: [],
  search: "",
  filter: "all", // "all" | "low" | categoryId
  username: null,
  pushSettings: null
};

const $ = (id) => document.getElementById(id);
const TUTORIAL_STORAGE_KEY = "woodstock-tutorial-completed-v1";
const tutorialSteps = [
  {
    title: "Your stock at a glance",
    description: "The dashboard counts your categories and items, and shows how many items are at or below their low-stock alert."
  },
  {
    title: "Find what you need",
    description: "Search by category or item name. Use All, Low Stock, or a category chip to narrow the list."
  },
  {
    title: "Update quantities",
    description: "Tap a stock item, choose Remove or Add, enter a quantity, and save. The preview shows the new total; notes and recent movements help explain each change."
  },
  {
    title: "Add stock to the catalog",
    description: "Use + Category to create a product group and its unit. Use + Add on a category card to add a size or variation and set its low-stock alert."
  },
  {
    title: "History and notifications",
    description: "History shows recent changes across the inventory. Settings lets you enable device notifications, choose alert types, set the daily summary time, send a test or summary, and update your admin login."
  },
  {
    title: "Edit or delete safely",
    description: "Open an item to edit its name or low-stock threshold. To delete an item, or a whole category with all its items, press and hold it or its category title, then confirm."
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
    const method = (options.method || "GET").toUpperCase();
    const detail = (data && data.detail) || `Request failed (${res.status})`;
    throw new Error(`${detail} [${method} ${path}]`);
  }
  return data;
}

function showView(view) {
  $("setup-view").classList.toggle("hidden", view !== "setup");
  $("login-view").classList.toggle("hidden", view !== "login");
  $("app-view").classList.toggle("hidden", view !== "app");
}

function openModal(html) {
  $("modal-panel").innerHTML = html;
  $("modal-backdrop").classList.remove("hidden");
}

function closeModal() {
  $("modal-backdrop").classList.add("hidden");
  $("modal-panel").innerHTML = "";
}

function hasCompletedTutorial() {
  try {
    return localStorage.getItem(TUTORIAL_STORAGE_KEY) === "true";
  } catch (err) {
    console.warn("Could not read tutorial progress:", err);
    return false;
  }
}

function completeTutorial() {
  try {
    localStorage.setItem(TUTORIAL_STORAGE_KEY, "true");
  } catch (err) {
    console.warn("Could not save tutorial progress:", err);
  }
  closeModal();
}

function renderTutorialStep(stepIndex) {
  const step = tutorialSteps[stepIndex];
  $("tutorial-step-count").textContent = `Step ${stepIndex + 1} of ${tutorialSteps.length}`;
  $("tutorial-title").textContent = step.title;
  $("tutorial-description").textContent = step.description;
  $("tutorial-progress").style.width = `${((stepIndex + 1) / tutorialSteps.length) * 100}%`;
  $("tutorial-previous").disabled = stepIndex === 0;
  $("tutorial-next").textContent = stepIndex === tutorialSteps.length - 1 ? "Finish" : "Next";
}

function startTutorial() {
  let stepIndex = 0;
  $("toast").classList.add("hidden");
  openModal(`
    <section id="tutorial-dialog" class="tutorial-dialog" role="dialog" aria-modal="true" aria-labelledby="tutorial-title">
      <div class="tutorial-header">
        <div>
          <div class="tutorial-step-count" id="tutorial-step-count"></div>
          <h2 class="modal-title" id="tutorial-title"></h2>
        </div>
        <button class="close-btn" id="tutorial-close" type="button" aria-label="Skip tutorial">✕</button>
      </div>
      <div class="tutorial-progress-track" aria-hidden="true">
        <div class="tutorial-progress" id="tutorial-progress"></div>
      </div>
      <p class="tutorial-description" id="tutorial-description"></p>
      <div class="tutorial-actions">
        <button class="btn btn-secondary btn-sm" id="tutorial-skip" type="button">Skip tour</button>
        <div class="tutorial-navigation">
          <button class="btn btn-secondary btn-sm" id="tutorial-previous" type="button">Back</button>
          <button class="btn btn-primary btn-sm" id="tutorial-next" type="button">Next</button>
        </div>
      </div>
    </section>
  `);
  renderTutorialStep(stepIndex);
  $("tutorial-close").addEventListener("click", completeTutorial);
  $("tutorial-skip").addEventListener("click", completeTutorial);
  $("tutorial-previous").addEventListener("click", () => {
    if (stepIndex > 0) {
      stepIndex -= 1;
      renderTutorialStep(stepIndex);
    }
  });
  $("tutorial-next").addEventListener("click", () => {
    if (stepIndex === tutorialSteps.length - 1) {
      completeTutorial();
      return;
    }
    stepIndex += 1;
    renderTutorialStep(stepIndex);
  });
  $("tutorial-next").focus();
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
    if ($("tutorial-dialog")) completeTutorial();
    else closeModal();
  }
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
  showView("app");
  await loadCategories();
  maybeStartTutorial();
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
    showView("app");
    await loadCategories();
    showToast("Admin account created");
    maybeStartTutorial();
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
    showView("app");
    await loadCategories();
    maybeStartTutorial();
  } catch (err) {
    $("login-error").textContent = err.message;
    $("login-error").classList.remove("hidden");
  }
});

$("btn-logout").addEventListener("click", async () => {
  await api("/api/auth/logout", { method: "POST" });
  showView("login");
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

function renderDashboard() {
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

$("search-input").addEventListener("input", (e) => {
  state.search = e.target.value;
  renderDashboard();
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

    <form id="stock-form">
      <div class="dir-toggle">
        <button type="button" class="dir-btn active-sub" id="dir-sub">- Remove (Sold)</button>
        <button type="button" class="dir-btn" id="dir-add">+ Add (Restock)</button>
      </div>
      <div class="field">
        <label for="adj-amount">Quantity (${escapeHtml(cat.unit)})</label>
        <input id="adj-amount" type="number" step="any" min="0.01" placeholder="Enter amount e.g. 5" />
      </div>
      <div class="quick-chips">
        ${[1, 5, 10, 20, 50].map((n) => `<button type="button" class="quick-chip" data-qval="${n}">${n}</button>`).join("")}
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
      await api(`/api/items/${item.id}/stock`, {
        method: "POST",
        body: JSON.stringify({
          mode: "adjust",
          amount: direction * raw,
          note: $("stock-note").value.trim() || null
        })
      });
      await loadCategories();
      closeModal();
      showToast(`${cat.name} ${item.name} updated`);
    } catch (err) {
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
          <strong>Want a quick tour?</strong>
          <div class="brand-sub">Review how to use the inventory.</div>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-replay-tutorial">Replay tutorial</button>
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
        ${
          pushSupported
            ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
                 <button type="button" class="btn btn-primary btn-sm" id="btn-push-device">
                   ${sub ? "Disable on This Device" : "Enable on This Device"}
                 </button>
                 <button type="button" class="btn btn-secondary btn-sm" id="btn-push-test">Test Push</button>
                 <button type="button" class="btn btn-secondary btn-sm" id="btn-push-summary">Send Summary Now</button>
               </div>`
            : ""
        }

        <div class="toggle-row">
          <div>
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
        <strong>Admin Login Credentials</strong>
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
