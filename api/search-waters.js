function withTimeout(ms) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, cancel: () => clearTimeout(timeout) };
}

async function fetchOverpass(query, timeoutMs = 16000) {
  const endpoints = [
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass-api.de/api/interpreter',
    'https://overpass.osm.ch/api/interpreter'
  ];
  const errors = [];
  for (const endpoint of endpoints) {
    const t = withTimeout(timeoutMs);
    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'User-Agent': 'FishWindow private prototype'
        },
        body: new URLSearchParams({ data: query }),
        signal: t.signal
      }).finally(t.cancel);
      if (resp.ok) return { data: await resp.json(), endpoint };
      errors.push(`${endpoint}: ${resp.status}`);
    } catch (err) {
      errors.push(`${endpoint}: ${err.name === 'AbortError' ? 'timeout' : err.message}`);
    }
  }
  throw new Error(`OpenStreetMap search is temporarily unavailable. Tried ${endpoints.length} map servers. Last errors: ${errors.slice(-2).join(' | ')}`);
}

function haversineMiles(aLat, aLon, bLat, bLon) {
  if (!Number.isFinite(aLat) || !Number.isFinite(aLon) || !Number.isFinite(bLat) || !Number.isFinite(bLon)) return null;
  const R = 3958.8;
  const toRad = d => d * Math.PI / 180;
  const dLat = toRad(bLat - aLat);
  const dLon = toRad(bLon - aLon);
  const lat1 = toRad(aLat);
  const lat2 = toRad(bLat);
  const x = Math.sin(dLat/2)**2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon/2)**2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

function accessStatus(tags = {}) {
  const access = String(tags.access || tags.fishing || '').toLowerCase();
  if (access === 'private' || access === 'no') return { status: 'Restricted/unknown', detail: 'Map data suggests access may be restricted. Verify before fishing.' };
  if (access === 'yes' || access === 'permissive' || tags.leisure === 'fishing') return { status: 'Possibly public', detail: 'Still verify local rules, parking, and fishing regulations.' };
  return { status: 'Access unknown', detail: 'OpenStreetMap does not confirm legal fishing access. Verify before going.' };
}

function regulationLinks(lat, lon) {
  const states = [
    { code: 'MA', minLat: 41.1, maxLat: 42.9, minLon: -73.6, maxLon: -69.8, label: 'Massachusetts fishing regulations', url: 'https://www.mass.gov/info-details/freshwater-fishing-regulations' },
    { code: 'RI', minLat: 41.1, maxLat: 42.1, minLon: -71.9, maxLon: -71.0, label: 'Rhode Island fishing regulations', url: 'https://dem.ri.gov/natural-resources-bureau/fish-wildlife/freshwater-fishing' },
    { code: 'CT', minLat: 40.9, maxLat: 42.1, minLon: -73.8, maxLon: -71.7, label: 'Connecticut fishing regulations', url: 'https://portal.ct.gov/deep/fishing/fishing-regulations' },
    { code: 'NY', minLat: 40.4, maxLat: 45.1, minLon: -79.8, maxLon: -71.8, label: 'New York fishing regulations', url: 'https://dec.ny.gov/things-to-do/freshwater-fishing/regulations' },
    { code: 'NJ', minLat: 38.8, maxLat: 41.4, minLon: -75.6, maxLon: -73.8, label: 'New Jersey fishing regulations', url: 'https://dep.nj.gov/njfw/fishing/freshwater/' },
    { code: 'FL', minLat: 24.4, maxLat: 31.1, minLon: -87.7, maxLon: -80.0, label: 'Florida fishing regulations', url: 'https://myfwc.com/fishing/freshwater/regulations/' },
    { code: 'TX', minLat: 25.8, maxLat: 36.6, minLon: -106.7, maxLon: -93.5, label: 'Texas fishing regulations', url: 'https://tpwd.texas.gov/regulations/outdoor-annual/fishing/' },
    { code: 'CA', minLat: 32.4, maxLat: 42.1, minLon: -124.6, maxLon: -114.1, label: 'California fishing regulations', url: 'https://wildlife.ca.gov/Fishing/Inland' }
  ];
  const found = states.find(s => lat >= s.minLat && lat <= s.maxLat && lon >= s.minLon && lon <= s.maxLon);
  return found ? [found] : [{ code: 'US', label: 'Find local fishing regulations', url: 'https://www.fws.gov/program/fishing' }];
}

