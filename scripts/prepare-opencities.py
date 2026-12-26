"""Build Boston from a pinned OpenCities place and an OSM street extract.

Run from the repo root with Python 3.9+ and Shapely 2. Use --fetch once
to fill the ignored data directory, then rebuild offline from those inputs.
"""
import argparse
import json
import math
import struct
import subprocess
from itertools import accumulate
from pathlib import Path

from shapely import LineString, Point, Polygon, STRtree, box, union_all

REVISION = '8361d4a316e2835ee2ced17022f0feace73baf36'
PLACE = 'us/boston'
ORIGIN = f'https://raw.githubusercontent.com/william-wei-zhu/opencities/{REVISION}/places/{PLACE}'
SOURCE = Path('data/opencities/boston')
WEST, SOUTH, EAST, NORTH = -71.082, 42.347, -71.047, 42.376
HIGHWAYS = ('trunk|motorway|primary|secondary|tertiary|trunk_link|motorway_link|'
            'primary_link|secondary_link|tertiary_link|unclassified|residential|'
            'living_street|pedestrian|service|footway|path')
QUERY = (f'[out:json][timeout:45];way[highway~"^({HIGHWAYS})$"]'
         f'({SOUTH},{WEST},{NORTH},{EAST});out geom;')
# Public approaches to each landmark, including the Navy Yard side of the ship.
# Some geometrically closer roads are behind the building or under a plaza.
STOPS = {
    'Faneuil Hall': 289468264, 'Old North Church': 8690424,
    'Massachusetts State House': 8647432, 'USS Constitution': 1126024385,
    'Trinity Church': 591236019, 'Boston City Hall': 426487621,
    'Custom House Tower': 8651504,
}


def fetch():
    SOURCE.mkdir(parents=True, exist_ok=True)
    trees = subprocess.check_output(['curl', '-fsSL', '--max-time', '60', ORIGIN + '/trees.bin'])
    (SOURCE / 'trees.bin').write_bytes(trees)
    for key in ('place', 'scene', 'facts', 'street', 'streets'):
        args = [f'{ORIGIN}/{key}.json'] if key != 'streets' else [
            '-G', '--data-urlencode', 'data=' + QUERY, 'https://overpass-api.de/api/interpreter']
        raw = subprocess.check_output(['curl', '-fsSL', '--max-time', '90', '-A',
            'SpindleCityMapPrep/1.0 (https://github.com/Sdefendre/spindle-city)', *args])
        data = json.loads(raw)
        if data.get('remark'):
            raise ValueError(data['remark'])
        (SOURCE / (key + '.json')).write_bytes(raw)


def read(key):
    return json.loads((SOURCE / (key + '.json')).read_text())


def components(geom, kind):
    if geom.is_empty:
        return
    if isinstance(geom, kind):
        yield geom
    elif hasattr(geom, 'geoms'):
        for child in geom.geoms:
            yield from components(child, kind)


def points(coords):
    result = []
    for x, y in coords:
        p = [round(x, 1), round(y, 1)]
        if not result or result[-1] != p:
            result.append(p)
    return result


def elevation(grid, left, top, width, height):
    # Row-major deltas in decimetres, north to south. Keep a compact profile
    # grid for the navigator. Driving and collision coordinates stay planar.
    samples = list(accumulate(grid['steps']))
    n, half = grid['across'], grid['half']
    def index(m):
        return round((m + half) * (n - 1) / (2 * half))
    size = 41
    span = (size - 1) * 1.5
    values = [grid['low'] + samples[index(y * height / span - top) * n +
                                   index(x * width / span + left)] / 10
              for y in range(size) for x in range(size)]
    return dict(cols=size, rows=size, values=values)


