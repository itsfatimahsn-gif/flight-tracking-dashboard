
const API_URL = "/api/flights";
const REFRESH_INTERVAL = 60000;
const MAX_TABLE_ROWS = 20;

let flightMap;
let aircraftMarkers = [];

const totalAircraftElement = document.getElementById("total-aircraft");
const airborneElement = document.getElementById("airborne");
const onGroundElement = document.getElementById("on-ground");
const countriesElement = document.getElementById("countries");
const lastUpdatedElement = document.getElementById("last-updated");
const connectionStatusElement = document.getElementById("connection-status");
const flightTableElement = document.getElementById("flight-table");
const recordCountElement = document.getElementById("record-count");
const errorMessageElement = document.getElementById("error-message");

function initializeMap() {
    flightMap = L.map("flight-map").setView([30, 70], 5);

    // Esri World Street Map: no CARTO API key required.
    L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
        {
            attribution: "Tiles &copy; Esri",
            maxZoom: 18
        }
    ).addTo(flightMap);
}

function formatNumber(value, decimals = 0) {
    if (
        value === null ||
        value === undefined ||
        !Number.isFinite(Number(value))
    ) {
        return "N/A";
    }

    return Number(value).toFixed(decimals);
}

function createCell(value, className = "") {
    const cell = document.createElement("td");
    cell.textContent = value;

    if (className) {
        cell.className = className;
    }

    return cell;
}

function updateStatistics(flights, totalAircraft) {
    const airborne = flights.filter(
        flight => flight.onGround === false
    ).length;

    const onGround = flights.filter(
        flight => flight.onGround === true
    ).length;

    const countries = new Set(
        flights
            .map(flight => flight.originCountry)
            .filter(Boolean)
    );

    totalAircraftElement.textContent = formatNumber(totalAircraft);
    airborneElement.textContent = formatNumber(airborne);
    onGroundElement.textContent = formatNumber(onGround);
    countriesElement.textContent = formatNumber(countries.size);
}

function updateTable(flights) {
    flightTableElement.replaceChildren();

    const visibleFlights = flights.slice(0, MAX_TABLE_ROWS);

    visibleFlights.forEach(flight => {
        const row = document.createElement("tr");

        const callsign =
            (flight.callsign || "Unknown").trim() || "Unknown";

        const status = flight.onGround ? "On Ground" : "Airborne";

        row.appendChild(createCell(callsign));
        row.appendChild(createCell(flight.originCountry || "Unknown"));
        row.appendChild(createCell(formatNumber(flight.altitude, 0)));
        row.appendChild(createCell(formatNumber(flight.velocity, 1)));
        row.appendChild(createCell(formatNumber(flight.heading, 1)));

        row.appendChild(
            createCell(
                status,
                flight.onGround ? "status-ground" : "status-airborne"
            )
        );

        flightTableElement.appendChild(row);
    });

    if (visibleFlights.length === 0) {
        const row = document.createElement("tr");
        const cell = createCell("No aircraft records available.");
        cell.colSpan = 6;
        cell.style.textAlign = "center";
        row.appendChild(cell);
        flightTableElement.appendChild(row);
    }

    recordCountElement.textContent =
        `${visibleFlights.length} of ${flights.length} records`;
}

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => {
        const replacements = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        };

        return replacements[character];
    });
}

function updateMap(flights) {
    aircraftMarkers.forEach(marker => {
        flightMap.removeLayer(marker);
    });

    aircraftMarkers = [];

    flights.forEach(flight => {
        if (
            flight.latitude === null ||
            flight.latitude === undefined ||
            flight.longitude === null ||
            flight.longitude === undefined
        ) {
            return;
        }

        const latitude = Number(flight.latitude);
        const longitude = Number(flight.longitude);

        if (
            !Number.isFinite(latitude) ||
            !Number.isFinite(longitude) ||
            latitude < 24 ||
            latitude > 38 ||
            longitude < 60 ||
            longitude > 78
        ) {
            return;
        }

        const callsign =
            (flight.callsign || "Unknown").trim() || "Unknown";

        const marker = L.circleMarker(
            [latitude, longitude],
            {
                radius: 8,
                color: "#ffffff",
                weight: 2,
                fillColor: "#ff3b5c",
                fillOpacity: 1
            }
        );

        marker.bindPopup(`
            <strong>${escapeHTML(callsign)}</strong><br>
            Country: ${escapeHTML(flight.originCountry || "Unknown")}<br>
            Latitude: ${latitude.toFixed(4)}<br>
            Longitude: ${longitude.toFixed(4)}<br>
            Altitude: ${escapeHTML(formatNumber(flight.altitude, 0))} m<br>
            Speed: ${escapeHTML(formatNumber(flight.velocity, 1))} m/s
        `);

        marker.addTo(flightMap);
        aircraftMarkers.push(marker);
    });

    flightMap.setView([30, 70], 5);
}

function updateConnection(status, isConnected) {
    connectionStatusElement.textContent = status;

    const dot = document.querySelector(".live-dot");

    if (dot) {
        dot.style.background = isConnected ? "#24d69a" : "#ff647c";
        dot.style.boxShadow = isConnected
            ? "0 0 12px #24d69a"
            : "0 0 12px #ff647c";
    }
}

async function loadFlights() {
    try {
        errorMessageElement.textContent = "";

        const response = await fetch(API_URL, {
            cache: "no-store"
        });

        if (!response.ok) {
            throw new Error(`Server returned status ${response.status}`);
        }

        const data = await response.json();

        if (!data.success || !Array.isArray(data.flights)) {
            throw new Error("Unexpected flight data format.");
        }

        const flights = data.flights;

        updateStatistics(
            flights,
            data.totalAircraft ?? flights.length
        );

        updateTable(flights);
        updateMap(flights);

        const updatedDate = data.lastUpdated
            ? new Date(data.lastUpdated)
            : new Date();

        lastUpdatedElement.textContent =
            updatedDate.toLocaleTimeString();

        updateConnection("Live data connected", true);

    } catch (error) {
        console.error("Flight data error:", error);

        updateConnection("Connection unavailable", false);

        errorMessageElement.textContent =
            "Unable to load aircraft data. Check that your backend is running.";
    }
}

function startDashboard() {
    initializeMap();
    loadFlights();

    setInterval(loadFlights, REFRESH_INTERVAL);
}

document.addEventListener("DOMContentLoaded", startDashboard);
