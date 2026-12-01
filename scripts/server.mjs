import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { isIP } from "node:net";
import { dirname, extname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { carPage, catalogPage, loginPage, requestsPage } from "./admin-pages.mjs";
import { normalizePhone, readText, renderSite, root, setting } from "./site-config.mjs";

const username = setting("ADMIN_LOGIN").trim() || "admin";
const password = setting("ADMIN_PASSWORD");
if (password.length < 12 || password.length > 1024 || username.length > 128) {
  throw new Error("Задайте ADMIN_PASSWORD длиной от 12 до 1024 символов в окружении или в .env.");
}

const onRailway = Boolean(process.env.RAILWAY_ENVIRONMENT_ID);
const railwayDomain = onRailway ? process.env.RAILWAY_PUBLIC_DOMAIN : "";
const publicOrigin = (setting("PUBLIC_ORIGIN").trim() || (railwayDomain ? "https://" + railwayDomain : "")).replace(/\/$/, "");
if (onRailway && !publicOrigin) {
  throw new Error("Добавьте публичный домен Railway или задайте PUBLIC_ORIGIN.");
}
if (publicOrigin && (!publicOrigin.startsWith("https://") || URL.parse(publicOrigin)?.origin !== publicOrigin)) {
  throw new Error("PUBLIC_ORIGIN должен быть внешним HTTPS-адресом без пути.");
}
const volumeMount = onRailway ? process.env.RAILWAY_VOLUME_MOUNT_PATH : "";
if (onRailway && !volumeMount) {
  throw new Error("Подключите том Railway для каталога и заявок.");
}
const port = Number(setting("PORT") || 3000);
const host = setting("HOST") || (onRailway ? "0.0.0.0" : "127.0.0.1");
const page = await renderSite({ requests: true });
const databasePath = setting("AWA_DB_PATH") || (volumeMount
  ? resolve(volumeMount, "awa.sqlite3")
  : fileURLToPath(new URL("data/awa.sqlite3", root)));
if (databasePath !== ":memory:") await mkdir(dirname(resolve(databasePath)), { recursive: true, mode: 0o700 });
const db = new DatabaseSync(databasePath);
db.exec(`
  PRAGMA busy_timeout = 5000;
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS cars (id INTEGER PRIMARY KEY, detail TEXT NOT NULL, image BLOB, image_type TEXT, revision INTEGER NOT NULL DEFAULT 1);
  CREATE TABLE IF NOT EXISTS catalog_seed (id INTEGER PRIMARY KEY);
  CREATE TABLE IF NOT EXISTS requests (id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL, created_at TEXT NOT NULL, request_key TEXT UNIQUE);
`);

if (!db.prepare("SELECT 1 FROM catalog_seed WHERE id = 1").get()) {
  const seed = JSON.parse(await readText("cars.json"));
  db.exec("BEGIN IMMEDIATE");
  try {
    if (db.prepare("INSERT OR IGNORE INTO catalog_seed VALUES (1)").run().changes) {
      const insert = db.prepare("INSERT INTO cars (detail) VALUES (?)");
      for (const car of seed) insert.run(JSON.stringify(car));
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

const listCars = db.prepare("SELECT id, detail FROM cars ORDER BY id");
const findCar = db.prepare("SELECT detail, image_type, revision FROM cars WHERE id = ?");
const createCar = db.prepare("INSERT INTO cars (detail, image, image_type) VALUES (?, ?, ?)");
const updateCar = db.prepare("UPDATE cars SET detail = ?, image = ?, image_type = ?, revision = revision + 1 WHERE id = ? AND revision = ?");
const updateDetails = db.prepare("UPDATE cars SET detail = ?, revision = revision + 1 WHERE id = ? AND revision = ?");
const findImage = db.prepare("SELECT detail, image, image_type FROM cars WHERE id = ?");
const addRequest = db.prepare("INSERT INTO requests (name, phone, created_at, request_key) VALUES (?, ?, ?, ?) ON CONFLICT(request_key) DO NOTHING");
const listRequests = db.prepare("SELECT id, name, phone, created_at FROM requests WHERE id < ? ORDER BY id DESC LIMIT 51");

const sessionLifetime = 8 * 60 * 60 * 1000;
const sessionCookie = publicOrigin ? "__Host-awa_session" : "awa_session";
const sessions = new Map();
const loginAttempts = new Map();
const requestAttempts = new Map();
const fingerprint = value => createHash("sha256").update(value).digest();
const usernameHash = fingerprint(username);
const passwordHash = fingerprint(password);
const token = () => randomBytes(32).toString("base64url");
const maxImageBytes = 5 * 1024 * 1024;
const carRoute = /^\/admin\/cars\/(new|[1-9]\d{0,14})\/$/;
const mediaRoute = /^\/media\/([1-9]\d{0,14})$/;
const staticPhoto = /^static\/img\/[a-z\d][a-z\d._-]*\.(?:webp|jpe?g|png|gif)$/i;
const staticAsset = /^\/static\/(css|js|img|fonts)\/[a-z\d][a-z\d._-]*$/i;
const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".woff2": "font/woff2",
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function reply(res, status, body, type = "text/plain; charset=utf-8") {
  res.writeHead(status, { "Content-Type": type });
  res.end(body);
}

function html(res, page, status = 200) {
  reply(res, status, page, "text/html; charset=utf-8");
}

function json(res, status, value) {
  reply(res, status, JSON.stringify(value), "application/json; charset=utf-8");
}

function redirect(res, location) {
  res.writeHead(303, { Location: location });
  res.end();
}

function cookie(value, maxAge) {
  return `${sessionCookie}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${publicOrigin ? "; Secure" : ""}`;
}

function sessionFor(req) {
  const pair = req.headers.cookie?.split(/;\s*/).find(value => value.startsWith(sessionCookie + "="));
  const id = pair?.slice(sessionCookie.length + 1);
  const session = sessions.get(id);
  return session?.expires > Date.now() ? { id, ...session } : null;
}

const cleanup = setInterval(() => {
  for (const store of [sessions, loginAttempts, requestAttempts]) {
    for (const [key, record] of store) {
      if (record.expires <= Date.now()) store.delete(key);
    }
  }
}, 60_000);
cleanup.unref();

function clientAddress(req) {
  const address = req.socket.remoteAddress;
  const proxyIp = req.headers["x-real-ip"];
  const localProxy = publicOrigin && host === "127.0.0.1" && address === host;
  const railwayProxy = onRailway && req.headers["x-railway-edge"] && req.headers["x-forwarded-proto"] === "https";
  return (localProxy || railwayProxy) && typeof proxyIp === "string" && isIP(proxyIp) ? proxyIp : address;
}

function limited(store, key, max, lifetime) {
  let record = store.get(key);
  if (!record || record.expires <= Date.now()) {
    if (store.size >= 10_000 && !record) return true;
    record = { count: 0, expires: Date.now() + lifetime };
    store.set(key, record);
  }
  record.count += 1;
  return record.count > max;
}

async function formData(req, multipart = false) {
  const contentType = req.headers["content-type"] || "";
  const expected = multipart ? "multipart/form-data" : "application/x-www-form-urlencoded";
  if (contentType.split(";", 1)[0].trim().toLowerCase() !== expected) {
    throw new HttpError(415, "Отправьте данные через форму на сайте.");
  }

  const limit = multipart ? maxImageBytes + 16 * 1024 : 8 * 1024;
  const tooLarge = () => new HttpError(413, multipart ? "Допустимый размер фото — до 5 МБ." : "Данные формы слишком длинные.");
  if (Number(req.headers["content-length"]) > limit) throw tooLarge();
  const chunks = [];
  let length = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > limit) throw tooLarge();
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks, length);
  if (!multipart) return new URLSearchParams(bytes.toString("utf8"));
  try {
    return await new Response(bytes, { headers: { "Content-Type": contentType } }).formData();
  } catch {
    throw new HttpError(400, "Не удалось прочитать данные формы.");
  }
}

function field(form, key) {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
}

function requireCsrf(form, session) {
  if (field(form, "csrf") !== session.csrf) {
    throw new HttpError(403, "Обновите страницу и повторите действие.");
  }
}

function carFields(form) {
  return {
    name: field(form, "name").trim(),
    category: field(form, "category").trim(),
    pricePerDay: field(form, "pricePerDay").trim(),
    pricePerHour: field(form, "pricePerHour").trim(),
    photo: field(form, "photo").trim(),
    photoFit: form.has("photoFit") ? "contain" : "cover",
    visible: form.has("visible"),
  };
}

async function photoUrl(photo) {
  if (photo.length <= 2048) {
    const url = URL.parse(photo);
    if (url?.protocol === "https:" && !url.username && !url.password) return url.href;
    if (staticPhoto.test(photo) && (await stat(new URL(photo, root)).catch(() => null))?.isFile()) return photo;
  }
  throw new HttpError(400, "Загрузите фото или укажите HTTPS-ссылку на изображение.");
}

async function imageData(file) {
  if (typeof file === "string" || !file?.size) return null;
  if (file.size > maxImageBytes) throw new HttpError(413, "Допустимый размер фото — до 5 МБ.");
  const bytes = Buffer.from(await file.arrayBuffer());
  const signature = bytes.toString("hex", 0, 12);
  let type;
  if (signature.startsWith("ffd8ff")) type = "image/jpeg";
  if (signature.startsWith("89504e470d0a1a0a")) type = "image/png";
  if (/^474946383[79]61/.test(signature)) type = "image/gif";
  if (signature.startsWith("52494646") && signature.endsWith("57454250")) type = "image/webp";
  if (!type) throw new HttpError(400, "Загрузите изображение JPG, PNG, WebP или GIF.");
  return { bytes, type };
}

function validateCar(values) {
  if (!values.name || values.name.length > 100 || !values.category || values.category.length > 60) {
    throw new HttpError(400, "Укажите название и категорию автомобиля.");
  }
  const prices = [values.pricePerDay, values.pricePerHour].filter(Boolean);
  if (!prices.length || prices.some(price => !/^[1-9]\d{0,7}$/.test(price))) {
    throw new HttpError(400, "Укажите хотя бы одну цену целым числом от 1 до 99 999 999 ₽.");
  }
  return {
    ...values,
    pricePerDay: Number(values.pricePerDay) || undefined,
    pricePerHour: Number(values.pricePerHour) || undefined,
  };
}

function records() {
  return listCars.all().map(row => {
    const car = JSON.parse(row.detail);
    return { id: row.id, car: { ...car, photo: car.photo || "/media/" + row.id } };
  });
}

async function editCar(req, res, session, id) {
  const previous = id ? findCar.get(id) : null;
  if (id && !previous) throw new HttpError(404, "Карточка не найдена.");
  const original = JSON.parse(previous?.detail || "{}");
  const currentPhoto = previous?.image_type ? "/media/" + id : original.photo;
  const categories = [...new Set(records().map(({ car }) => car.category))];
  const context = { id, currentPhoto, categories, session, revision: previous?.revision };
  if (req.method === "GET") return html(res, carPage({ ...context, car: original }));

  const form = await formData(req, true);
  requireCsrf(form, session);
  const values = carFields(form);
  try {
    const revision = field(form, "revision");
    const conflict = "Карточка была изменена. Откройте её заново и проверьте актуальные данные.";
    if (id && revision !== String(previous.revision)) throw new HttpError(409, conflict);
    const car = { ...original, ...validateCar(values) };
    const image = await imageData(form.get("image"));
    // An empty link keeps the uploaded photo when editing its card.
    const keepImage = !image && !car.photo && previous?.image_type;
    car.photo = image || keepImage ? undefined : await photoUrl(car.photo);
    const detail = JSON.stringify(car);
    if (id) {
      const saved = keepImage
        ? updateDetails.run(detail, id, previous.revision)
        : updateCar.run(detail, image?.bytes ?? null, image?.type ?? null, id, previous.revision);
      if (!saved.changes) throw new HttpError(409, conflict);
    } else {
      createCar.run(detail, image?.bytes ?? null, image?.type ?? null);
    }
    redirect(res, "/admin/?saved=1");
  } catch (error) {
    if (!(error instanceof HttpError)) throw error;
    const revision = error.status === 409 ? field(form, "revision") : context.revision;
    html(res, carPage({ ...context, revision, car: values, error: error.message }), error.status);
  }
}

async function admin(req, res, url) {
  const path = url.pathname;
  if (path === "/admin") return redirect(res, "/admin/");
  const session = sessionFor(req);
  if (req.method === "POST" && path === "/admin/login") {
    const key = clientAddress(req);
    if (limited(loginAttempts, key, 12, 15 * 60_000)) {
      return html(res, loginPage("Слишком много попыток. Попробуйте через 15 минут."), 429);
    }
    const form = await formData(req);
    const login = field(form, "username").trim();
    const validLogin = timingSafeEqual(fingerprint(login), usernameHash);
    const validPassword = timingSafeEqual(fingerprint(field(form, "password")), passwordHash);
    if (!validLogin || !validPassword) return html(res, loginPage("Неверный логин или пароль.", login), 401);

    loginAttempts.delete(key);
    if (session) sessions.delete(session.id);
    const id = token();
    sessions.set(id, { csrf: token(), expires: Date.now() + sessionLifetime });
    res.setHeader("Set-Cookie", cookie(id, sessionLifetime / 1000));
    return redirect(res, "/admin/");
  }

  if (!session) {
    if (req.method === "GET" && path === "/admin/") return html(res, loginPage());
    if (req.method === "GET") return redirect(res, "/admin/");
    throw new HttpError(401, "Войдите в кабинет и повторите действие.");
  }

  if (req.method === "GET" && path === "/admin/") {
    return html(res, catalogPage(records(), session, url.searchParams.get("saved") === "1"));
  }
  if (req.method === "GET" && path === "/admin/requests/") {
    const cursor = url.searchParams.get("before");
    const before = /^[1-9]\d{0,14}$/.test(cursor || "") ? Number(cursor) : null;
    const requests = listRequests.all(before ?? Number.MAX_SAFE_INTEGER);
    return html(res, requestsPage(requests.slice(0, 50), session, requests.length > 50, before));
  }
  if (req.method === "POST" && path === "/admin/logout") {
    requireCsrf(await formData(req), session);
    sessions.delete(session.id);
    res.setHeader("Set-Cookie", cookie("", 0));
    return redirect(res, "/admin/");
  }
  const match = carRoute.exec(path);
  if (match) return editCar(req, res, session, match[1] === "new" ? null : Number(match[1]));
  throw new HttpError(404, "Страница не найдена.");
}

const server = createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("Content-Security-Policy", "default-src 'self'; img-src 'self' https:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  let path;

  try {
    const url = new URL(req.url, "http://localhost");
    path = url.pathname;
    if (!["GET", "POST"].includes(req.method)) {
      res.setHeader("Allow", "GET, POST");
      throw new HttpError(405, "Метод не поддерживается.");
    }
    if (req.method === "POST") {
      const origin = publicOrigin || "http://" + req.headers.host;
      const site = req.headers["sec-fetch-site"];
      if ((req.headers.origin && req.headers.origin !== origin) || (site && site !== "same-origin")) {
        throw new HttpError(403, "Отправьте форму со страницы AWA.");
      }
    }
    if (path === "/admin" || path.startsWith("/admin/")) return await admin(req, res, url);
    if (req.method === "POST" && path === "/api/requests") {
      if (limited(requestAttempts, clientAddress(req), 20, 10 * 60_000)) {
        throw new HttpError(429, "Слишком много обращений. Попробуйте позже или позвоните нам.");
      }
      const form = await formData(req);
      const name = field(form, "name").trim();
      const rawPhone = field(form, "phone");
      const phone = normalizePhone(rawPhone);
      if (!name || name.length > 80 || !phone || rawPhone.length > 30) {
        throw new HttpError(400, "Укажите имя и телефон с кодом страны или номер, начинающийся с 8.");
      }
      const requestKey = field(form, "requestKey");
      if (requestKey && !/^[a-f0-9]{32}$/.test(requestKey)) {
        throw new HttpError(400, "Обновите страницу и повторите отправку.");
      }
      addRequest.run(name, phone, new Date().toISOString(), requestKey || null);
      return json(res, 201, { received: true });
    }
    if (req.method !== "GET") throw new HttpError(404, "Страница не найдена.");
    if (path === "/") return html(res, page);
    if (path === "/cars.json") {
      const fleet = records().flatMap(({ car }) => {
        if (car.visible === false) return [];
        const { name, category, photo, photoFit, pricePerHour, pricePerDay } = car;
        return [{ name, category, photo, photoFit, pricePerHour, pricePerDay }];
      });
      return json(res, 200, fleet);
    }
    const media = mediaRoute.exec(path);
    if (media) {
      const row = findImage.get(Number(media[1]));
      if (row?.image && (JSON.parse(row.detail).visible !== false || sessionFor(req))) {
        return reply(res, 200, row.image, row.image_type);
      }
    }
    const contentType = contentTypes[extname(path).toLowerCase()];
    if (staticAsset.test(path) && contentType) {
      const asset = await readFile(new URL(path.slice(1), root));
      res.setHeader("Cache-Control", "public, max-age=3600");
      return reply(res, 200, asset, contentType);
    }
    throw new HttpError(404, "Страница не найдена.");
  } catch (error) {
    req.resume();
    const status = error instanceof HttpError ? error.status : error.code === "ENOENT" ? 404 : 500;
    const message = error instanceof HttpError ? error.message : status === 404 ? "Файл не найден." : "Не удалось выполнить запрос.";
    if (status === 500) console.error(error);
    if (path === "/api/requests") json(res, status, { error: message });
    else reply(res, status, message);
  }
});

server.listen(port, host, () => {
  console.log(`AWA запущен на http://${host}:${server.address().port}/ — кабинет /admin/`);
});
