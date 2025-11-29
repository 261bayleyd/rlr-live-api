// script.js
// Static "API" files in the same repo
const TIMETABLE_URL = "./rlr_timetable.json";
const CALENDAR_URL = "./calendar_2025_2026.json";

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${url}: ${res.status}`);
  }
  return res.json();
}

// Get query params (?service=blue, ?date=2025-04-06)
function getQueryParam(name) {
  const params = new URLSearchParams(window.location.search);
  return params.get(name);
}

// Format HH:MM
function formatTimeHM(date) {
  const h = date.getHours().toString().padStart(2, "0");
  const m = date.getMinutes().toString().padStart(2, "0");
  return `${h}:${m}`;
}

function getIsoDateFromParamOrToday() {
  const param = getQueryParam("date");
  if (param && /^\d{4}-\d{2}-\d{2}$/.test(param)) {
    return param;
  }
  const now = new Date();
  return now.toISOString().slice(0, 10);
}

// Decide which service colour applies to a given date
function getServiceForDate(calendar, isoDate) {
  const override = getQueryParam("service");
  if (override) {
    return override.toLowerCase();
  }
  const service = calendar.days[isoDate];
  if (!service) {
    return null; // no service (closed or special event you haven't mapped)
  }
  return service.toLowerCase();
}

// Upcoming departures from one station
function getUpcomingDeparturesForStation(timetable, serviceColor, stationId, limit = 6) {
  if (!serviceColor) return [];

  const service = timetable.services[serviceColor];
  if (!service) return [];

  const times = service.departures[stationId] || [];
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const upcoming = [];

  for (const t of times) {
    const [h, m] = t.split(":").map(Number);
    const mins = h * 60 + m;
    const diff = mins - nowMinutes;
    if (diff >= 0) {
      upcoming.push({ time: t, minutesAway: diff });
    }
  }
  return upcoming.slice(0, limit);
}

function renderDepartures(timetable, calendar, isoDate) {
  const container = document.getElementById("departuresContainer");
  container.innerHTML = "";

  const serviceColor = getServiceForDate(calendar, isoDate);
  const statusEl = document.getElementById("serviceStatus");

  if (!serviceColor) {
    statusEl.innerHTML = `No regular timetable advertised for <strong>${isoDate}</strong>.`;
    const msg = document.createElement("div");
    msg.className = "no-trains";
    msg.textContent =
      "The calendar shows no coloured timetable for this date (railway likely closed or special event only).";
    container.appendChild(msg);
    return;
  }

  const serviceDef = timetable.services[serviceColor];
  const serviceName = serviceDef ? serviceDef.name : serviceColor;

  let statusHtml = `Date: <strong>${isoDate}</strong><br>Using <strong>${serviceName}</strong> timetable`;
  const override = getQueryParam("service");
  const dateOverride = getQueryParam("date");
  if (override) {
    statusHtml += ` <span class="pill">service override (?service=${override})</span>`;
  }
  if (dateOverride) {
    statusHtml += ` <span class="pill">date override (?date=${dateOverride})</span>`;
  }
  statusEl.innerHTML = statusHtml;

  const stations = timetable.stations;

  stations.forEach((station) => {
    const block = document.createElement("div");
    block.className = "station-block";

    const title = document.createElement("div");
    title.className = "station-name";
    title.textContent = station.name;
    block.appendChild(title);

    const headerRow = document.createElement("div");
    headerRow.className = "row header-row";
    headerRow.innerHTML = `
      <div>Departure</div>
      <div>Station</div>
      <div class="minutes">In</div>
    `;
    block.appendChild(headerRow);

    const upcoming = getUpcomingDeparturesForStation(
      timetable,
      serviceColor,
      station.id,
      6
    );

    if (!upcoming.length) {
      const p = document.createElement("div");
      p.className = "no-trains";
      p.textContent = "No more trains scheduled today for this timetable.";
      block.appendChild(p);
    } else {
      upcoming.forEach((dep) => {
        const row = document.createElement("div");
        row.className = "row";
        row.innerHTML = `
          <div class="time">${dep.time}</div>
          <div>${station.name}</div>
          <div class="minutes">${dep.minutesAway} min</div>
        `;
        block.appendChild(row);
      });
    }

    container.appendChild(block);
  });
}

async function init() {
  const errorBox = document.getElementById("errorBox");
  errorBox.textContent = "";

  try {
    const [timetable, calendar] = await Promise.all([
      fetchJson(TIMETABLE_URL),
      fetchJson(CALENDAR_URL),
    ]);

    const isoDate = getIsoDateFromParamOrToday();
    renderDepartures(timetable, calendar, isoDate);
  } catch (err) {
    console.error(err);
    errorBox.textContent = "Error loading data: " + err.message;
  }
}

// clock
function startClock() {
  const el = document.getElementById("clock");
  function tick() {
    const now = new Date();
    el.textContent = "Current time: " + formatTimeHM(now);
  }
  tick();
  setInterval(tick, 30 * 1000);
}

document.addEventListener("DOMContentLoaded", () => {
  startClock();
  init();
  setInterval(init, 60 * 1000); // refresh every minute
});
