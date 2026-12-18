# Exact outlines for four neighbourhoods

Banani, Banasree, Malibagh and Bashundhara R/A use hand cut approximate outlines. To replace one with an exact outline:

1. Open https://overpass-turbo.eu in a browser.
2. Paste the query below and press Run.
3. Press Export, then GeoJSON, and save the file.
4. Keep only the one polygon for the neighbourhood and save it here as banani.geojson, banasree.geojson, malibagh.geojson or bashundhara.geojson.
5. Run `npm run map:build`, then `npm run dev`.

```
[out:json][timeout:60];
(
  relation["boundary"~"administrative|suburb"]["name:en"~"Banani|Banasree|Malibagh|Bashundhara",i](23.6,90.2,23.95,90.6);
  way["landuse"="residential"]["name"~"Banani|Banasree|Malibagh|Bashundhara",i](23.6,90.2,23.95,90.6);
);
out geom;
```

The query was not run, so it may return nothing for some areas. Volunteer drawn outlines in OpenStreetMap are credited as "OpenStreetMap contributors (ODbL)". A file here replaces the approximate outline, and the build script prints "exact file" for it.
