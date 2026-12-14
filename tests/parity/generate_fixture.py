#!/usr/bin/env python3
"""Regenerate the cross-language detector parity fixture.

This development script runs frame sequences through the ORIGINAL Python
DabDetector (from zoeRam1/husshuss) and records its events. The Vitest suite
replays the identical frames through the TypeScript port and compares.

Usage:
    HUSSHUSS_REFERENCE=/path/to/original/repo \
        python3 tests/parity/generate_fixture.py

The generated JSON is committed so `npm test` does not need Python.
"""
from __future__ import annotations

import json
import math
import os
from pathlib import Path
import sys

REFERENCE = Path(os.environ.get("HUSSHUSS_REFERENCE", ""))
if not REFERENCE.is_dir():
    raise SystemExit(
        "Set HUSSHUSS_REFERENCE to a checkout of zoeRam1/husshuss, e.g.\n"
        "  HUSSHUSS_REFERENCE=/path/to/husshuss python3 tests/parity/generate_fixture.py"
    )
sys.path.insert(0, str(REFERENCE))

import numpy as np  # noqa: E402
from dabs import DabDetector  # noqa: E402

HERE = Path(__file__).resolve().parent
FIXTURE = HERE.parent / "fixtures"

BASE = {0: (640, 190), 11: (740, 300), 12: (540, 300), 23: (720, 600), 24: (560, 600)}
ARMS_DOWN = {13: (750, 420), 15: (755, 530), 14: (530, 420), 16: (525, 530)}
LEFT_DAB = {13: (860, 220), 15: (980, 140), 14: (470, 230), 16: (660, 150)}
T_POSE = {13: (860, 300), 15: (980, 300), 14: (420, 300), 16: (300, 300)}
SWIPE_LEFT = {13: (860, 260), 15: (980, 220), 14: (600, 380), 16: (820, 330)}
ARMS_UP = {13: (820, 200), 15: (880, 90), 14: (460, 200), 16: (400, 90)}
SMALL_LEFT = {**ARMS_DOWN, 13: (790, 410), 15: (855, 510), 14: (580, 410), 16: (625, 510)}


def pose(arms):
    p = np.zeros((33, 2))
    for i, xy in {**BASE, **arms}.items():
        p[i] = xy
    for elbow, wrist, fingers in ((13, 15, (17, 19, 21)), (14, 16, (18, 20, 22))):
        along = (p[wrist] - p[elbow]) / np.linalg.norm(p[wrist] - p[elbow])
        across = np.array([-along[1], along[0]])
        for finger, offset in zip(fingers, (-12, 0, 14)):
            p[finger] = p[wrist] + 38 * along + offset * across
    return p


def mirror(points):
    flipped = points * [-1, 1] + [1280, 0]
    for a, b in ((11, 12), (13, 14), (15, 16), (17, 18), (19, 20), (21, 22), (23, 24)):
        flipped[[a, b]] = flipped[[b, a]]
    return flipped


POSES = {
    "down": pose(ARMS_DOWN),
    "leftDab": pose(LEFT_DAB),
    "tPose": pose(T_POSE),
    "swipeLeft": pose(SWIPE_LEFT),
    "armsUp": pose(ARMS_UP),
    "smallLeft": pose(SMALL_LEFT),
    "oneArm": pose({**ARMS_DOWN, 13: SWIPE_LEFT[13], 15: SWIPE_LEFT[15]}),
}
POSES["rightDab"] = mirror(POSES["leftDab"])
POSES["swipeRight"] = mirror(POSES["swipeLeft"])
POSES["smallRight"] = mirror(POSES["smallLeft"])
POSES["downRight"] = mirror(POSES["down"])
POSES["downFar"] = POSES["down"] - [400, 0]
POSES["dabFar"] = POSES["leftDab"] - [500, 0]


def js_round(value: float) -> int:
    return int(math.floor(value + 0.5))


def transform(points, scale=1.0, translate=(0, 0), tilt=0.0):
    result = points.copy()
    if tilt:
        angle = math.radians(tilt)
        rotation = np.array([[math.cos(angle), -math.sin(angle)],
                             [math.sin(angle), math.cos(angle)]])
        result = (result - [640, 300]) @ rotation.T + [640, 300]
    if scale != 1.0:
        result = (result - [640, 300]) * scale + [640, 300]
    if translate != (0, 0):
        result = result + translate
    return result


def jitter(points, amount, state):
    if not amount:
        return points, state
    result = points.copy()
    for frame_point in result:
        for axis in range(2):
            state = (1664525 * state + 1013904223) & 0xFFFFFFFF
            offset = (state / 2**32 - 0.5) * 2 * amount
            frame_point[axis] += offset
    return result, state