def canopy(result, left, top):
    # OpenCities stores half-metre offsets and decimetre heights, with surveyed
    # trees first. Thin by grid cell and keep trunks off the game's wider streets.
    widths = dict(motorway=29, motorway_link=18, trunk=28, trunk_link=18,
                  primary=26, secondary=23, tertiary=21, pedestrian=12, footway=6, path=5)
    obstacles = [Polygon(s['p']) for layer in ('water', 'buildings') for s in result[layer]]
    obstacles += [LineString(r['p']).buffer(widths.get(r['type'], 18)/2) for r in result['roads']]
    index = STRtree(obstacles)
    occupied, trees = set(), []
    for dx, dy, h in struct.iter_unpack('<hhh', (SOURCE / 'trees.bin').read_bytes()):
        x, z = dx/2 - left, top - dy/2
        cell = (int(x/12), int(z/12))
        if cell in occupied or not (20 < x*1.5 < result['width']-20 and 20 < z*1.5 < result['height']-20):
            continue
        if len(index.query(Point(x*1.5, z*1.5), predicate='dwithin', distance=3)):
            continue
        occupied.add(cell)
        trees.append([round(x, 1), round(z, 1), round(max(.75, min(h/70, 2.4)), 2)])
    return trees


def build():
    place, scene, facts, street, osm = map(read, ('place', 'scene', 'facts', 'street', 'streets'))
    if place['id'] != PLACE or osm.get('remark'):
        raise ValueError('Wrong place or incomplete street extract')
    lat, lon = place['center']
    kx, ky = 111320 * math.cos(math.radians(lat)), 111320
    left, top = (WEST - lon) * kx, (NORTH - lat) * ky
    width, height = round((EAST - WEST) * kx * 1.5), round((NORTH - SOUTH) * ky * 1.5)
    bounds = box(0, 0, width, height)
    result = dict(city='boston', width=width, height=height, coast=[], streams=[],
                  roads=[], buildings=[], upper=[], areas=[], water=[], pois=[],
                  elevation=elevation(scene['hills'], left, top, width, height),
                  source='OpenCities and OpenStreetMap contributors', license='ODbL-1.0')

    def polygon(row):
        # OpenCities measures east and north in half metres from the centre.
        return Polygon([((x / 2 - left) * 1.5, (top - y / 2) * 1.5)
                        for x, y in zip(row[::2], row[1::2])]).buffer(0)

    def layer(key):
        return union_all([polygon(row) for row in scene[key]]).intersection(bounds)

    # The game expects filled polygons without holes. Split at an island
    # instead of filling in the island, and keep water hit tests local.
    def surfaces(shape, target):
        for poly in components(shape, Polygon):
            if poly.area < 8:
                continue
            x, y, r, b = poly.bounds
            if poly.interiors or (target == 'water' and max(r-x, b-y) > 550):
                if r-x > b-y:
                    split = (x+r)/2
                    halves = box(x, y, split, b), box(split, y, r, b)
                else:
                    split = (y+b)/2
                    halves = box(x, y, r, split), box(x, split, r, b)
                for half in halves:
                    surfaces(poly.intersection(half), target)
            else:
                result[target].append(dict(p=points(poly.exterior.coords[:-1]), type='park' if target == 'areas' else 'water'))

    water = (bounds - layer('land')).union(layer('water')) - layer('islands') - layer('piers')
    surfaces(water.simplify(.3), 'water')
    parks = layer('green').simplify(.5)
    surfaces(parks, 'areas')

    # OpenCities road strokes omit names, junction nodes and one-way tags.
    # Use the same projection for OSM ways and keep only surface traffic.
    street_bounds = box(22, 22, width-22, height-22)
    for way in sorted(osm['elements'], key=lambda w: w['id']):
        t = way['tags']
        kind, name = t['highway'], t.get('name', '')
        if t.get('area') == 'yes' or t.get('access') in ('private', 'no') or t.get('tunnel', 'no') != 'no':
            continue
        if kind == 'service' and (not name or 'service' in t):
            continue
        if kind == 'footway' and t.get('footway') in ('sidewalk', 'crossing'):
            continue
        if kind in ('primary_link', 'secondary_link', 'tertiary_link'):
            kind = 'unclassified'
        if t.get('motor_vehicle') == 'no' or t.get('vehicle') == 'no':
            kind = 'pedestrian'
        oneway = t.get('oneway', 'yes' if kind == 'motorway' or t.get('junction') == 'roundabout' else 'no')
        line = LineString([((p['lon'] - WEST) * kx * 1.5, (NORTH - p['lat']) * ky * 1.5)
                           for p in way['geometry']])
        if kind == 'footway' and not name and (line.length < 24 or not parks.contains(line.interpolate(.5, normalized=True))):
            continue
        for i, piece in enumerate(components(line.intersection(street_bounds), LineString)):
            path = points(piece.coords)
            if len(path) < 2:
                continue
            result['roads'].append(dict(id=str(way['id']) + (f'-{i}' if i else ''), type=kind,
                name=name, p=path, oneway=oneway, bridge=t.get('bridge', 'no'),
                tunnel='no', layer=t.get('layer', '0')))

    # Ground sections are footprints. Elevated sections belong only to the
    # skyline so a cantilever never becomes a street-level collision wall.
    ids = {item['id']: item['name'] for item in place['landmarks']}
    shapes = {name: [] for name in STOPS}
    def building(key, row, high, base=0, roof=0, rise=0, wall='', cap=''):
        if key in street['buried']:
            return
        info = facts.get(key, {})
        name = ids.get(key, info.get('name', ''))
        for poly in components(polygon(row).intersection(bounds), Polygon):
            if poly.area < 5:
                continue
            obj = dict(p=points(poly.exterior.coords[:-1]), name=name, type=info.get('use', 'yes'),
                       heightMeters=high/2)
            if base >= 6:
                obj['base'] = base/2
            if roof and rise:
                obj.update(roof=roof, rise=rise/2)
            if wall:
                obj['colour'] = wall
            if cap:
                obj['roofColour'] = cap
            if name in STOPS:
                shapes[name].append(poly)
                obj['landmark'] = True
            result['upper' if base >= 6 else 'buildings'].append(obj)

    for key, high, *row in scene['buildings']:
        building(key, row, high)
    for high, base, roof, rise, _, _, wall, cap, _, key, *row in scene['parts']:
        building(key, row, high, base, roof, rise, wall, cap)
    result['trees'] = canopy(result, left, top)
    roads = {r['id']: LineString(r['p']) for r in result['roads']}
    for name, way in STOPS.items():
        centre = union_all(shapes[name]).centroid
        road = roads[str(way)]
        stop = road.interpolate(road.project(centre))
        if stop.distance(centre) > 180 or water.contains(stop):
            raise ValueError(f'Check the road approach to {name}')
        result['pois'].append(dict(name=name, p=points(stop.coords)[0], look=points(centre.coords)[0],
                                   tags=dict(tourism='attraction')))
    meta = dict(place=PLACE, revision=REVISION, built=place['built'], bounds=[WEST,SOUTH,EAST,NORTH],
                streets=osm['osm3s']['timestamp_osm_base'], license='https://opendatacommons.org/licenses/odbl/1-0/',
                sources=place['sources'], tour=list(ids.values()), coverage='Central Boston and the Charlestown Navy Yard')
    output = Path('dist/assets')
    (output / 'boston-map.js').write_text('window.BOSTON_DATA=' + json.dumps(result, separators=(',', ':'), ensure_ascii=False) + ';\n')
    (output / 'boston-map-source.json').write_text(json.dumps(meta, indent=2, ensure_ascii=False) + '\n')
    print({k: len(v) for k,v in result.items() if isinstance(v, list)})


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--fetch', action='store_true', help='Refresh local source files first')
    if parser.parse_args().fetch:
        fetch()
    build()
