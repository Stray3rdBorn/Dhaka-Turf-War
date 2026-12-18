# builds the map data the game draws, only needs a rerun when outlines or area groups change
# run it from the project folder with: python tools/build_map.py
# needs the shapely library: pip install shapely

# reading and writing files
import json
# maths helpers
import math
# file paths that work on every system
from pathlib import Path
# geometry shapes and tools
from shapely.geometry import shape, Polygon, MultiPolygon, LineString, MultiLineString, Point
# merging shapes, snapping lines together and finding the best label spot
from shapely.ops import unary_union, linemerge, polylabel
# applies a formula to every point of a shape
from shapely import transform
# fast number arrays, shapely already needs this library
import numpy as np

# the project folder, one level above tools
ROOT = Path(__file__).resolve().parent.parent
# the raw boundary data lives here
SOURCE = ROOT / "data" / "source.json"
# exact outlines for the four neighbourhoods can be dropped in here, one file per area id
OVERRIDES = ROOT / "data" / "overrides"
# generated files go into the shared folder
OUT = ROOT / "shared"

# display names for every area, the key is the id used everywhere in the code
NAMES = {
    "mirpur": "Mirpur",
    "pallabi": "Pallabi",
    "kafrul": "Kafrul",
    "cantonment": "Cantonment",
    "uttara": "Uttara",
    "uttarKhan": "Uttar Khan",
    "dakshinkhan": "Dakshinkhan",
    "khilkhet": "Khilkhet",
    "badda": "Badda",
    "bashundhara": "Bashundhara R/A",
    "gulshan": "Gulshan",
    "banani": "Banani",
    "tejgaon": "Tejgaon",
    "mohammadpur": "Mohammadpur",
    "sherEBanglaNagar": "Sher-e-Bangla Nagar",
    "dhanmondi": "Dhanmondi",
    "hazaribagh": "Hazaribagh",
    "ramna": "Ramna",
    "motijheel": "Motijheel",
    "oldDhaka": "Old Dhaka",
    "rampura": "Rampura",
    "banasree": "Banasree",
    "malibagh": "Malibagh",
    "khilgaon": "Khilgaon",
    "sabujbagh": "Sabujbagh",
    "jatrabari": "Jatrabari",
    "kadamtali": "Kadamtali",
    "demra": "Demra",
}

# every thana from the source data and the area it belongs to
# small thanas are merged into a bigger neighbour, big thanas are areas on their own
THANA_TO_AREA = {
    "Mirpur": "mirpur", "Shah Ali": "mirpur", "Darus Salam": "mirpur",
    "Pallabi": "pallabi",
    "Kafrul": "kafrul",
    "Cantonment": "cantonment",
    "Uttara": "uttara", "Turag": "uttara", "Biman Bandar": "uttara",
    "Uttar Khan": "uttarKhan",
    "Dakshinkhan": "dakshinkhan",
    "Khilkhet": "khilkhet",
    "Badda": "badda",
    "Gulshan": "gulshan",
    "Tejgaon": "tejgaon", "Tejgaon Ind. Area": "tejgaon",
    "Mohammadpur": "mohammadpur", "Adabor": "mohammadpur",
    "Sher-e-bangla Nagar": "sherEBanglaNagar",
    "Dhanmondi": "dhanmondi", "New Market": "dhanmondi", "Kalabagan": "dhanmondi",
    "Hazaribagh": "hazaribagh", "Kamrangir Char": "hazaribagh",
    "Ramna": "ramna", "Shahbagh": "ramna",
    "Motijheel": "motijheel", "Paltan": "motijheel",
    "Kotwali": "oldDhaka", "Sutrapur": "oldDhaka", "Lalbagh": "oldDhaka",
    "Chak Bazar": "oldDhaka", "Bangshal": "oldDhaka", "Gendaria": "oldDhaka",
    "Rampura": "rampura",
    "Khilgaon": "khilgaon",
    "Sabujbagh": "sabujbagh",
    "Jatrabari": "jatrabari",
    "Kadamtali": "kadamtali", "Shyampur": "kadamtali",
    "Demra": "demra",
}