def motion(start, end, seconds, fps, hold):
    steps = max(1, js_round(seconds * fps))
    frames = []
    for i in range(steps + 1):
        amount = i / steps
        frames.append((i / fps, start + (end - start) * amount))
    for i in range(1, js_round(hold * fps)):
        frames.append(((steps + i) / fps, end.copy()))
    return frames


def build_frames(scenario):
    fps = scenario.get("fps", 30)
    scale = scenario.get("scale", 1.0)
    translate = tuple(scenario.get("translate", [0, 0]))
    tilt = scenario.get("tilt", 0.0)
    jitter_amount = scenario.get("jitter", 0.0)
    seed = scenario.get("seed", 1)
    state = seed & 0xFFFFFFFF

    cache = {}
    for name, raw in POSES.items():
        cache[name] = transform(raw, scale, translate, tilt)

    frames = []
    cursor = 0.0
    last_time = 0.0
    for index, segment in enumerate(scenario["segments"]):
        if index > 0:
            cursor = last_time + segment.get("gap", 1.0)
        start = cache[segment["from"]]
        end = cache[segment["to"]]
        for local_time, points in motion(start, end, segment["seconds"], fps, segment.get("hold", 0.5)):
            jittered, state = jitter(points, jitter_amount, state)
            frames.append((cursor + local_time, jittered))
        last_time = frames[-1][0]
    return frames


def run(scenario):
    detector = DabDetector(scenario.get("minSpeed", 3.0), scenario.get("halfMinSpeed", 2.0))
    visibility = np.ones(33)
    for key, value in scenario.get("visibility", {}).items():
        visibility[int(key)] = value

    events = []
    for time, points in build_frames(scenario):
        event = detector.update(points, visibility, time)
        if event is not None:
            events.append({
                "kind": event.kind,
                "side": event.side,
                "speed": event.speed,
                "time": event.time,
            })
    final = {
        "speed": detector.speed,
        "poseSide": detector.pose_side,
        "sweepInfo": None if detector.sweep_info is None else {
            "side": detector.sweep_info[0],
            "distance": float(detector.sweep_info[1]),
            "speed": float(detector.sweep_info[2]),
        },
    }
    return events, final


