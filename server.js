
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

// Serve the frontend from the public folder.
app.use(express.static(path.join(__dirname, "public")));

// Get an OAuth2 access token from OpenSky.
async function getAccessToken() {
    if (accessToken && Date.now() < tokenExpiresAt) {
        return accessToken;
    }

    const clientId = process.env.OPENSKY_CLIENT_ID;
    const clientSecret = process.env.OPENSKY_CLIENT_SECRET;

    if (!clientId || !clientSecret) {
        throw new Error("OpenSky credentials are missing from .env");
    }

    const body = new URLSearchParams({
        grant_type: "client_credentials",
        client_id: clientId,
        client_secret: clientSecret
    });

    const response = await fetch(TOKEN_URL, {
        method: "POST",
        headers: {
            "Content-Type": "application/x-www-form-urlencoded"
        },
        body
    });

    if (!response.ok) {
        throw new Error(`OpenSky authentication failed (${response.status})`);
    }

    const data = await response.json();

    accessToken = data.access_token;
    tokenExpiresAt = Date.now() + ((data.expires_in || 1800) - 60) * 1000;

    return accessToken;
}

// Backend health check.
app.get("/api/health", (req, res) => {
    res.json({
        status: "running",
        project: "Global Flight Intelligence Dashboard"
    });
});

// Get live aircraft around Pakistan.
app.get("/api/flights", async (req, res) => {
    try {
        const token = await getAccessToken();

        const params = new URLSearchParams({
            lamin: "24",
            lomin: "60",
            lamax: "38",
            lomax: "78"
        });

        let response = await fetch(
            `${OPENSKY_URL}?${params.toString()}`,
            {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            }
        );

        if (response.status === 401) {
            accessToken = null;
            tokenExpiresAt = 0;

            const newToken = await getAccessToken();

            response = await fetch(
                `${OPENSKY_URL}?${params.toString()}`,
                {
                    headers: {
                        Authorization: `Bearer ${newToken}`
                    }
                }
            );
        }

        if (!response.ok) {
            return res.status(response.status).json({
                error: `OpenSky request failed (${response.status})`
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
        console.error("Flight API error:", error.message);

        res.status(500).json({
            error: "Unable to retrieve flight data. Check server settings."
        });
    }
});

app.listen(PORT, () => {
    console.log(`Flight dashboard running at http://localhost:${PORT}`);
});