# these four neighbourhoods sit inside bigger thanas, so they are cut out by hand
# corners are longitude then latitude, traced along known roads and lakes, accuracy is around 300 metres
NEIGHBOURHOODS = {
    # the strip between the airport road and the Gulshan Banani lake
    "banani": [(90.3985, 23.7845), (90.4075, 23.7835), (90.4100, 23.7900), (90.4105, 23.7960),
               (90.4085, 23.8035), (90.4005, 23.8035), (90.3975, 23.7950)],
    # the planned residential block north east of Jamuna Future Park
    "bashundhara": [(90.4240, 23.8035), (90.4390, 23.8030), (90.4452, 23.8085),
                    (90.4452, 23.8245), (90.4380, 23.8275), (90.4245, 23.8270)],
    # the housing project east of Rampura
    "banasree": [(90.4260, 23.7560), (90.4400, 23.7545), (90.4445, 23.7585), (90.4440, 23.7660),
                 (90.4350, 23.7695), (90.4270, 23.7680), (90.4255, 23.7620)],
    # the old residential area between Mouchak and Rampura
    "malibagh": [(90.4095, 23.7445), (90.4235, 23.7440), (90.4255, 23.7500),
                 (90.4215, 23.7565), (90.4120, 23.7550), (90.4095, 23.7500)],
}

# twelve muted team colours, neighbours never share one
PALETTE = ["#e76f51", "#f4a261", "#e9c46a", "#8ab17d", "#2a9d8f", "#5c9ce6",
           "#7b8cde", "#b185db", "#e07aa8", "#9c6644", "#6d9dc5", "#a7c957"]

# how many map units fit in one degree of latitude, bigger means a bigger drawing
SCALE = 4000
# the middle latitude of Dhaka, used to squash longitude so shapes are not stretched
MID_LAT = 23.78
# one degree of longitude is shorter than one degree of latitude by this factor
KX = SCALE * math.cos(math.radians(MID_LAT))
# empty space around the city in degrees
MARGIN = 0.006
# gap left between two blocks in map units
GAP = 0.9
# how much outlines are simplified in map units, one unit is about 28 metres
SIMPLIFY = 0.5
# two blocks count as neighbours when their shared edge is at least this long in map units
MIN_BORDER = 9
# how close two edges must be to count as touching in map units
TOUCH = 1.2
# how wide the river is drawn in map units, about 250 metres
RIVER = 9


# opens a geojson style file and hands back one shapely shape
def read_shape(path):
    # load the file text as data
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    # a feature collection holds many features, the first one is used
    if data.get("type") == "FeatureCollection":
        data = data["features"][0]
    # a feature wraps the real shape in a geometry key
    if data.get("type") == "Feature":
        data = data["geometry"]
    # turn it into a shapely shape and repair tiny drawing errors
    return shape(data).buffer(0)


# splits any shape into a plain list of polygons
def polygons(geom):
    # nothing to split
    if geom.is_empty:
        return []
    # one polygon is a list of one
    if isinstance(geom, Polygon):
        return [geom]
    # several polygons are returned as they are
    if isinstance(geom, MultiPolygon):
        return list(geom.geoms)
    # collections can hide polygons inside, so dig them out
    return [p for g in getattr(geom, "geoms", []) for p in polygons(g)]


# splits any shape into a plain list of lines
def lines(geom):
    # nothing to split
    if geom.is_empty:
        return []
    # one line is a list of one
    if isinstance(geom, LineString):
        return [geom]
    # several lines are returned as they are
    if isinstance(geom, MultiLineString):
        return list(geom.geoms)
    # collections can hide lines inside, so dig them out
    return [l for g in getattr(geom, "geoms", []) for l in lines(g)]


# turns polygons into an svg path string
def poly_path(geom):
    # collect the text of every polygon
    out = []
    # each polygon can have holes, the exterior comes first
    for poly in polygons(geom):
        # outer ring then any inner rings
        for ring in [poly.exterior, *poly.interiors]:
            # round the corners to one decimal so the file stays small
            pts = [f"{x:.1f} {y:.1f}" for x, y in ring.coords[:-1]]
            # move to the first corner, line to the others, close the ring
            out.append("M" + " L".join(pts) + " Z")
    # join everything into one string
    return " ".join(out)


