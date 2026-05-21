import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MapContainer, TileLayer, Marker, Popup, Polygon, CircleMarker, LayersControl, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Fish, MapPin, Clock, Waves, Search, Star, Plus, CalendarDays, ThermometerSun,
  Wind, Droplets, Anchor, NotebookPen, SlidersHorizontal, Navigation, Crosshair,
  Radio, RefreshCw, AlertTriangle, Database, ExternalLink, LocateFixed, ShieldAlert,
  Bookmark, BookmarkCheck, Download, Trash2, Map as MapIcon, FileWarning, Layers,
  MousePointerClick, RotateCcw, ParkingCircle, ShipWheel, Trees, Mountain, FishSymbol, Info, ShieldCheck, WifiOff, ChevronDown, ChevronUp
} from 'lucide-react';
import './styles.css';

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png'
});

const WATER_TYPES = ['All', 'Pond', 'Lake', 'Reservoir', 'River', 'Water'];
const TARGETS = ['Any', 'Bass', 'Bluegill', 'Crappie', 'Catfish', 'Trout', 'Pickerel', 'Perch'];
const spotTypeStyles = { shoreline:'spot-shoreline', structure:'spot-structure', depth:'spot-depth', current:'spot-current', shade:'spot-shade' };

const fallbackWaters = [{
  id:'fallback-1',
  name:'Start by finding water',
  type:'Water',
  distanceMiles:0,
  access:{status:'Access unknown', detail:'Tap Use my location, search a waterbody name, or browse the map.'},
  regulationLinks:[],
  species:['Largemouth Bass','Bluegill','Pickerel','Sunfish'],
  structure:['shoreline','shade','drop-offs'],
  lures:['topwater','soft plastic worm','spinnerbait'],
  spots:[
    { name:'Tap Use my location', type:'shoreline', x:26, y:30, best:'Before planning', score:70, target:'Any', tactic:'Start by loading real nearby waters from your GPS, searching by name, or using the map explorer.' },
    { name:'Browse the map', type:'structure', x:66, y:38, best:'Anytime', score:70, target:'Any', tactic:'Click a water marker on the map to select it and see likely fish, tactics, and timing.' }
  ]
}];

function safeParse(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch { return fallback; }
}
function saveJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}
function compactWaters(list, limit = 80) {
  return (list || [])
    .filter(w => w && w.id && !String(w.id).startsWith('fallback'))
    .slice(0, limit)
    .map(w => ({
      ...w,
      geometry: Array.isArray(w.geometry) ? w.geometry.slice(0, 120) : w.geometry
    }));
}
function compactAccess(list, limit = 60) {
  return (list || []).filter(Boolean).slice(0, limit);
}
function marketReadySpeciesSummary(water) {
  const species = (water?.species || []).slice(0, 4);
  return species.length ? species.join(', ') : 'Local species unknown; check state fisheries resources.';
}
function baseScoreForWater(water, weather) {
  let score = 68;
  const current = weather?.current || {};
  const wind = current.windMph ?? 7;
  const temp = current.temperatureF ?? 68;
  const text = (current.text || '').toLowerCase();
  if (water.type === 'Pond' || water.type === 'Lake') score += 8;
  if (water.type === 'River') score += 5;
  if ((water.distanceMiles ?? 99) <= 3) score += 2;
  if (wind >= 4 && wind <= 12) score += 7;
  if (wind > 18) score -= 12;
  if (temp >= 55 && temp <= 78) score += 6;
  if (text.includes('cloud') || text.includes('overcast')) score += 5;
  if (text.includes('rain')) score -= 2;
  if (text.includes('thunder') || text.includes('storm')) score -= 18;
  return Math.max(25, Math.min(96, Math.round(score)));
}
function scoreWithTarget(water, target, weather) {
  let score = baseScoreForWater(water, weather);
  if (target !== 'Any' && water.species?.some(s => s.toLowerCase().includes(target.toLowerCase()))) score += 7;
  if (target !== 'Any' && !water.species?.some(s => s.toLowerCase().includes(target.toLowerCase()))) score -= 10;
  return Math.max(18, Math.min(98, score));
}
function activityForHour(i, water, weather) {
  const hour = weather?.hourly?.[i];
  const date = hour ? new Date(hour.startTime) : new Date(Date.now() + i*60*60*1000);
  const h = date.getHours();
  const lowLight = h <= 8 || h >= 18 ? 92 : h >= 11 && h <= 15 ? 42 : 68;
  const temp = hour?.temperature ?? weather?.current?.temperatureF ?? 68;
  const wind = parseInt(hour?.windSpeed || '', 10) || weather?.current?.windMph || 7;
  const forecast = (hour?.shortForecast || weather?.current?.text || '').toLowerCase();
  let weatherScore = 70;
  if (forecast.includes('cloud') || forecast.includes('overcast')) weatherScore += 10;
  if (forecast.includes('rain')) weatherScore -= 4;
  if (forecast.includes('thunder')) weatherScore -= 25;
  if (wind >= 4 && wind <= 12) weatherScore += 8;
  if (wind > 18) weatherScore -= 14;
  const tempScore = temp >= 55 && temp <= 78 ? 82 : temp > 84 || temp < 42 ? 45 : 64;
  const waterTypeBoost = water.type === 'River' ? 3 : water.type === 'Pond' ? 5 : 4;
  return Math.max(15, Math.min(98, Math.round(lowLight*.34 + weatherScore*.33 + tempScore*.25 + waterTypeBoost)));
}
function mergeWaters(existing, incoming) {
  const byId = new Map();
  [...existing, ...incoming].forEach(w => {
    if (!w?.id) return;
    byId.set(w.id, { ...byId.get(w.id), ...w });
  });
  return [...byId.values()];
}
function Badge({children, kind=''}) {
  return <span className={`badge ${kind}`}>{children}</span>;
}
function Metric({icon:Icon, label, value}) {
  return <div className="metric"><span><Icon size={16}/>{label}</span><b>{value ?? '—'}</b></div>;
}
function ScoreRing({score}) {
  return <div className="score-ring" style={{'--score':`${score}%`}}><div className="score-number">{score}</div><div className="score-sub">/100</div></div>;
}

