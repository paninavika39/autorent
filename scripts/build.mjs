import { cp, mkdir, stat, writeFile } from "node:fs/promises";
import { getContacts, readText, renderSite, root } from "./site-config.mjs";

const path = name => new URL(name, root);
const page = await renderSite();
const catalogText = await readText("cars.json");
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
await writeFile(path("dist/contact.json"), JSON.stringify(getContacts()));
await writeFile(path("dist/.nojekyll"), "");
console.log("Лендинг собран в dist/");
