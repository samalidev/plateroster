(function (global) {
  "use strict";

  const RUNTIME_CFG_KEY = "plateroster_supabase_cfg";
  const TABLE_NAME = "plateroster_states";

  function readRuntimeConfig() {
    try {
      const raw = global.localStorage ? global.localStorage.getItem(RUNTIME_CFG_KEY) : null;
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.SUPABASE_URL && parsed.SUPABASE_ANON_KEY) {
        return {
          url: String(parsed.SUPABASE_URL).trim(),
          anonKey: String(parsed.SUPABASE_ANON_KEY).trim(),
          source: "browser"
        };
      }
    } catch (_) {}
    return null;
  }

  function getActiveConfig() {
    const fileCfg = global.PLATEROSTER_CONFIG || {};
    if (fileCfg.SUPABASE_URL && fileCfg.SUPABASE_ANON_KEY) {
      return {
        url: String(fileCfg.SUPABASE_URL).trim(),
        anonKey: String(fileCfg.SUPABASE_ANON_KEY).trim(),
        source: "config.js"
      };
    }
    return readRuntimeConfig();
  }

  class PlateRosterSync {
    constructor(store) {
      this.store = store;
      this.client = null;
      this.session = null;
      this.status = "unconfigured"; // unconfigured | signed_out | syncing | synced | offline | error
      this.lastError = "";
      this.lastSyncedAt = null;
      this.listeners = new Set();
      this._pushTimer = null;
      this._authSub = null;
      this._boundStore = false;
      this._boundWindow = false;
    }

    subscribe(fn) {
      this.listeners.add(fn);
      return () => this.listeners.delete(fn);
    }

    _emit() {
      const info = this.getStatus();
      this.listeners.forEach((fn) => fn(info));
    }

    _setStatus(status, errorMsg = "") {
      this.status = status;
      this.lastError = errorMsg;
      this._emit();
    }

    getConfig() {
      return getActiveConfig();
    }

    getStatus() {
      const cfg = this.getConfig();
      return {
        configured: Boolean(cfg),
        configSource: cfg ? cfg.source : null,
        sdkLoaded: Boolean(global.supabase && typeof global.supabase.createClient === "function"),
        status: this.status,
        userEmail: this.session && this.session.user ? this.session.user.email : null,
        lastSyncedAt: this.lastSyncedAt,
        lastError: this.lastError
      };
    }

    saveRuntimeConfig(url, anonKey) {
      const cleanUrl = String(url || "").trim().replace(/\/+$/, "");
      const cleanKey = String(anonKey || "").trim();
      if (!cleanUrl || !cleanKey) {
        throw new Error("Both Project URL and Anon Key are required.");
      }
      if (global.localStorage) {
        global.localStorage.setItem(
          RUNTIME_CFG_KEY,
          JSON.stringify({ SUPABASE_URL: cleanUrl, SUPABASE_ANON_KEY: cleanKey })
        );
      }
      return this.init();
    }

    clearRuntimeConfig() {
      if (global.localStorage) {
        global.localStorage.removeItem(RUNTIME_CFG_KEY);
      }
      this.client = null;
      this.session = null;
      return this.init();
    }

    async init() {
      this._bindStoreAndWindow();

      if (this._authSub && this._authSub.data && this._authSub.data.subscription) {
        this._authSub.data.subscription.unsubscribe();
        this._authSub = null;
      }

      const cfg = this.getConfig();
      if (!cfg) {
        this.client = null;
        this.session = null;
        this._setStatus("unconfigured");
        return;
      }

      if (!global.supabase || typeof global.supabase.createClient !== "function") {
        this.client = null;
        this._setStatus(navigator.onLine ? "error" : "offline", "Supabase SDK could not load (check internet connection).");
        return;
      }

      try {
        this.client = global.supabase.createClient(cfg.url, cfg.anonKey);
        const { data, error } = await this.client.auth.getSession();
        if (error) throw error;
        this.session = data.session || null;

        this._authSub = this.client.auth.onAuthStateChange((_event, nextSession) => {
          const prevUid = this.session && this.session.user ? this.session.user.id : null;
          const nextUid = nextSession && nextSession.user ? nextSession.user.id : null;
          this.session = nextSession || null;
          if (!nextSession) {
            this._setStatus("signed_out");
          } else if (nextUid !== prevUid) {
            this.syncNow();
          } else {
            this._emit();
          }
        });

        if (this.session) {
          await this.syncNow();
        } else {
          this._setStatus("signed_out");
        }
      } catch (err) {
        this._setStatus(navigator.onLine ? "error" : "offline", err.message || "Failed to connect to Supabase.");
      }
    }

    _bindStoreAndWindow() {
      if (!this._boundStore) {
        this._boundStore = true;
        this.store.subscribe((_state, meta) => {
          if (meta && meta.source === "cloud") return;
          if (!this.client || !this.session) return;
          this._schedulePush();
        });
      }

      if (!this._boundWindow) {
        this._boundWindow = true;
        global.addEventListener("online", () => {
          if (this.client && this.session) {
            this.syncNow();
          } else if (this.getConfig() && !this.client) {
            this.init();
          }
        });
        global.addEventListener("offline", () => {
          if (this.session) this._setStatus("offline");
        });
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible" && this.client && this.session && navigator.onLine) {
            this.syncNow();
          }
        });
      }
    }

    _schedulePush() {
      if (this._pushTimer) clearTimeout(this._pushTimer);
      this._pushTimer = setTimeout(() => {
        this._pushTimer = null;
        this.pushState();
      }, 900);
    }

    async signUp(email, password) {
      if (!this.client) throw new Error("Supabase is not configured yet.");
      const { data, error } = await this.client.auth.signUp({ email, password });
      if (error) throw error;
      if (data.session) {
        this.session = data.session;
        await this.syncNow();
      }
      return data;
    }

    async signIn(email, password) {
      if (!this.client) throw new Error("Supabase is not configured yet.");
      const { data, error } = await this.client.auth.signInWithPassword({ email, password });
      if (error) throw error;
      this.session = data.session;
      await this.syncNow();
      return data;
    }

    async signOut() {
      if (!this.client) return;
      if (this._pushTimer) {
        clearTimeout(this._pushTimer);
        this._pushTimer = null;
      }
      const { error } = await this.client.auth.signOut();
      if (error) throw error;
      this.session = null;
      this.lastSyncedAt = null;
      this._setStatus("signed_out");
    }

    async pushState() {
      if (!this.client || !this.session) return false;
      if (!navigator.onLine) {
        this._setStatus("offline");
        return false;
      }

      this._setStatus("syncing");
      try {
        const snapshot = this.store.getStateSnapshot();
        const nowIso = snapshot.updatedAt || new Date().toISOString();
        const { error } = await this.client.from(TABLE_NAME).upsert(
          {
            user_id: this.session.user.id,
            data: snapshot,
            updated_at: nowIso
          },
          { onConflict: "user_id" }
        );
        if (error) throw error;
        this.lastSyncedAt = nowIso;
        this._setStatus("synced");
        return true;
      } catch (err) {
        this._setStatus(navigator.onLine ? "error" : "offline", err.message || "Sync upload failed.");
        return false;
      }
    }

    async syncNow() {
      if (!this.client || !this.session) return false;
      if (!navigator.onLine) {
        this._setStatus("offline");
        return false;
      }

      this._setStatus("syncing");
      try {
        const { data: row, error } = await this.client
          .from(TABLE_NAME)
          .select("data, updated_at")
          .eq("user_id", this.session.user.id)
          .maybeSingle();

        if (error) throw error;

        if (!row || !row.data || !Object.keys(row.data).length) {
          // First sync for this account: upload existing local data
          return await this.pushState();
        }

        const localTs = this.store.getUpdatedAt() ? Date.parse(this.store.getUpdatedAt()) : 0;
        const cloudTs = row.updated_at ? Date.parse(row.updated_at) : 0;

        if (cloudTs >= localTs) {
          this.store.replaceStateFromCloud(row.data, row.updated_at);
          this.lastSyncedAt = row.updated_at;
          this._setStatus("synced");
          return true;
        }

        // Local changes are newer (e.g. edited while offline) -> push up
        return await this.pushState();
      } catch (err) {
        this._setStatus(navigator.onLine ? "error" : "offline", err.message || "Sync failed.");
        return false;
      }
    }
  }

  global.PlateRosterSync = PlateRosterSync;
})(window);
