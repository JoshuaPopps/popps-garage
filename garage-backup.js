/* Pocket Garage — whole-garage backup + restore (Dec 20, 2026).
   One JSON file holding every Pocket Garage app's on-device records:
   all same-origin localStorage keys plus every IndexedDB database
   (build sheets + photos, hero photos, library reader). Restore
   always shows a preview — apps/keys, record counts, dates, problem
   entries — and overwrites nothing until the user confirms after
   seeing that preview. No account, no server, no tracking; the file
   is the user's. Behind the landing's More fold; first screen calm. */
(function (root) {
  "use strict";
  var FORMAT = "pocket-garage-backup", VERSION = 1;
  var SKIP_KEYS = { "__docs_probe__": 1, "__fuel_log_probe__": 1,
    "__library_reader_probe__": 1, "__parts_stash_probe__": 1 };
  var APP_LABELS = [
    [/^pocket-garage-bikes$/, "Shared bike roster"],
    [/^bike-maintenance-log/, "Bike Maintenance Log"],
    [/^fuel-log/, "Fuel Log"], [/^carb-tune-journal/, "Carb Tune Journal"],
    [/^evo-diagnostic/, "Evo Diagnostic"],
    [/^ignition-timing-helper/, "Ignition Timing Helper"],
    [/^pocket-garage-dyno/, "Pocket Garage Dyno"],
    [/^gpsSpeedo/, "GPS Speedometer"], [/^parts-stash/, "Parts Stash"],
    [/^documents-renewals/, "Documents & Renewals"],
    [/^library-reader/, "Library Reader"],
    [/^pg-/, "Pocket Garage settings"]
  ];
  function appLabel(key) {
    for (var i = 0; i < APP_LABELS.length; i++)
      if (APP_LABELS[i][0].test(key)) return APP_LABELS[i][1];
    return "Other on-device data";
  }
  function countRecords(value) {
    try {
      var v = typeof value === "string" ? JSON.parse(value) : value;
      if (Array.isArray(v)) return v.length;
      if (v && typeof v === "object") {
        var n = 0;
        ["bikes", "tasks", "entries", "fillups", "expenses", "rides",
         "sessions", "mods", "notes", "issues", "parts", "documents",
         "records", "items"].forEach(function (k) {
          if (Array.isArray(v[k])) n += v[k].length;
          else if (v[k] && typeof v[k] === "object")
            n += Object.keys(v[k]).length;
        });
        return n || Object.keys(v).length;
      }
      return 1;
    } catch (e) { return 1; }
  }
  /* Pure: build the backup object from a {key: string} map plus an
     already-serialized IndexedDB dump. */
  function buildBackup(local, idb, when) {
    var clean = {};
    Object.keys(local || {}).sort().forEach(function (k) {
      if (!SKIP_KEYS[k] && typeof local[k] === "string") clean[k] = local[k];
    });
    return { format: FORMAT, version: VERSION,
      exported: when || new Date().toISOString(),
      localStorage: clean, indexedDB: idb || {} };
  }
  /* Pure: preview a parsed backup. Returns counts per app plus
     problem entries; never throws on junk input. */
  function previewBackup(data) {
    var problems = [], apps = {}, totalRecords = 0, totalKeys = 0;
    if (!data || typeof data !== "object")
      return { ok: false, problems: ["Not a Pocket Garage backup file."],
        apps: [], totalRecords: 0, totalKeys: 0, exported: null };
    if (data.format !== FORMAT)
      problems.push("Format is not " + FORMAT + " — this may not be a Pocket Garage backup.");
    if (data.version !== VERSION)
      problems.push("Backup version " + data.version + " (this app reads version " + VERSION + ").");
    var local = data.localStorage || {};
    if (typeof local !== "object" || Array.isArray(local))
      problems.push("localStorage section is missing or malformed.");
    Object.keys(local).forEach(function (k) {
      totalKeys++;
      if (typeof local[k] !== "string") {
        problems.push(k + ": value is not text — will be skipped.");
        return;
      }
      var label = appLabel(k);
      apps[label] = apps[label] || { app: label, keys: 0, records: 0 };
      apps[label].keys++;
      var n = countRecords(local[k]);
      apps[label].records += n; totalRecords += n;
    });
    var idb = data.indexedDB || {};
    Object.keys(idb).forEach(function (db) {
      var label = "IndexedDB: " + db;
      apps[label] = { app: label, keys: 0, records: 0 };
      Object.keys(idb[db] || {}).forEach(function (store) {
        var rows = idb[db][store];
        if (!Array.isArray(rows)) {
          problems.push(db + "/" + store + ": not a record list — will be skipped.");
          return;
        }
        apps[label].keys++; apps[label].records += rows.length;
        totalRecords += rows.length;
      });
    });
    return { ok: problems.length === 0 ||
        problems.every(function (p) { return /will be skipped/.test(p); }),
      problems: problems,
      apps: Object.keys(apps).sort().map(function (k) { return apps[k]; }),
      totalRecords: totalRecords, totalKeys: totalKeys,
      exported: data.exported || null };
  }
  function blobToDataUrl(blob) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result)); };
      r.onerror = reject; r.readAsDataURL(blob);
    });
  }
  function serializeValue(v) {
    if (typeof Blob !== "undefined" && v instanceof Blob)
      return blobToDataUrl(v).then(function (url) {
        return { __pgBlob: v.type || "", dataUrl: url };
      });
    if (v instanceof ArrayBuffer)
      return serializeValue(new Blob([v]));
    if (Array.isArray(v))
      return Promise.all(v.map(serializeValue));
    if (v && typeof v === "object") {
      var out = {}, keys = Object.keys(v);
      return keys.reduce(function (chain, k) {
        return chain.then(function () {
          return serializeValue(v[k]).then(function (sv) { out[k] = sv; });
        });
      }, Promise.resolve()).then(function () { return out; });
    }
    return Promise.resolve(v === undefined ? null : v);
  }
  function deserializeValue(v) {
    if (Array.isArray(v)) return v.map(deserializeValue);
    if (v && typeof v === "object") {
      if (typeof v.__pgBlob === "string" && typeof v.dataUrl === "string") {
        var parts = v.dataUrl.split(","), mime = v.__pgBlob || "application/octet-stream";
        var bin = atob(parts[1] || ""), bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new Blob([bytes], { type: mime });
      }
      var out = {};
      Object.keys(v).forEach(function (k) { out[k] = deserializeValue(v[k]); });
      return out;
    }
    return v;
  }
  function dumpIndexedDb() {
    if (!root.indexedDB || !root.indexedDB.databases)
      return Promise.resolve({});
    return root.indexedDB.databases().then(function (dbs) {
      var out = {};
      return (dbs || []).reduce(function (chain, info) {
        return chain.then(function () {
          if (!info || !info.name) return;
          return new Promise(function (resolve) {
            var req = root.indexedDB.open(info.name);
            req.onerror = function () { resolve(); };
            req.onsuccess = function () {
              var db = req.result, stores = Array.prototype.slice
                .call(db.objectStoreNames);
              out[info.name] = {};
              stores.reduce(function (c2, store) {
                return c2.then(function () {
                  return new Promise(function (res2) {
                    var rows = [];
                    try {
                      var tx = db.transaction(store, "readonly");
                      var cur = tx.objectStore(store).openCursor();
                      cur.onerror = function () { res2(); };
                      cur.onsuccess = function () {
                        var cursor = cur.result;
                        if (!cursor) {
                          Promise.all(rows.map(function (r) {
                            return serializeValue(r.value).then(function (sv) {
                              return { key: r.key, value: sv };
                            });
                          })).then(function (done) {
                            out[info.name][store] = done; res2();
                          });
                          return;
                        }
                        rows.push({ key: cursor.key, value: cursor.value });
                        cursor.continue();
                      };
                    } catch (e) { res2(); }
                  });
                });
              }, Promise.resolve()).then(function () { db.close(); resolve(); });
            };
          });
        });
      }, Promise.resolve()).then(function () { return out; });
    }).catch(function () { return {}; });
  }
  function restoreIndexedDb(idb) {
    var names = Object.keys(idb || {});
    return names.reduce(function (chain, name) {
      return chain.then(function () {
        return new Promise(function (resolve) {
          var req = root.indexedDB.open(name);
          req.onerror = function () { resolve(); };
          req.onsuccess = function () {
            var db = req.result;
            var stores = Object.keys(idb[name] || {}).filter(function (s) {
              return db.objectStoreNames.contains(s);
            });
            if (!stores.length) { db.close(); resolve(); return; }
            var tx = db.transaction(stores, "readwrite");
            stores.forEach(function (store) {
              var os = tx.objectStore(store);
              os.clear();
              (idb[name][store] || []).forEach(function (row) {
                if (row && "value" in row) {
                  try { os.put(deserializeValue(row.value), row.key); }
                  catch (e) { try { os.put(deserializeValue(row.value)); } catch (e2) {} }
                }
              });
            });
            tx.oncomplete = function () { db.close(); resolve(); };
            tx.onerror = function () { db.close(); resolve(); };
          };
        });
      });
    }, Promise.resolve());
  }
  var api = { FORMAT: FORMAT, VERSION: VERSION, appLabel: appLabel,
    countRecords: countRecords, buildBackup: buildBackup,
    previewBackup: previewBackup, serializeValue: serializeValue,
    deserializeValue: deserializeValue, dumpIndexedDb: dumpIndexedDb,
    restoreIndexedDb: restoreIndexedDb, version: "1" };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.PG_GarageBackup = api;
  if (typeof document === "undefined") return;

  /* ---- DOM (landing More fold) ---- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;",
        "'": "&#39;" }[c];
    });
  }
  document.addEventListener("DOMContentLoaded", function () {
    var dl = document.getElementById("pg-backup-download");
    if (!dl) return;
    var fileEl = document.getElementById("pg-backup-file");
    var previewEl = document.getElementById("pg-backup-preview");
    var restoreBtn = document.getElementById("pg-backup-restore");
    var statusEl = document.getElementById("pg-backup-status");
    var lastEl = document.getElementById("pg-backup-last");
    var pending = null;
    function say(t) { if (statusEl) statusEl.textContent = t; }
    function showLast() {
      var last = null;
      try { last = localStorage.getItem("pg-last-backup"); } catch (e) {}
      if (lastEl) lastEl.textContent = last
        ? "Last backup from this browser: " + last
        : "Last backup: never (from this browser).";
    }
    showLast();
    dl.addEventListener("click", function () {
      say("Gathering every app's records on this device…");
      var local = {};
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k) local[k] = localStorage.getItem(k);
      }
      dumpIndexedDb().then(function (idb) {
        var backup = buildBackup(local, idb);
        var blob = new Blob([JSON.stringify(backup, null, 1)],
          { type: "application/json" });
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "pocket-garage-backup-" +
          backup.exported.slice(0, 10) + ".json";
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
        try { localStorage.setItem("pg-last-backup", backup.exported); } catch (e) {}
        showLast();
        say("Backup downloaded — one JSON file with the whole garage. " +
          "Keep it somewhere that is not only this phone.");
      });
    });
    if (fileEl) fileEl.addEventListener("change", function () {
      var f = fileEl.files && fileEl.files[0];
      if (!f) return;
      f.text().then(function (text) {
        var data;
        try { data = JSON.parse(text); }
        catch (e) {
          pending = null; restoreBtn.disabled = true;
          previewEl.innerHTML = "<p>That file is not readable JSON — " +
            "nothing was changed.</p>";
          return;
        }
        var p = previewBackup(data);
        pending = p.ok ? data : null;
        restoreBtn.disabled = !p.ok;
        var html = "<p><b>Preview — nothing overwritten yet.</b> " +
          "Exported: " + esc(p.exported || "unknown date") + " · " +
          p.totalKeys + " storage keys · about " + p.totalRecords +
          " records.</p><ul>" +
          p.apps.map(function (a) {
            return "<li>" + esc(a.app) + ": " + a.records +
              " records (" + a.keys + " keys/stores)</li>";
          }).join("") + "</ul>";
        if (p.problems.length)
          html += "<p><b>Problems:</b></p><ul>" + p.problems.map(function (x) {
            return "<li>" + esc(x) + "</li>";
          }).join("") + "</ul>";
        html += "<p>Restoring replaces the records above on this device. " +
          "Download a fresh backup first if you want a way back.</p>";
        previewEl.innerHTML = html;
        say(p.ok ? "Preview ready. Restore stays off until you tap it."
                 : "That backup has problems — restore is disabled.");
      });
    });
    if (restoreBtn) restoreBtn.addEventListener("click", function () {
      if (!pending) return;
      if (!window.confirm("Replace this device's Pocket Garage records " +
          "with the previewed backup? This overwrites current records."))
        return;
      Object.keys(pending.localStorage || {}).forEach(function (k) {
        if (typeof pending.localStorage[k] === "string")
          try { localStorage.setItem(k, pending.localStorage[k]); } catch (e) {}
      });
      restoreIndexedDb(pending.indexedDB || {}).then(function () {
        say("Restore done. Reloading so every tool reads the restored records…");
        setTimeout(function () { location.reload(); }, 600);
      });
    });
  });
})(typeof window !== "undefined" ? window : globalThis);
