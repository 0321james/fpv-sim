"""Street collision for the Kowloon Walled City model.

Mirrors the footprint packer in blender-sjc/kwc_walled_city.py (seed 23).
Street level is the podium, which is inset by the tower overhang, so the
alleys stay open under the buildings and close off above the podium.
"""

import json
import random
from pathlib import Path

UNIT = 1.5
FLOOR = 2.75
PODIUM_TOP = 6.5
CORE_X0, CORE_X1 = 0.0, 102.0
CORE_Y0, CORE_Y1 = 0.0, 132.0
LAYOUT_SEED = 23

# Sim placement. Blender is Z-up; glTF / the sim are Y-up with -Z = Blender +Y.
OFFSET = {"x": 90.0, "y": 0.02, "z": 40.0}
OUT = Path("/Users/james/Downloads/fpv-sim/src/world/kwc.collision.json")


def choose_upper(cx, cy, rng, row):
    if row == 0:
        base = rng.choice((9, 10, 11, 12, 12, 12))
    elif cy > 0.80:
        base = rng.choice((5, 6, 7, 8))
    elif 0.25 < cy < 0.62 and 0.28 < cx < 0.78:
        base = rng.choice((10, 11, 12, 12))
    else:
        base = rng.choice((6, 7, 8, 9, 10, 11))
    if cx > 0.86:
        base -= 1
    return max(5, min(12, base))


def pack_core(rng):
    buildings = []
    y = CORE_Y0
    row = 0
    while y < CORE_Y1 - 4 * UNIT:
        du = rng.choice((5, 6, 6, 7, 8))
        if y + du * UNIT > CORE_Y1:
            du = int((CORE_Y1 - y) / UNIT)
            if du < 4:
                break
        x = CORE_X0
        col = 0
        while x < CORE_X1 - 4 * UNIT:
            if row == 0:
                wu = rng.choice((10, 12, 12, 14, 16))
            else:
                wu = rng.choice((6, 7, 8, 8, 10, 12))
            remain = int((CORE_X1 - x) / UNIT)
            if wu > remain:
                wu = remain
                if wu < 4:
                    break
            cx = (x + wu * UNIT * 0.5 - CORE_X0) / (CORE_X1 - CORE_X0)
            cy = (y + du * UNIT * 0.5 - CORE_Y0) / max(1.0, (CORE_Y1 - CORE_Y0))
            buildings.append({
                "name": "B%02d_%02d" % (row, col),
                "x": x, "y": y, "wu": wu, "du": du,
                "upper": choose_upper(cx, cy, rng, row),
                "overhang": 0.5,
                "row": row,
            })
            if row == 0:
                gap = 0.125 if rng.random() < 0.75 else rng.choice((1.25, 1.5))
            else:
                r = rng.random()
                if r < 0.07:
                    gap = rng.choice((3.0, 4.5))
                elif r < 0.38:
                    gap = 0.125
                else:
                    gap = rng.choice((0.75, 1.0, 1.25))
            x += wu * UNIT + gap
            col += 1
        gap_y = 0.125 if rng.random() < 0.26 else rng.choice((0.75, 1.0, 1.25, 1.5))
        y += du * UNIT + gap_y
        row += 1
    return buildings


def add_west(buildings):
    wu = 6
    w = wu * UNIT
    x = -6.0 - w
    y = 18.0
    du = 34
    buildings.append({
        "name": "WestSlab_A", "x": x, "y": y, "wu": wu, "du": du,
        "upper": 8, "overhang": 0.10, "row": -1,
    })
    y2 = y + du * UNIT + 2.0
    buildings.append({
        "name": "WestSlab_B", "x": x, "y": y2, "wu": wu, "du": 32,
        "upper": 7, "overhang": 0.10, "row": -1,
    })
    lx = x - 1.5 - 4 * UNIT
    buildings.append({
        "name": "WestLow_A", "x": lx, "y": 22.0, "wu": 4, "du": 5,
        "upper": 4, "overhang": 0.30, "row": -1,
    })
    buildings.append({
        "name": "WestLow_B", "x": lx, "y": 36.0, "wu": 4, "du": 6,
        "upper": 5, "overhang": 0.30, "row": -1,
    })


def aabb(x0, x1, y0, y1, z0, z1):
    ox, oy, oz = OFFSET["x"], OFFSET["y"], OFFSET["z"]
    return {
        "kind": "aabb",
        "minX": round(x0 + ox, 4),
        "maxX": round(x1 + ox, 4),
        "minZ": round(-y1 + oz, 4),
        "maxZ": round(-y0 + oz, 4),
        "minY": round(z0 + oy, 4),
        "height": round(z1 + oy, 4),
    }


def boxes_for(b):
    x0, y0 = b["x"], b["y"]
    w, d = b["wu"] * UNIT, b["du"] * UNIT
    oh = b["overhang"]
    out = []
    px0, px1 = x0 + oh, x0 + w - oh
    py0, py1 = y0 + oh, y0 + d - oh
    if px1 - px0 > 0.4 and py1 - py0 > 0.4:
        out.append(aabb(px0, px1, py0, py1, 0.0, PODIUM_TOP + 0.05))
    roof = PODIUM_TOP + b["upper"] * FLOOR
    out.append(aabb(x0, x0 + w, y0, y0 + d, PODIUM_TOP, roof))
    return out


def hits(box, x, z, y):
    return (
        box["minX"] <= x <= box["maxX"]
        and box["minZ"] <= z <= box["maxZ"]
        and box["minY"] <= y <= box["height"]
    )


def main():
    rng = random.Random(LAYOUT_SEED)
    buildings = pack_core(rng)
    add_west(buildings)
    obstacles = []
    for b in buildings:
        obstacles.extend(boxes_for(b))

    # West road, blender x=-3, looking along +Y (sim -Z).
    spawn_b = (-3.0, 40.0, 1.35)
    sx = spawn_b[0] + OFFSET["x"]
    sy = spawn_b[2] + OFFSET["y"]
    sz = -spawn_b[1] + OFFSET["z"]
    blocked = [box for box in obstacles if hits(box, sx, sz, sy)]
    if blocked:
        raise SystemExit("spawn is inside a building: %s" % blocked[:2])

    xs = [b["minX"] for b in obstacles] + [b["maxX"] for b in obstacles]
    zs = [b["minZ"] for b in obstacles] + [b["maxZ"] for b in obstacles]
    payload = {
        "offset": OFFSET,
        "spawn": {"x": round(sx, 4), "y": round(sy, 4), "z": round(sz, 4)},
        "bounds": {
            "minX": round(min(xs) - 4, 3),
            "maxX": round(max(xs) + 4, 3),
            "minZ": round(min(zs) - 4, 3),
            "maxZ": round(max(zs) + 8, 3),
        },
        "buildings": len(buildings),
        "obstacles": obstacles,
    }
    OUT.write_text(json.dumps(payload))
    print(
        "buildings", len(buildings),
        "boxes", len(obstacles),
        "spawn", payload["spawn"],
        "bounds", payload["bounds"],
    )


if __name__ == "__main__":
    main()
