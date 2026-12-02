"""Collision boxes for the three other buildings in blender-sjc.

Coordinates are Blender metres (Z up). The sim is Y-up and uses -Z for Blender +Y,
plus the per-building offset. Boxes are the solid masses only, so HKU's courts
and the SJC colonnade stay open.
"""

import json
from pathlib import Path

OUT = Path("/Users/james/Downloads/fpv-sim/src/world/sites.collision.json")

HKU_FOOTPRINT = (
    (-36.0, -28.0, -12.55, 7.20),
    (28.0, 36.0, -12.55, 7.20),
    (-28.0, -10.6, -10.00, 7.20),
    (10.6, 28.0, -10.00, 7.20),
    (-10.6, -6.0, -11.45, 7.20),
    (6.0, 10.6, -11.45, 7.20),
    (-6.0, 6.0, -13.05, 7.20),
    (-36.0, -22.8, 7.20, 30.40),
    (22.8, 36.0, 7.20, 30.40),
    (-9.4, 9.4, 7.20, 30.40),
    (-36.0, 36.0, 30.40, 43.00),
)


def aabb(offset, x0, x1, y0, y1, z0, z1):
    ox, oy, oz = offset
    return {
        "kind": "aabb",
        "minX": round(min(x0, x1) + ox, 4),
        "maxX": round(max(x0, x1) + ox, 4),
        "minZ": round(-max(y0, y1) + oz, 4),
        "maxZ": round(-min(y0, y1) + oz, 4),
        "minY": round(z0 + oy, 4),
        "height": round(z1 + oy, 4),
    }


def cylinder(offset, x, y, radius, height):
    ox, oy, oz = offset
    return {
        "kind": "cylinder",
        "x": round(x + ox, 4),
        "z": round(-y + oz, 4),
        "radius": radius,
        "height": round(height + oy, 4),
    }


def hku(offset):
    boxes = [aabb(offset, *foot, 0.0, 15.2) for foot in HKU_FOOTPRINT]
    # Clock tower rises out of the center block.
    boxes.append(aabb(offset, -3.15, 3.15, -4.3, 2.0, 15.0, 35.0))
    return boxes


def sjc(offset):
    boxes = []
    # Solid building behind the ground-floor colonnade.
    boxes.append(aabb(offset, -18.6, 18.6, 0.5, 10.5, 0.0, 29.8))
    # Fins / piers. The 2 m gaps between them are the colonnade.
    for bay in range(-7, 8):
        x = bay * 2.44
        boxes.append(aabb(offset, x - 0.21, x + 0.21, 0.0, 0.55, 0.0, 29.8))
    return boxes


def resort(offset):
    wings = (
        (-63.0, -9.0, -4.0, 14.0, 34.5),
        (9.0, 45.0, -2.0, 16.0, 34.5),
        (42.0, 63.0, -8.0, 12.0, 42.0),
        (-12.0, 12.0, 2.0, 16.0, 28.2),
        (-63.55, -47.6, -16.5, -4.15, 8.4),
    )
    boxes = [aabb(offset, x0, x1, y0, y1, 0.0, top) for x0, x1, y0, y1, top in wings]
    boxes.append(cylinder(offset, 0.0, -1.55, 11.05, 18.3))
    return boxes


def bounds_of(obstacles, pad=6.0):
    xs, zs = [], []
    for item in obstacles:
        if item["kind"] == "aabb":
            xs.extend((item["minX"], item["maxX"]))
            zs.extend((item["minZ"], item["maxZ"]))
        else:
            xs.extend((item["x"] - item["radius"], item["x"] + item["radius"]))
            zs.extend((item["z"] - item["radius"], item["z"] + item["radius"]))
    return {
        "minX": round(min(xs) - pad, 3),
        "maxX": round(max(xs) + pad, 3),
        "minZ": round(min(zs) - pad, 3),
        "maxZ": round(max(zs) + pad, 3),
    }


def main():
    sites = [
        {
            "id": "sjc",
            "file": "/models/sjc.glb",
            "offset": {"x": -150.0, "y": 0.02, "z": 105.0},
        },
        {
            "id": "hku",
            "file": "/models/hku.glb",
            "offset": {"x": 150.0, "y": 0.02, "z": 110.0},
        },
        {
            "id": "resort",
            "file": "/models/resort.glb",
            "offset": {"x": -20.0, "y": 0.02, "z": 116.0},
        },
    ]
    builders = {"sjc": sjc, "hku": hku, "resort": resort}
    obstacles = []
    for site in sites:
        site_boxes = builders[site["id"]](tuple(site["offset"].values()))
        site["bounds"] = bounds_of(site_boxes)
        obstacles.extend(site_boxes)
        print(site["id"], "boxes", len(site_boxes), "bounds", site["bounds"])
    OUT.write_text(json.dumps({"sites": sites, "obstacles": obstacles}))
    print("wrote", OUT, "obstacles", len(obstacles))


if __name__ == "__main__":
    main()