function EmptyStart({ onLocate }) {
  return <div className="empty-start">
    <ShieldAlert size={34}/>
    <h2>Find fishable water near you</h2>
    <p>Use GPS, search by name, or browse the map to load nearby waters. Save favorites and add your own structure/depth notes.</p>
    <button className="primary" onClick={onLocate}><Crosshair size={16}/> Use my location</button>
    <p className="tiny">The map uses OpenStreetMap tiles and waterbody data. Verify public access and regulations before fishing.</p>
  </div>
}

function MapUpdater({ center }) {
  const map = useMap();
  useEffect(() => {
    if (center?.lat && center?.lon) map.setView([center.lat, center.lon], Math.max(map.getZoom(), 12));
  }, [center?.lat, center?.lon]);
  return null;
}

function MapEvents({ setMapCenter, setMapZoom, onMapClick }) {
  useMapEvents({
    moveend: (e) => {
      const c = e.target.getCenter();
      setMapCenter({ lat: c.lat, lon: c.lng });
      setMapZoom(e.target.getZoom());
    },
    zoomend: (e) => setMapZoom(e.target.getZoom()),
    click: (e) => onMapClick?.({ lat: e.latlng.lat, lon: e.latlng.lng })
  });
  return null;
}

function clusterWaters(waters, zoom) {
  if (zoom >= 12 || waters.length < 45) return waters.map(w => ({ kind: 'water', water: w }));
  const precision = zoom <= 9 ? 1 : 2;
  const groups = new Map();
  waters.forEach(w => {
    if (!Number.isFinite(w.lat) || !Number.isFinite(w.lon)) return;
    const key = `${w.lat.toFixed(precision)}-${w.lon.toFixed(precision)}`;
    const group = groups.get(key) || { kind: 'cluster', lat: 0, lon: 0, count: 0, waters: [] };
    group.lat += w.lat; group.lon += w.lon; group.count += 1; group.waters.push(w);
    groups.set(key, group);
  });
  return [...groups.values()].map(g => g.count === 1 ? { kind: 'water', water: g.waters[0] } : { ...g, lat: g.lat / g.count, lon: g.lon / g.count });
}

function AccessIcon({ type }) {
  if (type?.includes('Boat')) return <ShipWheel size={14}/>;
  if (type?.includes('Parking')) return <ParkingCircle size={14}/>;
  if (type?.includes('Trail')) return <Mountain size={14}/>;
  if (type?.includes('Park')) return <Trees size={14}/>;
  return <FishSymbol, Info, ShieldCheck, WifiOff, ChevronDown, ChevronUp size={14}/>;
}