function typeFromTags(tags = {}, fallbackType = '') {
  const water = String(tags.water || tags.waterway || tags.natural || tags.landuse || tags.leisure || fallbackType || '').toLowerCase();
  const name = String(tags.name || '').toLowerCase();
  if (tags.waterway === 'river' || tags.waterway === 'stream' || name.includes('river') || name.includes('brook') || name.includes('creek') || name.includes('stream')) return 'River';
  if (water.includes('pond') || name.includes('pond')) return 'Pond';
  if (water.includes('reservoir') || name.includes('reservoir') || tags.landuse === 'reservoir') return 'Reservoir';
  if (water.includes('lake') || name.includes('lake')) return 'Lake';
  if (water.includes('basin') || water.includes('retention')) return 'Pond';
  return 'Water';
}

function likelySpecies(type) {
  if (type === 'River') return ['Smallmouth Bass', 'Trout', 'Catfish', 'Fallfish'];
  if (type === 'Pond') return ['Largemouth Bass', 'Bluegill', 'Chain Pickerel', 'Sunfish'];
  if (type === 'Reservoir') return ['Largemouth Bass', 'Smallmouth Bass', 'Walleye', 'Yellow Perch'];
  if (type === 'Lake') return ['Largemouth Bass', 'Bluegill', 'Crappie', 'Yellow Perch'];
  return ['Largemouth Bass', 'Bluegill', 'Crappie', 'Yellow Perch'];
}

function generatedSpots(type) {
  if (type === 'River') return [
    { name: 'Current seam', type: 'current', x: 31, y: 28, best: 'Morning/evening', score: 84, target: 'Smallmouth / Trout', tactic: 'Cast upstream and let bait drift along the slower edge of current.' },
    { name: 'Bridge/wood eddy', type: 'structure', x: 63, y: 45, best: 'Late morning', score: 78, target: 'Bass / Trout', tactic: 'Fish behind obstructions where current softens.' },
    { name: 'Outside bend', type: 'depth', x: 73, y: 68, best: 'Evening', score: 75, target: 'Catfish / Bass', tactic: 'Work deeper cut-bank water slowly near bottom.' }
  ];
  return [
    { name: 'Wind-blown shoreline', type: 'shoreline', x: 26, y: 30, best: 'Morning', score: 86, target: 'Bass / Bluegill', tactic: 'Start on the bank receiving light wind because bait often stacks there.' },
    { name: 'Shaded structure', type: 'structure', x: 66, y: 38, best: 'Late morning', score: 80, target: 'Bass / Panfish', tactic: 'Cast around docks, wood, rocks, or overhanging trees.' },
    { name: 'Deeper middle edge', type: 'depth', x: 55, y: 62, best: 'Midday', score: 67, target: 'Bass / Pickerel', tactic: 'Slow down and fish deeper edges when the sun gets high.' },
    { name: 'Evening shallows', type: 'shade', x: 39, y: 78, best: 'Sunset', score: 88, target: 'Bass / Bluegill', tactic: 'Use topwater or small moving baits as fish push shallow again.' }
  ];
}

function makeWater({ id, osmType, osmId, name, type, lat, lon, tags = {}, originLat, originLon, source, geometry = null }) {
  const distance = haversineMiles(originLat, originLon, lat, lon);
  return {
    id, osmType, osmId, name, type, lat, lon, tags, source, geometry,
    distanceMiles: distance == null ? null : Number(distance.toFixed(1)),
    access: accessStatus(tags),
    regulationLinks: regulationLinks(lat, lon),
    species: likelySpecies(type),
    structure: type === 'River' ? ['current seams','eddies','outside bends','bridge pilings'] : ['shoreline','shade','weed beds','drop-offs'],
    lures: type === 'River' ? ['inline spinner','tube jig','drifted worm'] : ['topwater','soft plastic worm','spinnerbait','small jig'],
    spots: generatedSpots(type)
  };
}

function isBadWaterName(name = '') {
  return /wastewater|sewage|treatment|settling|lagoon|pool|fountain|stormwater|drainage|septic/i.test(name);
}

