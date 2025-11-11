import Fastify from "fastify";
import { DateTime } from "luxon";
import { createRequire } from "module";
import { performance } from "node:perf_hooks";

const require = createRequire(import.meta.url);
const swe = require("swisseph");

const app = Fastify({ logger: true });

const SIGNS = [
  "Aries",
  "Taurus",
  "Gemini",
  "Cancer",
  "Leo",
  "Virgo",
  "Libra",
  "Scorpio",
  "Sagittarius",
  "Capricorn",
  "Aquarius",
  "Pisces",
];

const TZ_FALLBACK = process.env.DEFAULT_TIMEZONE || null;

function parseTimeToDecimal(timeStr) {
  if (!timeStr) return 0;
  const [h = "0", m = "0", s = "0"] = String(timeStr).split(":");
  const hh = Number(h) || 0;
  const mm = Number(m) || 0;
  const ss = Number(s) || 0;
  return hh + mm / 60 + ss / 3600;
}

function normalizeDegree(value) {
  if (value == null || !Number.isFinite(value)) return null;
  return ((value % 360) + 360) % 360;
}

function degreeToSign(deg) {
  const normalized = normalizeDegree(deg);
  if (normalized == null) return null;
  const idx = Math.floor(normalized / 30);
  return SIGNS[idx] || null;
}

function setEphemerisPath(log) {
  const defaultPath = new URL("../ephe", import.meta.url).pathname;
  const ephePath = process.env.EPHE_PATH || defaultPath;
  try {
    swe.swe_set_ephe_path(ephePath);
  } catch (err) {
    log.error({ err, ephePath }, "Failed to set EPHE_PATH");
  }
  return ephePath;
}

function getJulianDay(dateStr, timeStr, timezone) {
  const isoBase = `${dateStr}T${timeStr || "00:00"}`;

  if (timezone || TZ_FALLBACK) {
    const zone = timezone || TZ_FALLBACK;
    try {
      const dt = DateTime.fromISO(isoBase, { zone });
      if (dt.isValid) {
        const utc = dt.toUTC();
        const fraction = utc.hour + utc.minute / 60 + utc.second / 3600;
        return swe.swe_julday(
          utc.year,
          utc.month,
          utc.day,
          fraction,
          swe.SE_GREG_CAL
        );
      }
    } catch {
      // fallback below
    }
  }

  const [y, m, d] = dateStr.split("-").map(Number);
  const hour = parseTimeToDecimal(timeStr);
  return swe.swe_julday(y, m, d, hour, swe.SE_GREG_CAL);
}

app.get("/health", async () => ({ status: "ok" }));

app.post("/astro", async (request, reply) => {
  const startedAt = performance.now();

  const expectedKey = process.env.ENGINE_API_KEY || null;
  const authHeader = request.headers.authorization || "";
  if (expectedKey && authHeader !== `Bearer ${expectedKey}`) {
    request.log.warn({ ip: request.ip }, "Unauthorized astro request");
    return reply.code(401).send({ error: "Unauthorized" });
  }

  const {
    date,
    time = null,
    latitude,
    longitude,
    timezone = null,
  } = request.body || {};

  if (!date || latitude === undefined || longitude === undefined) {
    const endedAt = performance.now();
    request.log.warn(
      {
        ip: request.ip,
        responseTimeMs: endedAt - startedAt,
        body: request.body,
      },
      "Bad astro request (missing fields)"
    );
    return reply
      .code(400)
      .send({ error: "Missing required fields: date, latitude, longitude" });
  }

  try {
    const ephePath = setEphemerisPath(request.log);
    const jd = getJulianDay(date, time, timezone);
    const useSwiss = Boolean(process.env.EPHE_PATH);
    const flags = useSwiss
      ? swe.SEFLG_SWIEPH | swe.SEFLG_SPEED
      : swe.SEFLG_MOSEPH | swe.SEFLG_SPEED;

    const sun = swe.swe_calc_ut(jd, swe.SE_SUN, flags);
    const moon = swe.swe_calc_ut(jd, swe.SE_MOON, flags);
    const houses = swe.swe_houses(jd, latitude, longitude, "P");

    const sun_deg = normalizeDegree(sun?.longitude ?? sun?.xx?.[0]);
    const moon_deg = normalizeDegree(moon?.longitude ?? moon?.xx?.[0]);
    const asc_deg = normalizeDegree(houses?.ascendant ?? houses?.ascmc?.[0]);

    const result = {
      sun_deg,
      moon_deg,
      asc_deg,
      sun_sign: degreeToSign(sun_deg),
      moon_sign: degreeToSign(moon_deg),
      asc_sign: degreeToSign(asc_deg),
      tz_used: timezone ?? TZ_FALLBACK,
      ephe_mode: useSwiss ? "SWISS" : "MOSEPH",
    };

    const endedAt = performance.now();
    request.log.info(
      {
        ip: request.ip,
        responseTimeMs: endedAt - startedAt,
        ephe_mode: result.ephe_mode,
      },
      "Astro computation success"
    );

    return result;
  } catch (err) {
    const endedAt = performance.now();
    request.log.error(
      { err, ip: request.ip, responseTimeMs: endedAt - startedAt },
      "Astro computation failed"
    );
    return reply.code(500).send({
      error: "astro computation failed",
      details: String(err?.message || err),
      responseTimeMs: endedAt - startedAt,
    });
  }
});

const port = process.env.PORT || 8080;
app.listen({ port, host: "0.0.0.0" }).catch((err) => {
  app.log.error(err);
  process.exit(1);
});
