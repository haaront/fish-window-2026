function stateFromLatLon(lat, lon) {
  const states = [
    { code: 'MA', minLat: 41.1, maxLat: 42.9, minLon: -73.6, maxLon: -69.8 },
    { code: 'RI', minLat: 41.1, maxLat: 42.1, minLon: -71.9, maxLon: -71.0 },
    { code: 'CT', minLat: 40.9, maxLat: 42.1, minLon: -73.8, maxLon: -71.7 },
    { code: 'NY', minLat: 40.4, maxLat: 45.1, minLon: -79.8, maxLon: -71.8 },
    { code: 'NJ', minLat: 38.8, maxLat: 41.4, minLon: -75.6, maxLon: -73.8 },
    { code: 'FL', minLat: 24.4, maxLat: 31.1, minLon: -87.7, maxLon: -80.0 },
    { code: 'TX', minLat: 25.8, maxLat: 36.6, minLon: -106.7, maxLon: -93.5 },
    { code: 'CA', minLat: 32.4, maxLat: 42.1, minLon: -124.6, maxLon: -114.1 }
  ];
  return states.find(s => lat >= s.minLat && lat <= s.maxLat && lon >= s.minLon && lon <= s.maxLon)?.code || 'US';
}
const resources = {
  MA: [
    { label: 'MA pond maps and fish information', url: 'https://www.mass.gov/info-details/massachusetts-pond-maps' },
    { label: 'MA trout stocking report', url: 'https://www.mass.gov/info-details/trout-stocking-report' },
    { label: 'MA freshwater fishing regulations', url: 'https://www.mass.gov/info-details/freshwater-fishing-regulations' }
  ],
  RI: [
    { label: 'RI freshwater fishing', url: 'https://dem.ri.gov/natural-resources-bureau/fish-wildlife/freshwater-fishing' },
    { label: 'RI fishing regulations', url: 'https://dem.ri.gov/natural-resources-bureau/fish-wildlife/freshwater-fishing/freshwater-fishing-regulations' }
  ],
  CT: [
    { label: 'CT fishing guide', url: 'https://portal.ct.gov/deep/fishing/freshwater/freshwater-fishing-guide' },
    { label: 'CT trout stocking', url: 'https://portal.ct.gov/deep/fishing/freshwater/trout-stocking-maps' },
    { label: 'CT fishing regulations', url: 'https://portal.ct.gov/deep/fishing/fishing-regulations' }
  ],
  NY: [
    { label: 'NY freshwater fishing', url: 'https://dec.ny.gov/things-to-do/freshwater-fishing' },
    { label: 'NY trout stocking', url: 'https://dec.ny.gov/things-to-do/freshwater-fishing/stocking' },
    { label: 'NY fishing regulations', url: 'https://dec.ny.gov/things-to-do/freshwater-fishing/regulations' }
  ],
  NJ: [
    { label: 'NJ freshwater fishing', url: 'https://dep.nj.gov/njfw/fishing/freshwater/' },
    { label: 'NJ trout stocking', url: 'https://dep.nj.gov/njfw/fishing/freshwater/trout-stocking/' }
  ],
  FL: [
    { label: 'FL freshwater fishing', url: 'https://myfwc.com/fishing/freshwater/' },
    { label: 'FL fishing regulations', url: 'https://myfwc.com/fishing/freshwater/regulations/' }
  ],
  TX: [
    { label: 'TX fishing reports and lakes', url: 'https://tpwd.texas.gov/fishboat/fish/' },
    { label: 'TX fishing regulations', url: 'https://tpwd.texas.gov/regulations/outdoor-annual/fishing/' }
  ],
  CA: [
    { label: 'CA inland fishing', url: 'https://wildlife.ca.gov/Fishing/Inland' },
    { label: 'CA fishing regulations', url: 'https://wildlife.ca.gov/Fishing/Ocean/Regulations' }
  ],
  US: [
    { label: 'Find local fishing information', url: 'https://www.fws.gov/program/fishing' },
    { label: 'State fish and wildlife agency directory', url: 'https://www.fishwildlife.org/landing/membership/member-list' },
    { label: 'USGS water data', url: 'https://waterdata.usgs.gov/nwis' }
  ]
};
export default async function handler(req, res) {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  const waterType = String(req.query.waterType || 'Water');
  const waterName = String(req.query.waterName || '');
  const state = Number.isFinite(lat) && Number.isFinite(lon) ? stateFromLatLon(lat, lon) : 'US';
  const commonSpecies = waterType === 'River'
    ? ['Smallmouth Bass', 'Trout', 'Catfish', 'Fallfish']
    : waterType === 'Pond'
      ? ['Largemouth Bass', 'Bluegill', 'Chain Pickerel', 'Sunfish']
      : waterType === 'Reservoir'
        ? ['Largemouth Bass', 'Smallmouth Bass', 'Walleye', 'Yellow Perch']
        : ['Largemouth Bass', 'Bluegill', 'Crappie', 'Yellow Perch'];
  res.setHeader('Cache-Control', 's-maxage=86400, stale-while-revalidate=604800');
  return res.status(200).json({
    state,
    waterType,
    waterName,
    commonSpecies,
    links: resources[state] || resources.US,
    note: 'These are state/regional fisheries resources and common species by water type, not a guarantee for the selected waterbody.'
  });
}
