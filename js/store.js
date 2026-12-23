(function (global) {
  "use strict";

  const STORAGE_KEY = "plateful_v1";
  const CATEGORIES = ["Produce", "Protein", "Dairy", "Pantry", "Bakery", "Frozen", "Other"];
  const MEAL_SLOTS = [
    { key: "breakfast", label: "Breakfast", shortLabel: "Breakfast" },
    { key: "morning_snack", label: "Morning Snack", shortLabel: "AM Snack" },
    { key: "lunch", label: "Lunch", shortLabel: "Lunch" },
    { key: "afternoon_snack", label: "Afternoon Snack", shortLabel: "PM Snack" },
    { key: "dinner", label: "Dinner", shortLabel: "Dinner" }
  ];
  const DEFAULT_SLOTS = ["lunch", "dinner"];
  const VALID_SLOT_KEYS = MEAL_SLOTS.map((s) => s.key);
  const PROFILE_COLORS = ["#1f4e43", "#b85d3b", "#3b6598", "#7a5195", "#a36c2e", "#2f7a6d"];

  function getSlotMeta(key) {
    return MEAL_SLOTS.find((s) => s.key === key) || { key, label: key, shortLabel: key };
  }

  function sortSlotKeys(keys) {
    const unique = Array.from(new Set((keys || []).filter((k) => VALID_SLOT_KEYS.includes(k))));
    return unique.sort((a, b) => VALID_SLOT_KEYS.indexOf(a) - VALID_SLOT_KEYS.indexOf(b));
  }

  function uid(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function toDateKey(date) {
    const d = date instanceof Date ? date : new Date(date);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function parseDateKey(key) {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  function todayKey() {
    return toDateKey(new Date());
  }

  function addDays(dateKey, delta) {
    const d = parseDateKey(dateKey);
    d.setDate(d.getDate() + delta);
    return toDateKey(d);
  }

  function startOfWeekMonday(dateKey) {
    const d = parseDateKey(dateKey);
    const day = d.getDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
    const diffToMonday = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diffToMonday);
    return toDateKey(d);
  }

  function daysBetween(olderKey, newerKey) {
    const a = parseDateKey(olderKey);
    const b = parseDateKey(newerKey);
    const msPerDay = 24 * 60 * 60 * 1000;
    return Math.round((b - a) / msPerDay);
  }

  function formatShortDate(dateKey) {
    const d = parseDateKey(dateKey);
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }

  function formatDayHeader(dateKey) {
    const t = todayKey();
    if (dateKey === t) return "Today";
    if (dateKey === addDays(t, -1)) return "Yesterday";
    if (dateKey === addDays(t, 1)) return "Tomorrow";
    const d = parseDateKey(dateKey);
    return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  }

  function formatWeekdayShort(dateKey) {
    const d = parseDateKey(dateKey);
    return d.toLocaleDateString(undefined, { weekday: "short" });
  }

  function formatLastHad(dateKey, referenceKey) {
    const ref = referenceKey || todayKey();
    if (!dateKey) {
      return { text: "Never logged", daysAgo: Infinity, tone: "muted" };
    }
    const diff = daysBetween(dateKey, ref);
    if (diff === 0) return { text: "Today", daysAgo: 0, tone: "recent" };
    if (diff === 1) return { text: "Yesterday", daysAgo: 1, tone: "recent" };
    if (diff < 0) return { text: `In ${Math.abs(diff)}d`, daysAgo: diff, tone: "planned" };
    if (diff <= 5) return { text: `${diff} days ago (${formatShortDate(dateKey)})`, daysAgo: diff, tone: "normal" };
    if (diff <= 13) return { text: `${diff} days ago (${formatShortDate(dateKey)})`, daysAgo: diff, tone: "due" };
    return { text: `${diff} days ago (${formatShortDate(dateKey)})`, daysAgo: diff, tone: "overdue" };
  }

  const CATEGORY_KEYWORDS = {
    Produce: [
      "spinach", "lettuce", "kale", "tomato", "onion", "garlic", "lemon", "lime",
      "avocado", "broccoli", "pepper", "carrot", "cucumber", "cilantro", "basil",
      "ginger", "potato", "mushroom", "zucchini", "berry", "apple", "banana", "scallion", "greens"
    ],
    Protein: [
      "chicken", "beef", "salmon", "shrimp", "fish", "tofu", "tempeh", "pork",
      "turkey", "egg", "eggs", "tuna", "chickpea", "lentil", "bean", "steak"
    ],
    Dairy: [
      "milk", "cheese", "yogurt", "butter", "cream", "parmesan", "feta", "mozzarella", "cheddar", "paneer"
    ],
    Bakery: [
      "bread", "bun", "tortilla", "pita", "naan", "roll", "bagel", "wrap", "sourdough"
    ],
    Frozen: [
      "frozen", "edamame", "peas", "ice"
    ],
    Pantry: [
      "rice", "quinoa", "pasta", "noodle", "olive oil", "oil", "soy sauce", "vinegar",
      "flour", "sugar", "salt", "spice", "cumin", "curry", "broth", "stock", "sauce",
      "oats", "honey", "tahini", "peanut butter", "sesame", "coconut milk", "salsa"
    ]
  };

  function guessCategory(name) {
    const lower = String(name || "").toLowerCase();
    for (const [cat, words] of Object.entries(CATEGORY_KEYWORDS)) {
      if (words.some((w) => lower.includes(w))) return cat;
    }
    return "Other";
  }

  function parseIngredientLine(raw) {
    const trimmed = String(raw || "").trim();
    if (!trimmed) return null;

    // Support formats like: "Chicken breast (1 lb)" or "Chicken breast - 1 lb" or "Chicken breast"
    let name = trimmed;
    let qty = "";

    const parenMatch = trimmed.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
    if (parenMatch) {
      name = parenMatch[1].trim();
      qty = parenMatch[2].trim();
    } else {
      const dashMatch = trimmed.match(/^(.+?)\s+[-–]\s+(.+)$/);
      if (dashMatch) {
        name = dashMatch[1].trim();
        qty = dashMatch[2].trim();
      }
    }

    return {
      name,
      qty,
      category: guessCategory(name)
    };
  }

  function createDefaultProfiles() {
    return [
      {
        id: "p_main",
        name: "Main",
        color: PROFILE_COLORS[0],
        enabledSlots: [...DEFAULT_SLOTS]
      }
    ];
  }

  function createSampleData() {
    const t = todayKey();
    const profiles = createDefaultProfiles();
    const defaultProfileId = profiles[0].id;
    const meals = [
      {
        id: "m_chicken_quinoa",
        name: "Lemon Herb Chicken & Quinoa",
        slots: ["lunch", "dinner"],
        ingredients: [
          { name: "Chicken breast", qty: "1 lb", category: "Protein" },
          { name: "Quinoa", qty: "1 cup", category: "Pantry" },
          { name: "Baby spinach", qty: "1 bag", category: "Produce" },
          { name: "Lemon", qty: "2", category: "Produce" },
          { name: "Garlic", qty: "3 cloves", category: "Produce" }
        ],
        notes: "Great for meal prep; keeps well for 2 days.",
        createdAt: addDays(t, -20)
      },
      {
        id: "m_salmon_broccoli",
        name: "Miso Glazed Salmon & Broccoli",
        slots: ["dinner"],
        ingredients: [
          { name: "Salmon fillets", qty: "2", category: "Protein" },
          { name: "Broccoli", qty: "1 head", category: "Produce" },
          { name: "Jasmine rice", qty: "1 cup", category: "Pantry" },
          { name: "Soy sauce", qty: "2 tbsp", category: "Pantry" },
          { name: "Sesame oil", qty: "1 tbsp", category: "Pantry" }
        ],
        notes: "Bake at 400F for 12-14 minutes.",
        createdAt: addDays(t, -18)
      },
      {
        id: "m_turkey_wrap",
        name: "Avocado Turkey & Spinach Wrap",
        slots: ["lunch"],
        ingredients: [
          { name: "Whole wheat tortillas", qty: "1 pack", category: "Bakery" },
          { name: "Sliced turkey", qty: "8 oz", category: "Protein" },
          { name: "Avocado", qty: "2", category: "Produce" },
          { name: "Baby spinach", qty: "1 handful", category: "Produce" },
          { name: "Feta cheese", qty: "4 oz", category: "Dairy" }
        ],
        notes: "Quick 10-minute weekday lunch.",
        createdAt: addDays(t, -15)
      },
      {
        id: "m_chickpea_curry",
        name: "Coconut Chickpea & Tomato Curry",
        slots: ["lunch", "dinner"],
        ingredients: [
          { name: "Chickpeas", qty: "2 cans", category: "Pantry" },
          { name: "Coconut milk", qty: "1 can", category: "Pantry" },
          { name: "Tomatoes", qty: "3", category: "Produce" },
          { name: "Onion", qty: "1", category: "Produce" },
          { name: "Naan bread", qty: "1 pack", category: "Bakery" }
        ],
        notes: "Simmer 15 mins; serve warm with naan.",
        createdAt: addDays(t, -14)
      },
      {
        id: "m_pesto_pasta",
        name: "Cherry Tomato Pesto Pasta",
        slots: ["dinner"],
        ingredients: [
          { name: "Pasta", qty: "12 oz", category: "Pantry" },
          { name: "Cherry tomatoes", qty: "1 pint", category: "Produce" },
          { name: "Parmesan cheese", qty: "1 wedge", category: "Dairy" },
          { name: "Fresh basil", qty: "1 bunch", category: "Produce" }
        ],
        notes: "Toss with reserved pasta water for a silky sauce.",
        createdAt: addDays(t, -12)
      },
      {
        id: "m_tofu_stirfry",
        name: "Crispy Tofu Veggie Stir-Fry",
        slots: ["lunch", "dinner"],
        ingredients: [
          { name: "Firm tofu", qty: "1 block", category: "Protein" },
          { name: "Bell peppers", qty: "2", category: "Produce" },
          { name: "Broccoli", qty: "1 head", category: "Produce" },
          { name: "Soy sauce", qty: "3 tbsp", category: "Pantry" },
          { name: "Ginger", qty: "1 piece", category: "Produce" }
        ],
        notes: "Press tofu for 15 mins before pan-searing.",
        createdAt: addDays(t, -10)
      }
    ];

    const entries = [
      { id: uid("e"), date: addDays(t, -10), slot: "dinner", mealId: "m_pesto_pasta", customName: "", eaten: true },
      { id: uid("e"), date: addDays(t, -6), slot: "dinner", mealId: "m_salmon_broccoli", customName: "", eaten: true },
      { id: uid("e"), date: addDays(t, -4), slot: "lunch", mealId: "m_chickpea_curry", customName: "", eaten: true },
      { id: uid("e"), date: addDays(t, -2), slot: "lunch", mealId: "m_turkey_wrap", customName: "", eaten: true },
      { id: uid("e"), date: addDays(t, -1), slot: "dinner", mealId: "m_chicken_quinoa", customName: "", eaten: true },
      { id: uid("e"), date: t, slot: "lunch", mealId: "m_turkey_wrap", customName: "", eaten: true },
      { id: uid("e"), date: t, slot: "dinner", mealId: "m_salmon_broccoli", customName: "", eaten: false },
      { id: uid("e"), date: addDays(t, 1), slot: "lunch", mealId: "m_chicken_quinoa", customName: "", eaten: false },
      { id: uid("e"), date: addDays(t, 1), slot: "dinner", mealId: "m_pesto_pasta", customName: "", eaten: false }
    ];

    const groceries = [
      { id: uid("g"), name: "Salmon fillets", qty: "2", category: "Protein", checked: false, sourceMealIds: ["m_salmon_broccoli"] },
      { id: uid("g"), name: "Broccoli", qty: "1 head", category: "Produce", checked: false, sourceMealIds: ["m_salmon_broccoli"] },
      { id: uid("g"), name: "Cherry tomatoes", qty: "1 pint", category: "Produce", checked: false, sourceMealIds: ["m_pesto_pasta"] },
      { id: uid("g"), name: "Parmesan cheese", qty: "1 wedge", category: "Dairy", checked: true, sourceMealIds: ["m_pesto_pasta"] },
      { id: uid("g"), name: "Olive oil", qty: "1 bottle", category: "Pantry", checked: true, sourceMealIds: [] }
    ];

    return {
      version: 2,
      profiles,
      meals: meals.map((m) => ({ ...m, profileIds: [defaultProfileId] })),
      entries: entries.map((e) => ({ ...e, profileId: defaultProfileId })),
      groceries
    };
  }

  function createEmptyData() {
    return {
      version: 2,
      profiles: createDefaultProfiles(),
      meals: [],
      entries: [],
      groceries: []
    };
  }

  function normalizeState(raw) {
    if (!raw || typeof raw !== "object") return createSampleData();
    const rawProfiles = Array.isArray(raw.profiles) && raw.profiles.length ? raw.profiles : createDefaultProfiles();
    const profiles = rawProfiles.map((p, idx) => {
      const slots = sortSlotKeys(p && Array.isArray(p.enabledSlots) ? p.enabledSlots : DEFAULT_SLOTS);
      return {
        id: p && p.id ? String(p.id) : idx === 0 ? "p_main" : uid("p"),
        name: p && p.name ? String(p.name).trim() : idx === 0 ? "Main" : `Profile ${idx + 1}`,
        color: p && p.color ? String(p.color) : PROFILE_COLORS[idx % PROFILE_COLORS.length],
        enabledSlots: slots.length ? slots : [...DEFAULT_SLOTS]
      };
    });
    const validProfileIds = new Set(profiles.map((p) => p.id));
    const allProfileIds = profiles.map((p) => p.id);
    const defaultProfileId = profiles[0].id;

    const meals = (Array.isArray(raw.meals) ? raw.meals : []).map((m) => {
      const cleanedPids = Array.isArray(m && m.profileIds)
        ? Array.from(new Set(m.profileIds.filter((pid) => validProfileIds.has(pid))))
        : [];
      return {
        ...m,
        profileIds: cleanedPids.length ? cleanedPids : [...allProfileIds]
      };
    });

    const entries = (Array.isArray(raw.entries) ? raw.entries : []).map((e) => ({
      ...e,
      profileId: e && e.profileId && validProfileIds.has(e.profileId) ? e.profileId : defaultProfileId
    }));

    return {
      version: 2,
      updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : null,
      profiles,
      meals,
      entries,
      groceries: Array.isArray(raw.groceries) ? raw.groceries : []
    };
  }

  class PlatefulStore {
    constructor() {
      this.listeners = new Set();
      this.state = this._load();
    }

    _load() {
      try {
        const raw = global.localStorage ? global.localStorage.getItem(STORAGE_KEY) : null;
        if (!raw) {
          const seeded = createSampleData();
          this._saveRaw(seeded);
          return seeded;
        }
        return normalizeState(JSON.parse(raw));
      } catch (err) {
        console.error("Failed to load Plateful state:", err);
        return createSampleData();
      }
    }

    _saveRaw(data) {
      try {
        if (global.localStorage) {
          global.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
        }
      } catch (err) {
        console.error("Failed to save Plateful state:", err);
      }
    }

    _commit(source = "local") {
      if (source === "local") {
        this.state.updatedAt = new Date().toISOString();
      }
      this._saveRaw(this.state);
      this.listeners.forEach((fn) => fn(this.state, { source }));
    }

    getStateSnapshot() {
      return JSON.parse(JSON.stringify(this.state));
    }

    getUpdatedAt() {
      return this.state.updatedAt || null;
    }

    replaceStateFromCloud(raw, cloudUpdatedAt = null) {
      const normalized = normalizeState(raw);
      normalized.updatedAt = cloudUpdatedAt || normalized.updatedAt || new Date().toISOString();
      this.state = normalized;
      this._commit("cloud");
      return this.state;
    }

    subscribe(fn) {
      this.listeners.add(fn);
      return () => this.listeners.delete(fn);
    }

    getProfiles() {
      return this.state.profiles;
    }

    getProfileById(id) {
      return this.state.profiles.find((p) => p.id === id) || null;
    }

    getDefaultProfileId() {
      return this.state.profiles[0] ? this.state.profiles[0].id : "p_main";
    }

    addProfile({ name, color, enabledSlots }) {
      const cleanName = String(name || "").trim();
      if (!cleanName) throw new Error("Profile name is required.");
      const slots = sortSlotKeys(enabledSlots);
      const profile = {
        id: uid("p"),
        name: cleanName,
        color: color || PROFILE_COLORS[this.state.profiles.length % PROFILE_COLORS.length],
        enabledSlots: slots.length ? slots : [...DEFAULT_SLOTS]
      };
      this.state.profiles.push(profile);
      this._commit();
      return profile;
    }

    updateProfile(id, patch) {
      const idx = this.state.profiles.findIndex((p) => p.id === id);
      if (idx === -1) return null;
      const prev = this.state.profiles[idx];
      const nextSlots = patch.enabledSlots ? sortSlotKeys(patch.enabledSlots) : prev.enabledSlots;
      const next = {
        ...prev,
        ...patch,
        name: patch.name !== undefined ? String(patch.name).trim() || prev.name : prev.name,
        color: patch.color || prev.color,
        enabledSlots: nextSlots.length ? nextSlots : prev.enabledSlots
      };
      this.state.profiles[idx] = next;
      this._commit();
      return next;
    }

    deleteProfile(id) {
      if (this.state.profiles.length <= 1) return null;
      const target = this.getProfileById(id);
      if (!target) return null;
      this.state.profiles = this.state.profiles.filter((p) => p.id !== id);
      const fallbackId = this.getDefaultProfileId();
      this.state.meals = this.state.meals.map((m) => {
        const nextIds = (m.profileIds || []).filter((pid) => pid !== id);
        return { ...m, profileIds: nextIds.length ? nextIds : [fallbackId] };
      });
      this.state.entries = this.state.entries.filter((e) => e.profileId !== id);
      this._commit();
      return target;
    }

    getEnabledSlotsForProfiles(profileIds) {
      const ids = Array.isArray(profileIds) && profileIds.length ? profileIds : [this.getDefaultProfileId()];
      const merged = [];
      ids.forEach((id) => {
        const p = this.getProfileById(id);
        if (p && Array.isArray(p.enabledSlots)) {
          merged.push(...p.enabledSlots);
        }
      });
      const sorted = sortSlotKeys(merged);
      return sorted.length ? sorted : [...DEFAULT_SLOTS];
    }

    getAllActiveSlots() {
      const merged = [];
      this.state.profiles.forEach((p) => {
        if (Array.isArray(p.enabledSlots)) merged.push(...p.enabledSlots);
      });
      const sorted = sortSlotKeys(merged);
      return sorted.length ? sorted : [...DEFAULT_SLOTS];
    }

    getMeals() {
      return this.state.meals;
    }

    getMealById(id) {
      return this.state.meals.find((m) => m.id === id) || null;
    }

    getMealHistory(mealId, profileIds = null) {
      return this.state.entries
        .filter((e) => {
          if (e.mealId !== mealId || !e.eaten) return false;
          if (Array.isArray(profileIds) && profileIds.length) {
            return profileIds.includes(e.profileId);
          }
          return true;
        })
        .sort((a, b) => {
          if (a.date !== b.date) return a.date < b.date ? 1 : -1;
          return VALID_SLOT_KEYS.indexOf(b.slot) - VALID_SLOT_KEYS.indexOf(a.slot);
        });
    }

    getLastEatenDate(mealId, profileIds = null) {
      const history = this.getMealHistory(mealId, profileIds);
      return history.length > 0 ? history[0].date : null;
    }

    getMealStats(mealId, profileIds = null) {
      const history = this.getMealHistory(mealId, profileIds);
      const lastDate = history.length > 0 ? history[0].date : null;
      return {
        lastDate,
        lastInfo: formatLastHad(lastDate, todayKey()),
        eatenCount: history.length,
        history
      };
    }

    addMeal({ name, slots, profileIds, ingredients, notes, initialLastDate, initialSlot, initialProfileId }) {
      const cleanName = String(name || "").trim();
      if (!cleanName) throw new Error("Meal name is required.");
      const cleanSlots = sortSlotKeys(slots);
      const finalSlots = cleanSlots.length ? cleanSlots : [...DEFAULT_SLOTS];
      const validIds = new Set(this.state.profiles.map((p) => p.id));
      const cleanProfileIds = Array.isArray(profileIds)
        ? Array.from(new Set(profileIds.filter((pid) => validIds.has(pid))))
        : [];
      const finalProfileIds = cleanProfileIds.length ? cleanProfileIds : this.state.profiles.map((p) => p.id);

      const meal = {
        id: uid("m"),
        name: cleanName,
        slots: finalSlots,
        profileIds: finalProfileIds,
        ingredients: Array.isArray(ingredients) ? ingredients : [],
        notes: String(notes || "").trim(),
        createdAt: todayKey()
      };
      this.state.meals.unshift(meal);

      if (initialLastDate) {
        const slot = initialSlot && VALID_SLOT_KEYS.includes(initialSlot) ? initialSlot : finalSlots[0];
        this.state.entries.push({
          id: uid("e"),
          date: initialLastDate,
          slot,
          profileId: initialProfileId || finalProfileIds[0] || this.getDefaultProfileId(),
          mealId: meal.id,
          customName: "",
          eaten: true,
          kind: "meal"
        });
      }

      this._commit();
      return meal;
    }

    updateMeal(id, patch) {
      const idx = this.state.meals.findIndex((m) => m.id === id);
      if (idx === -1) return null;
      const prev = this.state.meals[idx];
      const validIds = new Set(this.state.profiles.map((p) => p.id));
      const patchedProfileIds = Array.isArray(patch.profileIds)
        ? Array.from(new Set(patch.profileIds.filter((pid) => validIds.has(pid))))
        : null;
      const next = {
        ...prev,
        ...patch,
        name: patch.name !== undefined ? String(patch.name).trim() : prev.name,
        notes: patch.notes !== undefined ? String(patch.notes).trim() : prev.notes,
        slots: Array.isArray(patch.slots) && patch.slots.length ? sortSlotKeys(patch.slots) : prev.slots,
        profileIds: patchedProfileIds && patchedProfileIds.length ? patchedProfileIds : prev.profileIds
      };
      this.state.meals[idx] = next;
      this._commit();
      return next;
    }

    deleteMeal(id) {
      const meal = this.getMealById(id);
      if (!meal) return null;
      this.state.meals = this.state.meals.filter((m) => m.id !== id);
      // Preserve past eaten logs as customName snapshots, remove un-eaten future plans
      this.state.entries = this.state.entries
        .filter((e) => e.mealId !== id || e.eaten)
        .map((e) => (e.mealId === id ? { ...e, mealId: null, customName: meal.name } : e));
      this.state.groceries = this.state.groceries.map((g) => ({
        ...g,
        sourceMealIds: (g.sourceMealIds || []).filter((mid) => mid !== id)
      }));
      this._commit();
      return meal;
    }

    getEntriesForDate(dateKey, profileIds = null) {
      return this.state.entries.filter((e) => {
        if (e.date !== dateKey) return false;
        if (Array.isArray(profileIds) && profileIds.length) {
          return profileIds.includes(e.profileId);
        }
        return true;
      });
    }

    getEntryById(entryId) {
      return this.state.entries.find((e) => e.id === entryId) || null;
    }

    getEntriesForSlot(dateKey, slot, profileIds = null) {
      return this.state.entries.filter((e) => {
        if (e.date !== dateKey || e.slot !== slot) return false;
        if (Array.isArray(profileIds) && profileIds.length) {
          return profileIds.includes(e.profileId);
        }
        return true;
      });
    }

    linkEntryToMeal(entryId, mealId) {
      const entry = this.state.entries.find((e) => e.id === entryId);
      if (!entry || !mealId) return null;
      entry.mealId = mealId;
      entry.customName = "";
      this._commit();
      return entry;
    }

    addPlanEntry({ date, slot, profileId = null, mealId = null, customName = "", eaten = false, kind = "meal" }) {
      if (!date || !VALID_SLOT_KEYS.includes(slot)) return null;
      const isEaten = Boolean(eaten);
      const entry = {
        id: uid("e"),
        date,
        slot,
        profileId: profileId || this.getDefaultProfileId(),
        mealId: mealId || null,
        customName: String(customName || "").trim(),
        eaten: isEaten,
        kind: kind === "option" && !isEaten ? "option" : "meal"
      };
      this.state.entries.push(entry);
      this._commit();
      return entry;
    }

    addPlanEntries(items) {
      if (!Array.isArray(items) || !items.length) return [];
      const created = [];
      items.forEach(({ date, slot, profileId = null, mealId = null, customName = "", eaten = false, kind = "meal" }) => {
        if (!date || !VALID_SLOT_KEYS.includes(slot)) return;
        const isEaten = Boolean(eaten);
        const entry = {
          id: uid("e"),
          date,
          slot,
          profileId: profileId || this.getDefaultProfileId(),
          mealId: mealId || null,
          customName: String(customName || "").trim(),
          eaten: isEaten,
          kind: kind === "option" && !isEaten ? "option" : "meal"
        };
        this.state.entries.push(entry);
        created.push(entry);
      });
      if (created.length) this._commit();
      return created;
    }

    chooseOptionEntry(entryId) {
      const chosen = this.state.entries.find((e) => e.id === entryId);
      if (!chosen) return null;
      chosen.kind = "meal";
      const removedOptions = [];
      this.state.entries = this.state.entries.filter((e) => {
        const isSiblingOption =
          e.id !== chosen.id &&
          e.date === chosen.date &&
          e.slot === chosen.slot &&
          e.profileId === chosen.profileId &&
          e.kind === "option" &&
          !e.eaten;
        if (isSiblingOption) {
          removedOptions.push(e);
          return false;
        }
        return true;
      });
      this._commit();
      return { chosen, removedOptions };
    }

    restoreEntries(entries) {
      if (!Array.isArray(entries) || !entries.length) return;
      entries.forEach((entry) => {
        if (!this.state.entries.some((e) => e.id === entry.id)) {
          this.state.entries.push({ ...entry });
        }
      });
      this._commit();
    }

    toggleEntryEaten(entryId) {
      const entry = this.state.entries.find((e) => e.id === entryId);
      if (!entry) return null;
      entry.eaten = !entry.eaten;
      if (entry.eaten) entry.kind = "meal";
      this._commit();
      return entry;
    }

    removePlanEntry(entryId) {
      const idx = this.state.entries.findIndex((e) => e.id === entryId);
      if (idx === -1) return null;
      const [removed] = this.state.entries.splice(idx, 1);
      this._commit();
      return removed;
    }

    getGroceries() {
      return this.state.groceries;
    }

    addGroceryItem({ name, qty = "", category = "", sourceMealIds = [] }) {
      const cleanName = String(name || "").trim();
      if (!cleanName) return null;
      const norm = cleanName.toLowerCase();
      const existing = this.state.groceries.find((g) => g.name.toLowerCase() === norm);
      if (existing) {
        existing.checked = false;
        if (qty && !existing.qty) existing.qty = qty;
        if (sourceMealIds.length) {
          const merged = new Set([...(existing.sourceMealIds || []), ...sourceMealIds]);
          existing.sourceMealIds = Array.from(merged);
        }
        this._commit();
        return existing;
      }

      const item = {
        id: uid("g"),
        name: cleanName,
        qty: String(qty || "").trim(),
        category: CATEGORIES.includes(category) ? category : guessCategory(cleanName),
        checked: false,
        sourceMealIds: Array.from(new Set(sourceMealIds))
      };
      this.state.groceries.unshift(item);
      this._commit();
      return item;
    }

    toggleGroceryItem(id) {
      const item = this.state.groceries.find((g) => g.id === id);
      if (!item) return null;
      item.checked = !item.checked;
      this._commit();
      return item;
    }

    deleteGroceryItem(id) {
      const idx = this.state.groceries.findIndex((g) => g.id === id);
      if (idx === -1) return null;
      const [removed] = this.state.groceries.splice(idx, 1);
      this._commit();
      return removed;
    }

    clearCheckedGroceries() {
      const before = this.state.groceries.length;
      this.state.groceries = this.state.groceries.filter((g) => !g.checked);
      const removedCount = before - this.state.groceries.length;
      if (removedCount > 0) this._commit();
      return removedCount;
    }

    uncheckAllGroceries() {
      let changed = 0;
      this.state.groceries.forEach((g) => {
        if (g.checked) {
          g.checked = false;
          changed++;
        }
      });
      if (changed > 0) this._commit();
      return changed;
    }

    addMealIngredientsToGroceries(mealId) {
      const meal = this.getMealById(mealId);
      if (!meal || !meal.ingredients.length) return 0;
      let addedOrReopened = 0;
      meal.ingredients.forEach((ing) => {
        const beforeExisting = this.state.groceries.find(
          (g) => g.name.toLowerCase() === ing.name.toLowerCase()
        );
        const wasMissingOrChecked = !beforeExisting || beforeExisting.checked;
        this.addGroceryItem({
          name: ing.name,
          qty: ing.qty,
          category: ing.category,
          sourceMealIds: [meal.id]
        });
        if (wasMissingOrChecked) addedOrReopened++;
      });
      return addedOrReopened;
    }

    pullGroceriesFromUpcomingPlan(daysAhead = 7) {
      const start = todayKey();
      const end = addDays(start, daysAhead);
      const upcomingEntries = this.state.entries.filter(
        (e) => e.date >= start && e.date <= end && !e.eaten && e.kind !== "option" && e.mealId
      );
      let count = 0;
      const touchedMeals = new Set();
      upcomingEntries.forEach((entry) => {
        const meal = this.getMealById(entry.mealId);
        if (!meal || !meal.ingredients.length) return;
        touchedMeals.add(meal.id);
        meal.ingredients.forEach((ing) => {
          const existing = this.state.groceries.find(
            (g) => g.name.toLowerCase() === ing.name.toLowerCase()
          );
          if (!existing) {
            this.state.groceries.unshift({
              id: uid("g"),
              name: ing.name,
              qty: ing.qty,
              category: CATEGORIES.includes(ing.category) ? ing.category : guessCategory(ing.name),
              checked: false,
              sourceMealIds: [meal.id]
            });
            count++;
          } else {
            const hadSource = (existing.sourceMealIds || []).includes(meal.id);
            if (!hadSource) {
              existing.sourceMealIds = [...(existing.sourceMealIds || []), meal.id];
            }
            if (existing.checked) {
              existing.checked = false;
              count++;
            }
          }
        });
      });
      if (count > 0 || touchedMeals.size > 0) this._commit();
      return { itemsAdded: count, mealsCount: touchedMeals.size };
    }

    exportJSON() {
      return JSON.stringify(this.state, null, 2);
    }

    importJSON(jsonText) {
      const parsed = JSON.parse(jsonText);
      this.state = normalizeState(parsed);
      this._commit();
    }

    loadSampleData() {
      this.state = createSampleData();
      this._commit();
    }

    resetAllData() {
      this.state = createEmptyData();
      this._commit();
    }
  }

  global.PlatefulStore = {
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
    daysBetween,
    formatShortDate,
    formatDayHeader,
    formatWeekdayShort,
    formatLastHad,
    parseIngredientLine,
    guessCategory
  };
})(window);