export default async function handler(req, res) {
  try {
    const q = String(req.query.q || '').trim();
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    const radiusMiles = Math.min(Math.max(Number(req.query.radiusMiles || 50), 5), 100);
    if (q.length < 2) return res.status(400).json({ error: 'Search text must be at least 2 characters' });

    const results = [];
    const seen = new Set();

    const nomUrl = new URL('https://nominatim.openstreetmap.org/search');
    nomUrl.searchParams.set('q', q);
    nomUrl.searchParams.set('format', 'jsonv2');
    nomUrl.searchParams.set('limit', '12');
    nomUrl.searchParams.set('addressdetails', '1');
    nomUrl.searchParams.set('extratags', '1');
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      const delta = radiusMiles / 69;
      nomUrl.searchParams.set('viewbox', `${lon-delta},${lat+delta},${lon+delta},${lat-delta}`);
      nomUrl.searchParams.set('bounded', '0');
    }

    const nTimeout = withTimeout(9000);
    const nomResp = await fetch(nomUrl, { headers: { 'User-Agent': 'FishWindow private prototype' }, signal: nTimeout.signal }).finally(nTimeout.cancel).catch(() => null);
    if (nomResp?.ok) {
      const nom = await nomResp.json();
      for (const item of nom) {
        const cls = item.class || '';
        const typ = item.type || '';
        const display = item.display_name || '';
        const isWater = cls === 'natural' || cls === 'waterway' || /lake|pond|reservoir|river|stream|brook|creek|water/i.test(`${typ} ${display}`);
        if (!isWater) continue;
        const itemLat = Number(item.lat);
        const itemLon = Number(item.lon);
        if (!Number.isFinite(itemLat) || !Number.isFinite(itemLon)) continue;
        const tags = { name: item.name || display.split(',')[0], natural: cls === 'natural' ? typ : undefined, waterway: cls === 'waterway' ? typ : undefined, water: typ };
        if (isBadWaterName(tags.name || '')) continue;
        const type = typeFromTags(tags, typ);
        const id = `nominatim-${item.osm_type}-${item.osm_id}`;
        if (seen.has(id)) continue;
        seen.add(id);
        results.push(makeWater({ id, osmType: item.osm_type, osmId: item.osm_id, name: tags.name, type, lat: itemLat, lon: itemLon, tags, originLat: lat, originLon: lon, source: 'Nominatim' }));
      }
    }

    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      const radiusMeters = Math.round(radiusMiles * 1609.34);
      const safe = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const overpassQuery = `
[out:json][timeout:18];
(
  way(around:${radiusMeters},${lat},${lon})["name"~"${safe}",i]["natural"="water"];
  relation(around:${radiusMeters},${lat},${lon})["name"~"${safe}",i]["natural"="water"];
  way(around:${radiusMeters},${lat},${lon})["name"~"${safe}",i]["water"];
  relation(around:${radiusMeters},${lat},${lon})["name"~"${safe}",i]["water"];
  way(around:${radiusMeters},${lat},${lon})["name"~"${safe}",i]["waterway"~"river|stream"];
  relation(around:${radiusMeters},${lat},${lon})["name"~"${safe}",i]["waterway"~"river|stream"];
  way(around:${radiusMeters},${lat},${lon})["name"~"${safe}",i]["landuse"="reservoir"];
  relation(around:${radiusMeters},${lat},${lon})["name"~"${safe}",i]["landuse"="reservoir"];
);
out center tags 45;`;
      const overpass = await fetchOverpass(overpassQuery, 14000).catch(() => null);
      if (overpass?.data) {
        for (const el of overpass.data.elements || []) {
          const tags = el.tags || {};
          const itemLat = el.center?.lat || el.lat;
          const itemLon = el.center?.lon || el.lon;
          if (!tags.name || !Number.isFinite(itemLat) || !Number.isFinite(itemLon)) continue;
          if (isBadWaterName(tags.name || '')) continue;
          const id = `overpass-${el.type}-${el.id}`;
          if (seen.has(id)) continue;
          seen.add(id);
          const type = typeFromTags(tags);
          results.push(makeWater({ id, osmType: el.type, osmId: el.id, name: tags.name, type, lat: itemLat, lon: itemLon, tags, originLat: lat, originLon: lon, source: `Overpass (${new URL(overpass.endpoint).host})` }));
        }
      }
    }

    results.sort((a,b) => (a.distanceMiles ?? 9999) - (b.distanceMiles ?? 9999));
    res.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate=1800');
    return res.status(200).json({ source: 'OpenStreetMap Nominatim + Overpass', updated: new Date().toISOString(), query: q, count: results.length, waters: results.slice(0, 30) });
  } catch (err) {
    const msg = err.name === 'AbortError' ? 'Water search timed out. Try a more specific name or smaller radius.' : (err.message || 'Water search failed');
    return res.status(500).json({ error: msg });
  }
}
