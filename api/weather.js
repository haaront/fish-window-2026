function withTimeout(ms) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, cancel: () => clearTimeout(timeout) };
}

export default async function handler(req, res) {
  try {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      return res.status(400).json({ error: 'lat and lon are required numbers' });
    }

    const headers = {
      'Accept': 'application/geo+json, application/json',
      'User-Agent': 'FishWindow private prototype'
    };

    const t = withTimeout(9000);
    const pointsResp = await fetch(`https://api.weather.gov/points/${lat.toFixed(4)},${lon.toFixed(4)}`, {
      headers,
      signal: t.signal
    }).finally(t.cancel);

    if (!pointsResp.ok) {
      if (pointsResp.status === 404) throw new Error('National Weather Service data is only available for U.S. locations.');
      throw new Error(`NWS points failed: ${pointsResp.status}`);
    }

    const points = await pointsResp.json();
    const [hourlyResp, forecastResp] = await Promise.all([
      fetch(points.properties.forecastHourly, { headers }).catch(() => null),
      fetch(points.properties.forecast, { headers }).catch(() => null)
    ]);

    const hourly = hourlyResp?.ok ? await hourlyResp.json() : null;
    const forecast = forecastResp?.ok ? await forecastResp.json() : null;

    let observation = null;
    try {
      const stationsResp = await fetch(points.properties.observationStations, { headers });
      if (stationsResp.ok) {
        const stations = await stationsResp.json();
        const first = stations.features?.[0]?.properties?.stationIdentifier;
        if (first) {
          const obsResp = await fetch(`https://api.weather.gov/stations/${first}/observations/latest`, { headers });
          if (obsResp.ok) observation = await obsResp.json();
        }
      }
    } catch {}

    const current = observation?.properties || {};
    const firstHour = hourly?.properties?.periods?.[0] || null;

    res.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate=1800');
    return res.status(200).json({
      source: 'National Weather Service',
      updated: new Date().toISOString(),
      location: {
        city: points.properties.relativeLocation?.properties?.city || '',
        state: points.properties.relativeLocation?.properties?.state || '',
        office: points.properties.gridId
      },
      current: {
        temperatureF: current.temperature?.value != null ? Math.round(current.temperature.value * 9 / 5 + 32) : firstHour?.temperature ?? null,
        windMph: current.windSpeed?.value != null ? Math.round(current.windSpeed.value * 0.621371) : parseInt(firstHour?.windSpeed || '', 10) || null,
        pressureMb: current.barometricPressure?.value != null ? Math.round(current.barometricPressure.value / 100) : null,
        humidity: current.relativeHumidity?.value != null ? Math.round(current.relativeHumidity.value) : null,
        text: current.textDescription || firstHour?.shortForecast || 'Forecast available'
      },
      hourly: (hourly?.properties?.periods || []).slice(0, 18).map(p => ({
        startTime: p.startTime,
        name: p.name,
        temperature: p.temperature,
        windSpeed: p.windSpeed,
        windDirection: p.windDirection,
        shortForecast: p.shortForecast,
        probabilityOfPrecipitation: p.probabilityOfPrecipitation?.value ?? null
      })),
      daily: (forecast?.properties?.periods || []).slice(0, 8).map(p => ({
        name: p.name,
        temperature: p.temperature,
        windSpeed: p.windSpeed,
        windDirection: p.windDirection,
        shortForecast: p.shortForecast
      }))
    });
  } catch (err) {
    const msg = err.name === 'AbortError' ? 'Weather request timed out. Try again in a minute.' : (err.message || 'Weather lookup failed');
    return res.status(500).json({ error: msg });
  }
}
