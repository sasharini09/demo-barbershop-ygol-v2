/* Логика сайта: услуги, мастера и онлайн-запись. Все данные лежат в data.js */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const rub = (n) => n.toLocaleString("ru-RU") + " ₽";
const DAY_SHORT = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
const DAY_FULL = ["воскресенье", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота"];
const MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const HALL = { men: "Мужской зал", women: "Женский зал" };

const findService = (id) => SERVICES.find((s) => s.id === id);
const findMaster = (id) => MASTERS.find((m) => m.id === id);
const fmtTime = (min) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
const fmtDuration = (min) => (min < 60 ? `${min} мин` : min % 60 ? `${Math.floor(min / 60)} ч ${min % 60} мин` : `${min / 60} ч`);

/* ---------- Время по Москве ---------- */
function moscowNow() {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Moscow", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" })
      .formatToParts(new Date()).map((x) => [x.type, +x.value])
  );
  return { y: p.year, m: p.month - 1, d: p.day, minutes: p.hour * 60 + p.minute };
}

/* Список дней для записи (даты считаем в UTC, чтобы не путаться с часовыми поясами) */
function bookingDays() {
  const now = moscowNow();
  return Array.from({ length: SALON.daysAhead }, (_, i) => {
    const date = new Date(Date.UTC(now.y, now.m, now.d + i));
    return { key: date.toISOString().slice(0, 10), date, weekday: date.getUTCDay(), isToday: i === 0 };
  });
}

/* ---------- Занятость ---------- */
// В демо занятые окна генерируются случайно (но одинаково при каждом заходе).
// На реальном сайте их нужно брать из системы записи (YCLIENTS, Google Таблица и т.п.).
function pseudoBusy(str) {
  let h = 2166136261;
  for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return ((h >>> 0) % 100) < 32;
}
const myBookings = () => JSON.parse(localStorage.getItem("bookings") || "[]");

function slotsFor(masterId, day, serviceMinutes) {
  const [open, close] = HOURS[day.weekday];
  const step = SALON.slotMinutes;
  const need = Math.ceil(serviceMinutes / step);
  const all = [];
  for (let t = open * 60; t < close * 60; t += step) {
    const taken = myBookings().some((b) => b.master === masterId && b.day === day.key && t >= b.start && t < b.end);
    all.push({ start: t, busy: taken || pseudoBusy(`${masterId}|${day.key}|${t}`) });
  }
  const nowMin = moscowNow().minutes;
  return all.map((s, i) => {
    const window = all.slice(i, i + need);
    const fits = window.length === need && window.every((w) => !w.busy);
    const past = day.isToday && s.start <= nowMin + 30;
    return { start: s.start, free: fits && !past };
  });
}

/* ---------- Состояние записи ---------- */
const state = { hall: "men", service: null, master: null, day: null, time: null };

/* ---------- Заполнение контактов и часов ---------- */
function hoursGroups() {
  const order = [1, 2, 3, 4, 5, 6, 0];
  const groups = [];
  for (const d of order) {
    const h = HOURS[d].join("–");
    const last = groups[groups.length - 1];
    if (last && last.h === h) last.days.push(d);
    else groups.push({ h, days: [d] });
  }
  return groups;
}

function fillStatic() {
  $$(".js-salon-name").forEach((el) => (el.textContent = SALON.name));
  $$(".js-phone").forEach((el) => (el.textContent = SALON.phone));
  $$(".js-phone-link").forEach((el) => (el.href = `tel:${SALON.phoneRaw}`));
  $(".js-address").textContent = SALON.address;
  $(".js-metro").textContent = SALON.metro;
  $(".js-year").textContent = new Date().getFullYear();
  $(".js-tg").href = `https://t.me/${SALON.telegram}`;
  $(".js-wa").href = `https://wa.me/${SALON.whatsapp}`;
  const [lat, lon] = SALON.coords;
  $(".js-map").src = `https://yandex.ru/map-widget/v1/?ll=${lon},${lat}&z=16&pt=${lon},${lat},pm2dgm`;
  $(".js-route").href = `https://yandex.ru/maps/?rtext=~${lat},${lon}&rtt=pd`;

  const today = bookingDays()[0].weekday;
  const html = hoursGroups().map((g) => {
    const label = g.days.length > 1 ? `${DAY_SHORT[g.days[0]]}–${DAY_SHORT[g.days[g.days.length - 1]]}` : DAY_SHORT[g.days[0]];
    const [o, c] = HOURS[g.days[0]];
    return `<div class="hours-row ${g.days.includes(today) ? "is-today" : ""}"><span>${label}</span><span>${o}:00–${c}:00</span></div>`;
  }).join("");
  $$(".js-hours-list").forEach((el) => (el.innerHTML = html));
}

