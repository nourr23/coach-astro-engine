import Fastify from 'fastify'
import { createRequire } from 'module'
const require = createRequire(import.meta.url)
const swe = require('swisseph')

const app = Fastify({ logger: true })

app.get('/health', async () => ({ status: 'ok' }))

function parseTimeToDecimal(timeStr) {
  if (!timeStr) return 0
  const [h = '0', m = '0'] = String(timeStr).split(':')
  const hh = Number(h) || 0
  const mm = Number(m) || 0
  return hh + mm / 60
}

function degreeToSign(deg) {
  if (deg == null) return null
  const signs = ['Aries','Taurus','Gemini','Cancer','Leo','Virgo','Libra','Scorpio','Sagittarius','Capricorn','Aquarius','Pisces']
  const idx = Math.floor(((deg % 360) + 360) % 360 / 30)
  return signs[idx]
}

function setEphePath() {
  const ephePath = process.env.EPHE_PATH || new URL('../ephe', import.meta.url).pathname
  try { swe.swe_set_ephe_path(ephePath) } catch {}
}

app.post('/astro', async (request, reply) => {
  const { date, time = null, latitude, longitude, timezone = null } = request.body || {}
  if (!date || latitude === undefined || longitude === undefined) {
    return reply.code(400).send({ error: 'Missing required fields: date, latitude, longitude' })
  }
  try {
    setEphePath()
    const [y, m, d] = String(date).split('-').map(n => Number(n))
    const hourDec = parseTimeToDecimal(time)
    const jd = swe.swe_julday(y, m, d, hourDec, swe.SE_GREG_CAL)
    const flags = swe.SEFLG_MOSEPH | swe.SEFLG_SPEED

    const sun = swe.swe_calc_ut(jd, swe.SE_SUN, flags)
    const moon = swe.swe_calc_ut(jd, swe.SE_MOON, flags)
    const houses = swe.swe_houses(jd, latitude, longitude, 'P')

    const sun_deg = sun?.longitude ?? (sun?.xx?.[0] ?? null)
    const moon_deg = moon?.longitude ?? (moon?.xx?.[0] ?? null)
    const asc_deg = houses?.ascendant ?? (houses?.ascmc?.[0] ?? null)

    return {
      sun_deg,
      moon_deg,
      asc_deg,
      sun_sign: degreeToSign(sun_deg),
      moon_sign: degreeToSign(moon_deg),
      asc_sign: degreeToSign(asc_deg),
      tz_used: timezone ?? null,
    }
  } catch (err) {
    request.log.error({ err }, 'astro computation failed')
    return reply.code(500).send({ error: 'astro computation failed', details: String(err?.message || err) })
  }
})

const port = process.env.PORT || 8080
app.listen({ port, host: '0.0.0.0' }).catch((err) => {
  app.log.error(err); process.exit(1)
})
