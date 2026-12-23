(function () {
  "use strict";

  const {
    PlatefulStore,
    CATEGORIES,
    MEAL_SLOTS,
    DEFAULT_SLOTS,
    PROFILE_COLORS,
    getSlotMeta,
    sortSlotKeys,
    todayKey,
    addDays,
    startOfWeekMonday,
    formatShortDate,
    formatDayHeader,
    formatWeekdayShort,
    parseIngredientLine
  } = window.PlatefulStore;

  const THEME_KEY = "plateful_theme";
  const store = new PlatefulStore();
  const sync = window.PlateRosterSync ? new window.PlateRosterSync(store) : null;

  const ui = {
    activeTab: "plan",
    selectedDate: todayKey(),
    weekAnchor: startOfWeekMonday(todayKey()),
    profileMode: "single", // "single" | "combined"
    activeProfileId: store.getDefaultProfileId(),
    combinedProfileIds: store.getProfiles().map((p) => p.id),
    mealFilter: "all",
    mealProfileFilter: "all",
    mealSearch: "",
    mealSort: "oldest-eaten",
    groceryFilter: "all"
  };

  function syncProfileSelection() {
    const profiles = store.getProfiles();
    const validIds = new Set(profiles.map((p) => p.id));
    if (!validIds.has(ui.activeProfileId)) {
      ui.activeProfileId = store.getDefaultProfileId();
    }
    ui.combinedProfileIds = ui.combinedProfileIds.filter((id) => validIds.has(id));
    if (!ui.combinedProfileIds.length) {
      ui.combinedProfileIds = profiles.map((p) => p.id);
    }
    if (profiles.length <= 1) {
      ui.profileMode = "single";
    }
  }

  function getVisibleProfileIds() {
    syncProfileSelection();
    if (ui.profileMode === "combined") {
      return ui.combinedProfileIds;
    }
    return [ui.activeProfileId];
  }

  function isCombinedView() {
    return getVisibleProfileIds().length > 1;
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function applyTheme(theme) {
    if (theme === "dark") {
      document.documentElement.setAttribute("data-theme", "dark");
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch (_) {}
  }

  function initTheme() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === "dark" || saved === "light") {
        applyTheme(saved);
      }
    } catch (_) {}
  }

  function showToast(message, actionLabel, onAction) {
    const region = document.getElementById("toast-region");
    const toast = document.createElement("div");
    toast.className = "toast";

    const span = document.createElement("span");
    span.textContent = message;
    toast.appendChild(span);

    if (actionLabel && typeof onAction === "function") {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = actionLabel;
      btn.addEventListener("click", () => {
        onAction();
        toast.remove();
      });
      toast.appendChild(btn);
    }

    region.appendChild(toast);
    setTimeout(() => {
      if (toast.isConnected) toast.remove();
    }, 3600);
  }

  function openModal(title, renderBodyFn) {
    const backdrop = document.getElementById("modal-backdrop");
    const titleEl = document.getElementById("modal-title");
    const bodyEl = document.getElementById("modal-body");

    titleEl.textContent = title;
    bodyEl.className = "modal-body";
    bodyEl.innerHTML = "";
    renderBodyFn(bodyEl);
    backdrop.hidden = false;
  }

  function closeModal() {
    const backdrop = document.getElementById("modal-backdrop");
    const bodyEl = document.getElementById("modal-body");
    backdrop.hidden = true;
    bodyEl.className = "modal-body";
    bodyEl.innerHTML = "";
  }

  function switchTab(tab) {
    ui.activeTab = tab;
    document.querySelectorAll(".view").forEach((v) => {
      v.hidden = v.id !== `view-${tab}`;
    });
    document.querySelectorAll("[data-tab]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === tab);
    });
    render();
  }

  function updateGroceryBadges() {
    const todoCount = store.getGroceries().filter((g) => !g.checked).length;
    ["desktop-grocery-badge", "mobile-grocery-badge"].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.hidden = todoCount === 0;
      el.textContent = String(todoCount);
    });
  }

  function renderProfileBar() {
    const bar = document.getElementById("profile-bar");
    if (!bar) return;
    syncProfileSelection();
    const profiles = store.getProfiles();
    const combined = ui.profileMode === "combined";

    const profileChips = profiles
      .map((p) => {
        const isActive = !combined && ui.activeProfileId === p.id;
        return `
          <button type="button" class="profile-chip ${isActive ? "active" : ""}" data-select-profile="${p.id}" aria-pressed="${isActive}">
            <span class="profile-dot" style="background:${escapeHtml(p.color)}"></span>
            ${escapeHtml(p.name)}
          </button>
        `;
      })
      .join("");

    const combinedBtn =
      profiles.length > 1
        ? `
          <button type="button" class="profile-chip ${combined ? "active" : ""}" data-select-combined="true" aria-pressed="${combined}">
            Show All${combined && ui.combinedProfileIds.length < profiles.length ? ` (${ui.combinedProfileIds.length}/${profiles.length})` : ""}
          </button>
        `
        : "";

    const subsetRow =
      combined && profiles.length > 2
        ? `
          <div class="combine-subset-row">
            <span>Show profiles:</span>
            ${profiles
              .map(
                (p) => `
                <label class="combine-toggle">
                  <input type="checkbox" data-toggle-combine-profile="${p.id}" ${
                  ui.combinedProfileIds.includes(p.id) ? "checked" : ""
                } />
                  <span class="profile-dot" style="background:${escapeHtml(p.color)}"></span>
                  ${escapeHtml(p.name)}
                </label>
              `
              )
              .join("")}
          </div>
        `
        : "";

    bar.innerHTML = `
      <div class="profile-bar-left">
        ${profileChips}
        ${combinedBtn}
      </div>
      <div class="profile-bar-right">
        <button type="button" class="btn btn-soft btn-sm" data-add-profile="true">+ Profile</button>
        <button type="button" class="btn btn-ghost btn-sm" data-manage-profiles="true">Edit</button>
      </div>
      ${subsetRow}
    `;
  }

  function renderWeekOverview() {
    const titleEl = document.getElementById("week-overview-title");
    const summaryEl = document.getElementById("week-overview-summary");
    const listEl = document.getElementById("week-overview-list");
    if (!listEl) return;

    const visibleProfileIds = getVisibleProfileIds();
    const combined = visibleProfileIds.length > 1;
    const activeSlots = store.getEnabledSlotsForProfiles(visibleProfileIds);

    const weekStart = ui.weekAnchor;
    const weekEnd = addDays(weekStart, 6);
    const today = todayKey();

    titleEl.textContent = `Week of ${formatShortDate(weekStart)} – ${formatShortDate(weekEnd)}`;

    let eatenCount = 0;
    let plannedCount = 0;
    let optionCount = 0;
    const cols = [];

    const renderSlotTags = (entries) => {
      if (!entries.length) {
        return `<span class="week-slot-empty">—</span>`;
      }
      return entries
        .map((entry) => {
          const meal = entry.mealId ? store.getMealById(entry.mealId) : null;
          const name = meal ? meal.name : entry.customName || "Meal";
          const profile = store.getProfileById(entry.profileId);
          const profileDot =
            combined && profile
              ? `<span class="week-meal-profile-dot" style="background:${escapeHtml(profile.color)}" title="${escapeHtml(profile.name)}"></span>`
              : "";
          const prefixTitle = combined && profile ? `${profile.name} · ` : "";

          if (entry.eaten) {
            eatenCount++;
            return `<span class="week-meal-tag eaten" title="${escapeHtml(prefixTitle)}Eaten: ${escapeHtml(name)}">${profileDot}${escapeHtml(name)}</span>`;
          }
          if (entry.kind === "option") {
            optionCount++;
            return `<span class="week-meal-tag option" title="${escapeHtml(prefixTitle)}Option: ${escapeHtml(name)}">${profileDot}${escapeHtml(name)}</span>`;
          }
          plannedCount++;
          return `<span class="week-meal-tag planned" title="${escapeHtml(prefixTitle)}Planned: ${escapeHtml(name)}">${profileDot}${escapeHtml(name)}</span>`;
        })
        .join("");
    };

    for (let i = 0; i < 7; i++) {
      const dateKey = addDays(weekStart, i);
      const dayNum = Number(dateKey.split("-")[2]);
      const classes = ["week-col"];
      if (dateKey === today) classes.push("today");
      if (dateKey === ui.selectedDate) classes.push("active");

      const dayName = formatWeekdayShort(dateKey);
      const slotBlocks = activeSlots
        .map((slotKey) => {
          const meta = getSlotMeta(slotKey);
          const entries = store.getEntriesForSlot(dateKey, slotKey, visibleProfileIds);
          return `
            <div class="week-col-slot">
              <span class="week-slot-label ${slotKey}">${escapeHtml(meta.shortLabel)}</span>
              <div class="week-slot-items">${renderSlotTags(entries)}</div>
            </div>
          `;
        })
        .join("");

      cols.push(`
        <button type="button" class="${classes.join(" ")}" data-select-day="${dateKey}" aria-selected="${dateKey === ui.selectedDate}">
          <div class="week-col-header">
            <span class="week-col-day">${escapeHtml(dayName)} <strong>${dayNum}</strong></span>
            ${dateKey === today ? '<span class="week-today-pill">Today</span>' : ""}
          </div>
          ${slotBlocks}
        </button>
      `);
    }

    const summaryParts = [];
    if (eatenCount) summaryParts.push(`${eatenCount} eaten`);
    if (plannedCount) summaryParts.push(`${plannedCount} planned`);
    if (optionCount) summaryParts.push(`${optionCount} option${optionCount > 1 ? "s" : ""}`);
    summaryEl.textContent = summaryParts.length ? summaryParts.join(" · ") : "No meals logged this week";

    listEl.innerHTML = cols.join("");
  }

  function renderPlanView() {
    renderProfileBar();
    renderWeekOverview();

    const visibleProfileIds = getVisibleProfileIds();
    const combined = visibleProfileIds.length > 1;
    const activeSlots = store.getEnabledSlotsForProfiles(visibleProfileIds);

    const dayLabel = formatDayHeader(ui.selectedDate);
    document.getElementById("selected-day-title").textContent = dayLabel;
    document.getElementById("selected-day-date").textContent = formatShortDate(ui.selectedDate);
    document.getElementById("due-target-day").textContent = dayLabel.toLowerCase();

    const slotsEl = document.getElementById("day-slots");

    slotsEl.innerHTML = activeSlots
      .map((slotKey) => {
        const slot = getSlotMeta(slotKey);
        const entries = store.getEntriesForSlot(ui.selectedDate, slot.key, visibleProfileIds);
        const rowsHtml = entries.length
          ? entries
              .map((entry) => {
                const meal = entry.mealId ? store.getMealById(entry.mealId) : null;
                const title = meal ? meal.name : entry.customName || "Meal";
                const stats = meal ? store.getMealStats(meal.id) : null;
                const profile = store.getProfileById(entry.profileId);
                const profileTag =
                  combined && profile
                    ? `<span class="profile-inline-tag"><span class="profile-dot" style="background:${escapeHtml(profile.color)}"></span>${escapeHtml(profile.name)}</span> `
                    : "";
                const isOption = entry.kind === "option" && !entry.eaten;
                const isCustom = !meal;
                const meta = entry.eaten
                  ? isCustom
                    ? "Marked as eaten · Quick entry"
                    : "Marked as eaten"
                  : isOption
                  ? stats && stats.lastDate
                    ? `Option · Last had ${stats.lastInfo.text}`
                    : "Option to choose from"
                  : stats && stats.lastDate
                  ? `Last had ${stats.lastInfo.text}`
                  : isCustom
                  ? "Quick entry · Save to Meals anytime"
                  : "Planned";

                return `
                  <div class="entry-row ${entry.eaten ? "eaten" : isOption ? "option" : ""}">
                    <div class="entry-main">
                      <button
                        type="button"
                        class="check-toggle ${entry.eaten ? "checked" : ""}"
                        data-toggle-entry="${entry.id}"
                        aria-label="${entry.eaten ? "Unmark eaten" : "Mark as eaten"}"
                        title="${entry.eaten ? "Marked as eaten" : "Mark as eaten"}"
                      >
                        ${entry.eaten ? "✓" : ""}
                      </button>
                      <div class="entry-info">
                        <button
                          type="button"
                          class="entry-title-btn"
                          ${meal ? `data-open-meal="${meal.id}"` : ""}
                        >${escapeHtml(title)}</button>
                        <div class="entry-meta">
                          ${profileTag}${isOption ? '<span class="mini-pill option">Option</span> ' : ""}${escapeHtml(meta)}
                        </div>
                      </div>
                    </div>
                    <div class="entry-actions">
                      ${
                        isOption
                          ? `<button type="button" class="btn btn-soft btn-sm" data-choose-option="${entry.id}" title="Pick this option for ${escapeHtml(slot.label)}">Choose</button>`
                          : ""
                      }
                      ${
                        isCustom
                          ? `<button type="button" class="btn btn-secondary btn-sm" data-save-entry-meal="${entry.id}" title="Add to Meals library" aria-label="Save to Meals">+ Meals</button>`
                          : ""
                      }
                      ${
                        meal && meal.ingredients.length
                          ? `<button type="button" class="btn btn-ghost btn-sm" data-meal-to-groceries="${meal.id}" title="Add ingredients to groceries">+Shop</button>`
                          : ""
                      }
                      <button type="button" class="icon-btn" data-remove-entry="${entry.id}" aria-label="Remove">×</button>
                    </div>
                  </div>
                `;
              })
              .join("")
          : `<div class="empty-slot">Nothing planned for ${escapeHtml(slot.label.toLowerCase())} yet.</div>`;

        return `
          <article class="slot-card">
            <div class="slot-header">
              <span class="slot-badge ${slot.key}">${escapeHtml(slot.label)}</span>
              <button type="button" class="btn btn-soft btn-sm" data-pick-slot="${slot.key}">+ Add ${escapeHtml(slot.shortLabel)}</button>
            </div>
            <div class="slot-entries">${rowsHtml}</div>
          </article>
        `;
      })
      .join("");

    // Render "Haven't had in a while" suggestions (scoped strictly to visible profile(s))
    const suggestionsEl = document.getElementById("suggestions-row");
    const matchingProfileMeals = store
      .getMeals()
      .filter((m) => !m.profileIds || !m.profileIds.length || m.profileIds.some((pid) => visibleProfileIds.includes(pid)));
    const mealsWithStats = matchingProfileMeals
      .map((m) => ({ meal: m, stats: store.getMealStats(m.id, visibleProfileIds) }))
      .sort((a, b) => b.stats.lastInfo.daysAgo - a.stats.lastInfo.daysAgo)
      .slice(0, 6);

    if (!mealsWithStats.length) {
      const activeName =
        visibleProfileIds.length === 1 && store.getProfileById(visibleProfileIds[0])
          ? store.getProfileById(visibleProfileIds[0]).name
          : "these profiles";
      suggestionsEl.innerHTML = `<span class="hint-text">No saved meals for ${escapeHtml(activeName)} yet. Add meals in the Meals tab to see suggestions here.</span>`;
      return;
    }

    suggestionsEl.innerHTML = mealsWithStats
      .map(({ meal, stats }) => {
        const usableSlots = meal.slots.filter((s) => activeSlots.includes(s));
        const slotsToShow = usableSlots.length ? usableSlots : meal.slots.slice(0, 2);
        const slotBtns = slotsToShow
          .map((slotKey) => {
            const meta = getSlotMeta(slotKey);
            return `<button type="button" class="btn btn-secondary btn-sm" data-quick-assign="${meal.id}" data-slot="${slotKey}">+ ${escapeHtml(meta.shortLabel)}</button>`;
          })
          .join("");

        return `
          <div class="suggestion-card">
            <div class="suggestion-name" title="${escapeHtml(meal.name)}">${escapeHtml(meal.name)}</div>
            <span class="last-had-pill ${stats.lastInfo.tone}">${escapeHtml(stats.lastInfo.text)}</span>
            <div class="suggestion-actions">${slotBtns}</div>
          </div>
        `;
      })
      .join("");
  }

  function renderMealsProfileBar() {
    const bar = document.getElementById("meals-profile-bar");
    if (!bar) return;
    const profiles = store.getProfiles();
    const validIds = new Set(profiles.map((p) => p.id));
    if (ui.mealProfileFilter !== "all" && !validIds.has(ui.mealProfileFilter)) {
      ui.mealProfileFilter = "all";
    }
    bar.hidden = false;

    const profileChips = profiles
      .map((p) => {
        const isActive = ui.mealProfileFilter === p.id;
        return `
          <button type="button" class="profile-chip ${isActive ? "active" : ""}" data-meals-profile="${p.id}" aria-pressed="${isActive}">
            <span class="profile-dot" style="background:${escapeHtml(p.color)}"></span>
            ${escapeHtml(p.name)}
          </button>
        `;
      })
      .join("");

    const showAllBtn =
      profiles.length > 1
        ? `
          <button type="button" class="profile-chip ${ui.mealProfileFilter === "all" ? "active" : ""}" data-meals-profile="all" aria-pressed="${ui.mealProfileFilter === "all"}">
            Show All
          </button>
        `
        : "";

    bar.innerHTML = `
      <div class="profile-bar-left">
        ${profileChips}
        ${showAllBtn}
      </div>
      <div class="profile-bar-right">
        <button type="button" class="btn btn-soft btn-sm" data-add-profile="true">+ Profile</button>
        <button type="button" class="btn btn-ghost btn-sm" data-manage-profiles="true">Edit</button>
      </div>
    `;
  }

  function renderMealsView() {
    renderMealsProfileBar();
    const listEl = document.getElementById("meals-list");
    const filterChipsEl = document.getElementById("meals-filter-chips");
    const profiles = store.getProfiles();
    const hasMultipleProfiles = profiles.length > 1;
    const activeProfileScope = ui.mealProfileFilter !== "all" ? [ui.mealProfileFilter] : null;

    if (filterChipsEl) {
      const usedSlots = new Set(
        activeProfileScope ? store.getEnabledSlotsForProfiles(activeProfileScope) : store.getAllActiveSlots()
      );
      store.getMeals().forEach((m) => (m.slots || []).forEach((s) => usedSlots.add(s)));
      const orderedSlots = sortSlotKeys(Array.from(usedSlots));
      if (ui.mealFilter !== "all" && !orderedSlots.includes(ui.mealFilter)) {
        ui.mealFilter = "all";
      }
      filterChipsEl.innerHTML = [
        `<button type="button" class="chip ${ui.mealFilter === "all" ? "active" : ""}" data-meal-filter="all">All</button>`,
        ...orderedSlots.map((s) => {
          const meta = getSlotMeta(s);
          return `<button type="button" class="chip ${ui.mealFilter === s ? "active" : ""}" data-meal-filter="${s}">${escapeHtml(meta.label)}</button>`;
        })
      ].join("");
    }

    const q = ui.mealSearch.trim().toLowerCase();

    let items = store.getMeals().map((meal) => ({
      meal,
      stats: store.getMealStats(meal.id, activeProfileScope)
    }));

    if (ui.mealProfileFilter !== "all") {
      items = items.filter(({ meal }) => (meal.profileIds || []).includes(ui.mealProfileFilter));
    }

    if (ui.mealFilter !== "all") {
      items = items.filter(({ meal }) => meal.slots.includes(ui.mealFilter));
    }

    if (q) {
      items = items.filter(({ meal }) => {
        const inName = meal.name.toLowerCase().includes(q);
        const inIng = meal.ingredients.some((i) => i.name.toLowerCase().includes(q));
        return inName || inIng;
      });
    }

    items.sort((a, b) => {
      if (ui.mealSort === "oldest-eaten") {
        return b.stats.lastInfo.daysAgo - a.stats.lastInfo.daysAgo;
      }
      if (ui.mealSort === "recent-eaten") {
        return a.stats.lastInfo.daysAgo - b.stats.lastInfo.daysAgo;
      }
      return a.meal.name.localeCompare(b.meal.name);
    });

    if (!items.length) {
      listEl.innerHTML = `
        <div class="empty-state">
          <h3>No matching meals</h3>
          <p>Add your favorite meals and snacks to track when you last had them and their groceries.</p>
          <button type="button" class="btn btn-primary" id="empty-add-meal-btn">+ Add Your First Meal</button>
        </div>
      `;
      const emptyBtn = document.getElementById("empty-add-meal-btn");
      if (emptyBtn) emptyBtn.addEventListener("click", () => openMealFormModal());
      return;
    }

    listEl.innerHTML = items
      .map(({ meal, stats }) => {
        const slotPills = sortSlotKeys(meal.slots)
          .map((s) => `<span class="mini-pill ${s}">${escapeHtml(getSlotMeta(s).label)}</span>`)
          .join("");

        const profilePills = hasMultipleProfiles
          ? (meal.profileIds || [])
              .map((pid) => store.getProfileById(pid))
              .filter(Boolean)
              .map(
                (p) =>
                  `<span class="profile-inline-tag"><span class="profile-dot" style="background:${escapeHtml(p.color)}"></span>${escapeHtml(p.name)}</span>`
              )
              .join("")
          : "";

        const ingText = meal.ingredients.length
          ? meal.ingredients.map((i) => (i.qty ? `${i.name} (${i.qty})` : i.name)).join(", ")
          : "No ingredients added yet";

        const countText = stats.eatenCount ? `Had ${stats.eatenCount}×` : "Not logged yet";

        return `
          <article class="meal-card">
            <div class="meal-card-top">
              <div>
                <h3 class="meal-card-title">${escapeHtml(meal.name)}</h3>
                <div class="meal-badges">
                  ${profilePills}
                  ${slotPills}
                  <span class="last-had-pill ${stats.lastInfo.tone}">Last: ${escapeHtml(stats.lastInfo.text)}</span>
                </div>
              </div>
              <button type="button" class="btn btn-ghost btn-sm" data-open-meal="${meal.id}">${escapeHtml(countText)}</button>
            </div>

            <p class="meal-ingredients-preview"><strong>Groceries:</strong> ${escapeHtml(ingText)}</p>

            <div class="meal-card-footer">
              <div class="meal-quick-actions">
                <button type="button" class="btn btn-soft btn-sm" data-log-meal="${meal.id}">Log / Plan</button>
                ${
                  meal.ingredients.length
                    ? `<button type="button" class="btn btn-secondary btn-sm" data-meal-to-groceries="${meal.id}">+ Groceries</button>`
                    : ""
                }
              </div>
              <div class="meal-quick-actions">
                <button type="button" class="btn btn-ghost btn-sm" data-edit-meal="${meal.id}">Edit</button>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderGroceriesView() {
    const all = store.getGroceries();
    const todoCount = all.filter((g) => !g.checked).length;
    const checkedCount = all.length - todoCount;

    document.getElementById("groceries-summary").textContent =
      all.length === 0
        ? "Your grocery list is empty."
        : `${todoCount} to buy · ${checkedCount} checked`;

    let filtered = all;
    if (ui.groceryFilter === "todo") filtered = all.filter((g) => !g.checked);
    if (ui.groceryFilter === "checked") filtered = all.filter((g) => g.checked);

    const container = document.getElementById("groceries-list");
    if (!filtered.length) {
      container.innerHTML = `
        <div class="empty-state">
          <h3>${all.length ? "Nothing in this filter" : "Grocery list is clear"}</h3>
          <p>${
            all.length
              ? "Switch filters above to see your other items."
              : "Add items above or tap 'Sync from Plan' to pull ingredients from your upcoming meals."
          }</p>
        </div>
      `;
      return;
    }

    const groups = new Map();
    CATEGORIES.forEach((cat) => groups.set(cat, []));
    filtered.forEach((item) => {
      const cat = CATEGORIES.includes(item.category) ? item.category : "Other";
      groups.get(cat).push(item);
    });

    let html = "";
    groups.forEach((items, category) => {
      if (!items.length) return;
      // Unchecked items first within each aisle
      items.sort((a, b) => Number(a.checked) - Number(b.checked));

      const rows = items
        .map((item) => {
          const sourceNames = (item.sourceMealIds || [])
            .map((id) => store.getMealById(id))
            .filter(Boolean)
            .map((m) => m.name);

          const subParts = [];
          if (item.qty) subParts.push(item.qty);
          if (sourceNames.length) subParts.push(`For: ${sourceNames.join(", ")}`);

          return `
            <div class="grocery-item ${item.checked ? "checked" : ""}">
              <div class="grocery-item-left">
                <button
                  type="button"
                  class="check-toggle ${item.checked ? "checked" : ""}"
                  data-toggle-grocery="${item.id}"
                  aria-label="${item.checked ? "Uncheck item" : "Check item"}"
                >
                  ${item.checked ? "✓" : ""}
                </button>
                <div>
                  <div class="grocery-name">${escapeHtml(item.name)}</div>
                  ${subParts.length ? `<div class="grocery-sub">${escapeHtml(subParts.join(" · "))}</div>` : ""}
                </div>
              </div>
              <button type="button" class="icon-btn" data-delete-grocery="${item.id}" aria-label="Delete item">×</button>
            </div>
          `;
        })
        .join("");

      html += `
        <section class="grocery-group">
          <div class="grocery-group-header">
            <span>${escapeHtml(category)}</span>
            <span>${items.length}</span>
          </div>
          ${rows}
        </section>
      `;
    });

    container.innerHTML = html;
  }

  function render() {
    updateGroceryBadges();
    if (ui.activeTab === "plan") renderPlanView();
    if (ui.activeTab === "meals") renderMealsView();
    if (ui.activeTab === "groceries") renderGroceriesView();
  }

  // MODAL: ADD / EDIT MEAL
  function openMealFormModal(existingMeal = null, onCreated = null, prefill = null) {
    const isEdit = Boolean(existingMeal);
    const profiles = store.getProfiles();
    const initialName = existingMeal ? existingMeal.name : prefill && prefill.name ? prefill.name : "";
    const initialSlots = existingMeal
      ? existingMeal.slots
      : prefill && Array.isArray(prefill.slots) && prefill.slots.length
      ? prefill.slots
      : ["lunch", "dinner"];
    const defaultProfileIds =
      ui.activeTab === "meals" && ui.mealProfileFilter !== "all"
        ? [ui.mealProfileFilter]
        : ui.activeTab === "plan"
        ? getVisibleProfileIds()
        : profiles.map((p) => p.id);
    const initialProfileIds = existingMeal
      ? existingMeal.profileIds || profiles.map((p) => p.id)
      : prefill && Array.isArray(prefill.profileIds) && prefill.profileIds.length
      ? prefill.profileIds
      : defaultProfileIds;
    const hideLastDate = isEdit || Boolean(prefill && prefill.hideLastDate);
    const ingLines = existingMeal
      ? existingMeal.ingredients.map((i) => (i.qty ? `${i.name} (${i.qty})` : i.name)).join("\n")
      : "";

    openModal(isEdit ? "Edit Meal" : prefill && prefill.hideLastDate ? "Save to Meals" : "Add Meal", (body) => {
      body.innerHTML = `
        <form id="meal-form" class="form-stack">
          <div class="field">
            <label for="meal-name-input">Meal name</label>
            <input type="text" id="meal-name-input" required placeholder="e.g. Grilled Salmon Bowl" value="${escapeHtml(
              initialName
            )}" />
          </div>

          ${
            profiles.length > 1
              ? `
            <div class="field">
              <label>Profiles</label>
              <div class="slot-checkboxes">
                ${profiles
                  .map(
                    (p) => `
                  <label class="toggle-pill">
                    <input type="checkbox" name="meal-profile" value="${p.id}" ${
                      initialProfileIds.includes(p.id) ? "checked" : ""
                    } />
                    <span class="profile-dot" style="background:${escapeHtml(p.color)}"></span>
                    ${escapeHtml(p.name)}
                  </label>
                `
                  )
                  .join("")}
              </div>
            </div>
          `
              : ""
          }

          <div class="field">
            <label>Meal type</label>
            <div class="slot-checkboxes">
              ${MEAL_SLOTS.map(
                (slot) => `
                <label class="toggle-pill">
                  <input type="checkbox" name="slot" value="${slot.key}" ${
                  initialSlots.includes(slot.key) ? "checked" : ""
                } />
                  ${escapeHtml(slot.label)}
                </label>
              `
              ).join("")}
            </div>
          </div>

          <div class="field">
            <label for="meal-ingredients-input">Grocery ingredients (one per line)</label>
            <textarea id="meal-ingredients-input" placeholder="Salmon fillets (2)&#10;Broccoli (1 head)&#10;Jasmine rice (1 cup)">${escapeHtml(
              ingLines
            )}</textarea>
          </div>

          ${
            !hideLastDate
              ? `
            <div class="field">
              <label for="meal-last-date">When did you last have this? (optional)</label>
              <input type="date" id="meal-last-date" max="${todayKey()}" />
            </div>
          `
              : ""
          }

          <div class="field">
            <label for="meal-notes-input">Notes (optional)</label>
            <input type="text" id="meal-notes-input" placeholder="Prep tips, recipe note, etc." value="${escapeHtml(
              existingMeal ? existingMeal.notes : ""
            )}" />
          </div>

          <div class="form-actions">
            ${
              isEdit
                ? `<button type="button" class="btn btn-danger" id="btn-delete-meal">Delete</button>`
                : ""
            }
            <button type="button" class="btn btn-secondary" id="btn-cancel-meal">Cancel</button>
            <button type="submit" class="btn btn-primary">${isEdit ? "Save Changes" : "Save Meal"}</button>
          </div>
        </form>
      `;

      body.querySelector("#btn-cancel-meal").addEventListener("click", closeModal);

      if (isEdit) {
        body.querySelector("#btn-delete-meal").addEventListener("click", () => {
          store.deleteMeal(existingMeal.id);
          closeModal();
          showToast(`Deleted "${existingMeal.name}"`);
        });
      }

      body.querySelector("#meal-form").addEventListener("submit", (e) => {
        e.preventDefault();
        const name = body.querySelector("#meal-name-input").value.trim();
        const checkedSlots = Array.from(body.querySelectorAll('input[name="slot"]:checked')).map(
          (el) => el.value
        );
        if (!checkedSlots.length) {
          showToast("Select at least one meal type.");
          return;
        }
        const profileInputs = body.querySelectorAll('input[name="meal-profile"]');
        const checkedProfileIds = profileInputs.length
          ? Array.from(body.querySelectorAll('input[name="meal-profile"]:checked')).map((el) => el.value)
          : profiles.map((p) => p.id);
        if (profileInputs.length && !checkedProfileIds.length) {
          showToast("Select at least one profile.");
          return;
        }
        const ingredients = body
          .querySelector("#meal-ingredients-input")
          .value.split(/\r?\n|,/)
          .map(parseIngredientLine)
          .filter(Boolean);

        const notes = body.querySelector("#meal-notes-input").value.trim();

        if (isEdit) {
          store.updateMeal(existingMeal.id, {
            name,
            slots: checkedSlots,
            profileIds: checkedProfileIds,
            ingredients,
            notes
          });
          closeModal();
          showToast(`Updated "${name}"`);
        } else {
          const lastDateInput = body.querySelector("#meal-last-date");
          const lastDate = lastDateInput ? lastDateInput.value : "";
          const created = store.addMeal({
            name,
            slots: checkedSlots,
            profileIds: checkedProfileIds,
            ingredients,
            notes,
            initialLastDate: lastDate || null,
            initialProfileId: checkedProfileIds[0]
          });
          closeModal();
          showToast(`Added "${created.name}"`);
          if (typeof onCreated === "function") onCreated(created);
        }
      });
    });
  }

  // MODAL: PICK MEAL FOR PLAN SLOT (SUPPORTS MULTIPLE OPTIONS & PROFILES)
  function openPickMealModal(dateKey, slot, preselectedMealIds = []) {
    const slotMeta = getSlotMeta(slot);
    const slotLabel = slotMeta.label;
    const defaultMode = dateKey <= todayKey() ? "eaten" : "planned";
    const selectedMealIds = new Set(preselectedMealIds);
    const customQueue = [];
    const profiles = store.getProfiles();
    const visibleProfileIds = getVisibleProfileIds();
    const defaultTargetProfile = visibleProfileIds.length > 1 ? "__all__" : visibleProfileIds[0];

    openModal(`Add ${slotLabel} · ${formatDayHeader(dateKey)}`, (body) => {
      const profileFieldHtml =
        profiles.length > 1
          ? `
            <div class="field">
              <label for="picker-profile-select">For profile</label>
              <select id="picker-profile-select">
                ${
                  visibleProfileIds.length > 1
                    ? `<option value="__all__" ${defaultTargetProfile === "__all__" ? "selected" : ""}>All profiles (${visibleProfileIds.length})</option>`
                    : ""
                }
                ${profiles
                  .map(
                    (p) =>
                      `<option value="${p.id}" ${defaultTargetProfile === p.id ? "selected" : ""}>${escapeHtml(p.name)}</option>`
                  )
                  .join("")}
              </select>
            </div>
          `
          : "";

      body.classList.add("picker-body");
      body.innerHTML = `
        <div class="picker-top">
          ${profileFieldHtml}

          <div class="search-box">
            <input type="search" id="picker-search" placeholder="Search saved meals or type a quick meal..." />
          </div>

          <div class="picker-quick-bar" id="picker-quick-bar" hidden>
            <button type="button" class="btn btn-primary btn-sm" id="picker-quick-add-now"></button>
            <button type="button" class="btn btn-secondary btn-sm" id="picker-queue-custom">+ Queue</button>
          </div>

          <div class="selected-chips" id="picker-selected-chips" hidden></div>

          <div class="mode-pills" role="radiogroup" aria-label="Add mode">
            <label class="mode-pill">
              <input type="radio" name="picker-mode" value="eaten" ${defaultMode === "eaten" ? "checked" : ""} />
              <span>Already eaten</span>
            </label>
            <label class="mode-pill">
              <input type="radio" name="picker-mode" value="planned" ${defaultMode === "planned" ? "checked" : ""} />
              <span>Planned</span>
            </label>
            <label class="mode-pill">
              <input type="radio" name="picker-mode" value="option" />
              <span>Options (pick 1)</span>
            </label>
          </div>

          <div class="picker-actions-top">
            <button type="button" class="btn btn-soft btn-sm" id="picker-create-meal">+ New Meal</button>
            <button type="button" class="btn btn-primary" id="picker-confirm-btn" disabled>Select meals</button>
          </div>
        </div>

        <div class="picker-list" id="picker-list"></div>
      `;

      const searchInput = body.querySelector("#picker-search");
      const quickBar = body.querySelector("#picker-quick-bar");
      const quickAddNowBtn = body.querySelector("#picker-quick-add-now");
      const queueCustomBtn = body.querySelector("#picker-queue-custom");
      const chipsEl = body.querySelector("#picker-selected-chips");
      const listEl = body.querySelector("#picker-list");
      const confirmBtn = body.querySelector("#picker-confirm-btn");

      function getMode() {
        const checked = body.querySelector('input[name="picker-mode"]:checked');
        return checked ? checked.value : defaultMode;
      }

      function updateSelectionUI() {
        const total = selectedMealIds.size + customQueue.length;
        const mode = getMode();

        if (total === 0) {
          chipsEl.hidden = true;
          chipsEl.innerHTML = "";
          confirmBtn.disabled = true;
          confirmBtn.textContent = "Select meals";
        } else {
          const chips = [];
          selectedMealIds.forEach((id) => {
            const meal = store.getMealById(id);
            if (!meal) return;
            chips.push(
              `<span class="selected-chip">${escapeHtml(meal.name)} <button type="button" data-unselect-meal="${id}" aria-label="Remove">×</button></span>`
            );
          });
          customQueue.forEach((name, idx) => {
            chips.push(
              `<span class="selected-chip">${escapeHtml(name)} <button type="button" data-unselect-custom="${idx}" aria-label="Remove">×</button></span>`
            );
          });
          chipsEl.innerHTML = chips.join("");
          chipsEl.hidden = false;
          confirmBtn.disabled = false;

          if (mode === "option") {
            confirmBtn.textContent = total === 1 ? "Add 1 Option" : `Add ${total} Options`;
          } else {
            confirmBtn.textContent = total === 1 ? `Add to ${slotLabel}` : `Add ${total} to ${slotLabel}`;
          }
        }
      }

      function renderPickerList() {
        const q = searchInput.value.trim();
        const qLower = q.toLowerCase();

        const profileSelect = body.querySelector("#picker-profile-select");
        const selectedTarget = profileSelect ? profileSelect.value : visibleProfileIds[0];
        const targetIds = selectedTarget === "__all__" ? visibleProfileIds : [selectedTarget];

        const profileMeals = store
          .getMeals()
          .filter((m) => !m.profileIds || !m.profileIds.length || m.profileIds.some((pid) => targetIds.includes(pid)));

        const exactMatch = q && profileMeals.some((m) => m.name.toLowerCase() === qLower);
        const showQuick = Boolean(q && !exactMatch);
        quickBar.hidden = !showQuick;
        if (showQuick) {
          const mode = getMode();
          const hasExistingSelection = selectedMealIds.size + customQueue.length > 0;
          quickAddNowBtn.hidden = hasExistingSelection;
          quickAddNowBtn.textContent =
            mode === "option" ? `Add "${q}" as Option` : `Add "${q}" to ${slotLabel}`;
          queueCustomBtn.textContent = hasExistingSelection ? `+ Add "${q}" to selection` : "+ Queue";
        }

        let meals = profileMeals.map((m) => ({
          meal: m,
          stats: store.getMealStats(m.id, targetIds),
          matchesSlot: m.slots.includes(slot)
        }));

        if (qLower) {
          meals = meals.filter(({ meal }) => meal.name.toLowerCase().includes(qLower));
        }

        // Matching slot first, then longest since last eaten
        meals.sort((a, b) => {
          if (a.matchesSlot !== b.matchesSlot) return a.matchesSlot ? -1 : 1;
          return b.stats.lastInfo.daysAgo - a.stats.lastInfo.daysAgo;
        });

        if (!meals.length) {
          const targetName =
            targetIds.length === 1 && store.getProfileById(targetIds[0])
              ? store.getProfileById(targetIds[0]).name
              : "selected profiles";
          listEl.innerHTML = `<div class="empty-slot">No saved meals for ${escapeHtml(targetName)}. Tap "+ Add" above to queue a quick entry, or "+ Create New Meal".</div>`;
          updateSelectionUI();
          return;
        }

        listEl.innerHTML = meals
          .map(({ meal, stats }) => {
            const isSelected = selectedMealIds.has(meal.id);
            return `
              <button type="button" class="picker-item ${isSelected ? "selected" : ""}" data-toggle-pick="${meal.id}" aria-pressed="${isSelected}">
                <div class="picker-item-left">
                  <span class="picker-check">${isSelected ? "✓" : ""}</span>
                  <div>
                    <strong>${escapeHtml(meal.name)}</strong>
                    <div class="entry-meta">Last had: ${escapeHtml(stats.lastInfo.text)}</div>
                  </div>
                </div>
                <span class="mini-pill ${slot}">${slotLabel}</span>
              </button>
            `;
          })
          .join("");

        updateSelectionUI();
      }

      renderPickerList();
      searchInput.addEventListener("input", renderPickerList);
      const profileSelectEl = body.querySelector("#picker-profile-select");
      if (profileSelectEl) {
        profileSelectEl.addEventListener("change", renderPickerList);
      }

      body.querySelectorAll('input[name="picker-mode"]').forEach((radio) => {
        radio.addEventListener("change", () => {
          renderPickerList();
          updateSelectionUI();
        });
      });

      listEl.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-toggle-pick]");
        if (!btn) return;
        const mealId = btn.dataset.togglePick;
        if (selectedMealIds.has(mealId)) {
          selectedMealIds.delete(mealId);
        } else {
          selectedMealIds.add(mealId);
          if (searchInput.value.trim()) {
            searchInput.value = "";
          }
        }
        renderPickerList();
      });

      chipsEl.addEventListener("click", (e) => {
        const mealBtn = e.target.closest("[data-unselect-meal]");
        if (mealBtn) {
          selectedMealIds.delete(mealBtn.dataset.unselectMeal);
          renderPickerList();
          return;
        }
        const customBtn = e.target.closest("[data-unselect-custom]");
        if (customBtn) {
          const idx = Number(customBtn.dataset.unselectCustom);
          customQueue.splice(idx, 1);
          updateSelectionUI();
        }
      });

      quickAddNowBtn.addEventListener("click", () => {
        const customName = searchInput.value.trim();
        if (!customName) return;
        const mode = getMode();
        const eaten = mode === "eaten";
        const kind = mode === "option" ? "option" : "meal";
        const profileSelect = body.querySelector("#picker-profile-select");
        const targetProfileIds =
          profileSelect && profileSelect.value === "__all__"
            ? visibleProfileIds
            : [profileSelect ? profileSelect.value : visibleProfileIds[0]];

        const items = targetProfileIds.map((profileId) => ({
          date: dateKey,
          slot,
          profileId,
          customName,
          eaten,
          kind
        }));
        store.addPlanEntries(items);
        closeModal();
        showToast(
          mode === "option"
            ? `Added "${customName}" as option for ${formatDayHeader(dateKey)} ${slotLabel}`
            : `Added "${customName}" to ${formatDayHeader(dateKey)} ${slotLabel}`
        );
      });

      queueCustomBtn.addEventListener("click", () => {
        const customName = searchInput.value.trim();
        if (!customName) return;
        if (!customQueue.some((c) => c.toLowerCase() === customName.toLowerCase())) {
          customQueue.push(customName);
        }
        searchInput.value = "";
        renderPickerList();
        searchInput.focus();
      });

      confirmBtn.addEventListener("click", () => {
        const mode = getMode();
        const eaten = mode === "eaten";
        const kind = mode === "option" ? "option" : "meal";
        const profileSelect = body.querySelector("#picker-profile-select");
        const targetProfileIds =
          profileSelect && profileSelect.value === "__all__"
            ? visibleProfileIds
            : [profileSelect ? profileSelect.value : visibleProfileIds[0]];

        const items = [];
        targetProfileIds.forEach((profileId) => {
          selectedMealIds.forEach((mealId) => {
            items.push({ date: dateKey, slot, profileId, mealId, eaten, kind });
          });
          customQueue.forEach((customName) => {
            items.push({ date: dateKey, slot, profileId, customName, eaten, kind });
          });
        });

        if (!items.length) return;
        store.addPlanEntries(items);
        closeModal();
        const uniqueMealCount = selectedMealIds.size + customQueue.length;
        showToast(
          mode === "option"
            ? `Added ${uniqueMealCount} option(s) to ${formatDayHeader(dateKey)} ${slotLabel}`
            : `Added ${uniqueMealCount} meal(s) to ${formatDayHeader(dateKey)} ${slotLabel}`
        );
      });

      body.querySelector("#picker-create-meal").addEventListener("click", () => {
        const typedName = searchInput.value.trim();
        const profileSelect = body.querySelector("#picker-profile-select");
        const selectedTarget = profileSelect ? profileSelect.value : visibleProfileIds[0];
        const targetIds = selectedTarget === "__all__" ? visibleProfileIds : [selectedTarget];
        openMealFormModal(
          null,
          (created) => {
            openPickMealModal(dateKey, slot, [...selectedMealIds, created.id]);
          },
          typedName
            ? { name: typedName, slots: [slot], profileIds: targetIds }
            : { slots: [slot], profileIds: targetIds }
        );
      });
    });
  }

  // MODAL: LOG / PLAN SPECIFIC MEAL (ANY DATE)
  function openLogMealModal(mealId) {
    const meal = store.getMealById(mealId);
    if (!meal) return;
    const defaultSlot = meal.slots[0] || "lunch";
    const profiles = store.getProfiles();
    const defaultProfileId = getVisibleProfileIds()[0];

    openModal(`Log or Plan: ${meal.name}`, (body) => {
      body.innerHTML = `
        <form id="log-meal-form" class="form-stack">
          ${
            profiles.length > 1
              ? `
            <div class="field">
              <label for="log-profile">Profile</label>
              <select id="log-profile">
                ${profiles
                  .map(
                    (p) =>
                      `<option value="${p.id}" ${p.id === defaultProfileId ? "selected" : ""}>${escapeHtml(p.name)}</option>`
                  )
                  .join("")}
              </select>
            </div>
          `
              : ""
          }

          <div class="field">
            <label for="log-date">Date</label>
            <input type="date" id="log-date" value="${todayKey()}" required />
          </div>

          <div class="field">
            <label>Meal time</label>
            <div class="slot-checkboxes">
              ${MEAL_SLOTS.map(
                (slot) => `
                <label class="toggle-pill">
                  <input type="radio" name="log-slot" value="${slot.key}" ${
                  defaultSlot === slot.key ? "checked" : ""
                } />
                  ${escapeHtml(slot.label)}
                </label>
              `
              ).join("")}
            </div>
          </div>

          <label class="toggle-pill" style="justify-content: flex-start;">
            <input type="checkbox" id="log-eaten" checked />
            Already had it (updates "Last had")
          </label>

          <div class="form-actions">
            <button type="button" class="btn btn-secondary" id="log-cancel">Cancel</button>
            <button type="submit" class="btn btn-primary">Save</button>
          </div>
        </form>
      `;

      const dateInput = body.querySelector("#log-date");
      const eatenCheckbox = body.querySelector("#log-eaten");
      dateInput.addEventListener("change", () => {
        eatenCheckbox.checked = dateInput.value <= todayKey();
      });

      body.querySelector("#log-cancel").addEventListener("click", closeModal);
      body.querySelector("#log-meal-form").addEventListener("submit", (e) => {
        e.preventDefault();
        const date = dateInput.value;
        const slot = body.querySelector('input[name="log-slot"]:checked').value;
        const profileSelect = body.querySelector("#log-profile");
        const profileId = profileSelect ? profileSelect.value : defaultProfileId;
        store.addPlanEntry({
          date,
          slot,
          profileId,
          mealId: meal.id,
          eaten: eatenCheckbox.checked
        });
        ui.selectedDate = date;
        ui.weekAnchor = startOfWeekMonday(date);
        closeModal();
        showToast(
          eatenCheckbox.checked
            ? `Logged "${meal.name}" for ${formatDayHeader(date)}`
            : `Planned "${meal.name}" for ${formatDayHeader(date)}`
        );
      });
    });
  }

  // MODAL: MEAL DETAIL & HISTORY
  function openMealDetailModal(mealId) {
    const meal = store.getMealById(mealId);
    if (!meal) return;
    const stats = store.getMealStats(meal.id);
    const hasMultipleProfiles = store.getProfiles().length > 1;

    openModal(meal.name, (body) => {
      const historyHtml = stats.history.length
        ? stats.history
            .map((entry) => {
              const profile = hasMultipleProfiles ? store.getProfileById(entry.profileId) : null;
              const slotLabel = getSlotMeta(entry.slot).label;
              return `
              <li class="history-item">
                <span><strong>${escapeHtml(formatDayHeader(entry.date))}</strong> · ${escapeHtml(
                formatShortDate(entry.date)
              )}${profile ? ` · ${escapeHtml(profile.name)}` : ""}</span>
                <span class="mini-pill ${entry.slot}">${escapeHtml(slotLabel)}</span>
              </li>
            `;
            })
            .join("")
        : `<li class="history-item"><span>No eaten dates logged yet.</span></li>`;

      const ingredientsHtml = meal.ingredients.length
        ? meal.ingredients
            .map((i) => `<li>${escapeHtml(i.qty ? `${i.name} — ${i.qty}` : i.name)}</li>`)
            .join("")
        : `<li>No ingredients listed.</li>`;

      const profilePills = hasMultipleProfiles
        ? (meal.profileIds || [])
            .map((pid) => store.getProfileById(pid))
            .filter(Boolean)
            .map(
              (p) =>
                `<span class="profile-inline-tag"><span class="profile-dot" style="background:${escapeHtml(p.color)}"></span>${escapeHtml(p.name)}</span>`
            )
            .join("")
        : "";

      body.innerHTML = `
        <div class="form-stack">
          <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
            ${profilePills}
            ${sortSlotKeys(meal.slots)
              .map((s) => `<span class="mini-pill ${s}">${escapeHtml(getSlotMeta(s).label)}</span>`)
              .join("")}
            <span class="last-had-pill ${stats.lastInfo.tone}">Last had: ${escapeHtml(stats.lastInfo.text)}</span>
          </div>

          ${meal.notes ? `<p style="margin:0; color:var(--text-muted);">${escapeHtml(meal.notes)}</p>` : ""}

          <div>
            <strong>Grocery Ingredients</strong>
            <ul style="margin:6px 0 0; padding-left:18px;">${ingredientsHtml}</ul>
          </div>

          <div>
            <strong>Eating History (${stats.eatenCount})</strong>
            <ul class="history-list">${historyHtml}</ul>
          </div>

          <div class="form-actions" style="justify-content:space-between; flex-wrap:wrap;">
            <div style="display:flex; gap:8px;">
              <button type="button" class="btn btn-soft btn-sm" id="detail-log">Log / Plan</button>
              ${
                meal.ingredients.length
                  ? `<button type="button" class="btn btn-secondary btn-sm" id="detail-groceries">+ Groceries</button>`
                  : ""
              }
            </div>
            <button type="button" class="btn btn-ghost btn-sm" id="detail-edit">Edit Meal</button>
          </div>
        </div>
      `;

      body.querySelector("#detail-log").addEventListener("click", () => openLogMealModal(meal.id));
      body.querySelector("#detail-edit").addEventListener("click", () => openMealFormModal(meal));
      const grocBtn = body.querySelector("#detail-groceries");
      if (grocBtn) {
        grocBtn.addEventListener("click", () => {
          const added = store.addMealIngredientsToGroceries(meal.id);
          showToast(
            added > 0
              ? `Added ${added} item(s) to Groceries`
              : `Ingredients for "${meal.name}" are already on your list`
          );
        });
      }
    });
  }

  // MODAL: CUSTOMIZE MEAL SLOTS
  function openCustomizeSlotsModal(targetProfileId = null) {
    const profiles = store.getProfiles();
    const initialProfileId =
      targetProfileId || (ui.profileMode === "single" ? ui.activeProfileId : profiles[0].id);

    openModal("Customize Meal Slots", (body) => {
      const renderForm = (selectedId) => {
        const currentProfile = store.getProfileById(selectedId) || profiles[0];
        const enabled = currentProfile.enabledSlots || DEFAULT_SLOTS;

        body.innerHTML = `
          <form id="slots-form" class="form-stack">
            ${
              profiles.length > 1
                ? `
              <div class="field">
                <label for="slots-profile-select">Profile</label>
                <select id="slots-profile-select">
                  ${profiles
                    .map(
                      (p) =>
                        `<option value="${p.id}" ${p.id === currentProfile.id ? "selected" : ""}>${escapeHtml(p.name)}</option>`
                    )
                    .join("")}
                </select>
              </div>
            `
                : ""
            }

            <div class="field">
              <label>Show these meal &amp; snack slots</label>
              <div class="slot-checkboxes">
                ${MEAL_SLOTS.map(
                  (slot) => `
                  <label class="toggle-pill">
                    <input type="checkbox" name="enabled-slot" value="${slot.key}" ${
                    enabled.includes(slot.key) ? "checked" : ""
                  } />
                    ${escapeHtml(slot.label)}
                  </label>
                `
                ).join("")}
              </div>
            </div>

            <div class="form-actions">
              <button type="button" class="btn btn-secondary" id="slots-cancel">Cancel</button>
              <button type="submit" class="btn btn-primary">Save Slots</button>
            </div>
          </form>
        `;

        const profileSelect = body.querySelector("#slots-profile-select");
        if (profileSelect) {
          profileSelect.addEventListener("change", () => renderForm(profileSelect.value));
        }

        body.querySelector("#slots-cancel").addEventListener("click", closeModal);
        body.querySelector("#slots-form").addEventListener("submit", (e) => {
          e.preventDefault();
          const chosen = Array.from(body.querySelectorAll('input[name="enabled-slot"]:checked')).map(
            (el) => el.value
          );
          if (!chosen.length) {
            showToast("Keep at least one meal slot enabled.");
            return;
          }
          store.updateProfile(currentProfile.id, { enabledSlots: chosen });
          closeModal();
          showToast(`Updated meal slots for ${currentProfile.name}`);
        });
      };

      renderForm(initialProfileId);
    });
  }

  // MODAL: ADD / EDIT PROFILE
  function openProfileFormModal(existingProfile = null) {
    const isEdit = Boolean(existingProfile);
    const profiles = store.getProfiles();
    let selectedColor = existingProfile
      ? existingProfile.color
      : PROFILE_COLORS[profiles.length % PROFILE_COLORS.length];
    const defaultSlots = existingProfile ? existingProfile.enabledSlots : [...DEFAULT_SLOTS];

    openModal(isEdit ? "Edit Profile" : "Add Profile", (body) => {
      body.innerHTML = `
        <form id="profile-form" class="form-stack">
          <div class="field">
            <label for="profile-name-input">Profile name</label>
            <input type="text" id="profile-name-input" required placeholder="e.g. Child, Maya, Adults" value="${escapeHtml(
              existingProfile ? existingProfile.name : ""
            )}" />
          </div>

          <div class="field">
            <label>Color tag</label>
            <div class="color-swatches" id="profile-color-swatches">
              ${PROFILE_COLORS.map(
                (color) =>
                  `<button type="button" class="color-swatch ${
                    color === selectedColor ? "selected" : ""
                  }" data-color="${color}" style="background:${color}" aria-label="Choose color ${color}"></button>`
              ).join("")}
            </div>
          </div>

          <div class="field">
            <label>Meal slots for this profile</label>
            <div class="slot-checkboxes">
              ${MEAL_SLOTS.map(
                (slot) => `
                <label class="toggle-pill">
                  <input type="checkbox" name="profile-slot" value="${slot.key}" ${
                  defaultSlots.includes(slot.key) ? "checked" : ""
                } />
                  ${escapeHtml(slot.label)}
                </label>
              `
              ).join("")}
            </div>
          </div>

          <div class="form-actions">
            ${
              isEdit && profiles.length > 1
                ? `<button type="button" class="btn btn-danger" id="btn-delete-profile">Delete</button>`
                : ""
            }
            <button type="button" class="btn btn-secondary" id="btn-cancel-profile">Cancel</button>
            <button type="submit" class="btn btn-primary">${isEdit ? "Save Profile" : "Create Profile"}</button>
          </div>
        </form>
      `;

      body.querySelector("#profile-color-swatches").addEventListener("click", (e) => {
        const swatch = e.target.closest("[data-color]");
        if (!swatch) return;
        selectedColor = swatch.dataset.color;
        body.querySelectorAll(".color-swatch").forEach((el) => {
          el.classList.toggle("selected", el === swatch);
        });
      });

      body.querySelector("#btn-cancel-profile").addEventListener("click", closeModal);

      const delBtn = body.querySelector("#btn-delete-profile");
      if (delBtn) {
        delBtn.addEventListener("click", () => {
          if (!window.confirm(`Delete profile "${existingProfile.name}" and its meal plan entries?`)) return;
          store.deleteProfile(existingProfile.id);
          closeModal();
          showToast(`Deleted profile "${existingProfile.name}"`);
        });
      }

      body.querySelector("#profile-form").addEventListener("submit", (e) => {
        e.preventDefault();
        const name = body.querySelector("#profile-name-input").value.trim();
        const slots = Array.from(body.querySelectorAll('input[name="profile-slot"]:checked')).map(
          (el) => el.value
        );
        if (!name) return;
        if (!slots.length) {
          showToast("Select at least one meal slot.");
          return;
        }
        if (isEdit) {
          store.updateProfile(existingProfile.id, { name, color: selectedColor, enabledSlots: slots });
          closeModal();
          showToast(`Updated profile "${name}"`);
        } else {
          const created = store.addProfile({ name, color: selectedColor, enabledSlots: slots });
          ui.activeProfileId = created.id;
          ui.profileMode = "single";
          ui.combinedProfileIds = store.getProfiles().map((p) => p.id);
          closeModal();
          showToast(`Added profile "${created.name}"`);
          render();
        }
      });
    });
  }

  // MODAL: EDIT PROFILES
  function openManageProfilesModal() {
    const profiles = store.getProfiles();
    openModal("Edit Profiles", (body) => {
      body.innerHTML = `
        <div class="form-stack">
          ${profiles
            .map((p) => {
              const slotLabels = sortSlotKeys(p.enabledSlots)
                .map((s) => getSlotMeta(s).shortLabel)
                .join(", ");
              return `
                <div class="history-item">
                  <div>
                    <strong><span class="profile-dot" style="background:${escapeHtml(p.color)}; margin-right:6px;"></span>${escapeHtml(p.name)}</strong>
                    <div class="entry-meta">${escapeHtml(slotLabels)}</div>
                  </div>
                  <button type="button" class="btn btn-secondary btn-sm" data-edit-profile="${p.id}">Edit</button>
                </div>
              `;
            })
            .join("")}
          <div class="form-actions" style="justify-content: space-between;">
            <button type="button" class="btn btn-soft btn-sm" id="manage-add-profile">+ Add Profile</button>
            <button type="button" class="btn btn-secondary btn-sm" id="manage-close">Done</button>
          </div>
        </div>
      `;

      body.querySelector("#manage-close").addEventListener("click", closeModal);
      body.querySelector("#manage-add-profile").addEventListener("click", () => openProfileFormModal());
      body.addEventListener("click", (e) => {
        const editBtn = e.target.closest("[data-edit-profile]");
        if (!editBtn) return;
        const p = store.getProfileById(editBtn.dataset.editProfile);
        if (p) openProfileFormModal(p);
      });
    });
  }

  function updateSyncIndicator() {
    const dot = document.getElementById("sync-status-dot");
    const label = document.getElementById("sync-status-label");
    if (!dot || !label || !sync) return;

    const info = sync.getStatus();
    dot.className = "sync-dot";

    if (!info.configured) {
      label.textContent = "Local";
      return;
    }
    if (info.status === "signed_out") {
      label.textContent = "Sign in";
      return;
    }
    if (info.status === "syncing") {
      dot.classList.add("syncing");
      label.textContent = "Syncing…";
      return;
    }
    if (info.status === "synced") {
      dot.classList.add("synced");
      label.textContent = "Synced";
      return;
    }
    if (info.status === "offline") {
      dot.classList.add("offline");
      label.textContent = "Offline";
      return;
    }
    dot.classList.add("error");
    label.textContent = "Sync issue";
  }

  // MODAL: CLOUD SYNC & SUPABASE ACCOUNT
  function openCloudSyncModal() {
    if (!sync) {
      showToast("Cloud sync module is unavailable.");
      return;
    }

    openModal("Cloud Sync (Supabase)", (body) => {
      let authTab = "signin"; // "signin" | "signup"

      const renderSyncModal = (feedback = null) => {
        const info = sync.getStatus();
        const cfg = sync.getConfig();
        const feedbackHtml = feedback
          ? `<div class="${feedback.type === "error" ? "auth-error" : "auth-info"}">${escapeHtml(feedback.text)}</div>`
          : info.lastError
          ? `<div class="auth-error">${escapeHtml(info.lastError)}</div>`
          : "";

        if (!info.configured) {
          body.innerHTML = `
            <div class="form-stack">
              <p style="margin:0; font-size:0.88rem; color:var(--text-muted);">
                Connect your free <strong>Supabase</strong> project to automatically back up and sync PlateRoster across every PC and phone.
              </p>
              ${feedbackHtml}
              <form id="sync-config-form" class="form-stack">
                <div class="field">
                  <label for="cfg-supabase-url">Supabase Project URL</label>
                  <input type="text" id="cfg-supabase-url" required placeholder="https://your-project.supabase.co" />
                </div>
                <div class="field">
                  <label for="cfg-supabase-key">Supabase Anon / Publishable Key</label>
                  <input type="text" id="cfg-supabase-key" required placeholder="eyJ... or sb_publishable_..." />
                </div>
                <p class="hint-text" style="margin:0;">
                  Tip: Run <code>supabase/schema.sql</code> in your Supabase SQL Editor first. For GitHub Pages deployment, paste these same two values into <code>js/config.js</code>.
                </p>
                <div class="form-actions">
                  <button type="button" class="btn btn-secondary" id="sync-close-btn">Cancel</button>
                  <button type="submit" class="btn btn-primary">Connect Supabase</button>
                </div>
              </form>
            </div>
          `;

          body.querySelector("#sync-close-btn").addEventListener("click", closeModal);
          body.querySelector("#sync-config-form").addEventListener("submit", async (e) => {
            e.preventDefault();
            const url = body.querySelector("#cfg-supabase-url").value.trim();
            const key = body.querySelector("#cfg-supabase-key").value.trim();
            try {
              await sync.saveRuntimeConfig(url, key);
              renderSyncModal({ type: "info", text: "Connected! Now sign in or create an account below." });
            } catch (err) {
              renderSyncModal({ type: "error", text: err.message || "Could not connect." });
            }
          });
          return;
        }

        if (!info.userEmail) {
          body.innerHTML = `
            <div class="form-stack">
              <div class="auth-tabs">
                <button type="button" class="btn ${authTab === "signin" ? "btn-primary" : "btn-secondary"} btn-sm" id="tab-signin">Sign In</button>
                <button type="button" class="btn ${authTab === "signup" ? "btn-primary" : "btn-secondary"} btn-sm" id="tab-signup">Create Account</button>
              </div>
              ${feedbackHtml}
              <form id="sync-auth-form" class="form-stack">
                <div class="field">
                  <label for="auth-email">Email</label>
                  <input type="text" id="auth-email" inputmode="email" autocomplete="email" required placeholder="you@example.com" />
                </div>
                <div class="field">
                  <label for="auth-password">Password</label>
                  <input type="password" id="auth-password" autocomplete="${authTab === "signin" ? "current-password" : "new-password"}" required minlength="6" placeholder="At least 6 characters" />
                </div>
                <p class="hint-text" style="margin:0;">
                  Your existing local meals, profiles, and groceries will automatically upload on first sign-in.
                </p>
                <div class="form-actions" style="justify-content: space-between;">
                  ${
                    cfg && cfg.source === "browser"
                      ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-clear-cfg">Change Project</button>`
                      : `<span></span>`
                  }
                  <button type="submit" class="btn btn-primary" id="btn-auth-submit">${
                    authTab === "signin" ? "Sign In" : "Create Account"
                  }</button>
                </div>
              </form>
            </div>
          `;

          body.querySelector("#tab-signin").addEventListener("click", () => {
            authTab = "signin";
            renderSyncModal();
          });
          body.querySelector("#tab-signup").addEventListener("click", () => {
            authTab = "signup";
            renderSyncModal();
          });

          const clearCfgBtn = body.querySelector("#btn-clear-cfg");
          if (clearCfgBtn) {
            clearCfgBtn.addEventListener("click", async () => {
              await sync.clearRuntimeConfig();
              renderSyncModal();
            });
          }

          body.querySelector("#sync-auth-form").addEventListener("submit", async (e) => {
            e.preventDefault();
            const email = body.querySelector("#auth-email").value.trim();
            const password = body.querySelector("#auth-password").value;
            const submitBtn = body.querySelector("#btn-auth-submit");
            submitBtn.disabled = true;
            submitBtn.textContent = authTab === "signin" ? "Signing in…" : "Creating…";

            try {
              if (authTab === "signin") {
                await sync.signIn(email, password);
                showToast("Signed in & synced");
                renderSyncModal({ type: "info", text: "Signed in and synced with Supabase." });
              } else {
                const res = await sync.signUp(email, password);
                if (res && !res.session) {
                  renderSyncModal({
                    type: "info",
                    text: "Account created! Check your email to confirm, then sign in."
                  });
                } else {
                  showToast("Account created & synced");
                  renderSyncModal({ type: "info", text: "Account created and synced!" });
                }
              }
            } catch (err) {
              renderSyncModal({ type: "error", text: err.message || "Authentication failed." });
            }
          });
          return;
        }

        const syncedText = info.lastSyncedAt
          ? new Date(info.lastSyncedAt).toLocaleString()
          : "Not synced yet";

        body.innerHTML = `
          <div class="form-stack">
            ${feedbackHtml}
            <div class="settings-card">
              <strong>Signed in as</strong>
              <div>${escapeHtml(info.userEmail)}</div>
              <div class="hint-text">Last synced: ${escapeHtml(syncedText)}</div>
              <div class="hint-text">Config source: ${escapeHtml(info.configSource || "config.js")}</div>
            </div>

            <div class="form-actions" style="justify-content: space-between; flex-wrap: wrap;">
              <button type="button" class="btn btn-danger btn-sm" id="btn-sync-signout">Sign Out</button>
              <div style="display:flex; gap:8px;">
                <button type="button" class="btn btn-secondary btn-sm" id="btn-sync-now">Sync Now</button>
                <button type="button" class="btn btn-primary btn-sm" id="btn-sync-done">Done</button>
              </div>
            </div>
          </div>
        `;

        body.querySelector("#btn-sync-done").addEventListener("click", closeModal);
        body.querySelector("#btn-sync-now").addEventListener("click", async () => {
          const ok = await sync.syncNow();
          renderSyncModal(
            ok
              ? { type: "info", text: "Synced with Supabase." }
              : { type: "error", text: sync.getStatus().lastError || "Sync failed." }
          );
        });
        body.querySelector("#btn-sync-signout").addEventListener("click", async () => {
          await sync.signOut();
          showToast("Signed out");
          renderSyncModal({ type: "info", text: "Signed out. Local data remains on this device." });
        });
      };

      renderSyncModal();
    });
  }

  // MODAL: SETTINGS & BACKUP
  function openSettingsModal() {
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";

    openModal("Settings & Backup", (body) => {
      body.innerHTML = `
        <div class="form-stack">
          <div class="settings-card">
            <strong>Appearance</strong>
            <label class="toggle-pill" style="justify-content:space-between;">
              <span>Dark Mode</span>
              <input type="checkbox" id="toggle-dark-mode" ${isDark ? "checked" : ""} />
            </label>
          </div>

          <div class="settings-card">
            <strong>Backup &amp; Transfer (JSON)</strong>
            <p class="hint-text" style="margin:0;">Export your meals, history, and grocery list before moving to Android or another browser.</p>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button type="button" class="btn btn-secondary btn-sm" id="btn-export-json">Export Backup</button>
              <label class="btn btn-secondary btn-sm" style="margin:0;">
                Import Backup
                <input type="file" id="input-import-json" accept="application/json" hidden />
              </label>
            </div>
          </div>

          <div class="settings-card">
            <strong>Data Reset</strong>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button type="button" class="btn btn-secondary btn-sm" id="btn-load-sample">Load Sample Meals</button>
              <button type="button" class="btn btn-danger btn-sm" id="btn-reset-data">Clear All Data</button>
            </div>
          </div>
        </div>
      `;

      body.querySelector("#toggle-dark-mode").addEventListener("change", (e) => {
        applyTheme(e.target.checked ? "dark" : "light");
      });

      body.querySelector("#btn-export-json").addEventListener("click", () => {
        const blob = new Blob([store.exportJSON()], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `plateroster-backup-${todayKey()}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast("Backup exported");
      });

      body.querySelector("#input-import-json").addEventListener("change", (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            store.importJSON(String(reader.result));
            closeModal();
            showToast("Backup imported successfully");
          } catch (_) {
            showToast("Invalid backup JSON file");
          }
        };
        reader.readAsText(file);
      });

      body.querySelector("#btn-load-sample").addEventListener("click", () => {
        store.loadSampleData();
        closeModal();
        showToast("Loaded sample meals & groceries");
      });

      body.querySelector("#btn-reset-data").addEventListener("click", () => {
        if (!window.confirm("Clear all meals, history, and groceries?")) return;
        store.resetAllData();
        closeModal();
        showToast("All data cleared");
      });
    });
  }

  function bindEvents() {
    store.subscribe(render);

    // Tab navigation
    document.querySelectorAll("[data-tab]").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    // Topbar settings & cloud sync
    document.getElementById("btn-open-settings").addEventListener("click", openSettingsModal);
    const syncBtn = document.getElementById("btn-open-sync");
    if (syncBtn) syncBtn.addEventListener("click", openCloudSyncModal);
    if (sync) sync.subscribe(updateSyncIndicator);

    // Modal close
    document.getElementById("btn-close-modal").addEventListener("click", closeModal);
    document.getElementById("modal-backdrop").addEventListener("click", (e) => {
      if (e.target.id === "modal-backdrop") closeModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !document.getElementById("modal-backdrop").hidden) {
        closeModal();
      }
    });

    // Week navigation
    document.getElementById("btn-prev-week").addEventListener("click", () => {
      ui.weekAnchor = addDays(ui.weekAnchor, -7);
      ui.selectedDate = addDays(ui.selectedDate, -7);
      renderPlanView();
    });

    document.getElementById("btn-next-week").addEventListener("click", () => {
      ui.weekAnchor = addDays(ui.weekAnchor, 7);
      ui.selectedDate = addDays(ui.selectedDate, 7);
      renderPlanView();
    });

    document.getElementById("btn-jump-today").addEventListener("click", () => {
      const t = todayKey();
      ui.selectedDate = t;
      ui.weekAnchor = startOfWeekMonday(t);
      renderPlanView();
    });

    document.getElementById("btn-customize-slots").addEventListener("click", () => {
      openCustomizeSlotsModal();
    });

    document.getElementById("btn-new-meal-from-plan").addEventListener("click", () => {
      openMealFormModal();
    });

    // Profile bar interactions
    document.getElementById("profile-bar").addEventListener("click", (e) => {
      const selectBtn = e.target.closest("[data-select-profile]");
      if (selectBtn) {
        ui.profileMode = "single";
        ui.activeProfileId = selectBtn.dataset.selectProfile;
        renderPlanView();
        return;
      }

      const combinedBtn = e.target.closest("[data-select-combined]");
      if (combinedBtn) {
        ui.profileMode = "combined";
        if (ui.combinedProfileIds.length < 2) {
          ui.combinedProfileIds = store.getProfiles().map((p) => p.id);
        }
        renderPlanView();
        return;
      }

      if (e.target.closest("[data-add-profile]")) {
        openProfileFormModal();
        return;
      }

      if (e.target.closest("[data-manage-profiles]")) {
        openManageProfilesModal();
      }
    });

    document.getElementById("profile-bar").addEventListener("change", (e) => {
      const toggle = e.target.closest("[data-toggle-combine-profile]");
      if (!toggle) return;
      const id = toggle.dataset.toggleCombineProfile;
      if (toggle.checked) {
        if (!ui.combinedProfileIds.includes(id)) ui.combinedProfileIds.push(id);
      } else {
        if (ui.combinedProfileIds.length <= 1) {
          toggle.checked = true;
          showToast("Keep at least one profile selected.");
          return;
        }
        ui.combinedProfileIds = ui.combinedProfileIds.filter((pid) => pid !== id);
      }
      renderPlanView();
    });

    // Plan view delegation
    document.getElementById("view-plan").addEventListener("click", (e) => {
      const dayBtn = e.target.closest("[data-select-day]");
      if (dayBtn) {
        ui.selectedDate = dayBtn.dataset.selectDay;
        renderPlanView();
        return;
      }

      const pickBtn = e.target.closest("[data-pick-slot]");
      if (pickBtn) {
        openPickMealModal(ui.selectedDate, pickBtn.dataset.pickSlot);
        return;
      }

      const toggleBtn = e.target.closest("[data-toggle-entry]");
      if (toggleBtn) {
        const updated = store.toggleEntryEaten(toggleBtn.dataset.toggleEntry);
        if (updated) {
          showToast(updated.eaten ? "Marked as eaten" : "Marked as planned");
        }
        return;
      }

      const chooseOptionBtn = e.target.closest("[data-choose-option]");
      if (chooseOptionBtn) {
        const result = store.chooseOptionEntry(chooseOptionBtn.dataset.chooseOption);
        if (result) {
          const meal = result.chosen.mealId ? store.getMealById(result.chosen.mealId) : null;
          const label = meal ? meal.name : result.chosen.customName || "meal";
          const clearedCount = result.removedOptions.length;
          showToast(
            clearedCount > 0
              ? `Chose "${label}" (cleared ${clearedCount} other option${clearedCount > 1 ? "s" : ""})`
              : `Chose "${label}"`,
            clearedCount > 0 ? "Undo" : null,
            clearedCount > 0
              ? () => {
                  result.chosen.kind = "option";
                  store.restoreEntries(result.removedOptions);
                }
              : null
          );
        }
        return;
      }

      const removeBtn = e.target.closest("[data-remove-entry]");
      if (removeBtn) {
        const removed = store.removePlanEntry(removeBtn.dataset.removeEntry);
        if (removed) {
          showToast("Removed from plan", "Undo", () => {
            store.addPlanEntry(removed);
          });
        }
        return;
      }

      const quickAssignBtn = e.target.closest("[data-quick-assign]");
      if (quickAssignBtn) {
        const mealId = quickAssignBtn.dataset.quickAssign;
        const slot = quickAssignBtn.dataset.slot;
        const meal = store.getMealById(mealId);
        const targetProfileId = getVisibleProfileIds()[0];
        store.addPlanEntry({
          date: ui.selectedDate,
          slot,
          profileId: targetProfileId,
          mealId,
          eaten: ui.selectedDate <= todayKey()
        });
        if (meal) {
          showToast(`Added "${meal.name}" to ${formatDayHeader(ui.selectedDate)} ${getSlotMeta(slot).label}`);
        }
        return;
      }

      const openMealBtn = e.target.closest("[data-open-meal]");
      if (openMealBtn) {
        openMealDetailModal(openMealBtn.dataset.openMeal);
        return;
      }

      const saveEntryMealBtn = e.target.closest("[data-save-entry-meal]");
      if (saveEntryMealBtn) {
        const entry = store.getEntryById(saveEntryMealBtn.dataset.saveEntryMeal);
        if (!entry) return;
        openMealFormModal(
          null,
          (created) => {
            store.linkEntryToMeal(entry.id, created.id);
            showToast(`Saved "${created.name}" to Meals`);
          },
          {
            name: entry.customName || "",
            slots: [entry.slot],
            profileIds: [entry.profileId],
            hideLastDate: true
          }
        );
        return;
      }

      const shopBtn = e.target.closest("[data-meal-to-groceries]");
      if (shopBtn) {
        const meal = store.getMealById(shopBtn.dataset.mealToGroceries);
        const added = store.addMealIngredientsToGroceries(shopBtn.dataset.mealToGroceries);
        showToast(
          added > 0
            ? `Added ${added} ingredient(s) from "${meal ? meal.name : "meal"}"`
            : "All ingredients are already on your grocery list"
        );
      }
    });

    // Meals view controls
    document.getElementById("meals-profile-bar").addEventListener("click", (e) => {
      const selectBtn = e.target.closest("[data-meals-profile]");
      if (selectBtn) {
        ui.mealProfileFilter = selectBtn.dataset.mealsProfile;
        renderMealsView();
        return;
      }
      if (e.target.closest("[data-add-profile]")) {
        openProfileFormModal();
        return;
      }
      if (e.target.closest("[data-manage-profiles]")) {
        openManageProfilesModal();
      }
    });

    document.getElementById("btn-add-meal").addEventListener("click", () => openMealFormModal());
    document.getElementById("meals-search").addEventListener("input", (e) => {
      ui.mealSearch = e.target.value;
      renderMealsView();
    });
    document.getElementById("meals-sort").addEventListener("change", (e) => {
      ui.mealSort = e.target.value;
      renderMealsView();
    });

    document.getElementById("meals-filter-chips").addEventListener("click", (e) => {
      const chip = e.target.closest("[data-meal-filter]");
      if (!chip) return;
      ui.mealFilter = chip.dataset.mealFilter;
      renderMealsView();
    });

    document.getElementById("meals-list").addEventListener("click", (e) => {
      const openBtn = e.target.closest("[data-open-meal]");
      if (openBtn) {
        openMealDetailModal(openBtn.dataset.openMeal);
        return;
      }
      const logBtn = e.target.closest("[data-log-meal]");
      if (logBtn) {
        openLogMealModal(logBtn.dataset.logMeal);
        return;
      }
      const editBtn = e.target.closest("[data-edit-meal]");
      if (editBtn) {
        const meal = store.getMealById(editBtn.dataset.editMeal);
        if (meal) openMealFormModal(meal);
        return;
      }
      const shopBtn = e.target.closest("[data-meal-to-groceries]");
      if (shopBtn) {
        const meal = store.getMealById(shopBtn.dataset.mealToGroceries);
        const added = store.addMealIngredientsToGroceries(shopBtn.dataset.mealToGroceries);
        showToast(
          added > 0
            ? `Added ${added} item(s) from "${meal ? meal.name : "meal"}"`
            : "All ingredients are already on your grocery list"
        );
      }
    });

    // Groceries view controls
    document.getElementById("quick-grocery-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const nameEl = document.getElementById("grocery-name-input");
      const qtyEl = document.getElementById("grocery-qty-input");
      const catEl = document.getElementById("grocery-category-input");
      const name = nameEl.value.trim();
      if (!name) return;

      store.addGroceryItem({
        name,
        qty: qtyEl.value.trim(),
        category: catEl.value
      });
      nameEl.value = "";
      qtyEl.value = "";
      catEl.value = "";
      nameEl.focus();
    });

    document.getElementById("btn-pull-groceries").addEventListener("click", () => {
      const res = store.pullGroceriesFromUpcomingPlan(7);
      if (res.mealsCount === 0) {
        showToast("No upcoming planned meals in the next 7 days");
      } else if (res.itemsAdded === 0) {
        showToast(`Checked ${res.mealsCount} planned meal(s) — all items already on list`);
      } else {
        showToast(`Added ${res.itemsAdded} item(s) from ${res.mealsCount} planned meal(s)`);
      }
    });

    document.querySelectorAll("[data-grocery-filter]").forEach((chip) => {
      chip.addEventListener("click", () => {
        ui.groceryFilter = chip.dataset.groceryFilter;
        document.querySelectorAll("[data-grocery-filter]").forEach((c) => {
          c.classList.toggle("active", c === chip);
        });
        renderGroceriesView();
      });
    });

    document.getElementById("btn-uncheck-all").addEventListener("click", () => {
      const changed = store.uncheckAllGroceries();
      showToast(changed ? `Unchecked ${changed} item(s)` : "No checked items");
    });

    document.getElementById("btn-clear-checked").addEventListener("click", () => {
      const removed = store.clearCheckedGroceries();
      showToast(removed ? `Cleared ${removed} checked item(s)` : "No checked items to clear");
    });

    document.getElementById("groceries-list").addEventListener("click", (e) => {
      const toggleBtn = e.target.closest("[data-toggle-grocery]");
      if (toggleBtn) {
        store.toggleGroceryItem(toggleBtn.dataset.toggleGrocery);
        return;
      }
      const deleteBtn = e.target.closest("[data-delete-grocery]");
      if (deleteBtn) {
        const removed = store.deleteGroceryItem(deleteBtn.dataset.deleteGrocery);
        if (removed) {
          showToast(`Removed "${removed.name}"`, "Undo", () => {
            store.addGroceryItem(removed);
          });
        }
      }
    });
  }

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    const isSecure =
      window.location.protocol === "https:" ||
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";
    if (!isSecure) return;
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  function initVisualViewport() {
    if (!window.visualViewport) return;
    const update = () => {
      document.documentElement.style.setProperty("--vvh", `${Math.round(window.visualViewport.height)}px`);
    };
    update();
    window.visualViewport.addEventListener("resize", update);
  }

  initTheme();
  initVisualViewport();
  bindEvents();
  render();
  updateSyncIndicator();
  if (sync) sync.init();
  registerServiceWorker();
})();
