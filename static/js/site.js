const cars = document.querySelector("#cars");
const filters = document.querySelector("#filters");
const status = document.querySelector("#catalog-status");
const cardTemplate = document.querySelector("#car-card");
const rubles = new Intl.NumberFormat("ru-RU");
const phoneHref = document.querySelector(".header-phone").getAttribute("href");
const header = document.querySelector(".site-header");
const contactBar = document.querySelector(".quick-contact");
const hero = document.querySelector(".hero");
let headlightTimer;

hero.addEventListener("click", event => {
  if (event.target.closest("a")) return;
  clearTimeout(headlightTimer);
  hero.classList.add("is-lighting");
  headlightTimer = setTimeout(() => hero.classList.remove("is-lighting"), 850);
});

function updateFixedOffsets() {
  const styles = document.documentElement.style;
  styles.setProperty("--header-height", header.offsetHeight + "px");
  styles.setProperty("--contact-bar-height", contactBar.offsetHeight + "px");
}

updateFixedOffsets();
const fixedBarsObserver = new ResizeObserver(updateFixedOffsets);
fixedBarsObserver.observe(header);
fixedBarsObserver.observe(contactBar);

async function loadJson(name) {
  const response = await fetch(new URL("../../" + name, import.meta.url));
  if (!response.ok) throw new Error(name + " — HTTP " + response.status);
  return response.json();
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
  if (phoneHref.startsWith("tel:")) {
    call.href = phoneHref;
    call.hidden = false;
  }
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
