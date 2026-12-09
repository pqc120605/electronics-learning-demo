"""Derive local display/pick regions from the approved R39 configuration.

Run with Python 3 and a GEOS C library (GEOS 3.12 or newer). On Windows pass
the path to geos_c.dll as the first argument. Browser assets require no GEOS.
"""
import ctypes
import ctypes.util
import hashlib
import json
import math
from pathlib import Path
import sys

CONFIG = Path("docs/software/adafruit-source-test-pad-surfaces-r39-proposal.json")
APPROVED = "2895ca58473792b59b7e3b5734c7202f8789ce333da5a6d06017787753c980f7"
OUTPUT = Path("src/data/adafruitTestPadSurfacesR39.json")


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def arc_points(vertices):
    for start_row, end_row in zip(vertices, vertices[1:] + vertices[:1]):
        x, z = (float(start_row[key]) for key in ("x", "y"))
        end_x, end_z = (float(end_row[key]) for key in ("x", "y"))
        angle = math.radians(float(start_row.get("curve", 0)))
        if not angle:
            yield x, z
            continue
        cotangent = 0.5 / math.tan(angle / 2)
        cx = (x + end_x) / 2 - (end_z - z) * cotangent
        cz = (z + end_z) / 2 + (end_x - x) * cotangent
        radius = math.hypot(x - cx, z - cz)
        initial = math.atan2(z - cz, x - cx)
        sample_count = math.ceil(abs(math.degrees(angle)) / 2)
        for index in range(sample_count):
            phase = initial + angle * index / sample_count
            yield cx + radius * math.cos(phase), cz + radius * math.sin(phase)


class Geos:
    def __init__(self, path):
        # Include the distribution's sibling GEOS DLL in Windows DLL resolution.
        import os
        self.dll_dir = os.add_dll_directory(str(Path(path).resolve().parent)) if os.name == "nt" else None
        self.lib = ctypes.CDLL(path)
        self.bind("initGEOS", None, ctypes.c_void_p, ctypes.c_void_p)(None, None)
        pointer = ctypes.c_void_p
        self.bind("GEOSWKTReader_create", pointer)
        self.bind("GEOSWKTReader_read", pointer, pointer, ctypes.c_char_p)
        self.bind("GEOSWKTReader_destroy", None, pointer)
        self.bind("GEOSGeoJSONWriter_create", pointer)
        self.bind("GEOSGeoJSONWriter_writeGeometry", pointer, pointer, pointer, ctypes.c_int)
        self.bind("GEOSGeoJSONWriter_destroy", None, pointer)
        self.bind("GEOSFree", None, pointer)
        self.bind("GEOSGeom_destroy", None, pointer)
        self.bind("GEOSBuffer", pointer, pointer, ctypes.c_double, ctypes.c_int)
        for name in ("GEOSUnion", "GEOSIntersection", "GEOSDifference"):
            self.bind(name, pointer, pointer, pointer)
        self.bind("GEOSConstrainedDelaunayTriangulation", pointer, pointer)
        self.bind("GEOSArea", ctypes.c_int, pointer, ctypes.POINTER(ctypes.c_double))
        self.bind("GEOSCovers", ctypes.c_byte, pointer, pointer)
        self.geometry = []

    def bind(self, name, result, *arguments):
        function = getattr(self.lib, name)
        function.restype = result
        function.argtypes = arguments
        setattr(self, name, function)
        return function

    def remember(self, geometry):
        assert geometry, "GEOS could not build the approved pad geometry"
        self.geometry.append(geometry)
        return geometry

    def from_wkt(self, wkt):
        reader = self.GEOSWKTReader_create()
        try:
            return self.remember(self.GEOSWKTReader_read(reader, wkt.encode()))
        finally:
            self.GEOSWKTReader_destroy(reader)

    def polygon(self, coordinates):
        points = list(coordinates)
        return self.from_wkt("POLYGON ((" + ", ".join(f"{x:.12f} {z:.12f}" for x, z in points + points[:1]) + "))")

    def json(self, geometry):
        writer = self.GEOSGeoJSONWriter_create()
        buffer = self.GEOSGeoJSONWriter_writeGeometry(writer, geometry, 0)
        assert buffer
        try:
            return json.loads(ctypes.string_at(buffer))
        finally:
            self.GEOSFree(buffer)
            self.GEOSGeoJSONWriter_destroy(writer)

    def area(self, geometry):
        value = ctypes.c_double()
        assert self.GEOSArea(geometry, ctypes.byref(value))
        return value.value

    def close(self):
        for geometry in reversed(self.geometry):
            self.GEOSGeom_destroy(geometry)
        self.lib.finishGEOS()


def circle(g, x, z, radius, contains_circle=False):
    count = 180
    # Bore polygon circumscribes the source circle so no triangle fills the bore.
    if contains_circle:
        radius /= math.cos(math.pi / count)
    return g.polygon((x + radius * math.cos(i * math.tau / count), z + radius * math.sin(i * math.tau / count))
                     for i in range(count))