function updateStatus() {
  const now = moscowNow();
  const [o, c] = HOURS[bookingDays()[0].weekday];
  const open = now.minutes >= o * 60 && now.minutes < c * 60;
  $(".js-status").textContent = open ? `Сейчас открыто до ${c}:00` : now.minutes < o * 60 ? `Откроемся сегодня в ${o}:00` : "Сейчас закрыто, запишитесь на завтра";
}

/* ---------- Услуги ---------- */
function renderServices() {
  $(".js-services").innerHTML = SERVICES.filter((s) => s.hall === state.hall).map((s) => `
    <div class="service">
      <h3>${s.name}</h3>
      <div class="service__price">${s.from ? "от " : ""}${rub(s.price)}</div>
      <p class="service__desc">${s.desc}</p>
      <div class="service__meta">
        <span class="service__time">${fmtDuration(s.minutes)}</span>
        <button class="link-btn" type="button" data-book-service="${s.id}">Записаться</button>
      </div>
    </div>`).join("");
}

/* ---------- Мастера ---------- */
function renderMasters() {
  $(".js-masters").innerHTML = MASTERS.map((m) => `
    <article class="master">
      <div class="master__pic">
        ${m.photo ? `<img src="${m.photo}" alt="${m.name}" loading="lazy">` : `<span class="master__mono" aria-hidden="true">${m.name[0]}</span>`}
      </div>
      <h3>${m.name}</h3>
      <p class="master__role">${m.role}, опыт ${m.exp}</p>
      <p class="master__about">${m.about}. ${HALL[m.hall]}.</p>
      <button class="btn btn--line" type="button" data-book-master="${m.id}">Выбрать время</button>
    </article>`).join("");
}

/* ---------- Ближайшие свободные окна (первый экран) ---------- */
function nextFree(master) {
  const service = SERVICES.find((s) => s.hall === master.hall);
  for (const day of bookingDays().slice(0, 3)) {
    const slot = slotsFor(master.id, day, service.minutes).find((s) => s.free);
    if (slot) return { day, start: slot.start, service };
  }
  return null;
}

function renderNextSlots() {
  $(".js-next").innerHTML = MASTERS.map((m) => {
    const n = nextFree(m);
    if (!n) return `<li class="next__row is-busy"><span class="next__who"><b>${m.name}</b><small>${m.role}</small></span><span class="next__when">ближайшие дни заняты</span></li>`;
    const when = n.day.isToday ? "сегодня" : bookingDays()[1].key === n.day.key ? "завтра" : `${n.day.date.getUTCDate()} ${MONTHS[n.day.date.getUTCMonth()]}`;
    return `<li class="next__row">
      <span class="next__who"><b>${m.name}</b><small>${m.role}</small></span>
      <button class="next__btn" type="button" data-next-master="${m.id}" data-next-day="${n.day.key}" data-next-time="${n.start}">${when} в ${fmtTime(n.start)}</button>
    </li>`;
  }).join("");
}

/* ---------- Онлайн-запись ---------- */
function renderServiceSelect() {
  const opt = (s) => `<option value="${s.id}">${s.name}, ${s.from ? "от " : ""}${rub(s.price)}, ${fmtDuration(s.minutes)}</option>`;
  $(".js-b-service").innerHTML = `<option value="">Выберите услугу</option>` +
    Object.entries(HALL).filter(([hall]) => SERVICES.some((s) => s.hall === hall)).map(([hall, title]) => `<optgroup label="${title}">${SERVICES.filter((s) => s.hall === hall).map(opt).join("")}</optgroup>`).join("");
}

