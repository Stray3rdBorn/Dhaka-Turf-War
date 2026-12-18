// the server, the only place allowed to decide what the map looks like

// borrow the area list and the map shape
import { AREAS, type MapState } from '../shared/areas'

// made up numbers so the paint has something to show for now
const SAMPLE: MapState = {
  // at the start every area owns itself
  owners: Object.fromEntries(AREAS.map((area) => [area.id, area.id])),
  // a few fights in progress
  bars: [
    { from: 'mirpur', to: 'uttara', percent: 35 },
    { from: 'dhanmondi', to: 'mohammadpur', percent: 40 },
    { from: 'mohammadpur', to: 'dhanmondi', percent: 65 },
    { from: 'badda', to: 'gulshan', percent: 55 },
    { from: 'motijheel', to: 'farmgate', percent: 20 },
    { from: 'motijheel', to: 'oldDhaka', percent: 75 },
  ],
}

// sends data back as JSON with safe headers
function reply(data: unknown, status = 200): Response {
  // build the answer
  return Response.json(data, {
    // success or error number
    status,
    // never cache live scores and never guess the file type
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  })
}

// Cloudflare calls this for every /api request
export default {
  // runs once per request
  fetch(request: Request): Response {
    // pull out the path part of the link
    const { pathname } = new URL(request.url)
    // only one door exists right now
    if (pathname !== '/api/map') return reply({ error: 'not found' }, 404)
    // the map can only be read, never written
    if (request.method !== 'GET') return reply({ error: 'method not allowed' }, 405)
    // send the map
    return reply(SAMPLE)
  },
}
