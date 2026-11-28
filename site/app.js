// OwiStore site: catalog loaded from apps.json, category filter and search.
(function () {
  "use strict";

  var ICON_EXTERNAL = '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
  var ICON_DOWNLOAD = '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 20h14"/></svg>';
  var ICON_INSTALL = '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M12 7v7M9 11l3 3 3-3"/></svg>';

  var CATEGORIES = { all: "Все" };
  var APPS = [];
  var state = { q: "", cat: "all" };
  var grid = document.getElementById("grid");
  var cats = document.getElementById("cats");
  var empty = document.getElementById("empty");
  var search = document.getElementById("search");

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function isHttp(url) {
    return typeof url === "string" && /^https?:\/\//i.test(url);
  }

  function formatSize(bytes) {
    if (!bytes) return "";
    var mb = bytes / 1048576;
    return mb >= 1024 ? (mb / 1024).toFixed(1).replace(".", ",") + " ГБ" : Math.max(1, Math.round(mb)) + " МБ";
  }

  function toApp(raw) {
    var colors = raw.colors && raw.colors.length === 2 ? raw.colors : ["#8B5CF6", "#EC4899"];
    var actions = [];
    var ipa = raw.ipa && isHttp(raw.ipa.url) ? raw.ipa : null;
    if (ipa) {
      actions.push({ label: "Установить", short: "Установить", title: "Установить в OwiStore", href: "livecontainer://install?url=" + encodeURIComponent(ipa.url), primary: true, icon: ICON_INSTALL });
      actions.push({ label: "Скачать .ipa", short: "IPA", href: ipa.url, download: true, icon: ICON_DOWNLOAD });
    }
    if (isHttp(raw.site)) {
      actions.push({ label: "Официальный сайт", short: "Сайт", href: raw.site, external: true, icon: ICON_EXTERNAL });
    }
    var info = [];
    if (ipa && ipa.version) info.push("v" + ipa.version);
    if (ipa && ipa.size) info.push(formatSize(ipa.size));
    return {
      name: String(raw.name || ""),
      cat: raw.cat,
      catLabel: CATEGORIES[raw.cat] || "",
      info: info.join(" · "),
      glyph: raw.glyph,
      bg: "linear-gradient(135deg," + colors[0] + "," + colors[1] + ")",
      img: raw.icon,
      actions: actions
    };
  }

  function renderCats() {
    cats.textContent = "";
    Object.keys(CATEGORIES).forEach(function (key) {
      var count = key === "all" ? APPS.length : APPS.filter(function (a) { return a.cat === key; }).length;
      if (key !== "all" && count === 0) return;
      var btn = el("button", "pill", CATEGORIES[key]);
      btn.type = "button";
      btn.setAttribute("aria-pressed", String(state.cat === key));
      btn.appendChild(el("span", "pill__count", String(count)));
      btn.addEventListener("click", function () {
        state.cat = key;
        renderCats();
        renderApps();
      });
      cats.appendChild(btn);
    });
  }

  function setGlyph(tile, app) {
    tile.style.background = app.bg;
    tile.innerHTML = window.OWI_glyphSvg(app.glyph, 36);
  }

  function renderCard(app, index) {
    var card = el("article", "card app rise");
    card.style.animationDelay = Math.min(index, 20) * 45 + "ms";

    var tile = el("div", "tile");
    if (app.img) {
      var img = el("img");
      img.src = app.img;
      img.alt = "";
      img.loading = "lazy";
      img.decoding = "async";
      img.addEventListener("error", function () { setGlyph(tile, app); });
      tile.appendChild(img);
    } else {
      setGlyph(tile, app);
    }
    card.appendChild(tile);

    var meta = el("div", "app__meta");
    meta.appendChild(el("h3", "app__name", app.name));
    meta.appendChild(el("span", "app__cat", app.catLabel));
    if (app.info) meta.appendChild(el("span", "app__info", app.info));
    card.appendChild(meta);

    var actions = el("div", "app__actions");
    app.actions.forEach(function (a) {
      var link = el("a", "app__btn " + (a.primary ? "btn-primary" : "btn-ghost"));
      link.href = a.href;
      if (a.external) {
        link.target = "_blank";
        link.rel = "noopener";
      }
      if (a.download) link.setAttribute("download", "");
      if (a.title) link.title = a.title;
      if (a.icon) link.insertAdjacentHTML("beforeend", a.icon);
      link.appendChild(el("span", "lbl-long", a.label));
      link.appendChild(el("span", "lbl-short", a.short));
      actions.appendChild(link);
    });
    card.appendChild(actions);
    return card;
  }

  function renderApps() {
    var q = state.q.toLowerCase().trim();
    var list = APPS.filter(function (a) {
      var inCat = state.cat === "all" || a.cat === state.cat;
      return inCat && (!q || a.name.toLowerCase().indexOf(q) >= 0);
    });
    grid.textContent = "";
    list.forEach(function (app, i) { grid.appendChild(renderCard(app, i)); });
    empty.hidden = list.length > 0;
  }

  search.addEventListener("input", function (e) {
    state.q = e.target.value;
    renderApps();
  });

  fetch("apps.json", { cache: "no-cache" })
    .then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    })
    .then(function (data) {
      Object.keys(data.categories || {}).forEach(function (k) { CATEGORIES[k] = data.categories[k]; });
      APPS = (data.apps || []).map(toApp);
      renderCats();
      renderApps();
    })
    .catch(function () {
      empty.textContent = "Не удалось загрузить каталог. Обновите страницу.";
      empty.hidden = false;
    });
})();