function renderBooking() {
  const service = findService(state.service);
  $(".js-b-service").value = state.service || "";

  // Мастера: только те, кто делает выбранную услугу
  const masters = service ? MASTERS.filter((m) => m.hall === service.hall) : MASTERS;
  $(".js-b-masters").innerHTML = masters.map((m) => `
    <button class="chip ${m.id === state.master ? "is-active" : ""}" data-master="${m.id}">${m.name}<small>${m.role}</small></button>`).join("");

  // Дни
  const days = bookingDays();
  $(".js-b-days").innerHTML = days.map((d) => {
    const full = service && state.master && !slotsFor(state.master, d, service.minutes).some((s) => s.free);
    const label = d.isToday ? "Сегодня" : DAY_SHORT[d.weekday];
    return `<button class="day ${d.key === state.day ? "is-active" : ""} ${full ? "is-full" : ""}" data-day="${d.key}">
      <small>${label}</small><b>${d.date.getUTCDate()}</b><small>${MONTHS[d.date.getUTCMonth()].slice(0, 3)}</small></button>`;
  }).join("");

  // Время
  const slotsEl = $(".js-b-slots");
  if (!service || !state.master || !state.day) {
    slotsEl.innerHTML = `<p class="slots__empty">Выберите услугу, мастера и день, чтобы увидеть свободное время.</p>`;
  } else {
    const day = days.find((d) => d.key === state.day);
    const slots = slotsFor(state.master, day, service.minutes);
    slotsEl.innerHTML = slots.some((s) => s.free)
      ? slots.map((s) => `<button class="slot ${s.free ? "" : "is-busy"} ${s.start === state.time ? "is-active" : ""}" data-time="${s.start}">${fmtTime(s.start)}</button>`).join("")
      : `<p class="slots__empty">На этот день у мастера нет свободных окон. Выберите другой день.</p>`;
  }
  renderSummary();
}

function renderSummary() {
  const s = findService(state.service);
  const m = findMaster(state.master);
  const day = bookingDays().find((d) => d.key === state.day);
  const row = (k, v) => `<dt>${k}</dt><dd class="${v ? "" : "is-empty"}">${v || "не выбрано"}</dd>`;
  const dateText = day ? `${day.date.getUTCDate()} ${MONTHS[day.date.getUTCMonth()]}, ${DAY_FULL[day.weekday]}` : "";
  const timeText = state.time != null && s ? `${fmtTime(state.time)}–${fmtTime(state.time + s.minutes)}` : "";
  $(".js-summary").innerHTML =
    row("Услуга", s?.name) + row("Мастер", m?.name) + row("Дата", dateText) + row("Время", timeText) +
    `<dt>Стоимость</dt><dd class="total">${s ? (s.from ? "от " : "") + rub(s.price) : "—"}</dd>`;
  const ready = s && m && day && state.time != null;
  [".js-b-wa", ".js-b-tg"].forEach((sel) => ($(sel).disabled = !ready));
}

function bookingText() {
  const s = findService(state.service);
  const m = findMaster(state.master);
  const day = bookingDays().find((d) => d.key === state.day);
  return [
    `Здравствуйте! Хочу записаться в ${SALON.name}:`,
    `• Услуга: ${s.name} (${s.from ? "от " : ""}${rub(s.price)})`,
    `• Мастер: ${m.name}`,
    `• Дата: ${day.date.getUTCDate()} ${MONTHS[day.date.getUTCMonth()]}, ${DAY_FULL[day.weekday]}`,
    `• Время: ${fmtTime(state.time)}–${fmtTime(state.time + s.minutes)}`,
    `Имя: ${$(".js-b-name").value.trim()}`,
    `Телефон: ${$(".js-b-phone").value.trim()}`,
  ].join("\n");
}

function validateContacts() {
  if (!$(".js-b-name").value.trim()) { $(".js-b-name").focus(); toast("Укажите имя"); return false; }
  if ($(".js-b-phone").value.replace(/\D/g, "").length < 10) { $(".js-b-phone").focus(); toast("Укажите телефон"); return false; }
  return true;
}

function saveBooking() {
  const s = findService(state.service);
  const list = myBookings();
  list.push({ master: state.master, day: state.day, start: state.time, end: state.time + s.minutes });
  localStorage.setItem("bookings", JSON.stringify(list));
  state.time = null;
  renderBooking();
  renderNextSlots();
}

