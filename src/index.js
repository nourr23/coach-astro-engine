import Fastify from 'fastify'

const app = Fastify({ logger: true })

app.get('/health', async () => ({ status: 'ok' }))

app.post('/astro', async (request, reply) => {
  const { date, time = null, latitude, longitude, timezone = null } = request.body || {}
  if (!date || latitude === undefined || longitude === undefined) {
    return reply.code(400).send({ error: 'Missing required fields: date, latitude, longitude' })
  }
  return {
    sun_deg: null,
    moon_deg: null,
    asc_deg: null,
    sun_sign: null,
    moon_sign: null,
    asc_sign: null,
    note: 'stub: calculations to be implemented',
  }
})

const port = process.env.PORT || 8080
app.listen({ port, host: '0.0.0.0' }).catch((err) => {
  app.log.error(err); process.exit(1)
})
