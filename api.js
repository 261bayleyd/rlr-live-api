// api.js
// RTT-style JSON "API" for next departures from one station on Ruislip Lido Railway.
// Uses the same static data as the main board, but shapes each service like Realtime Trains,
// with realtimeActivated=false and no actual realtime.

const TIMETABLE_URL = "./rlr_timetable.json";
const CALENDAR_URL = "./calendar_2025_2026.json";

// fake TIPLOC / CRS codes for the miniature railway
const STATION_EXTRA = {
  WOODY_BAY: { tiploc: "WOOBAY", crs: "WBY" },
  HASTE_HILL: { tiploc: "HASTEH", crs: "HHL" },
  WILLOW_LAWN: { tiploc: "WLLLAWN", crs: "WLN" }
};

function getQueryParam(name) {
  const params = new URLSearchParams(window.location.search);
  return params.get(name);
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${url}: ${res.status}`);
  }
  return res.json();
}

function getIsoDateFromParamOrToday() {
  const param = getQueryParam("date");
  if (param && /^\d{4}-\d{2}-\d{2}$/.test(param)) {
    return param;
  }
  const now = new Date();
  return now.toISOString().slice(0, 10);
}

function getServiceForDate(calendar, isoDate) {
  const override = getQueryParam("service"); // e.g. ?service=blue
  if (override) {
    return override.toLowerCase();
  }
  const service = calendar.days[isoDate];
  if (!service) return null;
  return service.toLowerCase();
}

function hmToFour(hm) {
  // "14:20" -> "1420"
  if (!hm) return null;
  const [h, m] = hm.split(":");
  return `${h}${m}`;
}

function hmToSix(hm) {
  // "14:20" -> "142000"
  const four = hmToFour(hm);
  return four ? `${four}00` : null;
}

// Return all timetable rows for this station & serviceColor with minutes_until
function getUpcomingDeparturesForStationRaw(timetable, serviceColor, stationId) {
  if (!serviceColor) return [];

  const service = timetable.services[serviceColor];
  if (!service) return [];

  const times = service.departures[stationId] || [];
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const upcoming = [];

  for (let i = 0; i < times.length; i++) {
    const t = times[i];
    const [h, m] = t.split(":").map(Number);
    const mins = h * 60 + m;
    const diff = mins - nowMinutes;
    if (diff >= 0) {
      upcoming.push({
        index: i,          // index in timetable arrays (for origin/dest pairing)
        time: t,           // "HH:MM"
        minutes_until: diff
      });
    }
  }
  return upcoming;
}

// Build RTT-style service object for one timetable row
function buildRttServiceObject({
  timetable,
  station,
  stationId,
  serviceColor,
  serviceDef,
  isoDate,
  row,          // { index, time, minutes_until }
  seq           // 1-based sequence number for the day, for fake UIDs
}) {
  const extras = STATION_EXTRA[stationId] || {};
  const otherStationId =
    stationId === "WOODY_BAY" ? "WILLOW_LAWN" :
    stationId === "WILLOW_LAWN" ? "WOODY_BAY" :
    null;

  const otherDepartures = otherStationId
    ? (timetable.services[serviceColor].departures[otherStationId] || [])
    : [];

  const thisTime = row.time; // "HH:MM"
  const thisTimeFour = hmToFour(thisTime);
  const thisTimeSix = hmToSix(thisTime);

  // Pair by index in timetable (1st WBY departure goes with 1st WLN time etc.)
  const pairedTime = otherDepartures[row.index] || null;
  const pairedTimeFour = hmToFour(pairedTime);
  const pairedTimeSix = hmToSix(pairedTime);

  // Decide whether this station is origin or destination from the array we used above
  let gbttBookedArrival = null;
  let gbttBookedDeparture = null;
  let displayAs = "CALL";

  if (stationId === "WOODY_BAY") {
    // treat as origin
    gbttBookedDeparture = thisTimeFour;
    displayAs = "ORIGIN";
  } else if (stationId === "WILLOW_LAWN") {
    // treat as destination
    gbttBookedArrival = thisTimeFour;
    displayAs = "DESTINATION";
  } else {
    // Haste Hill (if you add times later) – treat as a call
    gbttBookedDeparture = thisTimeFour;
    displayAs = "CALL";
  }

  // Origin/destination arrays, using the paired station if present
  const origin = [];
  const destination = [];

  if (stationId === "WOODY_BAY") {
    // origin: this station
    origin.push({
      tiploc: extras.tiploc || station.id,
      description: station.name,
      workingTime: thisTimeSix,
      publicTime: thisTimeFour
    });
    // destination: paired station if we have one
    if (otherStationId && pairedTime) {
      const otherExtras = STATION_EXTRA[otherStationId] || {};
      const otherStation = (timetable.stations || []).find(
        (s) => s.id === otherStationId
      ) || { id: otherStationId, name: otherStationId };

      destination.push({
        tiploc: otherExtras.tiploc || otherStation.id,
        description: otherStation.name,
        workingTime: pairedTimeSix,
        publicTime: pairedTimeFour
      });
    }
  } else if (stationId === "WILLOW_LAWN") {
    // destination: this station
    destination.push({
      tiploc: extras.tiploc || station.id,
      description: station.name,
      workingTime: thisTimeSix,
      publicTime: thisTimeFour
    });
    // origin: paired origin if we have one
    if (otherStationId && pairedTime) {
      const otherExtras = STATION_EXTRA[otherStationId] || {};
      const otherStation = (timetable.stations || []).find(
        (s) => s.id === otherStationId
      ) || { id: otherStationId, name: otherStationId };

      origin.push({
        tiploc: otherExtras.tiploc || otherStation.id,
        description: otherStation.name,
        workingTime: pairedTimeSix,
        publicTime: pairedTimeFour
      });
    }
  } else {
    // Haste Hill (if you add times later): treat as mid-route call
    origin.push({
      tiploc: extras.tiploc || station.id,
      description: station.name,
      workingTime: thisTimeSix,
      publicTime: thisTimeFour
    });
  }

  const serviceUid = `RLR${seq.toString().padStart(4, "0")}`;
  const trainIdentity = `RL${seq.toString().padStart(2, "0")}`;

  return {
    locationDetail: {
      realtimeActivated: false,
      tiploc: extras.tiploc || station.id,
      crs: extras.crs || station.id.slice(0, 3),
      description: station.name,
      gbttBookedArrival,
      gbttBookedDeparture,
      origin,
      destination,
      isCall: true,
      isPublicCall: true,
      // realtime = false
      realtimeArrival: null,
      realtimeArrivalActual: false,
      realtimeDeparture: null,
      realtimeDepartureActual: false,
      displayAs,
      platform: station.platform || null
    },
    serviceUid,
    runDate: isoDate,
    trainIdentity,
    runningIdentity: trainIdentity,
    atocCode: "RL",
    atocName: "Ruislip Lido Railway",
    serviceType: "train",
    isPassenger: true,
    minutesUntil: row.minutes_until
  };
}

function outputJson(obj) {
  const el = document.getElementById("output");
  el.textContent = JSON.stringify(obj, null, 2);
}

async function main() {
  const stationIdRaw = getQueryParam("station");
  const limitRaw = getQueryParam("limit");

  if (!stationIdRaw) {
    outputJson({
      error: "missing_station",
      message: "Please specify ?station=WOODY_BAY (or HASTE_HILL, WILLOW_LAWN)."
    });
    return;
  }

  const stationId = stationIdRaw.toUpperCase();
  const limit = limitRaw ? parseInt(limitRaw, 10) || 6 : 6;

  try {
    const [timetable, calendar] = await Promise.all([
      fetchJson(TIMETABLE_URL),
      fetchJson(CALENDAR_URL)
    ]);

    const isoDate = getIsoDateFromParamOrToday();
    const serviceColor = getServiceForDate(calendar, isoDate);
    const serviceDef = serviceColor ? timetable.services[serviceColor] : null;

    const baseStation = (timetable.stations || []).find(
      (s) => s.id === stationId
    );

    if (!baseStation) {
      outputJson({
        error: "unknown_station",
        station_requested: stationId,
        message: "Station not found in timetable."
      });
      return;
    }

    if (!serviceColor || !serviceDef) {
      outputJson({
        station: {
          id: baseStation.id,
          name: baseStation.name
        },
        date: isoDate,
        service: null,
        closed: true,
        generated_at: new Date().toISOString(),
        services: [],
        note: "No coloured timetable for this date (railway likely closed or special event)."
      });
      return;
    }

    // upcoming raw departures for this station
    const rawRows = getUpcomingDeparturesForStationRaw(
      timetable,
      serviceColor,
      stationId
    ).slice(0, limit);

    const services = rawRows.map((row, idx) =>
      buildRttServiceObject({
        timetable,
        station: baseStation,
        stationId,
        serviceColor,
        serviceDef,
        isoDate,
        row,
        seq: idx + 1
      })
    );

    const result = {
      station: {
        id: baseStation.id,
        name: baseStation.name
      },
      date: isoDate,
      service: {
        color: serviceColor,
        name: serviceDef.name
      },
      generated_at: new Date().toISOString(),
      services
    };

    outputJson(result);
  } catch (err) {
    console.error(err);
    outputJson({
      error: "internal_error",
      message: err.message
    });
  }
}

main();
