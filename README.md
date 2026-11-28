<p align="center">
  <img src="Resources/Assets.xcassets/AppIcon.appiconset/AppIcon1024.png" width="160" alt="OwiStore icon">
</p>

<h1 align="center">OwiStore</h1>

<p align="center">
  Запускай приложения на iPhone без установки.<br>
  Run iOS apps without installing them.
</p>

---

## Что это

OwiStore — контейнер для iOS‑приложений: добавляешь `.ipa`, и приложение запускается внутри OwiStore,
без отдельной установки на устройство. Поэтому не упираешься в лимит из 3 приложений на бесплатном
аккаунте разработчика и не нужно переподписывать каждое приложение по отдельности.

Главное:

- установка из `.ipa`-файла или по ссылке;
- отдельные контейнеры данных (несколько аккаунтов одного приложения);
- режим без JIT (JIT-less) с сертификатом из SideStore/AltStore;
- твики, скрытые приложения, мультизадачность в окнах;
- новый интерфейс OwiStore: фирменная тема, hero‑панель с быстрыми действиями, новые карточки приложений.

## Установка

1. Открой вкладку **Actions** или **Releases** этого репозитория и скачай `OwiStore.ipa`
   (или `OwiStore+SideStore.ipa`, в котором SideStore уже встроен).
2. Установи IPA через [SideStore](https://sidestore.io) или AltStore.
3. В OwiStore открой **Настройки → JIT-less** и импортируй сертификат из SideStore/AltStore.
4. Нажми **Файл IPA** на главном экране и выбери приложение.

## Сборка

macOS не нужен: каждый пуш в `main` собирается в GitHub Actions (`.github/workflows/build.yml`),
готовые IPA выкладываются в релиз `nightly`.

Локально (на Mac с Xcode 27):

```sh
git clone --recurse-submodules <repo-url>
cd OwiStore
sh .github/prepare_dependencies.sh
open LiveContainer.xcodeproj   # схема LiveContainer
```

## Благодарности и лицензия

OwiStore — форк [LiveContainer](https://github.com/LiveContainer/LiveContainer)
(Duy Tran, Huge_Black и контрибьюторы). Движок запуска приложений взят оттуда; OwiStore меняет
оформление и брендинг. Внутренние имена (`LiveContainer.xcodeproj`, префикс `LC`, URL‑схема
`livecontainer://`) оставлены как есть: так проще подтягивать исправления из upstream.

Распространяется по лицензии **GNU AGPL‑3.0**, см. [LICENSE](LICENSE). Исходный код любой
опубликованной сборки должен оставаться открытым.

Не используй OwiStore для пиратства.
