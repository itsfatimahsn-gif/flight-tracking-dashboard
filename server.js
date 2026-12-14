
require("dotenv").config();

const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

const TOKEN_URL =
    "https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token";

const OPENSKY_URL =
    "https://opensky-network.org/api/states/all";

let accessToken = null;
let tokenExpiresAt = 0;

app.use(express.static(path.join(__dirname, "public")));

async function getAccessToken() {
    if (accessToken && Date.now() < tokenExpiresAt) {
        return accessToken;
    }

    const clientId = process.env.OPENSKY_CLIENT_ID;
    const clientSecret = process.env.OPENSKY_CLIENT_SECRET;

    if (!clientId || !clientSecret) {
        throw new Error("OpenSky credentials are missing from environment variables.");
    }

    const body = new URLSearchParams({
        grant_type: "client_credentials",
        client_id: clientId,
        client_secret: clientSecret
    });

    let response;

    try {
        response = await fetch(TOKEN_URL, {
            method: "POST",
            headers: {
                "Content-Type": "application/x-www-form-urlencoded"
            },
            body,
            signal: AbortSignal.timeout(15000)
        });
    } catch (error) {
        throw new Error(
            `OpenSky authentication network request failed: ${error.message}; cause: ${error.cause?.message || "unknown"}`
        );
    }

    if (!response.ok) {
        const details = await response.text();
        throw new Error(
            `OpenSky authentication failed (${response.status}): ${details}`
        );
    }

    const data = await response.json();

    accessToken = data.access_token;
    tokenExpiresAt = Date.now() + ((data.expires_in || 1800) - 60) * 1000;

    return accessToken;
}

app.get("/api/health", (req, res) => {
    res.json({
        status: "running",
        project: "Global Flight Intelligence Dashboard"
    });
});

app.get("/api/flights", async (req, res) => {
    try {
        const token = await getAccessToken();

        const params = new URLSearchParams({
            lamin: "24",
            lomin: "60",
            lamax: "38",
            lomax: "78"
        });

        let response;

        try {
            response = await fetch(
                `${OPENSKY_URL}?${params.toString()}`,
                {
                    headers: {
                        Authorization: `Bearer ${token}`
                    },
                    signal: AbortSignal.timeout(20000)
                }
            );
        } catch (error) {
            throw new Error(
                `OpenSky aircraft request failed: ${error.message}; cause: ${error.cause?.message || "unknown"}`
            );
        }

        if (response.status === 401) {
            accessToken = null;
            tokenExpiresAt = 0;

            const newToken = await getAccessToken();

            response = await fetch(
                `${OPENSKY_URL}?${params.toString()}`,
                {
                    headers: {
                        Authorization: `Bearer ${newToken}`
                    },
                    signal: AbortSignal.timeout(20000)
                }
            );
        }

        if (!response.ok) {
            const details = await response.text();

            return res.status(response.status).json({
                error: `OpenSky request failed (${response.status})`,
                details
            });
        }

        const data = await response.json();

        const flights = (data.states || []).map(state => ({
            icao24: state[0],
            callsign: state[1]?.trim() || "Unknown",
            originCountry: state[2],
            longitude: state[5],
            latitude: state[6],
            altitude: state[7],
            onGround: state[8],
            velocity: state[9],
            heading: state[10],
            verticalRate: state[11]
        }));

        res.json({
            success: true,
            lastUpdated: data.time,
            totalAircraft: flights.length,
            flights
        });

    } catch (error) {
        console.error("FLIGHT API ERROR:", error.message);
        console.error("ERROR CAUSE:", error.cause || "No additional cause");
        console.error("ERROR STACK:", error.stack);

        res.status(500).json({
            error: "Unable to retrieve flight data.",
            details: error.message
        });
    }
});

app.listen(PORT, () => {
    console.log(`Flight dashboard running at http://localhost:${PORT}`);
});
