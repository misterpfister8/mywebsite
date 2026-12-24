/* Browser storage is optional. Never replace an unreadable backup implicitly. */
(() => {
  'use strict';
  const NONE = 'Speichern nicht möglich. Sitzung bleibt nutzbar.';
  globalThis.WorkshopStorage = function (key, preference, validate) {
    let unreadable = false, seen = '';
    // What is stored right now; `seen` keeps the state this page last read or wrote itself.
    const stamp = () => { try { return `${localStorage.getItem(preference)}\n${localStorage.getItem(key)}`; } catch { return ''; } };
    return {
      load() {
        let enabled = true;
        unreadable = false;
        seen = stamp();
        let raw = null;
        try {
          enabled = localStorage.getItem(preference) !== 'false';
          if (enabled) raw = localStorage.getItem(key);
        } catch {
          return { enabled, data: null, error: NONE };
        }
        try {
          return { enabled, data: raw ? validate(JSON.parse(raw)) : null, error: '' };
        } catch {
          unreadable = true;
          return { enabled, data: null, error: 'Sicherung nicht lesbar. Zum Zurücksetzen Speicherung aus- und einschalten.' };
        }
      },
      save(enabled, data) {
        try {
          if (!enabled) {
            // Remove personal data before writing the opt-out preference, even at quota.
            localStorage.removeItem(key);
            unreadable = false;
            localStorage.setItem(preference, 'false');
            return { text: 'Nur für diese Sitzung', error: false };
          }
          if (unreadable) return { text: 'Sicherung nicht lesbar. Speicherung aus- und einschalten zum Zurücksetzen.', error: true };
          localStorage.setItem(key, JSON.stringify(data));
          localStorage.setItem(preference, 'true');
          return { text: 'Lokal gespeichert', error: false };
        } catch {
          return { text: enabled ? NONE : 'Löschen nicht möglich. Browser-Speicherzugriff prüfen.', error: true };
        } finally {
          seen = stamp();
        }
      },
      // Another tab may have stored newer data. Checked on its storage event, when this page returns from the
      // back/forward cache, and when it becomes visible: suspended phone tabs miss events.
      // `apply` receives the result of load() and must not write it back.
      watch(apply) {
        const check = () => { if (stamp() !== seen) apply(this.load()); };
        addEventListener('storage', (e) => { if (e.key === null || e.key === key || e.key === preference) check(); });
        addEventListener('pageshow', (e) => { if (e.persisted) check(); });
        document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
      },
    };
  };
})();