function WaterMap({ waters, selected, onSelect, coords, mapCenter, setMapCenter, mapZoom, setMapZoom, onLoadMapArea, loadingMap, accessPoints, onLoadAccess, personalSpots, onAddPersonalSpot, autoLoadMap, setAutoLoadMap }) {
  const initial = coords || selected || { lat: 42.125, lon: -71.102 };
  const validWaters = waters.filter(w => Number.isFinite(w.lat) && Number.isFinite(w.lon));
  const clustered = clusterWaters(validWaters, mapZoom);
  return (
    <div className="card map-card">
      <div className="map-head">
        <div>
          <h3><MapIcon size={18}/> Map Explorer</h3>
          <p>Browse the map, load water bodies in view, click a lake/pond/river marker or polygon, and see fishing info.</p>
        </div>
        <div className="map-actions">
          <button className="mini-btn" onClick={onLoadMapArea} disabled={loadingMap}><Layers size={15}/>{loadingMap ? 'Loading...' : 'Load waters in map view'}</button>
          <button className={`mini-btn ${autoLoadMap ? 'active-mini' : ''}`} onClick={() => setAutoLoadMap(!autoLoadMap)}><RefreshCw size={15}/> Auto-load {autoLoadMap ? 'on' : 'off'}</button>
          <button className="mini-btn" onClick={onLoadAccess}><ParkingCircle size={15}/> Load access</button>
          <button className="mini-btn" onClick={() => coords && setMapCenter(coords)}><Crosshair size={15}/> Center GPS</button>
          <button className="mini-btn" onClick={onAddPersonalSpot}><Plus size={15}/> Add spot at center</button>
        </div>
      </div>
      <div className="leaflet-wrap">
        <MapContainer center={[initial.lat || 42.125, initial.lon || -71.102]} zoom={12} scrollWheelZoom={true} className="leaflet-map">
          <LayersControl position="topright">
            <LayersControl.BaseLayer checked name="Street map">
              <TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            </LayersControl.BaseLayer>
            <LayersControl.BaseLayer name="Satellite">
              <TileLayer attribution='Tiles &copy; Esri' url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}" />
            </LayersControl.BaseLayer>
          </LayersControl>
          <MapUpdater center={mapCenter || coords || selected} />
          <MapEvents setMapCenter={setMapCenter} setMapZoom={setMapZoom} onMapClick={() => {}} />
          {coords && <Marker position={[coords.lat, coords.lon]}><Popup>Your location</Popup></Marker>}

          {validWaters.filter(w => Array.isArray(w.geometry) && w.geometry.length >= 3).map(w => (
            <Polygon key={`poly-${w.id}`} positions={w.geometry} pathOptions={{ weight: selected?.id === w.id ? 4 : 2, fillOpacity: selected?.id === w.id ? 0.35 : 0.15 }} eventHandlers={{ click: () => onSelect(w) }}>
              <Popup><div className="popup"><b>{w.name}</b><span>{w.type}</span><button onClick={() => onSelect(w)}>View fishing info</button></div></Popup>
            </Polygon>
          ))}

          {clustered.map(item => item.kind === 'cluster' ? (
            <CircleMarker key={`cluster-${item.lat}-${item.lon}`} center={[item.lat, item.lon]} radius={15} pathOptions={{ weight: 2, fillOpacity: 0.85 }}>
              <Popup><div className="popup"><b>{item.count} waters nearby</b><span>Zoom in to separate markers.</span></div></Popup>
            </CircleMarker>
          ) : (
            <Marker key={item.water.id} position={[item.water.lat, item.water.lon]} eventHandlers={{ click: () => onSelect(item.water) }}>
              <Popup>
                <div className="popup">
                  <b>{item.water.name}</b>
                  <span>{item.water.type} • {item.water.distanceMiles ?? '—'} mi</span>
                  <span>Likely: {(item.water.species || []).slice(0,3).join(', ')}</span>
                  <button onClick={() => onSelect(item.water)}>View fishing info</button>
                </div>
              </Popup>
            </Marker>
          ))}

          {accessPoints.map(p => (
            <CircleMarker key={`access-${p.id}`} center={[p.lat, p.lon]} radius={8} pathOptions={{ color: '#f97316', fillColor: '#fb923c', fillOpacity: 0.9 }}>
              <Popup><div className="popup"><b>{p.name}</b><span>{p.type} • {p.distanceMiles} mi</span><span>Access tag: {p.access}</span></div></Popup>
            </CircleMarker>
          ))}

          {personalSpots.map(p => (
            <CircleMarker key={`personal-${p.id}`} center={[p.lat, p.lon]} radius={9} pathOptions={{ color: '#7c3aed', fillColor: '#a78bfa', fillOpacity: 0.95 }}>
              <Popup><div className="popup"><b>{p.name}</b><span>{p.note}</span><span>{p.depth ? `Depth: ${p.depth}` : ''}</span></div></Popup>
            </CircleMarker>
          ))}
        </MapContainer>
      </div>
      <div className="map-note-grid">
        <p className="map-note"><MousePointerClick size={14}/> Pan/zoom, then tap “Load waters in map view.” Polygons display when OpenStreetMap geometry is available.</p>
        <p className="map-note"><ParkingCircle size={14}/> Orange dots are ramps/parking/trailheads/access. Purple dots are your personal spots.</p>
      </div>
    </div>
  );
}

function FishingSpotMap({ water, selectedSpot, setSelectedSpot }) {
  const activeSpot = water.spots?.[selectedSpot] || water.spots?.[0];
  const osmUrl = water.osmType && water.osmId ? `https://www.openstreetmap.org/${water.osmType}/${water.osmId}` : null;
  const mapsUrl = water.lat && water.lon ? `https://www.google.com/maps/search/?api=1&query=${water.lat},${water.lon}` : null;
  return (
    <div className="spot-map-wrap">
      <div className="section-title-row">
        <div><h3>Where to fish on {water.name}</h3><p>Generated zones based on waterbody type. Exact real contours/access require map/depth layers later.</p></div>
        <div className="link-row">
          {mapsUrl && <a className="osm-link" href={mapsUrl} target="_blank" rel="noreferrer"><MapIcon size={14}/> Map</a>}
          {osmUrl && <a className="osm-link" href={osmUrl} target="_blank" rel="noreferrer"><ExternalLink size={14}/> OSM</a>}
        </div>
      </div>
      <div className={`spot-map ${water.type?.toLowerCase()}`}>
        <div className="shore shore-left"></div><div className="shore shore-right"></div><div className="underwater-hump"></div>
        {water.type === 'River' && <div className="river-current"></div>}
        {water.spots?.map((spot,index)=>(
          <button key={spot.name} className={`map-pin ${spotTypeStyles[spot.type]||''} ${selectedSpot===index?'active':''}`} style={{left:`${spot.x}%`, top:`${spot.y}%`}} onClick={()=>setSelectedSpot(index)} aria-label={spot.name}/>
        ))}
      </div>
      {activeSpot && <div className="spot-detail"><div><h4>{activeSpot.name}</h4><p>Best time: {activeSpot.best} • Target: {activeSpot.target}</p></div><Badge kind="dark">{activeSpot.score}/100</Badge><p className="tactic">{activeSpot.tactic}</p></div>}
      <div className="legend">{Object.entries(spotTypeStyles).map(([label,cls])=><span key={label}><i className={cls}></i>{label}</span>)}</div>
    </div>
  );
}