# turns lines into an svg path string
def line_path(geom):
    # collect the text of every line
    out = []
    # go through each line
    for line in lines(geom):
        # round the points to one decimal so the file stays small
        pts = [f"{x:.1f} {y:.1f}" for x, y in line.coords]
        # a line needs at least two points to be drawn
        if len(pts) >= 2:
            # move to the first point and line to the rest
            out.append("M" + " L".join(pts))
    # join everything into one string
    return " ".join(out)


# size of a shape in square kilometres, used only to drop tiny leftover scraps
def km2(geom):
    # one unit is 111.19 km divided by the scale, so a square unit is that squared
    return geom.area * (111.19 / SCALE) ** 2


# reads the source data
source = json.loads(SOURCE.read_text(encoding="utf-8"))
# the thana shapes in longitude and latitude
thanas = {name: shape(geom).buffer(0) for name, geom in source["thanas"].items()}
# every thana in the data must be assigned, a missing one would leave a hole on the map
missing = set(thanas) - set(THANA_TO_AREA)
# stop with a clear message if something was forgotten
if missing:
    raise SystemExit(f"thanas without an area: {sorted(missing)}")

# the whole city as one shape
city = unary_union(list(thanas.values()))

# the neighbourhood shapes, either from an exact override file or from the hand drawn corners
hoods = {}
# go through the four neighbourhoods
for area_id, corners in NEIGHBOURHOODS.items():
    # an exact outline dropped into data/overrides wins over the hand drawn one
    override = OVERRIDES / f"{area_id}.geojson"
    # pick the exact outline when the file exists
    base = read_shape(override) if override.exists() else Polygon(corners)
    # remember which kind was used so the final message can say it
    kind = "exact file" if override.exists() else "approximate"
    # keep only the part that really lies inside the city
    hoods[area_id] = (base.intersection(city), kind)

# everything already claimed by a neighbourhood
claimed = unary_union([shape_ for shape_, _ in hoods.values()])

# every area as a shape in longitude and latitude
raw = {}
# go through every thana and add it to its area, minus the claimed parts
for thana, area_id in THANA_TO_AREA.items():
    # the part of this thana that no neighbourhood took
    part = thanas[thana].difference(claimed)
    # add it to the list for the area
    raw.setdefault(area_id, []).append(part)
# merge each list into one shape
raw = {area_id: unary_union(parts) for area_id, parts in raw.items()}
# add the four neighbourhoods as areas of their own
for area_id, (hood, _) in hoods.items():
    raw[area_id] = hood

# works out the drawing area from the outer edge of the city
minx, miny, maxx, maxy = city.bounds
# the left edge of the drawing in longitude
LON0 = minx - MARGIN
# the top edge of the drawing in latitude
LAT1 = maxy + MARGIN
# the drawing width in map units
WIDTH = round((maxx + MARGIN - LON0) * KX)
# the drawing height in map units
HEIGHT = round((LAT1 - (miny - MARGIN)) * SCALE)


# turns a whole shape from longitude and latitude into map units, north stays at the top
def to_map(geom):
    # every row of the array is one point, column 0 is longitude and column 1 is latitude
    return transform(geom, lambda c: np.column_stack(((c[:, 0] - LON0) * KX, (LAT1 - c[:, 1]) * SCALE)))


# areas in map units, scraps smaller than a tenth of a square kilometre are dropped
areas = {}
# go through the areas
for area_id, geom in raw.items():
    # keep only the real pieces
    keep = [p for p in polygons(to_map(geom)) if km2(p) > 0.1]
    # stop if an area lost everything
    if not keep:
        raise SystemExit(f"area {area_id} is empty")
    # glue the pieces together again
    areas[area_id] = unary_union(keep)

# the shapes that are really drawn, simplified and shrunk a little so a gap shows between blocks
shown = {}
# go through the areas
for area_id, geom in areas.items():
    # fewer corners keeps the data small and the outlines calm
    simple = geom.simplify(SIMPLIFY, preserve_topology=True)
    # shrink by the gap, mitre joins keep corners sharp
    shown[area_id] = simple.buffer(-GAP, join_style=2, mitre_limit=2)

