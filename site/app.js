// OwiStore site: catalog data, category filter and search.
(function () {
  "use strict";

  var OWISTORE_IPA = "https://github.com/CalihandlyYT/OwiStore/releases/download/nightly/OwiStore.ipa";

  var CATEGORIES = {
    all: "Все",
    social: "Соцсети",
    media: "Видео и музыка",
    shop: "Покупки",
    bank: "Банки"
  };

  // [name, category, glyph, gradient "from,to", official site]
  var SERVICES = [
    ["TikTok", "social", "note", "#FF3D7F,#7C3AED", "https://www.tiktok.com/download"],
    ["Avito", "shop", "tag", "#22C55E,#0EA5E9", "https://www.avito.ru/apps"],
    ["MAX", "social", "chat", "#6366F1,#A855F7", "https://max.ru"],
    ["Spotify", "media", "bars", "#10B981,#065F46", "https://www.spotify.com/download/"],
    ["YouTube Music", "media", "play", "#F43F5E,#9F1239", "https://music.youtube.com"],
    ["VK", "social", "bubbles", "#3B82F6,#1D4ED8", "https://vk.com"],
    ["VK Видео", "media", "camera", "#0EA5E9,#4F46E5", "https://vkvideo.ru"],
    ["VK Музыка", "media", "headphones", "#8B5CF6,#EC4899", "https://vk.com/music"],
    ["Юла", "shop", "bag", "#F97316,#E11D48", "https://youla.ru"],
    ["Одноклассники", "social", "users", "#F59E0B,#EA580C", "https://ok.ru"],
    ["Дзен", "social", "feed", "#3F3F46,#18181B", "https://dzen.ru"],
    ["Альфа-Банк", "bank", "bank", "#EF4444,#991B1B", "https://alfabank.ru"],
    ["СберБанк Онлайн", "bank", "shield", "#22C55E,#15803D", "https://www.sberbank.ru"],
    ["Т-Банк", "bank", "card", "#EAB308,#92400E", "https://www.tbank.ru"],
    ["МТС Банк", "bank", "chart", "#06B6D4,#0E7490", "https://www.mtsbank.ru"],
    ["Газпромбанк", "bank", "pie", "#2563EB,#1E3A8A", "https://www.gazprombank.ru"],
    ["ЮMoney", "bank", "wallet", "#A855F7,#5B21B6", "https://yoomoney.ru"],
    ["ВТБ", "bank", "vault", "#3B82F6,#0F172A", "https://www.vtb.ru"]
  ];

  var GLYPHS = {
    note: '<path d="M9 18V5l10-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="16" cy="16" r="3"/>',
    tag: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
    chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01"/>',
    bars: '<path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4"/>',
    play: '<circle cx="12" cy="12" r="9"/><path d="M10 8.5v7l6-3.5z"/>',
    bubbles: '<path d="M17 8h2a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-1v3l-3-3h-4a2 2 0 0 1-2-2v-1"/><path d="M3 5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H8l-3 3v-3a2 2 0 0 1-2-2z"/>',
    camera: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3"/>',
    headphones: '<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1v-6h3zM3 19a2 2 0 0 0 2 2h1v-6H3z"/>',
    bag: '<path d="M6 7h12l1 13H5z"/><path d="M9 7a3 3 0 0 1 6 0"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
    feed: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 13h8M8 17h5"/>',
    bank: '<path d="M3 10 12 4l9 6"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>',
    shield: '<path d="M12 3 4 6v6c0 4.5 3.4 8.2 8 9 4.6-.8 8-4.5 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
    card: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3 10h18M7 15h3"/>',
    chart: '<path d="M4 20V4M4 20h16"/><path d="m8 15 4-4 3 3 5-6"/>',
    pie: '<path d="M12 3v9h9"/><path d="M20.5 15A9 9 0 1 1 9 3.5"/>',
    wallet: '<path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3"/><path d="M21 8h-5a4 4 0 0 0 0 8h5z"/>',
    vault: '<rect x="3" y="4" width="18" height="15" rx="2"/><circle cx="12" cy="11.5" r="3.5"/><path d="M7 19v2M17 19v2"/>'
  };

  var ICON_DOWNLOAD = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>';
  var ICON_EXTERNAL = '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';

  // OwiStore itself leads the catalog and is the only entry with install/IPA buttons.
  var APPS = [{
    name: "OwiStore",
    cat: "owi",
    catLabel: "Запуск приложений без установки",
    img: "assets/logo.png",
    featured: true,
    actions: [
      { label: "Установить", href: "sidestore://install?url=" + encodeURIComponent(OWISTORE_IPA), primary: true, icon: ICON_DOWNLOAD },
      { label: "Скачать IPA", href: OWISTORE_IPA, primary: false }
    ]
  }].concat(SERVICES.map(function (s) {
    var colors = s[3].split(",");
    return {
      name: s[0],
      cat: s[1],
      catLabel: CATEGORIES[s[1]],
      glyph: s[2],
      bg: "linear-gradient(135deg," + colors[0] + "," + colors[1] + ")",
      actions: [
        { label: "Официальный сайт", short: "Сайт", href: s[4], primary: false, external: true, icon: ICON_EXTERNAL }
      ]
    };
  }));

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

  function renderCats() {
    cats.textContent = "";
    Object.keys(CATEGORIES).forEach(function (key) {
      var count = key === "all" ? APPS.length : APPS.filter(function (a) { return a.cat === key; }).length;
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

  function renderCard(app, index) {
    var card = el("article", "card app rise" + (app.featured ? " app--featured" : ""));
    card.style.animationDelay = index * 45 + "ms";

    var tile = el("div", "tile");
    if (app.img) {
      var img = el("img");
      img.src = app.img;
      img.alt = "";
      tile.appendChild(img);
    } else {
      tile.style.background = app.bg;
      tile.innerHTML = '<svg aria-hidden="true" width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + GLYPHS[app.glyph] + "</svg>";
    }
    card.appendChild(tile);

    var meta = el("div", "app__meta");
    meta.appendChild(el("h3", "app__name", app.name));
    meta.appendChild(el("span", "app__cat", app.catLabel));
    card.appendChild(meta);

    var actions = el("div", "app__actions");
    app.actions.forEach(function (a) {
      var link = el("a", "app__btn " + (a.primary ? "btn-primary" : "btn-ghost"));
      link.href = a.href;
      if (a.external) {
        link.target = "_blank";
        link.rel = "noopener";
      }
      if (a.icon) link.insertAdjacentHTML("beforeend", a.icon);
      if (a.short) {
        link.appendChild(el("span", "lbl-long", a.label));
        link.appendChild(el("span", "lbl-short", a.short));
      } else {
        link.appendChild(document.createTextNode(a.label));
      }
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

  renderCats();
  renderApps();
})();
