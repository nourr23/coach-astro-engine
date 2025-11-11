import Fastify from "fastify";
import { DateTime } from "luxon";
import { createRequire } from "module";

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

const TZfallback = process.env.DEFAULT_TIMEZONE || null;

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
  const deg = ((value % 360) + 360) % 360;
  return deg;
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

  if (timezone || TZfallback) {
    const zone = timezone || TZfallback;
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
      // fall through to manual parsing
    }
  }

  const [y, m, d] = dateStr.split("-").map(Number);
  const hour = parseTimeToDecimal(timeStr);
  return swe.swe_julday(y, m, d, hour, swe.SE_GREG_CAL);
}

app.get("/health", async () => ({ status: "ok" }));

function setEphePath() {
  const ephePath =
    process.env.EPHE_PATH || new URL("../ephe", import.meta.url).pathname;
  try {
    swe.swe_set_ephe_path(ephePath);
  } catch {}
}

app.post("/astro", async (request, reply) => {
  const {
    date,
    time = null,
    latitude,
    longitude,
    timezone = null,
  } = request.body || {};
  if (!date || latitude === undefined || longitude === undefined) {
    return reply
      .code(400)
      .send({ error: "Missing required fields: date, latitude, longitude" });
  }

  try {
    setEphePath();
    const [y, m, d] = String(date)
      .split("-")
      .map((n) => Number(n));
    const hourDec = parseTimeToDecimal(time);
    const jd = swe.swe_julday(y, m, d, hourDec, swe.SE_GREG_CAL);

    const flags = swe.SEFLG_MOSEPH | swe.SEFLG_SPEED; // or SEFLG_SWIEPH for Swiss file mode
    const sun = swe.swe_calc_ut(jd, swe.SE_SUN, flags);
    const moon = swe.swe_calc_ut(jd, swe.SE_MOON, flags);
    const houses = swe.swe_houses(jd, latitude, longitude, "P");

    const sun_deg = sun?.longitude ?? sun?.xx?.[0] ?? null;
    const moon_deg = moon?.longitude ?? moon?.xx?.[0] ?? null;
    const asc_deg = houses?.ascendant ?? houses?.ascmc?.[0] ?? null;

    return {
      sun_deg,
      moon_deg,
      asc_deg,
      sun_sign: degreeToSign(sun_deg),
      moon_sign: degreeToSign(moon_deg),
      asc_sign: degreeToSign(asc_deg),
      tz_used: timezone ?? null,
    };
  } catch (err) {
    request.log.error({ err }, "astro computation failed");
    return reply
      .code(500)
      .send({
        error: "astro computation failed",
        details: String(err?.message || err),
      });
  }
});
const port = process.env.PORT || 8080;
app.listen({ port, host: "0.0.0.0" }).catch((err) => {
  app.log.error(err);
  process.exit(1);
});
