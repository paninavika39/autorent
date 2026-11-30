const millisecondsPerDay = 86_400_000;
const priceFormat = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
const isoDate = /^\d{4}-\d{2}-\d{2}$/;

for (const form of document.querySelectorAll("[data-date-range]")) {
  const start = form.elements.namedItem("start_date");
  const end = form.elements.namedItem("end_date");

  const defaultMinimum = end.min;
  const initialRange = [start.value, end.value].join("/");
  const bookingDays = form.querySelector("[data-booking-days]");
  const bookingTotal = form.querySelector("[data-booking-total]");
  const unavailableNotice = form.parentElement.querySelector("[data-dates-notice]");

  function updateRange() {
    const startTime = isoDate.test(start.value) ? Date.parse(start.value) : NaN;
    const endTime = isoDate.test(end.value) ? Date.parse(end.value) : NaN;

    end.min = Number.isFinite(startTime) && start.value >= start.min && start.value < "9999-12-31"
      ? new Date(startTime + millisecondsPerDay).toISOString().slice(0, 10)
      : defaultMinimum;

    if (unavailableNotice) {
      unavailableNotice.hidden = [start.value, end.value].join("/") !== initialRange;
    }

    if (bookingDays && bookingTotal) {
      const days = (endTime - startTime) / millisecondsPerDay;
      const dailyPrice = Number(form.dataset.dailyPrice);
      const valid = Number.isInteger(days) && days > 0 && start.value >= start.min;
      bookingDays.textContent = valid ? String(days) : "—";
      bookingTotal.textContent = valid ? priceFormat.format(dailyPrice * days) + " ₽" : "—";
    }
  }

  start.addEventListener("change", updateRange);
  end.addEventListener("change", updateRange);
  updateRange();
}
