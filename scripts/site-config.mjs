import { readFile } from "node:fs/promises";
import { parseEnv } from "node:util";

export const root = new URL("../", import.meta.url);
export const readText = async name => (await readFile(new URL(name, root), "utf8")).replace(/^\uFEFF/, "");

let fileEnv = {};
try {
  fileEnv = parseEnv(await readText(".env"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

function setting(name) {
  return (process.env[name] ?? fileEnv[name] ?? "").trim();
}

function normalizePhone(label) {
  const digits = label.replace(/[\s()-]/g, "");
  const phone = /^[78]\d{10}$/.test(digits) ? "+7" + digits.slice(1) : digits;
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : "";
}

function escapeHtml(value) {
  const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(value ?? "").replace(/[&<>"']/g, character => entities[character]);
}

export function getPublicSiteUrl() {
  const value = setting("PUBLIC_SITE_URL");
  if (!value) return null;

  const url = URL.parse(value);
  if (!/^https:\/\/[^/]/i.test(value) || /[\\?#\s]/.test(value) || !url?.hostname || url.username || url.password) {
    throw new Error("Укажите PUBLIC_SITE_URL как полный HTTPS-адрес сайта без параметров, фрагмента и данных входа.");
  }
  if (!url.pathname.endsWith("/")) url.pathname += "/";
  return url;
}

export function searchFiles(siteUrl) {
  const files = { "robots.txt": "User-agent: *\nAllow: /\n" };
  if (siteUrl) {
    files["robots.txt"] += `\nSitemap: ${new URL("sitemap.xml", siteUrl).href}\n`;
    files["sitemap.xml"] = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${escapeHtml(siteUrl.href)}</loc></url>
</urlset>
`;
  }
  return files;
}

const serviceName = "Автомобиль с водителем в Томске";
const pageTitle = `${serviceName} — AWA`;
const pageDescription = "AWA предоставляет авто с водителем в Томске для свадеб и мероприятий. Встречаем в аэропорту и отвозим по нужному адресу. Заказ по телефону и в Telegram.";

function renderSeo(siteUrl, phone, telegramHref) {
  const organization = { "@type": "Organization", name: "AWA" };
  if (phone) organization.telephone = phone;
  if (telegramHref) organization.sameAs = [telegramHref];

  const service = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: serviceName,
    description: pageDescription,
    serviceType: ["Автомобиль с водителем на свадьбу", "Трансфер из аэропорта", "Поездки на мероприятия с водителем"],
    areaServed: { "@type": "City", name: "Томск" },
    provider: organization,
  };
  const tags = [
    '<meta property="og:type" content="website">',
    '<meta property="og:locale" content="ru_RU">',
    '<meta property="og:site_name" content="AWA">',
    `<meta property="og:title" content="${escapeHtml(pageTitle)}">`,
    `<meta property="og:description" content="${escapeHtml(pageDescription)}">`,
  ];
  if (siteUrl) {
    const image = new URL("static/img/city-drive.webp", siteUrl).href;
    service.url = organization.url = siteUrl.href;
    service.image = image;
    tags.push(
      `<link rel="canonical" href="${escapeHtml(siteUrl.href)}">`,
      `<meta property="og:url" content="${escapeHtml(siteUrl.href)}">`,
      `<meta property="og:image" content="${escapeHtml(image)}">`,
    );
  }
  tags.push(`<script type="application/ld+json">${JSON.stringify(service).replaceAll("<", "\\u003c")}</script>`);
  return tags.join("\n  ");
}

function renderCatalog(catalog, contactsHidden) {
  const visibleCars = catalog.filter(car => car.visible !== false);
  if (!visibleCars.length) return '<p class="catalog-status">Сейчас в каталоге нет автомобилей.</p>';

  return visibleCars.map(car => {
    const name = escapeHtml(car.name);
    const category = escapeHtml(car.category);
    const image = escapeHtml(car.photo);
    const contain = car.photoFit === "contain";
    const backdrop = contain ? `<img class="car-photo-backdrop" src="${image}" loading="lazy" decoding="async" alt="">` : "";
    const imageClass = contain ? ' class="car-photo-contained"' : "";
    return `<article class="car" data-category="${category}">
          <div class="car-image">${backdrop}<img${imageClass} src="${image}" loading="lazy" decoding="async" alt="${name}"></div>
          <div class="car-body">
            <div><p class="car-category">${category}</p><h3>${name}</h3></div>
            <a class="car-contact" href="#contact" aria-label="Узнать цену поездки на ${name}"${contactsHidden ? " hidden" : ""}>Узнать цену</a>
          </div>
        </article>`;
  }).join("\n        ");
}

export async function renderSite({ requireContacts, catalog, siteUrl }) {
  const phoneLabel = setting("RENTAL_PHONE");
  const phone = normalizePhone(phoneLabel);
  if (phoneLabel && !phone) {
    throw new Error("Укажите RENTAL_PHONE в международном формате или в российском формате с начальной цифрой 8.");
  }
  const telegramContact = setting("RENTAL_TELEGRAM");
  const telegramMatch = /^(?:@|(?:https:\/\/)?t\.me\/)?([a-z][a-z0-9_]{4,31})\/?$/i.exec(telegramContact);
  if (telegramContact && !telegramMatch) {
    throw new Error("Укажите RENTAL_TELEGRAM как @account_name или https://t.me/account_name.");
  }

  // Ignore the sample contacts published by older builds.
  const telegramUsername = telegramMatch?.[1];
  const phoneHref = phone && phone !== "+78000000000" ? `tel:${phone}` : "";
  const telegramHref = telegramUsername && telegramUsername.toLowerCase() !== "username"
    ? `https://t.me/${telegramUsername}`
    : "";
  if (requireContacts && (!phoneHref || !telegramHref)) {
    throw new Error("Для публикации задайте рабочие контакты в RENTAL_PHONE и RENTAL_TELEGRAM.");
  }

  const contactsHidden = phoneHref || telegramHref ? "" : "hidden";
  const fields = {
    pageTitle,
    pageDescription,
    phoneHref,
    phoneLabel: phoneHref ? phoneLabel : "",
    telegramHref,
    phoneHidden: phoneHref ? "" : "hidden",
    telegramHidden: telegramHref ? "" : "hidden",
    contactsHidden,
  };
  const markup = {
    seoHead: renderSeo(siteUrl, phoneHref ? phone : "", telegramHref),
    catalogCards: renderCatalog(catalog, contactsHidden),
  };
  return (await readText("index.html")).replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (Object.hasOwn(markup, key)) return markup[key];
    if (!Object.hasOwn(fields, key)) throw new Error(`Неизвестный параметр в index.html — ${key}.`);
    return escapeHtml(fields[key]);
  });
}