function toast(text) {
  const el = $(".js-toast");
  el.textContent = text;
  el.classList.add("is-show");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove("is-show"), 2800);
}

function goToBooking() {
  $("#booking").scrollIntoView({ behavior: "smooth" });
}

/* ---------- События ---------- */
function bindEvents() {
  $(".js-hall-tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    state.hall = b.dataset.hall;
    $$(".js-hall-tabs button").forEach((x) => x.classList.toggle("is-active", x === b));
    renderServices();
  });

  document.addEventListener("click", (e) => {
    const sv = e.target.closest("[data-book-service]");
    if (sv) {
      state.service = sv.dataset.bookService;
      const hall = findService(state.service).hall;
      if (findMaster(state.master)?.hall !== hall) state.master = MASTERS.find((m) => m.hall === hall).id;
      state.day ??= bookingDays()[0].key;
      state.time = null;
      renderBooking();
      goToBooking();
    }
    const nx = e.target.closest("[data-next-master]");
    if (nx) {
      state.master = nx.dataset.nextMaster;
      const hall = findMaster(state.master).hall;
      if (findService(state.service)?.hall !== hall) state.service = SERVICES.find((s) => s.hall === hall).id;
      state.day = nx.dataset.nextDay;
      state.time = +nx.dataset.nextTime;
      renderBooking();
      goToBooking();
      return;
    }
    const mb = e.target.closest("[data-book-master]");
    if (mb) {
      state.master = mb.dataset.bookMaster;
      const hall = findMaster(state.master).hall;
      if (findService(state.service)?.hall !== hall) state.service = SERVICES.find((s) => s.hall === hall).id;
      state.day ??= bookingDays()[0].key;
      state.time = null;
      renderBooking();
      goToBooking();
    }
  });

  $(".js-b-service").addEventListener("change", (e) => {
    state.service = e.target.value || null;
    const s = findService(state.service);
    if (s && findMaster(state.master)?.hall !== s.hall) state.master = null;
    state.time = null;
    renderBooking();
  });
  $(".js-b-masters").addEventListener("click", (e) => {
    const b = e.target.closest("[data-master]");
    if (!b) return;
    state.master = b.dataset.master;
    if (!state.service) state.service = SERVICES.find((s) => s.hall === findMaster(state.master).hall).id;
    state.day ??= bookingDays()[0].key;
    state.time = null;
    renderBooking();
  });
  $(".js-b-days").addEventListener("click", (e) => {
    const b = e.target.closest("[data-day]");
    if (!b) return;
    state.day = b.dataset.day;
    state.time = null;
    renderBooking();
  });
  $(".js-b-slots").addEventListener("click", (e) => {
    const b = e.target.closest("[data-time]");
    if (!b || b.classList.contains("is-busy")) return;
    state.time = +b.dataset.time;
    renderBooking();
  });

  $(".js-b-wa").addEventListener("click", () => {
    if (!validateContacts()) return;
    window.open(`https://wa.me/${SALON.whatsapp}?text=${encodeURIComponent(bookingText())}`, "_blank");
    saveBooking();
    toast("Заявка готова, отправьте её в WhatsApp");
  });
  $(".js-b-tg").addEventListener("click", async () => {
    if (!validateContacts()) return;
    try { await navigator.clipboard.writeText(bookingText()); } catch {}
    setTimeout(() => window.open(`https://t.me/${SALON.telegram}`, "_blank"), 600);
    saveBooking();
    toast("Текст записи скопирован, вставьте его в чат");
  });
}

/* Если у салона только один зал — прячем переключатель залов */
function setupHalls() {
  const halls = Object.keys(HALL).filter((h) => SERVICES.some((s) => s.hall === h));
  state.hall = halls[0] || "men";
  $$(".js-hall-tabs button").forEach((b) => {
    b.hidden = !halls.includes(b.dataset.hall);
    b.classList.toggle("is-active", b.dataset.hall === state.hall);
  });
  if (halls.length < 2) $(".js-hall-tabs").hidden = true;
}

/* ---------- Запуск ---------- */
setupHalls();
fillStatic();
updateStatus();
setInterval(updateStatus, 60_000);
renderServices();
renderMasters();
renderNextSlots();
renderServiceSelect();
renderBooking();
bindEvents();
