const cars = document.querySelector("#cars");
const filters = document.querySelector("#filters");
const status = document.querySelector("#catalog-status");
const cardTemplate = document.querySelector("#car-card");
const rubles = new Intl.NumberFormat("ru-RU");
let phone;

async function loadJson(name) {
  const response = await fetch(new URL("../../" + name, import.meta.url));
  if (!response.ok) throw new Error(name + " — HTTP " + response.status);
  return response.json();
}

function setPhoneLinks() {
  for (const link of document.querySelectorAll("[data-phone-text], .car-call")) {
    if (link.classList.contains("car-call")) {
      link.hidden = !phone;
      if (phone) link.href = phone.href;
    } else if (phone) {
      link.href = phone.href;
      link.textContent = phone.label;
      link.hidden = false;
    }
  }
  document.querySelector("#phone-placeholder").hidden = Boolean(phone);
}

function createCard(car) {
  const fragment = cardTemplate.content.cloneNode(true);
  const image = fragment.querySelector("img");
  image.src = new URL(car.photo, document.baseURI);
  image.alt = car.name;
  image.classList.toggle("car-photo-contained", car.photoFit === "contain");
  fragment.querySelector("h3").textContent = car.name;
  fragment.querySelector(".car-category").textContent = car.category;

  const description = fragment.querySelector(".car-description");
  description.textContent = car.description ?? "";
  description.hidden = !car.description;

  const specs = fragment.querySelector(".car-specs");
  const details = [car.transmission, car.fuel, car.seats && "Мест: " + car.seats].filter(Boolean);
  for (const detail of details) {
    const item = document.createElement("li");
    item.textContent = detail;
    specs.append(item);
  }

  const hourly = fragment.querySelector(".car-price");
  const unit = document.createElement("span");
  unit.textContent = " / час";
  hourly.append(rubles.format(car.pricePerHour) + " ₽ ", unit);

  const daily = fragment.querySelector(".car-day");
  daily.hidden = car.pricePerDay == null;
  if (car.pricePerDay != null) daily.textContent = rubles.format(car.pricePerDay) + " ₽ / сутки";

  const call = fragment.querySelector(".car-call");
  call.setAttribute("aria-label", "Позвонить по поводу " + car.name);
  return fragment;
}

function showCatalog(fleet) {
  const available = fleet.filter(car => car.visible !== false);
  if (!available.length) {
    status.textContent = "Сейчас в каталоге нет автомобилей.";
    return;
  }

  function showCars(category, selectedButton) {
    const matching = category === null ? available : available.filter(car => car.category === category);
    cars.replaceChildren(...matching.map(createCard));
    for (const button of filters.querySelectorAll("button")) {
      button.setAttribute("aria-pressed", String(button === selectedButton));
    }
    setPhoneLinks();
  }

  const categories = [null, ...new Set(available.map(car => car.category))];
  for (const category of categories) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = category ?? "Все авто";
    button.addEventListener("click", () => showCars(category, button));
    filters.append(button);
  }
  filters.hidden = categories.length <= 2;
  showCars(null, filters.firstElementChild);
  status.textContent = "";
}

loadJson("contact.json").then(contact => {
  if (typeof contact.phone === "string" && /^\+[1-9]\d{7,14}$/.test(contact.phone)) {
    phone = { href: "tel:" + contact.phone, label: contact.label || contact.phone };
  }
  if (typeof contact.telegram === "string" && /^https:\/\/t\.me\/[a-z][a-z0-9_]{4,31}$/i.test(contact.telegram)) {
    const link = document.querySelector("#telegram-link");
    link.href = contact.telegram;
    link.hidden = false;
  }
  setPhoneLinks();
}).catch(() => setPhoneLinks());

loadJson("cars.json").then(fleet => {
  const linkedSection = document.getElementById(location.hash.slice(1));
  const previousTop = linkedSection?.getBoundingClientRect().top;
  showCatalog(fleet);

  // Keep the linked section visible when the catalog loads above it.
  if (previousTop >= -1 && previousTop < innerHeight) {
    const newTop = linkedSection.getBoundingClientRect().top;
    if (newTop >= innerHeight) window.scrollBy(0, newTop - previousTop);
  }
}).catch(() => {
  status.textContent = "Не удалось загрузить автопарк. Обновите страницу, чтобы попробовать снова.";
});
