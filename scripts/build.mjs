import { cp, mkdir, rm, stat, writeFile } from "node:fs/promises";
import { getPublicSiteUrl, readText, renderSite, root, searchFiles } from "./site-config.mjs";

const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== "--require-contacts")) {
  throw new Error("Используйте npm run build или npm run build -- --require-contacts.");
}
const path = name => new URL(name, root);
const siteUrl = getPublicSiteUrl();
const catalog = JSON.parse(await readText("cars.json"));
if (!Array.isArray(catalog)) throw new Error("cars.json должен содержать массив автомобилей.");

for (const [index, car] of catalog.entries()) {
  const prefix = `cars.json, автомобиль ${index + 1}`;
  if (!car || typeof car !== "object" || Array.isArray(car)) throw new Error(`${prefix} — ожидается объект.`);
  for (const field of ["name", "category", "photo"]) {
    if (typeof car[field] !== "string" || !car[field].trim()) {
      throw new Error(`${prefix} — заполните поле ${field}.`);
    }
  }
  for (const field of ["pricePerHour", "pricePerDay", "seats"]) {
    if (car[field] == null) continue;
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
  if (car.photoFit != null && !["cover", "contain"].includes(car.photoFit)) {
    throw new Error(`${prefix} — photoFit должно быть cover или contain.`);
  }

  const photoError = `${prefix} — укажите существующий файл в static/img или полную HTTPS-ссылку.`;
  const remotePhoto = URL.parse(car.photo);
  if (remotePhoto) {
    if (!/^https:\/\//i.test(car.photo) || remotePhoto.username || remotePhoto.password) {
      throw new Error(photoError);
    }
    continue;
  }
  const localPhoto = URL.parse(car.photo, root);
  if (!localPhoto?.href.startsWith(path("static/img/").href) || localPhoto.search || localPhoto.hash) {
    throw new Error(photoError);
  }
  const photoInfo = await stat(localPhoto).catch(error => {
    if (["ENOENT", "ENOTDIR", "ERR_INVALID_FILE_URL_PATH"].includes(error.code)) return null;
    throw error;
  });
  if (!photoInfo?.isFile()) {
    throw new Error(photoError);
  }
}

const page = await renderSite({ requireContacts: args.includes("--require-contacts"), catalog, siteUrl });
await rm(path("dist/"), { recursive: true, force: true });
await mkdir(path("dist/"), { recursive: true });
await cp(path("static/"), path("dist/static/"), { recursive: true });
await writeFile(path("dist/index.html"), page);
for (const [name, content] of Object.entries(searchFiles(siteUrl))) {
  await writeFile(path(`dist/${name}`), content);
}
await writeFile(path("dist/.nojekyll"), "");
console.log("Лендинг собран в dist/");
