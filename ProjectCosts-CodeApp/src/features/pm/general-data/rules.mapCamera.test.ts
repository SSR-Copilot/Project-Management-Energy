/**
 * UT-GDMAP-* — D187 (`GD_MAP_FAR_JUMP`): how the map camera follows a pin that is outside the view. A near pin eases (as before); a far one
 * jumps, so the map asks for the tiles of its final view only. `farJump = false` is the canvas-parity twin: always ease.
 */
import { describe, expect, it } from "vitest";
import { GD_MAP_FAR_JUMP, gdMapFarJump, setGdMapFarJump } from "./gdPerfFlags";
import { MAP_DEFAULT, MAP_EASE_VIEWS, mapCameraMove, type MapViewBounds } from "./rules";

/** A view the size of the New Project map at zoom 12: about 0.1° wide and 0.05° high, centred on (lat, lng). */
const viewAround = (lat: number, lng: number, w = 0.1, h = 0.05): MapViewBounds =>
  ({ west: lng - w / 2, east: lng + w / 2, south: lat - h / 2, north: lat + h / 2 });

describe("mapCameraMove", () => {
  const view = viewAround(MAP_DEFAULT.lat, MAP_DEFAULT.lng);

  it("UT-GDMAP-001 the New Project capture: default point to the device (India) and to Berlin are jumps", () => {
    expect(mapCameraMove(view, { lat: 28.6, lng: 77.2 })).toBe("jump");
    expect(mapCameraMove(viewAround(28.6, 77.2), { lat: 52.52, lng: 13.405 })).toBe("jump");
  });

  it("UT-GDMAP-002 a pin a little outside the view still eases; one beyond MAP_EASE_VIEWS views jumps", () => {
    expect(MAP_EASE_VIEWS).toBe(2);
    expect(mapCameraMove(view, { lat: MAP_DEFAULT.lat, lng: MAP_DEFAULT.lng + 0.08 })).toBe("ease");
    expect(mapCameraMove(view, { lat: MAP_DEFAULT.lat + 0.09, lng: MAP_DEFAULT.lng })).toBe("ease");
    expect(mapCameraMove(view, { lat: MAP_DEFAULT.lat, lng: MAP_DEFAULT.lng + 0.21 })).toBe("jump");
    expect(mapCameraMove(view, { lat: MAP_DEFAULT.lat + 0.11, lng: MAP_DEFAULT.lng })).toBe("jump");
  });

  it("UT-GDMAP-003 the edge of the near zone (2 views each way) is an ease, just past it a jump, on both axes and both signs", () => {
    expect(mapCameraMove(view, { lat: MAP_DEFAULT.lat, lng: MAP_DEFAULT.lng + 0.199 })).toBe("ease");
    expect(mapCameraMove(view, { lat: MAP_DEFAULT.lat, lng: MAP_DEFAULT.lng - 0.199 })).toBe("ease");
    expect(mapCameraMove(view, { lat: MAP_DEFAULT.lat + 0.099, lng: MAP_DEFAULT.lng })).toBe("ease");
    expect(mapCameraMove(view, { lat: MAP_DEFAULT.lat, lng: MAP_DEFAULT.lng + 0.2001 })).toBe("jump");
    expect(mapCameraMove(view, { lat: MAP_DEFAULT.lat - 0.1001, lng: MAP_DEFAULT.lng })).toBe("jump");
  });

  it("UT-GDMAP-004 across the antimeridian: a view that wraps (west > east) and a pin on the other side are measured the short way", () => {
    const wrapped: MapViewBounds = { west: 179.95, east: -179.95, south: -0.025, north: 0.025 };
    expect(mapCameraMove(wrapped, { lat: 0, lng: -179.9 })).toBe("ease");
    expect(mapCameraMove(wrapped, { lat: 0, lng: 179.9 })).toBe("ease");
    expect(mapCameraMove(wrapped, { lat: 0, lng: 170 })).toBe("jump");
    expect(mapCameraMove(viewAround(0, 179.99), { lat: 0, lng: -179.99 })).toBe("ease");
  });

  it("UT-GDMAP-005 numbers that are not numbers fall back to the old ease", () => {
    expect(mapCameraMove({ ...view, west: Number.NaN }, { lat: 28.6, lng: 77.2 })).toBe("ease");
    expect(mapCameraMove(view, { lat: Number.NaN, lng: 77.2 })).toBe("ease");
  });

  it("UT-GDMAP-006 the twin: with the switch off every move eases, near or far (the behaviour before D187)", () => {
    expect(mapCameraMove(view, { lat: 28.6, lng: 77.2 }, false)).toBe("ease");
    expect(mapCameraMove(view, { lat: MAP_DEFAULT.lat, lng: MAP_DEFAULT.lng + 0.01 }, false)).toBe("ease");
  });

  it("UT-GDMAP-007 the shipped switch is ON, and a test can turn it off and back", () => {
    expect(GD_MAP_FAR_JUMP).toBe(true);
    expect(gdMapFarJump()).toBe(true);
    setGdMapFarJump(false);
    expect(gdMapFarJump()).toBe(false);
    setGdMapFarJump(null);
    expect(gdMapFarJump()).toBe(true);
  });
});
