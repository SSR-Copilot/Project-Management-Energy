// @vitest-environment jsdom
/**
 * UT-GDMAP-01x — D187 (`GD_MAP_FAR_JUMP`) through the component: when the pin moves outside the view, `ProjectMap` calls `setCamera` with
 * `type: "jump"` for a far position and `type: "ease"` (600 ms) for a near one; with the switch off it always eases. The SDK needs WebGL,
 * which jsdom lacks, so a minimal stand-in of `azure-maps-control` is used (as `ProjectMap.token.test.tsx`).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";

const sdk = vi.hoisted(() => ({
  maps: [] as Array<{ setCamera: ReturnType<typeof vi.fn> }>,
  view: { west: 13.66, south: 51.26, east: 13.76, north: 51.31 },
}));
vi.mock("@/platform/azureMapsToken", () => ({
  azureMapsToken: vi.fn(async () => "token"), invalidateAzureMapsToken: vi.fn(), mapErrorKind: vi.fn(() => "unknown"),
  retainAzureMapsToken: vi.fn(() => vi.fn()),
}));
vi.mock("azure-maps-control/dist/atlas.min.css", () => ({}));
vi.mock("azure-maps-control", () => {
  class Map {
    events = { add: vi.fn() };
    dispose = vi.fn();
    setCamera = vi.fn();
    getCamera = () => ({ bounds: [sdk.view.west, sdk.view.south, sdk.view.east, sdk.view.north] });
    constructor() { sdk.maps.push(this); }
  }
  const BoundingBox = {
    getWest: (b: number[]) => b[0], getSouth: (b: number[]) => b[1], getEast: (b: number[]) => b[2], getNorth: (b: number[]) => b[3],
    containsPosition: (_b: unknown, [lng, lat]: [number, number]) =>
      lng >= sdk.view.west && lng <= sdk.view.east && lat >= sdk.view.south && lat <= sdk.view.north,
  };
  return { Map, AuthenticationType: { sas: "sas" }, data: { BoundingBox } };
});

import ProjectMap, { type ProjectMapProps } from "./ProjectMap";
import { setGdMapFarJump } from "./gdPerfFlags";

const base: ProjectMapProps = {
  pin: { lat: 51.28, lng: 13.71 }, label: "P", device: null, language: "en-US", disabled: false, onPick: () => {},
};

beforeEach(() => { vi.useFakeTimers(); sdk.maps.length = 0; });
afterEach(() => { cleanup(); vi.useRealTimers(); setGdMapFarJump(null); });

async function moveTo(pin: { lat: number; lng: number }) {
  const { rerender } = render(<ProjectMap {...base} />);
  await act(async () => { await vi.advanceTimersByTimeAsync(500); });
  const map = sdk.maps[0]!;
  map.setCamera.mockClear();
  rerender(<ProjectMap {...base} pin={pin} />);
  await act(async () => { await vi.advanceTimersByTimeAsync(500); });
  return map.setCamera;
}

describe("ProjectMap following a pin outside the view (D187)", () => {
  it("UT-GDMAP-010 a far position (another country) jumps, with no duration", async () => {
    const set = await moveTo({ lat: 52.52, lng: 13.405 });
    expect(set).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenCalledWith({ center: [13.405, 52.52], type: "jump" });
  });

  it("UT-GDMAP-011 a near position (just outside the view) still eases over 600 ms", async () => {
    const set = await moveTo({ lat: 51.28, lng: 13.8 });
    expect(set).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenCalledWith({ center: [13.8, 51.28], type: "ease", duration: 600 });
  });

  it("UT-GDMAP-012 a position already inside the view moves nothing", async () => {
    const set = await moveTo({ lat: 51.285, lng: 13.72 });
    expect(set).not.toHaveBeenCalled();
  });

  it("UT-GDMAP-013 the switch off (the way back): a far position eases, as before", async () => {
    setGdMapFarJump(false);
    const set = await moveTo({ lat: 52.52, lng: 13.405 });
    expect(set).toHaveBeenCalledWith({ center: [13.405, 52.52], type: "ease", duration: 600 });
  });
});