function App() {
  const [selectedType,setSelectedType]=useState('All');
  const [target,setTarget]=useState('Any');
  const [filterQuery,setFilterQuery]=useState('');
  const [waterSearch,setWaterSearch]=useState('');
  const [radiusMiles,setRadiusMiles]=useState(8);
  const [includeUnnamed,setIncludeUnnamed]=useState(true);
  const [coords,setCoords]=useState(null);
  const [mapCenter,setMapCenter]=useState(null);
  const [mapZoom,setMapZoom]=useState(12);
  const [weather,setWeather]=useState(null);
  const [watersMeta,setWatersMeta]=useState(null);
  const [waters,setWaters]=useState(()=>safeParse('fishwindow-map-water-cache', fallbackWaters));
  const [selectedId,setSelectedId]=useState(()=>safeParse('fishwindow-map-selected', fallbackWaters[0].id));
  const [selectedSpot,setSelectedSpot]=useState(0);
  const [loading,setLoading]=useState(false);
  const [loadingMap,setLoadingMap]=useState(false);
  const [accessPoints,setAccessPoints]=useState(()=>safeParse('fishwindow-map-access-cache',[]));
  const [personalSpots,setPersonalSpots]=useState(()=>safeParse('fishwindow-personal-spots',[]));
  const [speciesInfo,setSpeciesInfo]=useState(null);
  const [showAbout,setShowAbout]=useState(false);
  const [showAdvanced,setShowAdvanced]=useState(false);
  const [autoLoadMap,setAutoLoadMap]=useState(false);
  const [lastMapLoadKey,setLastMapLoadKey]=useState('');
  const [offlineNotice,setOfflineNotice]=useState(!navigator.onLine);
  const [searching,setSearching]=useState(false);
  const [error,setError]=useState('');
  const [mode,setMode]=useState('start');
  const [favorites,setFavorites]=useState(()=>safeParse('fishwindow-map-favorites',[]));
  const [catchLog,setCatchLog]=useState(()=>safeParse('fishwindow-map-catches',[]));
  const [newCatch,setNewCatch]=useState('');

  useEffect(()=>{ if('serviceWorker' in navigator) navigator.serviceWorker.register('/service-worker.js').catch(()=>{}); },[]);
  useEffect(() => {
    const on = () => setOfflineNotice(false);
    const off = () => setOfflineNotice(true);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  useEffect(()=>saveJson('fishwindow-map-catches',catchLog),[catchLog]);
  useEffect(()=>saveJson('fishwindow-map-favorites',favorites),[favorites]);
  useEffect(()=>saveJson('fishwindow-map-water-cache',compactWaters(waters)),[waters]);
  useEffect(()=>saveJson('fishwindow-map-selected',selectedId),[selectedId]);
  useEffect(()=>saveJson('fishwindow-map-access-cache',compactAccess(accessPoints)),[accessPoints]);
  useEffect(()=>saveJson('fishwindow-personal-spots',personalSpots),[personalSpots]);

  async function fetchJson(url) {
    const resp = await fetch(url);
    if(!resp.ok){ let msg=`Request failed: ${resp.status}`; try{msg=(await resp.json()).error||msg}catch{}; throw new Error(msg); }
    return resp.json();
  }

  async function loadNearby(nextCoords=coords) {
    if(!nextCoords) return;
    setLoading(true); setError(''); setMode('nearby');
    try {
      const [weatherResult, waterData] = await Promise.all([
        fetchJson(`/api/weather?lat=${nextCoords.lat}&lon=${nextCoords.lon}`).catch(err => ({ error: err.message, current: null, hourly: [] })),
        fetchJson(`/api/nearby-waters?lat=${nextCoords.lat}&lon=${nextCoords.lon}&radiusMiles=${radiusMiles}&includeUnnamed=${includeUnnamed}`)
      ]);
      if (weatherResult.error) setError(weatherResult.error);
      else setWeather(weatherResult);
      setWatersMeta(waterData);
      const merged = waterData.waters?.length ? mergeWaters(waters.filter(w=>!String(w.id).startsWith('fallback')), waterData.waters) : waters;
      const nextWaters = merged.length ? merged : fallbackWaters;
      setWaters(nextWaters); setSelectedId(nextWaters[0].id); setSelectedSpot(0); setMapCenter(nextCoords); if (nextWaters[0] && !String(nextWaters[0].id).startsWith('fallback')) loadSpeciesInfo(nextWaters[0]);
    } catch(err){ setError(err.message || 'Nearby lookup failed. Showing cached waters if available.'); }
    finally{ setLoading(false); }
  }

  function locate() {
    if(!navigator.geolocation){ setError('This browser does not support geolocation. Open the site in Safari/Chrome over HTTPS.'); return; }
    setLoading(true); setError('');
    navigator.geolocation.getCurrentPosition(
      pos => { const next={lat:pos.coords.latitude, lon:pos.coords.longitude}; setCoords(next); setMapCenter(next); loadNearby(next); },
      err => { setLoading(false); setError(err.message || 'Location permission denied. Check browser/location settings and try again.'); },
      {enableHighAccuracy:true, timeout:12000, maximumAge:60000}
    );
  }

  async function loadWeatherOnly(nextCoords) {
    if(!nextCoords) return;
    try { const data = await fetchJson(`/api/weather?lat=${nextCoords.lat}&lon=${nextCoords.lon}`); setWeather(data); }
    catch(err) { setError(prev => prev ? prev + ' • ' + err.message : err.message); }
  }

  async function searchWaterByName() {
    if(waterSearch.trim().length < 2){ setError('Type at least 2 characters, like “Ames Pond” or “Charles River”.'); return; }
    setSearching(true); setError(''); setMode('search');
    try {
      if(coords) await loadWeatherOnly(coords);
      const latLon = coords ? `&lat=${coords.lat}&lon=${coords.lon}` : '';
      const data = await fetchJson(`/api/search-waters?q=${encodeURIComponent(waterSearch.trim())}${latLon}&radiusMiles=${Math.max(radiusMiles,50)}`);
      setWatersMeta(data);
      const found = data.waters?.length ? data.waters : [];
      const merged = mergeWaters(waters.filter(w=>!String(w.id).startsWith('fallback')), found);
      const nextWaters = merged.length ? merged : fallbackWaters;
      setWaters(nextWaters);
      if (found[0]) { setSelectedId(found[0].id); setMapCenter(found[0]); loadSpeciesInfo(found[0]); }
      setSelectedSpot(0);
      if(!data.waters?.length) setError(`No water bodies found for “${waterSearch}”. Try a broader name, nearby town, or reduce the wording.`);
    } catch(err){ setError(err.message || 'Water search failed'); }
    finally{ setSearching(false); }
  }

  async function loadMapArea() {
    const center = mapCenter || coords;
    if (!center) { setError('Move the map or use your location first, then load waters in the map view.'); return; }
    setLoadingMap(true); setError(''); setMode('map');
    try {
      const data = await fetchJson(`/api/map-waters?lat=${center.lat}&lon=${center.lon}&radiusMiles=${mapZoom >= 13 ? 3 : 5}`);
      setWatersMeta(data);
      const merged = mergeWaters(waters.filter(w=>!String(w.id).startsWith('fallback')), data.waters || []);
      const nextWaters = merged.length ? merged : fallbackWaters;
      setWaters(nextWaters);
      if (data.waters?.[0]) { setSelectedId(data.waters[0].id); loadSpeciesInfo(data.waters[0]); }
      setSelectedSpot(0);
    } catch (err) {
      setError(err.message || 'Map water lookup failed. Showing cached waters if available.');
    } finally {
      setLoadingMap(false);
    }
  }


  async function loadAccessPoints() {
    const center = mapCenter || coords || selected;
    if (!center?.lat || !center?.lon) { setError('Move the map or use your location first, then load access points.'); return; }
    try {
      const data = await fetchJson(`/api/access-points?lat=${center.lat}&lon=${center.lon}&radiusMiles=${mapZoom >= 13 ? 2 : 3}`);
      setAccessPoints(data.points || []);
      if (!data.points?.length) setError('No ramps, parking, trailheads, or fishing access points found in this map area.');
    } catch (err) {
      setError(err.message || 'Access-point lookup failed. Showing cached access points if available.');
    }
  }

  async function loadSpeciesInfo(water) {
    if (!water?.lat || !water?.lon) return;
    try {
      const data = await fetchJson(`/api/species-info?lat=${water.lat}&lon=${water.lon}&waterType=${encodeURIComponent(water.type || 'Water')}&waterName=${encodeURIComponent(water.name || '')}`);
      setSpeciesInfo(data);
    } catch {}
  }

  function addPersonalSpotAtCenter() {
    const center = mapCenter || selected || coords;
    if (!center?.lat || !center?.lon) { setError('Move the map or use your location first, then add a personal spot.'); return; }
    const name = prompt('Name this fishing spot:', `Spot near ${selected?.name || 'map center'}`);
    if (!name) return;
    const note = prompt('Notes/structure/bait:', 'weed edge, drop-off, dock, current seam, etc.') || '';
    const depth = prompt('Depth estimate (optional):', '') || '';
    setPersonalSpots(prev => [{ id: `personal-${Date.now()}`, name, note, depth, lat: center.lat, lon: center.lon, waterName: selected?.name || '', createdAt: new Date().toISOString() }, ...prev].slice(0, 100));
  }

  useEffect(()=>{ if(coords && mode==='nearby') loadNearby(coords); },[radiusMiles,includeUnnamed]);

  
  useEffect(() => {
    if (!autoLoadMap || !mapCenter?.lat || !mapCenter?.lon || mapZoom < 12) return;
    const key = `${mapCenter.lat.toFixed(3)}-${mapCenter.lon.toFixed(3)}-${Math.floor(mapZoom)}`;
    if (key === lastMapLoadKey) return;
    const timer = setTimeout(() => {
      setLastMapLoadKey(key);
      loadMapArea();
    }, 1200);
    return () => clearTimeout(timer);
  }, [autoLoadMap, mapCenter?.lat, mapCenter?.lon, mapZoom]);

const ranked = useMemo(()=>waters
    .filter(w=>selectedType==='All'||w.type===selectedType)
    .filter(w=>`${w.name} ${w.type} ${(w.species||[]).join(' ')}`.toLowerCase().includes(filterQuery.toLowerCase()))
    .map(w=>({...w, score:scoreWithTarget(w,target,weather), favorite:favorites.some(f=>f.id===w.id)}))
    .sort((a,b)=>b.favorite-a.favorite||b.score-a.score||((a.distanceMiles??9999)-(b.distanceMiles??9999))),[waters,selectedType,filterQuery,target,weather,favorites]);

  const selected = ranked.find(w=>w.id===selectedId)||ranked[0]||waters[0]||fallbackWaters[0];
  const selectedScore = scoreWithTarget(selected,target,weather);
  const bestNow = ranked[0]||selected;
  const activeSpot = selected.spots?.[selectedSpot]||selected.spots?.[0];
  const isFavorite = favorites.some(f=>f.id===selected.id);
  const hourly = Array.from({length:10},(_,i)=>{ const hour=weather?.hourly?.[i]; const label=hour?new Date(hour.startTime).toLocaleTimeString([],{hour:'numeric'}):`${i+1}h`; return {time:label, score:activityForHour(i,selected,weather), forecast:hour?.shortForecast||''}; });
  const bestHour=[...hourly].sort((a,b)=>b.score-a.score)[0];

  function selectWater(water) {
    setWaters(prev => mergeWaters(prev.filter(w=>!String(w.id).startsWith('fallback')), [water]));
    setSelectedId(water.id);
    setSelectedSpot(0);
    setMapCenter(water);
    loadSpeciesInfo(water);
  }

  function toggleFavorite(water=selected) {
    if (!water || water.id?.startsWith('fallback')) return;
    setFavorites(prev => prev.some(f=>f.id===water.id) ? prev.filter(f=>f.id!==water.id) : [{ id: water.id, name: water.name, type: water.type, lat: water.lat, lon: water.lon, distanceMiles: water.distanceMiles, savedAt: new Date().toISOString() }, ...prev].slice(0,50));
  }

  function addCatch(){ if(!newCatch.trim())return; setCatchLog([{species:newCatch.trim(), place:selected.name, time:new Date().toLocaleString(), length:'—'},...catchLog]); setNewCatch(''); }
  function clearCatches(){ if(confirm('Clear local catch log on this device?')) setCatchLog([]); }
  function clearWaterCache(){ if(confirm('Clear cached water search results on this device?')) { setWaters(fallbackWaters); setAccessPoints([]); setSelectedId(fallbackWaters[0].id); localStorage.removeItem('fishwindow-map-water-cache'); localStorage.removeItem('fishwindow-map-access-cache'); } }
  function exportData() {
    const data = { exportedAt: new Date().toISOString(), favorites, catchLog, cachedWaters: waters, accessPoints, personalSpots };
    const blob = new Blob([JSON.stringify(data,null,2)], { type:'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href=url; a.download='fishwindow-map-backup.json'; a.click(); URL.revokeObjectURL(url);
  }

  return (
    <main className="app">
      <header className="hero">
        <div className="brand"><div className="logo"><Fish size={28}/></div><div><h1>FishWindow</h1><p>Fishing map, live weather, access points, resources, favorites, and catch logging.</p></div></div>
        <div className="header-actions"><button className="about-btn" onClick={()=>setShowAbout(!showAbout)}><Info size={16}/> About</button><button className="location-btn" onClick={locate} disabled={loading}><Crosshair size={16}/>{loading?'Loading...':'Use my location'}</button></div>
      </header>

      {showAbout && <section className="about-panel">
        <div><h3><ShieldCheck size={18}/> Release readiness notes</h3><p>FishWindow is a planning tool. It uses OpenStreetMap for map waterbodies/access points and National Weather Service for U.S. weather. It stores your favorites, catches, cache, and personal spots locally on this device.</p></div>
        <div><h3><FileWarning size={18}/> Important limitations</h3><p>Always verify legal access, private property, licenses, seasons, size/bag limits, water quality, and safety. Species are estimated unless confirmed by linked state resources or your own notes.</p></div>
      </section>}

      {mode==='start' && <EmptyStart onLocate={locate}/>}

      <section className="notice">
        <FileWarning size={18}/>
        <div><b>Access and regulations warning:</b> FishWindow can find map waterbodies, but it does not prove legal public access, license rules, seasons, size limits, or safety. Verify before fishing.</div>
      </section>
      {offlineNotice && <section className="offline"><WifiOff size={18}/><div><b>Offline mode:</b> showing cached waters and saved data. Live map/weather searches need internet.</div></section>}

      <section className="grid top-grid">
        <div className="card hero-card">
          <div>
            <p className="eyebrow">{mode==='search'?'Best search result':mode==='map'?'Selected from map':'Best real nearby water right now'}</p>
            <h2>{bestNow.name}</h2>
            <div className="badges">
              <Badge kind="peak">{bestNow.score>=88?'Peak':bestNow.score>=75?'Great':'Good'} bite</Badge>
              <Badge><MapPin size={13}/>{bestNow.distanceMiles ?? '—'} mi</Badge>
              <Badge><Waves size={13}/>{bestNow.type}</Badge>
              <Badge kind="warn"><ShieldAlert size={13}/>{bestNow.access?.status || 'Access unknown'}</Badge>
            </div>
            <p className="summary">Start at <b>{bestNow.spots?.[0]?.name || 'the most fishable shoreline'}</b>. Likely catches: {marketReadySpeciesSummary(bestNow)}.</p>
          </div>
          <ScoreRing score={bestNow.score}/>
        </div>

        <div className="card live-panel">
          <div className="live-head"><h3><Radio size={18}/> Search controls</h3><button onClick={()=>coords?loadNearby(coords):locate()} disabled={loading}><RefreshCw size={16}/> Refresh nearby</button></div>
          {error && <div className="warnbox"><AlertTriangle size={16}/>{error}</div>}
          <div className="search-box">
            <label className="search water-search"><Search size={16}/><input value={waterSearch} onChange={e=>setWaterSearch(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')searchWaterByName()}} placeholder="Search a real lake/pond/river by name..." /></label>
            <button className="primary" onClick={searchWaterByName} disabled={searching}><Search size={16}/>{searching?'Searching...':'Search water'}</button>
          </div>
          <div className="live-actions">
            <button className="primary secondary" onClick={locate}><LocateFixed size={16}/> Reload GPS waters</button>
            <button className="primary secondary" onClick={loadMapArea} disabled={loadingMap}><Layers size={16}/> Load map waters</button>
            <button className="primary secondary" onClick={()=>setShowAdvanced(!showAdvanced)}>{showAdvanced ? <ChevronUp size={16}/> : <ChevronDown size={16}/>} Advanced</button>
          </div>
          {showAdvanced && <div className="advanced-row">
            <label>Radius<select value={radiusMiles} onChange={e=>setRadiusMiles(Number(e.target.value))}><option value={5}>5 mi</option><option value={8}>8 mi</option><option value={10}>10 mi</option><option value={12}>12 mi</option><option value={15}>15 mi</option></select></label>
            <label className="checkbox"><input type="checkbox" checked={includeUnnamed} onChange={e=>setIncludeUnnamed(e.target.checked)}/> Include unnamed ponds</label>
          </div>}
          <div className="condition-grid">
            <Metric icon={ThermometerSun} label="Air temp" value={weather?.current?.temperatureF ? `${weather.current.temperatureF}°F` : '—'} />
            <Metric icon={Wind} label="Wind" value={weather?.current?.windMph != null ? `${weather.current.windMph} mph` : '—'} />
            <Metric icon={Droplets} label="Weather" value={weather?.current?.text || '—'} />
            <Metric icon={Database} label="Loaded waters" value={watersMeta?.count ?? waters.filter(w=>!String(w.id).startsWith('fallback')).length} />
          </div>
          <p className="source-line">Release mode: smaller searches, multi-server fallback, local cache, manual/optional auto map loading, and cached results when live search fails.</p>
        </div>
      </section>

      <WaterMap waters={ranked} selected={selected} onSelect={selectWater} coords={coords} mapCenter={mapCenter} setMapCenter={setMapCenter} mapZoom={mapZoom} setMapZoom={setMapZoom} onLoadMapArea={loadMapArea} loadingMap={loadingMap} accessPoints={accessPoints} onLoadAccess={loadAccessPoints} personalSpots={personalSpots} onAddPersonalSpot={addPersonalSpotAtCenter} autoLoadMap={autoLoadMap} setAutoLoadMap={setAutoLoadMap}/>

      <section className="grid main-grid">
        <aside className="card finder">
          <h3><SlidersHorizontal size={18}/> Loaded waters</h3>
          <label className="search"><Search size={16}/><input value={filterQuery} onChange={e=>setFilterQuery(e.target.value)} placeholder="Filter loaded results..." /></label>
          <div className="chips">{WATER_TYPES.map(t=><button key={t} className={selectedType===t?'active':''} onClick={()=>setSelectedType(t)}>{t}</button>)}</div>
          <label className="select-label">Target species<select value={target} onChange={e=>setTarget(e.target.value)}>{TARGETS.map(t=><option key={t}>{t}</option>)}</select></label>
          <div className="result-help">Loaded {ranked.length} result{ranked.length===1?'':'s'}. Favorites appear first. Use the map to browse and click water markers.</div>
          <div className="water-list">
            {ranked.map(w=>(
              <button key={w.id} className={`water-row ${selected.id===w.id?'selected':''}`} onClick={()=>selectWater(w)}>
                <span><b>{w.name}{w.favorite&&<Star size={14} fill="currentColor"/>}{w.unnamed&&<small className="pill">unnamed</small>}</b><small>{w.type} • {w.distanceMiles ?? '—'} mi away</small></span>
                <Badge kind={w.score>=88?'peak':w.score>=75?'great':''}>{w.score}</Badge>
                <em>{(w.species||[]).slice(0,3).join(', ')}</em>
                <em className="access-line">{w.access?.status || 'Access unknown'}</em>
              </button>
            ))}
          </div>
        </aside>

        <section className="card detail">
          <div className="detail-head">
            <div><p className="eyebrow">Selected water</p><h2>{selected.name}</h2><p>{selected.type} • {selected.distanceMiles ?? '—'} miles away • source: {selected.source || (selected.osmId?'OpenStreetMap':'placeholder')}</p></div>
            <div className="detail-actions">
              <button className="icon-btn" onClick={()=>toggleFavorite()}>{isFavorite?<BookmarkCheck size={18}/>:<Bookmark size={18}/>} {isFavorite?'Saved':'Save'}</button>
              <ScoreRing score={selectedScore}/>
            </div>
          </div>

          <div className="safety-card">
            <ShieldAlert size={18}/>
            <div><b>{selected.access?.status || 'Access unknown'}</b><p>{selected.access?.detail || 'Verify public access, parking, and regulations before fishing.'}</p></div>
            <div className="reg-links">{(selected.regulationLinks||[]).map(r=><a key={r.url} href={r.url} target="_blank" rel="noreferrer">{r.label}</a>)}</div>
          </div>

          <div className="resource-grid">
            <div className="resource-card">
              <h4><ParkingCircle size={16}/> Nearby access</h4>
              {accessPoints.length ? accessPoints.slice(0,5).map(p => <div className="resource-row" key={p.id}><span><AccessIcon type={p.type}/> {p.name}</span><small>{p.type} • {p.distanceMiles} mi</small></div>) : <p>Tap “Load access” on the map to find ramps, parking, trailheads, parks, and fishing access near the visible map.</p>}
            </div>
            <div className="resource-card">
              <h4><FishSymbol, Info, ShieldCheck, WifiOff, ChevronDown, ChevronUp size={16}/> Fisheries resources</h4>
              {speciesInfo?.links?.length ? speciesInfo.links.map(l => <a key={l.url} href={l.url} target="_blank" rel="noreferrer">{l.label}</a>) : <p>Select a real waterbody to load state fisheries, stocking, and regulation resources.</p>}
              {speciesInfo?.note && <small>{speciesInfo.note}</small>}
            </div>
          </div>

          <div className="metric-grid">
            <Metric icon={Waves} label="Water" value={selected.type}/>
            <Metric icon={Navigation} label="Best spot" value={activeSpot?.name}/>
            <Metric icon={Anchor} label="Distance" value={`${selected.distanceMiles ?? '—'} mi`}/>
            <Metric icon={Clock} label="Peak hour" value={bestHour.time}/>
          </div>

          <FishingSpotMap water={selected} selectedSpot={selectedSpot} setSelectedSpot={setSelectedSpot}/>

          <div className="hourly"><h3>Hourly fish activity for {activeSpot?.name || selected.name}</h3>{hourly.map(h=><div className="bar-row" key={h.time} title={h.forecast}><span>{h.time}</span><div><i style={{width:`${h.score}%`}}></i></div><b>{h.score}</b></div>)}</div>
          <div className="info-grid">
            <div><h4>Likely catches</h4>{(selected.species||[]).map(s=><Badge key={s} kind="fish">{s}</Badge>)}</div>
            <div><h4>Likely structure</h4>{(selected.structure||[]).map(s=><Badge key={s}>{s}</Badge>)}</div>
            <div><h4>Recommended bait</h4>{(selected.lures||[]).map(s=><Badge key={s} kind="bait">{s}</Badge>)}</div>
          </div>
        </section>
      </section>

      <section className="grid bottom-grid">
        <div className="card trip"><h3><CalendarDays size={18}/> Trip planner</h3><div className="trip-box"><p>Recommended trip</p><h2>Go to {selected.name} around {bestHour.time}</h2><p>Start at <b>{activeSpot?.name}</b>. Target <b>{activeSpot?.target}</b>. {activeSpot?.tactic}</p><p className="muted">Check access/regulations before going. Exact within-water pins are heuristic until you add real contour/access/structure map layers.</p></div></div>
        <div className="card log"><div className="log-head"><h3><NotebookPen size={18}/> Local data</h3><div className="log-actions"><button className="mini-btn" onClick={exportData}><Download size={15}/> Export</button><button className="mini-btn" onClick={clearWaterCache}><RotateCcw, ParkingCircle, ShipWheel, Trees, Mountain, FishSymbol, Info, ShieldCheck, WifiOff, ChevronDown, ChevronUp size={15}/> Clear cache</button></div></div>
          <div className="favorites"><h4>Favorites</h4>{favorites.length?favorites.slice(0,5).map(f=><div className="fav" key={f.id}>{f.name}<small>{f.type}</small></div>):<p className="muted-dark">No favorites yet.</p>}</div>
          <div className="favorites"><h4>Personal map spots</h4>{personalSpots.length?personalSpots.slice(0,5).map(p=><div className="fav" key={p.id}>{p.name}<small>{p.depth || p.note || 'saved spot'}</small></div>):<p className="muted-dark">No personal spots yet. Add one from the map center.</p>}</div>
          <h4>Catch log</h4><div className="add-row"><input value={newCatch} onChange={e=>setNewCatch(e.target.value)} placeholder="Log species..." /><button onClick={addCatch}><Plus size={18}/></button></div>
          {(catchLog.length?catchLog:[{species:'Try logging your first catch',place:selected.name,time:'',length:''}]).map((c,i)=><div key={i} className="catch"><b>{c.species}</b><span>{c.place} {c.time?`• ${c.time}`:''}</span>{c.length&&<small>Length: {c.length}</small>}</div>)}
          {catchLog.length>0&&<button className="danger" onClick={clearCatches}><Trash2 size={15}/> Clear catches</button>}
        </div>
      </section>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
