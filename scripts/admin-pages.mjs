import { escapeHtml as html } from "./site-config.mjs";

const rubles = new Intl.NumberFormat("ru-RU");
const time = new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tomsk" });
const csrfField = token => `<input type="hidden" name="csrf" value="${html(token)}">`;
const errorMessage = error => error ? `<p class="admin-error" role="alert">${html(error)}</p>` : "";
const photoSrc = photo => html(photo.startsWith("static/") ? "/" + photo : photo);

function layout(title, content, session) {
  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>${html(title)} — AWA</title>
  <link rel="stylesheet" href="/static/css/site.css?v=4">
  <link rel="stylesheet" href="/static/css/admin.css?v=2">
</head>
<body class="admin">
  <header class="admin-header wrap">
    <a class="brand" href="/" aria-label="AWA — на сайт"><span class="brand-mark" aria-hidden="true"></span>AWA</a>
    ${session ? `<nav aria-label="Кабинет">
      <a href="/admin/">Автопарк</a>
      <a href="/admin/requests/">Заявки</a>
    </nav>
    <form action="/admin/logout" method="post">
      ${csrfField(session.csrf)}
      <button class="button button-outline" type="submit">Выйти</button>
    </form>` : ""}
  </header>
  <main class="wrap admin-content">${content}</main>
</body>
</html>`;
}

export function loginPage(error, username = "") {
  return layout("Вход в кабинет", `
    <div class="admin-panel admin-login">
      <h1>Вход в кабинет</h1>
      <form class="field-stack" method="post" action="/admin/login">
        ${errorMessage(error)}
        <label>Логин<input name="username" autocomplete="username" maxlength="128" value="${html(username)}" required></label>
        <label>Пароль<input name="password" type="password" autocomplete="current-password" maxlength="1024" required></label>
        <button class="button button-accent" type="submit">Войти</button>
      </form>
    </div>`);
}

export function catalogPage(records, session, saved) {
  const rows = records.map(({ id, car }) => `
    <li class="admin-car">
      <img src="${photoSrc(car.photo)}" alt="" loading="lazy">
      <div><h2>${html(car.name)}</h2><p>${html(car.category)} · ${car.visible === false ? "Скрыта" : "На сайте"}</p></div>
      <p class="admin-price">${rubles.format(car.pricePerDay ?? car.pricePerHour)} ₽ / ${car.pricePerDay == null ? "час" : "сутки"}</p>
      <a class="button button-outline" href="/admin/cars/${id}/" aria-label="Редактировать ${html(car.name)}">Редактировать</a>
    </li>`).join("");
  return layout("Управление автопарком", `
    <div class="admin-heading"><h1>Автопарк</h1><a class="button button-accent" href="/admin/cars/new/">Добавить авто</a></div>
    ${saved ? '<p class="admin-message" role="status">Карточка сохранена.</p>' : ""}
    ${rows ? `<ul class="admin-list">${rows}</ul>` : "<p>Добавьте первую карточку автомобиля.</p>"}`, session);
}

export function carPage({ id, car = {}, currentPhoto, categories, session, revision, error }) {
  const title = id ? "Редактировать авто" : "Добавить авто";
  return layout(title, `
    <a class="admin-back" href="/admin/">← Автопарк</a>
    <div class="admin-panel admin-editor">
      <h1>${title}</h1>
      <form class="field-stack" method="post" enctype="multipart/form-data">
        ${csrfField(session.csrf)}
        ${id ? `<input type="hidden" name="revision" value="${html(revision)}">` : ""}
        ${errorMessage(error)}
        <label>Название<input name="name" maxlength="100" value="${html(car.name)}" required></label>
        <label>Категория<input name="category" list="car-categories" maxlength="60" value="${html(car.category)}" required></label>
        <datalist id="car-categories">${categories.map(category => `<option value="${html(category)}"></option>`).join("")}</datalist>
        <div class="admin-prices">
          <label>Цена за сутки, ₽<input name="pricePerDay" type="number" step="1" min="1" max="99999999" value="${html(car.pricePerDay)}"></label>
          <label>Цена за час, ₽<input name="pricePerHour" type="number" step="1" min="1" max="99999999" value="${html(car.pricePerHour)}"></label>
        </div>
        <p>Укажите хотя бы одну цену. При двух тарифах на сайте показывается цена за сутки.</p>
        ${currentPhoto ? `<img class="admin-photo" src="${photoSrc(currentPhoto)}" alt="Текущее фото автомобиля">` : ""}
        <label>Ссылка на фото<input name="photo" maxlength="2048" placeholder="https://…" value="${html(car.photo)}"></label>
        <label>Или загрузите фото (до 5 МБ)<input type="file" name="image" accept="image/jpeg,image/png,image/webp,image/gif"></label>
        <label class="admin-check"><input type="checkbox" name="photoFit" ${car.photoFit === "contain" ? "checked" : ""}>Показывать фото целиком</label>
        <label class="admin-check"><input type="checkbox" name="visible" ${car.visible !== false ? "checked" : ""}>Показывать на сайте</label>
        <button class="button button-accent" type="submit">Сохранить</button>
      </form>
    </div>`, session);
}

export function requestsPage(requests, session, older, before) {
  return layout("Заявки", `
    <div class="admin-heading"><h1>Заявки</h1></div>
    ${requests.length ? `<ul class="admin-list">${requests.map(request => `
      <li class="admin-request">
        <h2>${html(request.name)}</h2>
        <a href="tel:${html(request.phone)}">${html(request.phone)}</a>
        <time datetime="${html(request.created_at)}">${time.format(new Date(request.created_at))}</time>
      </li>`).join("")}</ul>` : "<p>Заявок пока нет.</p>"}
    ${older ? `<a class="admin-back" href="?before=${requests.at(-1).id}">Более ранние заявки →</a>` : ""}
    ${before ? '<a class="admin-back" href="/admin/requests/">К новым заявкам</a>' : ""}`, session);
}