# the border between every pair of neighbours
borders = []
# a list of ids to compare pairs from
ids = sorted(areas)
# compare every pair once
for i, a in enumerate(ids):
    for b in ids[i + 1:]:
        # the part of a's edge that lies right next to b
        shared = areas[a].boundary.intersection(areas[b].buffer(TOUCH))
        # join pieces that continue into each other
        merged = linemerge(lines(shared)) if lines(shared) else shared
        # total length of everything shared
        length = sum(l.length for l in lines(merged))
        # short touches are corners, not borders
        if length >= MIN_BORDER:
            # how far the paint has to travel to fill b, measured from the border to b's farthest corner
            reach_b = max(merged.distance(Point(x, y)) for p in polygons(shown[b]) for x, y in p.exterior.coords)
            # same thing the other way round
            reach_a = max(merged.distance(Point(x, y)) for p in polygons(shown[a]) for x, y in p.exterior.coords)
            # save the border
            borders.append({"a": a, "b": b, "d": line_path(merged.simplify(0.3)),
                            "reachToA": round(reach_a * 1.04, 1), "reachToB": round(reach_b * 1.04, 1),
                            "length": round(length)})

# who touches whom
neighbours = {i: set() for i in ids}
# fill the lookup from the border list
for border in borders:
    neighbours[border["a"]].add(border["b"])
    neighbours[border["b"]].add(border["a"])
# an area with no neighbour could never fight, so stop here
lonely = [i for i in ids if not neighbours[i]]
# report the problem clearly
if lonely:
    raise SystemExit(f"areas without any border: {lonely}")

# colours, the busiest areas choose first so neighbours never clash
colours = {}
# order by number of neighbours, most first
for area_id in sorted(ids, key=lambda i: -len(neighbours[i])):
    # colours already used next door
    taken = {colours[n] for n in neighbours[area_id] if n in colours}
    # colours that are free here
    free = [c for c in PALETTE if c not in taken]
    # how often each colour is used on the whole map so far
    used = list(colours.values())
    # the free colour used least so far, so all twelve colours get spread out
    colours[area_id] = min(free, key=lambda c: (used.count(c), PALETTE.index(c)))


# decides how a name is written inside its block
def label_for(area_id):
    # the biggest piece of the area gets the label
    biggest = max(polygons(shown[area_id]), key=lambda p: p.area)
    # the spot with the most room around it
    spot = polylabel(biggest, tolerance=0.5)
    # the distance from that spot to the nearest edge
    room = biggest.exterior.distance(spot)
    # the name as one line or as two lines split at the best space
    name = NAMES[area_id]
    # one line is always possible
    options = [[name]]
    # a name with a space can also be split in two
    if " " in name:
        # try every space and keep the split with the shortest longest line
        splits = [[name[:k].strip(), name[k:].strip()] for k, ch in enumerate(name) if ch == " "]
        # the most even split
        options.append(min(splits, key=lambda s: max(len(x) for x in s)))
    # best font size found so far
    best = None
    # test each way of writing the name
    for option in options:
        # the longest line decides the width
        longest = max(len(x) for x in option)
        # a letter is about 0.55 times as wide as the font size
        by_width = 2 * room * 0.92 / (0.55 * longest)
        # lines stack with a little spacing
        by_height = 2 * room * 0.92 / (1.15 * len(option))
        # the font can not be bigger than either limit nor 13 units
        size = min(13, by_width, by_height)
        # keep the better option
        if best is None or size > best[0]:
            best = (size, option)
    # a label smaller than 7.5 units is unreadable, so the name only shows on tap
    if best[0] < 7.5:
        return None
    # round for a small file
    return {"x": round(spot.x, 1), "y": round(spot.y, 1), "size": round(best[0], 1), "lines": best[1]}


# roads and rivers come next
roads_map = {"trunk": [], "primary": []}
# go through every road in the source
for road in source["roads"]:
    # turn it into map units
    roads_map[road["type"]].append(to_map(shape(road["geometry"])))
# one shape per road type
roads_all = {k: unary_union(v) for k, v in roads_map.items()}