def compound(g, copper, offset):
    assert copper["transform"] == "MR270"
    ex, ey = copper["originEagleMm"]

    def model(x, y):
        return ex - y + offset["x"], offset["z"] - ey + x

    outlines = {item["attrs"]["layer"]: item for item in copper["sourcePolygons"]}
    polygon = g.polygon(model(x, y) for x, y in arc_points(outlines["1"]["vertices"]))
    stroke = float(outlines["1"]["attrs"]["width"]) / 2
    filled_copper = g.remember(g.GEOSBuffer(polygon, stroke, 45))
    mask = g.polygon(model(x, y) for x, y in arc_points(outlines["29"]["vertices"]))
    smd = copper["sourceSmd"]
    x, z = model(float(smd["x"]), float(smd["y"]))
    a, b = float(smd["dy"]) / 2, float(smd["dx"]) / 2
    corner = min(a, b) * float(smd["roundness"]) / 100
    rectangle = g.polygon(((x-a+corner, z-b+corner), (x+a-corner, z-b+corner),
                           (x+a-corner, z+b-corner), (x-a+corner, z+b-corner)))
    rounded_smd = g.remember(g.GEOSBuffer(rectangle, corner, 45))
    union = g.remember(g.GEOSUnion(filled_copper, rounded_smd))
    return g.remember(g.GEOSIntersection(union, mask))


def pad_data(g, contact, offset):
    copper = contact["copper"]
    x, _, z = contact["sourceCentreMm"]
    if copper["shape"] == "eagle-package-compound":
        region = compound(g, copper, offset)
    else:
        assert copper["shape"] == "drilled-disc"
        region = circle(g, x, z, copper["copperDiameterMm"] / 2)
    for bore in copper.get("boreMask", []):
        cutter = circle(g, *bore["centreXzMm"], bore["drillDiameterMm"] / 2, contains_circle=True)
        region = g.remember(g.GEOSDifference(region, cutter))
    ax, _, az = contact["wireAnchorMm"]
    assert g.GEOSCovers(region, g.from_wkt(f"POINT ({ax} {az})")), contact["sourceReference"]
    triangulated = g.remember(g.GEOSConstrainedDelaunayTriangulation(region))
    assert math.isclose(g.area(region), g.area(triangulated), abs_tol=1e-8)
    surface = g.json(region)
    assert surface["type"] in ("MultiPolygon", "Polygon")
    polygons = surface["coordinates"] if surface["type"] == "MultiPolygon" else [surface["coordinates"]]
    triangles = g.json(triangulated)["geometries"]
    assert all(triangle["type"] == "Polygon" and len(triangle["coordinates"][0]) == 4 for triangle in triangles)
    # One indexed set serves the visible mesh and SVG. Rounding is below 1 nm.
    points, index = [], {}

    def vertex(coordinate):
        point = tuple(round(value, 7) for value in coordinate)
        if point not in index:
            index[point] = len(points)
            points.append(point)
        return index[point]

    rings = [[vertex(point) for point in ring[:-1]] for polygon in polygons for ring in polygon]
    faces = [[vertex(point) for point in triangle["coordinates"][0][:-1]] for triangle in triangles]
    return {"id": contact["contactId"], "featureId": contact["lookupFeatureId"],
            "reference": contact["sourceReference"], "label": contact["label"],
            "pad": contact["sourcePin"], "net": contact["literalSourceNet"], "side": contact["side"],
            "anchorMm": contact["wireAnchorMm"], "inspectionOnly": False, "artworkVerified": False,
            "headerIds": ["jp3-6"] if contact["lookupFeatureId"] == "cad-gnd" else [],
            "geometry": {"pointsMm": points, "rings": rings, "faces": faces,
                         "boreMask": copper.get("boreMask", [])}}


def main():
    actual = sha(CONFIG)
    assert actual == APPROVED
    config = json.loads(CONFIG.read_text(encoding="utf-8"))
    for item in config["lockedResearch"]:
        assert sha(Path(item["path"])) == item["sha256"], item["path"]
    geos = Geos(sys.argv[1] if len(sys.argv) > 1 else ctypes.util.find_library("geos_c"))
    try:
        targets = []
        for target in config["targets"]:
            model = target["model"]
            assert sha(Path(model["path"])) == model["sha256"]
            board_id = target["boardId"]
            pins = [pad_data(geos, contact, target["sourceControl"]) for contact in target["contacts"]]
            path = Path(f"public/models/{board_id}.r39-pad-geometry.json")
            data = {"revision": config["id"], "boardId": board_id, "modelSha256": model["sha256"],
                    "pads": {pin["id"]: pin.pop("geometry") for pin in pins}}
            path.write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
            targets.append({"boardId": board_id, "assetPath": model["path"].removeprefix("public"),
                            "baselineAssetSha256": model["sha256"], "pins": pins,
                            "geometryAsset": {"path": str(path.as_posix()).removeprefix("public"), "sha256": sha(path)}})
        payload = {"revision": config["id"], "approvalSha256": actual, "targets": targets}
        OUTPUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
        print(f"R39 generated {sum(len(target['pins']) for target in targets)} source pad regions")
    finally:
        geos.close()


if __name__ == "__main__":
    main()
