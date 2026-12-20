import { beforeEach, describe, expect, it } from "vitest";
import { estimateScanSeconds, readScanTimes, recordScanTime, timeLeftLabel } from "./scanTiming";

beforeEach(() => localStorage.clear());

describe("scan countdown", () => {
  it("starts from a typical time that grows with the number of photos", () => {
    expect(estimateScanSeconds("fridge", 2, [])).toBe(10);
    expect(estimateScanSeconds("fridge", 6, [])).toBe(20);
    expect(estimateScanSeconds("receipt", 1, [])).toBe(8);
  });

  it("learns from this device's scans, so a fast connection gets a shorter estimate", () => {
    // Two fridge scans of 2 photos took 5 seconds each: half the typical 10.
    recordScanTime("fridge", 2, 5);
    recordScanTime("fridge", 2, 5);
    expect(estimateScanSeconds("fridge", 4)).toBe(8);
    // Receipt scans aren't affected by fridge scans.
    expect(estimateScanSeconds("receipt", 1)).toBe(8);
  });

  it("isn't thrown off by one very slow scan", () => {
    recordScanTime("fridge", 2, 10);
    recordScanTime("fridge", 2, 10);
    recordScanTime("fridge", 2, 80);
    expect(estimateScanSeconds("fridge", 2)).toBe(10);
  });

  it("keeps only the last 10 scans and ignores broken saved data", () => {
    for (let i = 0; i < 14; i++) recordScanTime("fridge", 1, 6);
    expect(readScanTimes()).toHaveLength(10);
    localStorage.setItem("homely.scanTimes.v1", "not json");
    expect(readScanTimes()).toEqual([]);
  });

  it("says how long is left, then that it's nearly done once past the estimate", () => {
    expect(timeLeftLabel(12, 0)).toBe("About 12 seconds left");
    expect(timeLeftLabel(12, 4.2)).toBe("About 8 seconds left");
    expect(timeLeftLabel(12, 10)).toBe("A few seconds left");
    expect(timeLeftLabel(12, 13)).toBe("Almost done, taking a little longer than usual…");
  });
});