SCENARIOS = [
    {"name": "fast dab 0.2s", "segments": [{"from": "down", "to": "leftDab", "seconds": 0.2, "hold": 1.0}], "seed": 11},
    {"name": "very fast dab 0.08s", "segments": [{"from": "down", "to": "leftDab", "seconds": 0.08, "hold": 0.5}], "seed": 12},
    {"name": "near-threshold dab 0.3s", "segments": [{"from": "down", "to": "leftDab", "seconds": 0.3, "hold": 0.8}], "seed": 13},
    {"name": "slow dab 1.5s", "segments": [{"from": "down", "to": "leftDab", "seconds": 1.5, "hold": 0.5}], "seed": 14},
    {"name": "fast right dab", "segments": [{"from": "downRight", "to": "rightDab", "seconds": 0.25, "hold": 1.0}], "seed": 15},
    {"name": "held dab", "segments": [{"from": "down", "to": "leftDab", "seconds": 0.2, "hold": 3.0}], "seed": 16},
    {"name": "dab release dab", "segments": [
        {"from": "down", "to": "leftDab", "seconds": 0.2, "hold": 0.5},
        {"from": "leftDab", "to": "down", "seconds": 0.2, "hold": 0.5, "gap": 0.2},
        {"from": "down", "to": "leftDab", "seconds": 0.2, "hold": 0.5, "gap": 0.3},
    ], "seed": 17},
    {"name": "fast drop after dab", "segments": [
        {"from": "down", "to": "leftDab", "seconds": 0.2, "hold": 0.3},
        {"from": "leftDab", "to": "down", "seconds": 0.12, "hold": 1.0, "gap": 0.2},
    ], "seed": 18},
    {"name": "fast swipe left", "segments": [{"from": "down", "to": "swipeLeft", "seconds": 0.2, "hold": 0.8}], "seed": 19},
    {"name": "fast swipe right", "segments": [{"from": "downRight", "to": "swipeRight", "seconds": 0.2, "hold": 0.8}], "seed": 20},
    {"name": "slow swipe", "segments": [{"from": "down", "to": "swipeLeft", "seconds": 1.2, "hold": 0.5}], "seed": 21},
    {"name": "swipe left right down", "segments": [
        {"from": "down", "to": "swipeLeft", "seconds": 0.2, "hold": 0.2},
        {"from": "swipeLeft", "to": "swipeRight", "seconds": 0.25, "hold": 0.2, "gap": 0.05},
        {"from": "swipeRight", "to": "down", "seconds": 0.8, "hold": 0.5, "gap": 0.05},
    ], "seed": 22},
    {"name": "small sweeps back and forth", "segments": [
        {"from": "down", "to": "smallLeft", "seconds": 0.15, "hold": 0.2},
        {"from": "smallLeft", "to": "smallRight", "seconds": 0.15, "hold": 0.2, "gap": 0.05},
        {"from": "smallRight", "to": "smallLeft", "seconds": 0.15, "hold": 0.2, "gap": 0.05},
        {"from": "smallLeft", "to": "smallRight", "seconds": 0.15, "hold": 0.3, "gap": 0.05},
    ], "seed": 23},
    {"name": "T pose and arms up", "segments": [
        {"from": "down", "to": "tPose", "seconds": 0.15, "hold": 0.5},
        {"from": "tPose", "to": "armsUp", "seconds": 0.15, "hold": 0.5, "gap": 0.05},
    ], "seed": 24},
    {"name": "one arm swipe", "segments": [{"from": "down", "to": "oneArm", "seconds": 0.15, "hold": 0.6}], "seed": 25},
    {"name": "walking whole body", "segments": [{"from": "downFar", "to": "down", "seconds": 0.15, "hold": 0.5}], "seed": 26},
    {"name": "walking into held dab", "segments": [{"from": "dabFar", "to": "leftDab", "seconds": 0.2, "hold": 0.5}], "seed": 27},
    {"name": "hidden wrist", "segments": [{"from": "down", "to": "leftDab", "seconds": 0.2, "hold": 1.0}], "visibility": {"16": 0.1}, "seed": 28},
    {"name": "hidden shoulder", "segments": [{"from": "down", "to": "leftDab", "seconds": 0.2, "hold": 1.0}], "visibility": {"11": 0.3}, "seed": 29},
    {"name": "nose hidden", "segments": [{"from": "down", "to": "leftDab", "seconds": 0.2, "hold": 0.8}], "visibility": {"0": 0.05}, "seed": 30},
    {"name": "scaled down body", "scale": 0.4, "translate": [300, 50],
     "segments": [{"from": "down", "to": "leftDab", "seconds": 0.2, "hold": 0.8}], "seed": 31},
    {"name": "tilted body", "tilt": 12,
     "segments": [{"from": "down", "to": "leftDab", "seconds": 0.2, "hold": 0.8}], "seed": 32},
    {"name": "threshold 1.0", "minSpeed": 1.0,
     "segments": [{"from": "down", "to": "leftDab", "seconds": 1.5, "hold": 0.5}], "seed": 33},
    {"name": "threshold 8.0", "minSpeed": 8.0,
     "segments": [{"from": "down", "to": "leftDab", "seconds": 0.2, "hold": 0.8}], "seed": 34},
    {"name": "half threshold 0.8", "halfMinSpeed": 0.8,
     "segments": [{"from": "down", "to": "swipeLeft", "seconds": 0.6, "hold": 0.6}], "seed": 35},
    {"name": "half threshold 4.0", "halfMinSpeed": 4.0,
     "segments": [{"from": "down", "to": "swipeLeft", "seconds": 0.2, "hold": 0.8}], "seed": 36},
    {"name": "jittered fast dab", "jitter": 3.0,
     "segments": [{"from": "down", "to": "leftDab", "seconds": 0.2, "hold": 1.0}], "seed": 37},
    {"name": "jittered held dab", "jitter": 1.5,
     "segments": [{"from": "down", "to": "leftDab", "seconds": 0.2, "hold": 2.0}], "seed": 38},
    {"name": "swipe into full dab", "segments": [
        {"from": "down", "to": "swipeLeft", "seconds": 0.2, "hold": 0.2},
        {"from": "swipeLeft", "to": "leftDab", "seconds": 0.2, "hold": 0.8, "gap": 0.05},
    ], "seed": 39},
    {"name": "dab then slow drop", "segments": [
        {"from": "down", "to": "leftDab", "seconds": 0.2, "hold": 0.3},
        {"from": "leftDab", "to": "down", "seconds": 1.0, "hold": 0.8, "gap": 0.2},
    ], "seed": 40},
    {"name": "scaled half sweep", "scale": 0.5,
     "segments": [{"from": "down", "to": "swipeLeft", "seconds": 0.2, "hold": 0.8}], "seed": 41},
]


def main():
    FIXTURE.mkdir(parents=True, exist_ok=True)
    poses = {name: points.tolist() for name, points in POSES.items()}
    scenarios_path = FIXTURE / "detector-scenarios.json"
    expected_path = FIXTURE / "detector-expected.json"

    scenarios_path.write_text(json.dumps({"poses": poses, "scenarios": SCENARIOS}, indent=2) + "\n")
    expected = {}
    for scenario in SCENARIOS:
        events, final = run(scenario)
        expected[scenario["name"]] = {"events": events, "final": final}
    expected_path.write_text(json.dumps(expected, indent=2) + "\n")
    print(f"Wrote {scenarios_path}")
    print(f"Wrote {expected_path} ({len(SCENARIOS)} scenarios)")


if __name__ == "__main__":
    main()
