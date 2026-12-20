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

const filters = document.querySelector("#filters");
const carCards = Array.from(document.querySelectorAll("#cars .car[data-category]"));
const categories = [...new Set(carCards.map(card => card.dataset.category))];

if (categories.length > 1) {
  for (const category of [null, ...categories]) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = category ?? "Все авто";
    button.setAttribute("aria-pressed", String(category === null));

    button.addEventListener("click", () => {
      for (const card of carCards) {
        card.hidden = category !== null && card.dataset.category !== category;
      }
      for (const filter of filters.querySelectorAll("button")) {
        filter.setAttribute("aria-pressed", String(filter === button));
      }
    });
    filters.append(button);
  }
  filters.hidden = false;
}
