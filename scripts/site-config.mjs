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

export function setting(name) {
  return process.env[name] || fileEnv[name] || "";
}

export function normalizePhone(label) {
  const digits = label.trim().replace(/[\s()-]/g, "");
  const phone = /^8\d{10}$/.test(digits) ? "+7" + digits.slice(1) : digits;
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : "";
}

export function escapeHtml(value) {
  const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(value ?? "").replace(/[&<>"']/g, character => entities[character]);
}

export function getContacts() {
  const label = setting("RENTAL_PHONE").trim() || "8 800 000 00 00";
  const phone = normalizePhone(label);
  if (!phone) throw new Error("Укажите RENTAL_PHONE с международным кодом или начальной цифрой 8 для российского номера.");

  const telegramContact = setting("RENTAL_TELEGRAM").trim() || "username";
  const telegramMatch = /^(?:@|(?:https:\/\/)?t\.me\/)?([a-z][a-z0-9_]{4,31})\/?$/i.exec(telegramContact);
  if (!telegramMatch) throw new Error("Укажите RENTAL_TELEGRAM в формате @username или https://t.me/username.");

  const whatsappContact = setting("RENTAL_WHATSAPP").trim();
  const whatsappMatch = /^(?:https:\/\/)?wa\.me\/([1-9]\d{7,14})\/?$/i.exec(whatsappContact);
  const whatsappPhone = whatsappMatch ? "+" + whatsappMatch[1] : normalizePhone(whatsappContact) || phone;
  if (whatsappContact && !whatsappMatch && !normalizePhone(whatsappContact)) {
    throw new Error("Укажите RENTAL_WHATSAPP с международным кодом или ссылкой https://wa.me/.");
  }

  return { phone, label, telegram: "https://t.me/" + telegramMatch[1], whatsapp: "https://wa.me/" + whatsappPhone.slice(1) };
}

export async function renderSite({ requests = false } = {}) {
  const { phone, label, telegram, whatsapp } = getContacts();
  const fields = {
    phoneHref: "tel:" + phone,
    phoneLabel: label,
    telegramHref: telegram,
    whatsappHref: whatsapp,
    requestFormHidden: requests ? "" : "hidden",
    requestContactsHidden: requests ? "hidden" : "",
  };
  return (await readText("index.html")).replace(/\{\{(\w+)\}\}/g, (placeholder, key) =>
    Object.hasOwn(fields, key) ? escapeHtml(fields[key]) : placeholder
  );
}
