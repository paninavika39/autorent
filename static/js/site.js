const cars = document.querySelector("#cars");
const filters = document.querySelector("#filters");
const status = document.querySelector("#catalog-status");
const cardTemplate = document.querySelector("#car-card");
const rubles = new Intl.NumberFormat("ru-RU");
const header = document.querySelector(".site-header");
const contactBar = document.querySelector(".quick-contact");
const hero = document.querySelector(".hero");
let headlightTimer;

hero.addEventListener("click", event => {
  if (event.target.closest("a, button:not(.hero-lights-trigger)")) return;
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
  if (car.photoFit === "contain") {
    const backdrop = image.cloneNode();
    backdrop.alt = "";
    backdrop.className = "car-photo-backdrop";
    image.before(backdrop);
    image.classList.add("car-photo-contained");
  }
  fragment.querySelector("h3").textContent = car.name;
  fragment.querySelector(".car-price strong").textContent = rubles.format(car.pricePerDay ?? car.pricePerHour) + " ₽";
  fragment.querySelector(".car-price span").textContent = car.pricePerDay == null ? "в час" : "за сутки";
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

const requestDialog = document.querySelector("#request-dialog");
const requestForm = requestDialog.querySelector(".request-form");
const feedback = requestForm.querySelector(".request-feedback");
const success = requestDialog.querySelector(".request-success");
const submitRequest = requestForm.querySelector('button[type="submit"]');
let requestKey;

for (const trigger of document.querySelectorAll("[data-request-open]")) {
  trigger.addEventListener("click", () => {
    if (!success.hidden) {
      requestForm.hidden = false;
      success.hidden = true;
    }
    requestDialog.showModal();
    if (!requestForm.hidden) requestForm.elements.name.focus();
  });
}

requestDialog.addEventListener("click", event => {
  if (event.target === requestDialog) requestDialog.close();
});

requestForm.addEventListener("input", () => { requestKey = undefined; });

requestForm.addEventListener("submit", async event => {
  event.preventDefault();
  submitRequest.disabled = true;
  feedback.hidden = true;
  try {
    requestKey ??= Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
    const body = new URLSearchParams(new FormData(requestForm));
    body.set("requestKey", requestKey);
    const response = await fetch(requestForm.action, { method: "POST", body });
    const result = await response.json();
    if (!response.ok) {
      feedback.textContent = result.error;
      feedback.hidden = false;
      return;
    }
    requestForm.reset();
    requestKey = undefined;
    requestForm.hidden = true;
    success.hidden = false;
    if (requestDialog.open) success.focus();
  } catch {
    feedback.textContent = "Не удалось отправить заявку. Попробуйте ещё раз.";
    feedback.hidden = false;
  } finally {
    submitRequest.disabled = false;
  }
});
