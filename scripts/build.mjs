import { cp, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { parseEnv } from "node:util";

const root = new URL("../", import.meta.url);
const path = name => new URL(name, root);
const text = async name => (await readFile(path(name), "utf8")).replace(/^\uFEFF/, "");

let env = {};
try {
  env = parseEnv(await text(".env"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

const label = (process.env.RENTAL_PHONE || env.RENTAL_PHONE || "").trim();
const digits = label.replace(/[\s()-]/g, "");
const phone = /^8\d{10}$/.test(digits) ? "+7" + digits.slice(1) : digits;
if (phone && !/^\+[1-9]\d{7,14}$/.test(phone)) {
  throw new Error("Укажите RENTAL_PHONE с международным кодом (+) или начальной цифрой 8 для российского номера.");
}

const telegramContact = (process.env.RENTAL_TELEGRAM || env.RENTAL_TELEGRAM || "username").trim();
const telegramMatch = /^(?:@|(?:https:\/\/)?t\.me\/)?([a-z][a-z0-9_]{4,31})\/?$/i.exec(telegramContact);
if (!telegramMatch) {
  throw new Error("Укажите RENTAL_TELEGRAM в формате @username или https://t.me/username.");
}
const telegram = "https://t.me/" + telegramMatch[1];

const phoneHref = phone ? "tel:" + phone : "#contact";
const contactFields = {
  headerPhoneHref: phoneHref,
  headerPhoneLabel: label || "Контакты",
  phoneHref,
  phoneLabel: label,
  hidePhone: phone ? "" : " hidden",
  hidePhonePlaceholder: phone ? " hidden" : "",
  telegramHref: telegram,
};
const page = (await text("index.html")).replace(/\{\{(\w+)\}\}/g, (placeholder, key) =>
  Object.hasOwn(contactFields, key) ? contactFields[key] : placeholder
);

const catalogText = await text("cars.json");
const catalog = JSON.parse(catalogText);
if (!Array.isArray(catalog)) throw new Error("cars.json должен содержать массив автомобилей.");

for (const [index, car] of catalog.entries()) {
  const prefix = `cars.json, автомобиль ${index + 1}`;
  if (!car || typeof car !== "object") throw new Error(`${prefix} — ожидается объект.`);
  for (const field of ["name", "category", "photo"]) {
    if (typeof car[field] !== "string" || !car[field].trim()) {
      throw new Error(`${prefix} — заполните поле ${field}.`);
    }
  }
  for (const field of ["pricePerHour", "pricePerDay", "seats"]) {
    if (field !== "pricePerHour" && car[field] == null) continue;
    if (!Number.isSafeInteger(car[field]) || car[field] <= 0) {
      throw new Error(`${prefix} — ${field} должно быть положительным целым числом.`);
    }
  }
  for (const field of ["description", "transmission", "fuel"]) {
    if (car[field] != null && typeof car[field] !== "string") {
      throw new Error(`${prefix} — ${field} должно быть строкой.`);
    }
  }
  if (car.visible != null && typeof car.visible !== "boolean") {
    throw new Error(`${prefix} — visible должно быть true или false.`);
  }
  if (car.photo.startsWith("https://")) {
    new URL(car.photo);
  } else {
    const photoPath = path(car.photo.split("/").map(encodeURIComponent).join("/"));
    if (!photoPath.href.startsWith(path("static/img/").href) || !(await stat(photoPath)).isFile()) {
      throw new Error(`${prefix} — укажите файл в static/img или полную HTTPS-ссылку.`);
    }
  }
}

await mkdir(path("dist/"), { recursive: true });
await cp(path("static/"), path("dist/static/"), { recursive: true });
await writeFile(path("dist/index.html"), page);
await writeFile(path("dist/cars.json"), catalogText);
await writeFile(path("dist/contact.json"), JSON.stringify({ phone, label, telegram }));
await writeFile(path("dist/.nojekyll"), "");
console.log("Лендинг собран в dist/");
