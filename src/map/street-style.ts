// Original pastel style using real Mapbox Streets geometry, not a decorative image.
const road_width = ['interpolate', ['linear'], ['zoom'], 5, 0.5, 12, 2, 16, 9, 20, 32];
export const street_style = JSON.stringify({
  version: 8, name: 'no name pastel streets',
  glyphs: 'mapbox://fonts/mapbox/{fontstack}/{range}.pbf',
  sources: { streets: { type: 'vector', url: 'mapbox://mapbox.mapbox-streets-v8' } },
  layers: [
    { id: 'land', type: 'background', paint: { 'background-color': '#fff1db' } },
    { id: 'parks', type: 'fill', source: 'streets', 'source-layer': 'landuse', filter: ['match', ['get', 'class'], ['park', 'wood', 'grass', 'scrub', 'agriculture'], true, false], paint: { 'fill-color': '#cce6b7' } },
    { id: 'water', type: 'fill', source: 'streets', 'source-layer': 'water', paint: { 'fill-color': '#a8d9ff' } },
    { id: 'waterways', type: 'line', source: 'streets', 'source-layer': 'waterway', paint: { 'line-color': '#a8d9ff', 'line-width': 3 } },
    { id: 'buildings', type: 'fill', source: 'streets', 'source-layer': 'building', minzoom: 14, paint: { 'fill-color': '#f3dfbd', 'fill-opacity': 0.6 } },
    { id: 'road-outline', type: 'line', source: 'streets', 'source-layer': 'road', minzoom: 8, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#e9dfd5', 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1, 12, 4, 16, 12, 20, 36] } },
    { id: 'roads', type: 'line', source: 'streets', 'source-layer': 'road', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fffdf9', 'line-width': road_width } },
    { id: 'main-roads', type: 'line', source: 'streets', 'source-layer': 'road', filter: ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary'], true, false], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffd2b7', 'line-width': road_width } },
    { id: 'road-names', type: 'symbol', source: 'streets', 'source-layer': 'road', minzoom: 13, layout: { 'symbol-placement': 'line', 'text-field': ['coalesce', ['get', 'name_en'], ['get', 'name']], 'text-font': ['DIN Pro Medium', 'Arial Unicode MS Regular'], 'text-size': 11, 'symbol-spacing': 260 }, paint: { 'text-color': '#494168', 'text-halo-color': '#fffdf9', 'text-halo-width': 1.5 } },
    { id: 'place-names', type: 'symbol', source: 'streets', 'source-layer': 'place_label', maxzoom: 14, layout: { 'text-field': ['coalesce', ['get', 'name_en'], ['get', 'name']], 'text-font': ['DIN Pro Bold', 'Arial Unicode MS Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 2, 11, 12, 16] }, paint: { 'text-color': '#494168', 'text-halo-color': '#fffdf9', 'text-halo-width': 2 } },
  ],
});
