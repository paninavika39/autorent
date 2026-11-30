const reviews = document.querySelector("#reviews");
const stage = reviews.querySelector(".review-slides");
const slides = Array.from(stage.querySelectorAll(".review-slide"));
const controls = reviews.querySelector(".review-controls");
const toggle = controls.querySelector("[data-review-toggle]");
const position = controls.querySelector(".review-position");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

let active = 0;
let playing = !reducedMotion.matches;
let visible = false;
let hovered = false;
let timer;

function showReview(index) {
  slides[active].setAttribute("aria-hidden", "true");
  active = (index + slides.length) % slides.length;
  slides[active].setAttribute("aria-hidden", "false");
  position.textContent = `${active + 1} / ${slides.length}`;
}

function syncRotation() {
  clearInterval(timer);
  toggle.textContent = playing ? "Пауза" : "Автопрокрутка";
  toggle.setAttribute("aria-label", playing ? "Приостановить автопрокрутку" : "Включить автопрокрутку");
  stage.setAttribute("aria-live", playing ? "off" : "polite");

  if (playing && visible && !hovered && !document.hidden) {
    timer = setInterval(() => showReview(active + 1), 7000);
  }
}

if (slides.length > 1) {
  controls.hidden = false;
  position.textContent = `1 / ${slides.length}`;
  toggle.addEventListener("click", () => {
    playing = !playing;
    syncRotation();
  });
  for (const button of controls.querySelectorAll("[data-review-step]")) {
    button.addEventListener("click", () => {
      playing = false;
      syncRotation();
      showReview(active + Number(button.dataset.reviewStep));
    });
  }
  reviews.addEventListener("focusin", event => {
    if (event.target.matches(":focus-visible")) {
      playing = false;
      syncRotation();
    }
  });
  reviews.addEventListener("pointerenter", event => {
    if (event.pointerType === "mouse") {
      hovered = true;
      syncRotation();
    }
  });
  reviews.addEventListener("pointerleave", event => {
    if (event.pointerType === "mouse") {
      hovered = false;
      syncRotation();
    }
  });
  reducedMotion.addEventListener("change", event => {
    if (event.matches) {
      playing = false;
      syncRotation();
    }
  });
  document.addEventListener("visibilitychange", syncRotation);

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncRotation();
  }, { threshold: 0.25 });
  observer.observe(stage);
  syncRotation();
}
