/**
 * DC-06 cross-check: the benchmark's compression profile data must agree with the capture-mode policy of the SDK contract.
 * Every mode that forbids transformations maps to PASSTHROUGH (byte-identical); every document mode maps to a processing profile.
 */
import { CAPTURE_MODES, MODE_POLICIES } from "../../../packages/document-capture/src";
import profiles from "../../../packages/document-capture/benchmarks/profiles.json";

describe("document capture: benchmark profile data vs mode policy", () => {
  it("maps every capture mode exactly once", () => {
    expect(Object.keys(profiles.modeMap).sort()).toEqual([...CAPTURE_MODES].sort());
  });

  it.each([...CAPTURE_MODES])("%s follows the transformation policy", (mode) => {
    const target = (profiles.modeMap as Record<string, string>)[mode];
    if (!MODE_POLICIES[mode].transformsAllowed) expect(target).toBe("PASSTHROUGH");
    else expect(target).not.toBe("PASSTHROUGH");
  });

  it("passthrough carries no processing parameters and NONE contract profile", () => {
    const p = profiles.profiles.PASSTHROUGH as Record<string, unknown>;
    expect(p.kind).toBe("passthrough");
    expect(p.contractProfile).toBe("NONE");
    expect(p.rungs).toBeUndefined();
    expect(p.quality).toBeUndefined();
  });

  it("every processing profile names a contract profile the SDK knows", () => {
    for (const [name, p] of Object.entries(profiles.profiles as Record<string, any>)) {
      if (name === "PASSTHROUGH") continue;
      expect(["DOCUMENT_STANDARD", "DOCUMENT_SMALL"]).toContain(p.contractProfile);
      expect(p.rungs.length).toBeGreaterThan(1);
    }
  });
});