# the final list of areas, north to south so southern blocks are drawn in front
order = sorted(ids, key=lambda i: areas[i].centroid.y)
# data for each area
shapes = []
# build the entry for each area
for area_id in order:
    # roads that run through this area, kept only inside its outline
    inside = {k: line_path(roads_all[k].intersection(shown[area_id])) for k in roads_all}
    # the box around the block, the paint effect only works inside this box
    x0, y0, x1, y1 = shown[area_id].bounds
    # save everything the browser needs
    shapes.append({"id": area_id, "colour": colours[area_id], "d": poly_path(shown[area_id]),
                   "box": [round(x0) - 4, round(y0) - 4, round(x1 - x0) + 8, round(y1 - y0) + 8],
                   "trunk": inside["trunk"], "primary": inside["primary"], "label": label_for(area_id)})

# the whole city in map units
city_map = unary_union(list(areas.values()))
# land around the city
context = [to_map(shape(g)) for g in source["context"]]
# the river is a ring of water around the city, except the dry north
north_cut = (LAT1 - 23.862) * SCALE
# a band that starts at the city edge and reaches outwards
ring = city_map.buffer(RIVER, join_style=1).difference(city_map)
# everything south of the dry north line
south = Polygon([(-999, north_cut), (WIDTH + 999, north_cut), (WIDTH + 999, HEIGHT + 999), (-999, HEIGHT + 999)])
# the part of the ring that counts as river
river = ring.intersection(south)
# roads outside the city, drawn on the surrounding land
outside = {k: line_path(roads_all[k].difference(city_map)) for k in roads_all}

# the file the server and the browser both read
graph = {
    "areas": [{"id": i, "name": NAMES[i]} for i in sorted(ids)],
    "borders": [[b["a"], b["b"]] for b in borders],
}
# the header every generated file starts with
HEADER = "// generated by tools/build_map.py, do not edit by hand\n"
# write the graph file
(OUT / "mapGraph.ts").write_text(
    HEADER
    + "export type AreaInfo = { id: string; name: string }\n"
    + f"export const AREA_LIST: AreaInfo[] = {json.dumps(graph['areas'], ensure_ascii=False)}\n"
    + f"export const BORDER_LIST: [string, string][] = {json.dumps(graph['borders'])}\n",
    encoding="utf-8",
)
# write the geometry file
(OUT / "mapGeometry.ts").write_text(
    HEADER
    + f"export const VIEW = {{ width: {WIDTH}, height: {HEIGHT} }}\n"
    + "export type Label = { x: number; y: number; size: number; lines: string[] }\n"
    + "export type AreaShape = { id: string; colour: string; d: string; box: [number, number, number, number]; trunk: string; primary: string; label: Label | null }\n"
    + f"export const SHAPES: AreaShape[] = {json.dumps(shapes, ensure_ascii=False)}\n"
    + "export type BorderLine = { a: string; b: string; d: string; reachToA: number; reachToB: number }\n"
    + f"export const BORDER_LINES: BorderLine[] = {json.dumps([{k: v for k, v in b.items() if k != 'length'} for b in borders])}\n"
    + "export const LAND = {\n"
    + f"  context: {json.dumps([poly_path(c) for c in context])},\n"
    + f"  rivers: {json.dumps(poly_path(river))},\n"
    + f"  trunk: {json.dumps(outside['trunk'])},\n"
    + f"  primary: {json.dumps(outside['primary'])},\n"
    + "}\n",
    encoding="utf-8",
)

# a short report so the result can be checked at a glance
print(f"areas: {len(ids)}   borders: {len(borders)}   view: {WIDTH} x {HEIGHT}")
# how each neighbourhood was drawn
for area_id, (_, kind) in hoods.items():
    print(f"  {NAMES[area_id]}: {kind}")
# the busiest area and its neighbour count
print("most borders:", max(((len(n), i) for i, n in neighbours.items())))
# the palette use
print("colours used:", len(set(colours.values())))
# labels that did not fit
print("no label:", [i for i in ids if next(s for s in shapes if s["id"] == i)["label"] is None])
# every border from longest to shortest, handy for picking test fights
print("borders:", [(b["a"], b["b"], b["length"]) for b in sorted(borders, key=lambda b: -b["length"])][:30])
# the borders shorter than 25 units are tiny and worth a look
print("short borders:", [(b["a"], b["b"], b["length"]) for b in borders if b["length"] < 25])
