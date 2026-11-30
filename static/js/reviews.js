const reviews = document.querySelector("#reviews");
const stage = reviews.querySelector(".review-slides");
const slides = Array.from(stage.querySelectorAll(".review-slide"));
const timeline = reviews.querySelector(".review-timeline");
const progress = timeline.querySelector(".review-progress");
const toggle = timeline.querySelector("[data-review-toggle]");
const arrows = reviews.querySelectorAll("[data-review-step]");
const duration = 7000;

let active = 0;
let playing = true;
let animation;

const segments = slides.map(() => {
  const segment = document.createElement("span");
  const fill = document.createElement("span");
  segment.className = "review-progress-segment";
  fill.className = "review-progress-fill";
  segment.append(fill);
  return segment;
});

function showReview(index) {
  animation?.cancel();
  slides[active].setAttribute("aria-hidden", "true");
  active = (index + slides.length) % slides.length;
  slides[active].setAttribute("aria-hidden", "false");
  segments.forEach((segment, i) => {
    segment.dataset.state = i < active ? "done" : i === active ? "active" : "upcoming";
  });
  animation = segments[active].firstElementChild.animate(
    [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }],
    { duration, fill: "forwards" }
  );
  animation.onfinish = () => showReview(active + 1);
  syncPlayback();
}

function syncPlayback() {
  toggle.dataset.playing = String(playing);
  toggle.setAttribute("aria-label", playing ? "Приостановить автопрокрутку" : "Включить автопрокрутку");
  stage.setAttribute("aria-live", playing ? "off" : "polite");

  if (playing && !document.hidden) {
    animation.play();
  } else {
    animation.pause();
  }
}

if (slides.length > 1) {
  progress.append(...segments);
  timeline.hidden = false;
  toggle.addEventListener("click", () => {
    playing = !playing;
    syncPlayback();
  });
  for (const button of arrows) {
    button.hidden = false;
    button.addEventListener("click", () => {
      showReview(active + Number(button.dataset.reviewStep));
    });
  }
  document.addEventListener("visibilitychange", syncPlayback);
  showReview(0);
}
