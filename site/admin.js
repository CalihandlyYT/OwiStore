// OwiStore admin panel. Edits site/apps.json and publishes IPA files through the GitHub API.
//
// Catalog edits and icons are committed straight to main (the Pages workflow redeploys the site).
// IPA files cannot be uploaded to a release from a browser (uploads.github.com has no CORS), so they
// are committed in chunks to a temporary ipa-upload/* branch; .github/workflows/ipa-upload.yml joins
// them, uploads the IPA to the "apps" release and records it in apps.json.
(function () {
  "use strict";

  var REPO = "CalihandlyYT/OwiStore";
  var BRANCH = "main";
  var DATA_PATH = "site/apps.json";
  var ICON_DIR = "assets/icons/"; // relative to site/
  var RELEASE_TAG = "apps";
  var CHUNK_SIZE = 16 * 1024 * 1024;
  var MAX_IPA = 2 * 1024 * 1024 * 1024 - 1; // GitHub release asset limit
  var API = "https://api.github.com";
  var TOKEN_KEY = "owi-admin-token";
  var DEFAULT_COLORS = ["#8B5CF6", "#EC4899"];

  var $ = function (id) { return document.getElementById(id); };

  var token = "";
  var data = null;        // working copy: { categories, apps }
  var saved = null;       // copy as last loaded/saved
  var selectedKey = null;
  var pendingIcons = {};  // app key -> base64 PNG, written on save
  var iconPreview = {};   // app key -> data URL, survives save until the site redeploys
  var ipaRemovals = {};   // app key -> true, clears the IPA on save
  var ipaFile = null;
  var upload = null;      // { key, frac, text, link, state: "run" | "done" | "error" }
  var busy = false;
  var keySeq = 0;

  // ---------- Small helpers ----------

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function clone(x) { return JSON.parse(JSON.stringify(x)); }

  function catalogJson(d) {
    return JSON.stringify(d, function (k, v) { return k && k.charAt(0) === "_" ? undefined : v; }, 2) + "\n";
  }

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function formatSize(bytes) {
    var mb = bytes / 1048576;
    if (mb >= 1024) return (mb / 1024).toFixed(2).replace(".", ",") + " ГБ";
    if (mb >= 10) return Math.round(mb) + " МБ";
    return mb.toFixed(1).replace(".", ",") + " МБ";
  }

  function formatDate(iso) {
    var d = new Date(iso);
    return isNaN(d) ? "" : d.toLocaleString("ru-RU", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
  }

  var TR = { "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "e", "ж": "zh", "з": "z", "и": "i", "й": "y", "к": "k", "л": "l", "м": "m", "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u", "ф": "f", "х": "h", "ц": "c", "ч": "ch", "ш": "sh", "щ": "sch", "ъ": "", "ы": "y", "ь": "", "э": "e", "ю": "yu", "я": "ya" };

  function slug(s) {
    return String(s).toLowerCase().split("").map(function (c) { return TR[c] != null ? TR[c] : c; }).join("")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
  }

  function uniqueId(base, key) {
    base = base || "app";
    var id = base, n = 2;
    while (data.apps.some(function (a) { return a._key !== key && a.id === id; })) id = base + "-" + n++;
    return id;
  }

  function stripQuery(path) { return String(path || "").split("?")[0]; }

  function toast(message, kind) {
    var t = el("div", "toast" + (kind ? " toast--" + kind : ""), message);
    $("toasts").appendChild(t);
    setTimeout(function () { t.remove(); }, kind === "error" ? 10000 : 6000);
  }

  // ---------- Base64 ----------

  function bytesToB64(bytes) {
    var s = "";
    for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }

  function utf8ToB64(str) { return bytesToB64(new TextEncoder().encode(str)); }

  function b64ToUtf8(b64) {
    var bin = atob(b64.replace(/\s/g, ""));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function blobToB64(blob) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(r.result.slice(r.result.indexOf(",") + 1)); };
      r.onerror = function () { reject(r.error || new Error("Не удалось прочитать файл")); };
      r.readAsDataURL(blob);
    });
  }

  // ---------- GitHub API ----------

  function headers(json) {
    var h = { Accept: "application/vnd.github+json", Authorization: "Bearer " + token, "X-GitHub-Api-Version": "2022-11-28" };
    if (json) h["Content-Type"] = "application/json";
    return h;
  }

  function apiError(status, body) {
    var m = (body && body.message) || "";
    var text;
    if (status === 401) text = "Токен недействителен или истёк.";
    else if (status === 403 && /rate limit/i.test(m)) text = "GitHub ограничил частоту запросов. Подождите минуту и повторите.";
    else if (status === 403) text = "У токена не хватает прав: " + (m || "доступ запрещён") + ".";
    else if (status === 404) text = "Не найдено (проверьте доступ токена к репозиторию): " + m;
    else text = m ? "GitHub: " + m : "Ошибка GitHub (HTTP " + status + ")";
    var e = new Error(text);
    e.status = status;
    return e;
  }

  function api(method, path, body) {
    return fetch(API + path, {
      method: method,
      headers: headers(body !== undefined),
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store"
    }).then(function (r) {
      if (r.status === 204) return null;
      return r.json().catch(function () { return null; }).then(function (j) {
        if (!r.ok) throw apiError(r.status, j);
        return j;
      });
    }, function () {
      throw new Error("Нет связи с GitHub. Проверьте интернет.");
    });
  }

  // XHR instead of fetch: upload progress for large chunks.
  function postBlob(b64, onProgress) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open("POST", API + "/repos/" + REPO + "/git/blobs");
      var h = headers(true);
      Object.keys(h).forEach(function (k) { x.setRequestHeader(k, h[k]); });
      x.upload.onprogress = function (e) { if (e.lengthComputable) onProgress(e.loaded / e.total); };
      x.onload = function () {
        var j = null;
        try { j = JSON.parse(x.responseText); } catch (e) { /* not JSON */ }
        if (x.status === 201 && j) resolve(j.sha);
        else reject(apiError(x.status, j));
      };
      x.onerror = function () { reject(new Error("Обрыв связи при отправке файла.")); };
      x.send(JSON.stringify({ content: b64, encoding: "base64" }));
    });
  }

  function withRetry(fn, tries) {
    return fn().catch(function (e) {
      if (tries <= 1 || e.status === 401 || e.status === 403 || e.status === 422) throw e;
      return sleep(2000).then(function () { return withRetry(fn, tries - 1); });
    });
  }

  function getHead() {
    return api("GET", "/repos/" + REPO + "/git/ref/heads/" + BRANCH).then(function (ref) {
      return api("GET", "/repos/" + REPO + "/git/commits/" + ref.object.sha).then(function (c) {
        return { commit: ref.object.sha, tree: c.tree.sha };
      });
    });
  }

  function readCatalog(ref) {
    return api("GET", "/repos/" + REPO + "/contents/" + DATA_PATH + "?ref=" + ref).then(function (f) {
      var d = JSON.parse(b64ToUtf8(f.content));
      d.categories = d.categories || {};
      d.apps = d.apps || [];
      return d;
    });
  }

  function createBlob(b64) {
    return api("POST", "/repos/" + REPO + "/git/blobs", { content: b64, encoding: "base64" }).then(function (b) { return b.sha; });
  }

  function createCommit(head, entries, message) {
    return api("POST", "/repos/" + REPO + "/git/trees", { base_tree: head.tree, tree: entries }).then(function (tree) {
      return api("POST", "/repos/" + REPO + "/git/commits", { message: message, tree: tree.sha, parents: [head.commit] });
    });
  }

  function deleteReleaseAssets(names) {
    if (!names.length) return Promise.resolve();
    return api("GET", "/repos/" + REPO + "/releases/tags/" + RELEASE_TAG).then(function (rel) {
      return names.reduce(function (p, name) {
        var asset = rel.assets.find(function (a) { return a.name === name; });
        return asset ? p.then(function () { return api("DELETE", "/repos/" + REPO + "/releases/assets/" + asset.id); }) : p;
      }, Promise.resolve());
    }).catch(function (e) {
      if (e.status !== 404) toast("Старый .ipa не удалился из релиза: " + e.message, "error");
    });
  }

  // ---------- State ----------

  function adopt(d) {
    d.apps.forEach(function (a) {
      a._key = "k" + keySeq++;
      a._persisted = true;
      if (!a.colors || a.colors.length !== 2) a.colors = DEFAULT_COLORS.slice();
    });
    return d;
  }

  function current() {
    return data && data.apps.find(function (a) { return a._key === selectedKey; });
  }

  function savedApp(key) {
    return saved && saved.apps.find(function (a) { return a._key === key; });
  }

  function appDirty(a) {
    var s = savedApp(a._key);
    return !s || catalogJson(a) !== catalogJson(s) || !!pendingIcons[a._key] || !!ipaRemovals[a._key];
  }

  function isDirty() {
    return !!data && (catalogJson(data) !== catalogJson(saved) || Object.keys(pendingIcons).length > 0 || Object.keys(ipaRemovals).length > 0);
  }

  // ---------- Rendering ----------

  function renderTile(tile, a, glyphSize) {
    tile.textContent = "";
    tile.style.background = "";
    var src = iconPreview[a._key] || a.icon;
    var fallback = function () {
      tile.textContent = "";
      tile.style.background = "linear-gradient(135deg," + a.colors[0] + "," + a.colors[1] + ")";
      tile.innerHTML = window.OWI_glyphSvg(a.glyph, glyphSize);
    };
    if (src) {
      var img = el("img");
      img.alt = "";
      img.src = src;
      img.addEventListener("error", fallback);
      tile.appendChild(img);
    } else {
      fallback();
    }
  }

  function renderList() {
    var q = $("filter").value.trim().toLowerCase();
    var list = $("list");
    list.textContent = "";
    data.apps.forEach(function (a) {
      if (q && a.name.toLowerCase().indexOf(q) < 0 && a.id.indexOf(q) < 0) return;
      var li = el("li");
      var btn = el("button", "item");
      btn.type = "button";
      btn.setAttribute("aria-current", String(a._key === selectedKey));
      var tile = el("div", "tile tile--sm");
      renderTile(tile, a, 20);
      btn.appendChild(tile);
      var text = el("span", "item__text");
      text.appendChild(el("span", "item__name", a.name || "Без названия"));
      text.appendChild(el("span", "item__sub", data.categories[a.cat] || a.cat || "—"));
      btn.appendChild(text);
      if (a.ipa) btn.appendChild(el("span", "badge-ipa", a.ipa.version ? "v" + a.ipa.version : "IPA"));
      if (appDirty(a)) {
        var dot = el("span", "dot-dirty");
        dot.title = "Не сохранено";
        btn.appendChild(dot);
      }
      btn.addEventListener("click", function () { select(a._key); });
      li.appendChild(btn);
      list.appendChild(li);
    });
    $("count").textContent = String(data.apps.length);
  }

  function renderStatus() {
    var dirty = isDirty();
    var status = $("status");
    status.classList.toggle("is-dirty", dirty);
    status.textContent = busy ? "Сохранение…" : dirty ? "Есть несохранённые изменения" : "Все изменения сохранены";
    $("save").disabled = !dirty || busy;
    $("discard").disabled = !dirty || busy;
  }

  function fillCategories(a) {
    var sel = $("f-cat");
    sel.textContent = "";
    Object.keys(data.categories).forEach(function (k) {
      var o = el("option", null, data.categories[k]);
      o.value = k;
      sel.appendChild(o);
    });
    if (a.cat && !data.categories[a.cat]) {
      var unknown = el("option", null, a.cat);
      unknown.value = a.cat;
      sel.appendChild(unknown);
    }
    var add = el("option", null, "+ Новая категория…");
    add.value = "__new";
    sel.appendChild(add);
    sel.value = a.cat;
  }

  function fillGlyphs(a) {
    var sel = $("f-glyph");
    if (!sel.options.length) {
      Object.keys(window.OWI_GLYPHS).forEach(function (k) {
        var o = el("option", null, k);
        o.value = k;
        sel.appendChild(o);
      });
    }
    sel.value = window.OWI_GLYPHS[a.glyph] ? a.glyph : "grid";
  }

  function renderEditor() {
    var a = current();
    $("form").hidden = !a;
    $("editor-empty").hidden = !!a;
    if (!a) return;
    $("f-name").value = a.name;
    $("f-id").value = a.id;
    $("f-id").readOnly = !!a._persisted;
    $("f-id").title = a._persisted ? "ID сохранённого приложения не меняется: на него ссылаются файлы" : "";
    fillCategories(a);
    $("f-site").value = a.site || "";
    fillGlyphs(a);
    $("f-c1").value = a.colors[0];
    $("f-c2").value = a.colors[1];
    renderTile($("tile"), a, 44);
    $("icon-clear").disabled = !a.icon && !iconPreview[a._key];
    var i = data.apps.indexOf(a);
    $("up").disabled = i <= 0;
    $("down").disabled = i >= data.apps.length - 1;
    renderIpa();
  }

  function renderIpa() {
    var a = current();
    if (!a) return;
    var cur = $("ipa-current");
    cur.textContent = "";
    if (a.ipa) {
      var parts = [];
      if (a.ipa.version) parts.push("Версия " + a.ipa.version);
      if (a.ipa.size) parts.push(formatSize(a.ipa.size));
      if (a.ipa.updated) parts.push("загружен " + formatDate(a.ipa.updated));
      cur.appendChild(document.createTextNode(parts.join(" · ") + ". "));
      var link = el("a", null, "Скачать");
      link.href = a.ipa.url;
      cur.appendChild(link);
      cur.appendChild(el("br"));
      var rm = el("button", "btn-danger btn btn--sm", "Убрать .ipa с сайта");
      rm.type = "button";
      rm.addEventListener("click", removeIpa);
      cur.appendChild(rm);
    } else if (ipaRemovals[a._key]) {
      cur.textContent = ".ipa будет удалён после сохранения.";
    } else {
      cur.textContent = "Файл ещё не загружен. На сайте у приложения только ссылка на официальный сайт.";
    }

    $("ipa-locked").hidden = !!a._persisted;
    $("ipa-upload").hidden = !a._persisted;

    var mine = upload && upload.key === a._key;
    var running = upload && upload.state === "run";
    var drop = $("drop");
    drop.classList.toggle("has-file", !!ipaFile);
    $("drop-text").textContent = ipaFile ? ipaFile.name + " · " + formatSize(ipaFile.size) : "Перетащите .ipa сюда или нажмите, чтобы выбрать";
    $("ipa-file").disabled = !!running;
    $("ipa-version").disabled = !!running;
    var send = $("ipa-send");
    send.disabled = !ipaFile || !!running;
    send.textContent = running && !mine ? "Идёт другая загрузка…" : a.ipa ? "Заменить .ipa" : "Загрузить на сайт";

    var progress = $("progress");
    progress.hidden = !mine;
    if (mine) {
      progress.classList.toggle("is-indeterminate", upload.frac == null);
      $("progress-fill").style.width = upload.frac == null ? "" : Math.round(upload.frac * 100) + "%";
      var text = $("progress-text");
      text.textContent = upload.text;
      if (upload.link) {
        var l = el("a", null, "Открыть в GitHub Actions");
        l.href = upload.link;
        l.target = "_blank";
        l.rel = "noopener";
        text.appendChild(l);
      }
    }
  }

  function renderAll() {
    renderList();
    renderEditor();
    renderStatus();
  }

  function touched(listToo) {
    if (listToo !== false) renderList();
    renderStatus();
  }

  function select(key) {
    if (key !== selectedKey) {
      ipaFile = null;
      $("ipa-file").value = "";
      $("ipa-version").value = "";
    }
    selectedKey = key;
    renderList();
    renderEditor();
  }

  // ---------- Editing ----------

  function bindForm() {
    $("f-name").addEventListener("input", function (e) {
      var a = current();
      a.name = e.target.value;
      if (a._autoId) {
        a.id = uniqueId(slug(a.name), a._key);
        $("f-id").value = a.id;
      }
      touched();
    });

    $("f-id").addEventListener("input", function (e) {
      var a = current();
      if (a._persisted) return;
      a._autoId = false;
      a.id = e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "");
      e.target.value = a.id;
      touched();
    });

    $("f-cat").addEventListener("change", function (e) {
      var a = current();
      if (e.target.value === "__new") {
        var label = (prompt("Название новой категории:") || "").trim();
        if (label) {
          var key = slug(label) || "cat";
          var k = key, n = 2;
          while (data.categories[k] && data.categories[k] !== label) k = key + "-" + n++;
          data.categories[k] = label;
          a.cat = k;
        }
        fillCategories(a);
      } else {
        a.cat = e.target.value;
      }
      touched();
    });

    $("f-site").addEventListener("input", function (e) {
      current().site = e.target.value.trim() || null;
      touched(false);
    });

    $("f-glyph").addEventListener("change", function (e) {
      current().glyph = e.target.value;
      renderTile($("tile"), current(), 44);
      touched();
    });

    [["f-c1", 0], ["f-c2", 1]].forEach(function (pair) {
      $(pair[0]).addEventListener("input", function (e) {
        var a = current();
        a.colors[pair[1]] = e.target.value.toUpperCase();
        renderTile($("tile"), a, 44);
        touched();
      });
    });

    $("icon-file").addEventListener("change", function (e) {
      var file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      var a = current();
      squareIcon(file).then(function (dataUrl) {
        pendingIcons[a._key] = dataUrl.slice(dataUrl.indexOf(",") + 1);
        iconPreview[a._key] = dataUrl;
        renderEditor();
        touched();
      }, function () { toast("Не удалось открыть картинку.", "error"); });
    });

    $("icon-clear").addEventListener("click", function () {
      var a = current();
      a.icon = null;
      delete pendingIcons[a._key];
      delete iconPreview[a._key];
      renderEditor();
      touched();
    });

    $("up").addEventListener("click", function () { move(-1); });
    $("down").addEventListener("click", function () { move(1); });
    $("remove").addEventListener("click", removeApp);

    $("form").addEventListener("submit", function (e) { e.preventDefault(); });
  }

  function squareIcon(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var s = Math.min(img.naturalWidth, img.naturalHeight);
        var canvas = document.createElement("canvas");
        canvas.width = canvas.height = 256;
        var ctx = canvas.getContext("2d");
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, 256, 256);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL("image/png"));
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(); };
      img.src = url;
    });
  }

  function move(dir) {
    var a = current();
    var i = data.apps.indexOf(a);
    var j = i + dir;
    if (j < 0 || j >= data.apps.length) return;
    data.apps[i] = data.apps[j];
    data.apps[j] = a;
    renderEditor();
    touched();
  }

  function addApp() {
    var key = "k" + keySeq++;
    var a = {
      _key: key,
      _persisted: false,
      _autoId: true,
      id: "",
      name: "",
      cat: Object.keys(data.categories)[0] || "other",
      glyph: "grid",
      colors: DEFAULT_COLORS.slice(),
      site: null,
      icon: null,
      ipa: null
    };
    a.id = uniqueId("app", key);
    data.apps.unshift(a);
    $("filter").value = "";
    select(key);
    touched();
    $("f-name").focus();
  }

  function removeApp() {
    var a = current();
    if (upload && upload.state === "run" && upload.key === a._key) {
      toast("Дождитесь окончания загрузки .ipa.", "error");
      return;
    }
    var msg = "Удалить «" + (a.name || a.id) + "» из каталога?";
    if (a.ipa) msg += " Его .ipa тоже удалится после сохранения.";
    if (!confirm(msg)) return;
    var i = data.apps.indexOf(a);
    data.apps.splice(i, 1);
    delete pendingIcons[a._key];
    var next = data.apps[Math.min(i, data.apps.length - 1)];
    select(next ? next._key : null);
    touched();
  }

  function removeIpa() {
    var a = current();
    if (!confirm("Убрать .ipa у «" + a.name + "»? Файл удалится после сохранения.")) return;
    a.ipa = null;
    ipaRemovals[a._key] = true;
    renderEditor();
    touched();
  }

  function discard() {
    if (!confirm("Отменить все несохранённые изменения?")) return;
    Object.keys(pendingIcons).forEach(function (k) { delete iconPreview[k]; });
    pendingIcons = {};
    ipaRemovals = {};
    data = clone(saved);
    if (!current()) selectedKey = data.apps[0] ? data.apps[0]._key : null;
    renderAll();
  }

  // ---------- Saving ----------

  function validate() {
    var seen = {};
    for (var i = 0; i < data.apps.length; i++) {
      var a = data.apps[i];
      var problem = null;
      if (!a.name.trim()) problem = "Укажите название.";
      else if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(a.id)) problem = "ID: только латиница, цифры и дефис.";
      else if (seen[a.id]) problem = "ID «" + a.id + "» уже занят.";
      else if (a.site && !/^https?:\/\/\S+$/i.test(a.site)) problem = "Сайт должен начинаться с https://";
      if (problem) {
        select(a._key);
        toast((a.name || a.id) + ": " + problem, "error");
        return false;
      }
      seen[a.id] = true;
      a.name = a.name.trim();
    }
    return true;
  }

  function commitMessage(remote) {
    var before = {};
    remote.apps.forEach(function (a) { before[a.id] = a; });
    var changes = [];
    data.apps.forEach(function (a) {
      if (!before[a.id]) changes.push("add " + a.name);
      else if (appDirty(a)) changes.push("edit " + a.name);
    });
    remote.apps.forEach(function (r) {
      if (!data.apps.some(function (a) { return a.id === r.id; })) changes.push("remove " + r.name);
    });
    var head = changes.slice(0, 3).join(", ") + (changes.length > 3 ? " and " + (changes.length - 3) + " more" : "");
    return "Site: " + (head || "update catalog") + "\n\nEdited in the admin panel.";
  }

  function iconPaths(apps) {
    var set = {};
    apps.forEach(function (a) {
      var p = stripQuery(a.icon);
      if (p.indexOf(ICON_DIR) === 0) set["site/" + p] = true;
    });
    return set;
  }

  // Builds the new catalog on top of the latest remote one. IPA info always comes from the remote
  // copy, because the publish workflow can update it at any time.
  function buildCommit(head, remote) {
    var remoteById = {};
    remote.apps.forEach(function (a) { remoteById[a.id] = a; });
    var version = Date.now().toString(36);
    var out = clone(data);
    var iconUploads = [];
    out.apps.forEach(function (a) {
      var r = remoteById[a.id];
      a.ipa = ipaRemovals[a._key] ? null : r ? (r.ipa || null) : (a.ipa || null);
      if (pendingIcons[a._key]) {
        a.icon = ICON_DIR + a.id + ".png?v=" + version;
        iconUploads.push({ path: "site/" + ICON_DIR + a.id + ".png", b64: pendingIcons[a._key] });
      }
    });

    var keepFiles = {};
    out.apps.forEach(function (a) { if (a.ipa && a.ipa.file) keepFiles[a.ipa.file] = true; });
    var dropAssets = remote.apps
      .filter(function (r) { return r.ipa && r.ipa.file && !keepFiles[r.ipa.file]; })
      .map(function (r) { return r.ipa.file; });

    var used = iconPaths(out.apps);
    var unused = Object.keys(iconPaths(remote.apps)).filter(function (p) { return !used[p]; });

    var listing = unused.length
      ? api("GET", "/repos/" + REPO + "/contents/site/" + ICON_DIR.replace(/\/$/, "") + "?ref=" + head.commit)
          .then(function (files) { return files.map(function (f) { return f.path; }); }, function () { return []; })
      : Promise.resolve([]);

    return listing.then(function (existing) {
      var deletes = unused.filter(function (p) { return existing.indexOf(p) >= 0; });
      var blobs = [createBlob(utf8ToB64(catalogJson(out)))].concat(iconUploads.map(function (u) { return createBlob(u.b64); }));
      return Promise.all(blobs).then(function (shas) {
        var entries = [{ path: DATA_PATH, mode: "100644", type: "blob", sha: shas[0] }];
        iconUploads.forEach(function (u, i) { entries.push({ path: u.path, mode: "100644", type: "blob", sha: shas[i + 1] }); });
        deletes.forEach(function (p) { entries.push({ path: p, mode: "100644", type: "blob", sha: null }); });
        return { out: out, entries: entries, dropAssets: dropAssets };
      });
    });
  }

  function save() {
    if (busy || !isDirty() || !validate()) return;
    busy = true;
    renderStatus();

    function attempt(n) {
      return getHead().then(function (head) {
        return readCatalog(head.commit).then(function (remote) {
          var message = commitMessage(remote);
          return buildCommit(head, remote).then(function (built) {
            return createCommit(head, built.entries, message).then(function (commit) {
              return api("PATCH", "/repos/" + REPO + "/git/refs/heads/" + BRANCH, { sha: commit.sha, force: false });
            }).then(function () { return built; });
          });
        });
      }).catch(function (e) {
        // 422: main moved while we were saving (e.g. an IPA was just published). Rebuild on top of it.
        if (e.status === 422 && n < 3) return sleep(1000).then(function () { return attempt(n + 1); });
        throw e;
      });
    }

    attempt(1).then(function (built) {
      built.out.apps.forEach(function (a) { a._persisted = true; a._autoId = false; });
      data = built.out;
      saved = clone(data);
      pendingIcons = {};
      ipaRemovals = {};
      busy = false;
      renderAll();
      toast("Сохранено. Сайт обновится через 1–2 минуты.", "ok");
      return deleteReleaseAssets(built.dropAssets);
    }).catch(function (e) {
      busy = false;
      renderStatus();
      toast("Не сохранилось: " + e.message, "error");
    });
  }

  // ---------- IPA upload ----------

  function setUpload(frac, text, link) {
    upload.frac = frac;
    upload.text = text;
    if (link !== undefined) upload.link = link;
    renderIpa();
  }

  function pickIpa(file) {
    if (!file) return;
    if (!/\.ipa$/i.test(file.name)) {
      toast("Нужен файл с расширением .ipa", "error");
      return;
    }
    if (file.size > MAX_IPA) {
      toast("Файл больше 2 ГБ: GitHub не примет его в релиз.", "error");
      return;
    }
    if (upload && upload.state !== "run") upload = null;
    ipaFile = file;
    renderIpa();
  }

  function sendIpa() {
    var a = current();
    if (!a || !ipaFile || !a._persisted || (upload && upload.state === "run")) return;
    var file = ipaFile;
    var appId = a.id;
    var key = a._key;
    var version = $("ipa-version").value.trim();
    var parts = Math.max(1, Math.ceil(file.size / CHUNK_SIZE));
    var branch = "ipa-upload/" + appId + "-" + Date.now();
    var entries = [];
    var head;

    upload = { key: key, frac: 0, text: "Подготовка…", link: null, state: "run" };
    renderIpa();

    function sendPart(i) {
      if (i >= parts) return Promise.resolve();
      var start = i * CHUNK_SIZE;
      var end = Math.min(file.size, start + CHUNK_SIZE);
      return blobToB64(file.slice(start, end)).then(function (b64) {
        return withRetry(function () {
          return postBlob(b64, function (f) {
            var sent = start + (end - start) * f;
            setUpload(sent / file.size, "Отправка: " + formatSize(sent) + " из " + formatSize(file.size));
          });
        }, 3);
      }).then(function (sha) {
        entries.push({ path: ".owi-upload/part-" + String(i).padStart(4, "0"), mode: "100644", type: "blob", sha: sha });
        return sendPart(i + 1);
      });
    }

    getHead().then(function (h) {
      head = h;
      return sendPart(0);
    }).then(function () {
      setUpload(null, "Создаю временную ветку…");
      var meta = { id: appId, size: file.size, name: file.name, version: version };
      return createBlob(utf8ToB64(JSON.stringify(meta)));
    }).then(function (metaSha) {
      entries.push({ path: ".owi-upload/meta.json", mode: "100644", type: "blob", sha: metaSha });
      return createCommit(head, entries, "Upload " + appId + " IPA");
    }).then(function (commit) {
      return api("POST", "/repos/" + REPO + "/git/refs", { ref: "refs/heads/" + branch, sha: commit.sha });
    }).then(function () {
      ipaFile = null;
      $("ipa-file").value = "";
      return watchRun(branch, key, appId);
    }).catch(function (e) {
      upload.state = "error";
      setUpload(0, "Ошибка: " + e.message);
      toast("Загрузка .ipa не удалась: " + e.message, "error");
    });
  }

  function watchRun(branch, key, appId) {
    var actionsUrl = "https://github.com/" + REPO + "/actions/workflows/ipa-upload.yml";
    var deadline = Date.now() + 30 * 60 * 1000;
    setUpload(null, "Файл отправлен. Жду GitHub Actions…", actionsUrl);

    function poll() {
      if (Date.now() > deadline) {
        upload.state = "done";
        setUpload(1, "Публикация идёт дольше обычного. Проверьте статус в GitHub Actions.", actionsUrl);
        return Promise.resolve();
      }
      return sleep(5000).then(function () {
        return api("GET", "/repos/" + REPO + "/actions/runs?branch=" + encodeURIComponent(branch) + "&per_page=1");
      }).then(function (res) {
        var run = res.workflow_runs && res.workflow_runs[0];
        if (!run) return poll();
        if (run.status !== "completed") {
          setUpload(null, run.status === "queued" ? "В очереди GitHub Actions…" : "Публикую .ipa…", run.html_url);
          return poll();
        }
        if (run.conclusion !== "success") throw new Error("публикация завершилась с ошибкой (" + run.conclusion + ")");
        return refreshIpa(key, appId).then(function () {
          upload.state = "done";
          setUpload(1, "Готово! .ipa появится на сайте через минуту.", run.html_url);
          toast(".ipa опубликован.", "ok");
        });
      }, function (e) {
        // A token without Actions access cannot watch the run; the workflow still publishes the IPA.
        if (e.status === 403 || e.status === 404) {
          upload.state = "done";
          setUpload(1, "Файл отправлен. Через 2–3 минуты .ipa появится на сайте. Перезагрузите панель позже.", actionsUrl);
          return;
        }
        return poll();
      });
    }

    return poll();
  }

  function refreshIpa(key, appId) {
    return getHead().then(function (head) { return readCatalog(head.commit); }).then(function (remote) {
      var r = remote.apps.find(function (x) { return x.id === appId; });
      [data, saved].forEach(function (d) {
        var a = d.apps.find(function (x) { return x._key === key; });
        if (a && r) a.ipa = r.ipa || null;
      });
      delete ipaRemovals[key];
      renderAll();
    });
  }

  function bindIpa() {
    $("ipa-file").addEventListener("change", function (e) { pickIpa(e.target.files[0]); });
    $("ipa-send").addEventListener("click", sendIpa);
    var drop = $("drop");
    ["dragenter", "dragover"].forEach(function (t) {
      drop.addEventListener(t, function (e) {
        e.preventDefault();
        drop.classList.add("is-over");
      });
    });
    ["dragleave", "drop"].forEach(function (t) {
      drop.addEventListener(t, function () { drop.classList.remove("is-over"); });
    });
    drop.addEventListener("drop", function (e) {
      e.preventDefault();
      if (upload && upload.state === "run") return;
      pickIpa(e.dataTransfer.files[0]);
    });
  }

  // ---------- Session ----------

  function loadCatalog() {
    $("status").textContent = "Загрузка…";
    return getHead().then(function (head) { return readCatalog(head.commit); }).then(function (remote) {
      data = adopt(remote);
      saved = clone(data);
      selectedKey = data.apps[0] ? data.apps[0]._key : null;
      renderAll();
    });
  }

  function storedToken() {
    return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || "";
  }

  function forgetToken() {
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
  }

  function signIn(t, remember) {
    token = t;
    return api("GET", "/repos/" + REPO).then(function (repo) {
      if (repo.permissions && !repo.permissions.push) throw new Error("У этого аккаунта нет прав на запись в " + REPO + ".");
      forgetToken();
      (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, t);
      $("login").hidden = true;
      $("panel").hidden = false;
      $("logout").hidden = false;
      return loadCatalog();
    });
  }

  function signOut() {
    if (isDirty() && !confirm("Есть несохранённые изменения. Всё равно выйти?")) return;
    forgetToken();
    location.reload();
  }

  function init() {
    var repoLink = $("repo-link");
    repoLink.textContent = REPO;
    repoLink.href = "https://github.com/" + REPO;

    $("login-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var btn = $("login-btn");
      var err = $("login-error");
      err.hidden = true;
      btn.disabled = true;
      signIn($("token").value.trim(), $("remember").checked).catch(function (ex) {
        token = "";
        $("login").hidden = false;
        $("panel").hidden = true;
        err.textContent = ex.message;
        err.hidden = false;
      }).then(function () { btn.disabled = false; });
    });

    $("logout").addEventListener("click", signOut);
    $("add").addEventListener("click", addApp);
    $("save").addEventListener("click", save);
    $("discard").addEventListener("click", discard);
    $("filter").addEventListener("input", renderList);
    bindForm();
    bindIpa();

    document.addEventListener("keydown", function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s" && data) {
        e.preventDefault();
        save();
      }
    });

    window.addEventListener("beforeunload", function (e) {
      if (isDirty() || (upload && upload.state === "run")) {
        e.preventDefault();
        e.returnValue = "";
      }
    });

    var t = storedToken();
    if (t) {
      signIn(t, !!localStorage.getItem(TOKEN_KEY)).catch(function (ex) {
        if (ex.status === 401) forgetToken();
        token = "";
        $("login").hidden = false;
        $("panel").hidden = true;
        $("logout").hidden = true;
        $("login-error").textContent = ex.message;
        $("login-error").hidden = false;
      });
    }
  }

  init();
})();
