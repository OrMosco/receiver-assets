import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { subscribeInputFromFormData } from "../validate.ts";
import {
  stageRegionAlertSelection,
  toggleMunicipalitySelection,
  toggleRegionSelection,
} from "./alerts.ts";

describe("region alert selection", () => {
  it("dedupes the staged selection and leaves it out of the current signup payload", () => {
    const staged = stageRegionAlertSelection({
      regionIds: ["tel_aviv", "tel_aviv", "haifa"],
      municipalityIds: ["m1", "m1"],
    });
    assert.deepEqual(staged, { regionIds: ["tel_aviv", "haifa"], municipalityIds: ["m1"] });
    const form = new FormData();
    form.append("areaIds", "10000000-0000-4000-8000-000000000001");
    const raw = subscribeInputFromFormData(form);
    assert.deepEqual(raw.areaIds, ["10000000-0000-4000-8000-000000000001"]);
    assert.equal("regionIds" in raw, false);
    const source = readFileSync(new URL("./alerts.ts", import.meta.url), "utf8");
    assert.match(source, /TODO\(regions-rpc\)/);
  });

  it("toggles a region and drops its municipalities, and toggles a municipality on its own", () => {
    const selected = toggleRegionSelection({ regionIds: [], municipalityIds: [] }, "haifa", ["h1"]);
    assert.deepEqual(selected, { regionIds: ["haifa"], municipalityIds: [] });
    const withTown = toggleMunicipalitySelection(selected, "h1");
    assert.deepEqual(withTown.municipalityIds, ["h1"]);
    const cleared = toggleRegionSelection(withTown, "haifa", ["h1", "h2"]);
    assert.deepEqual(cleared, { regionIds: [], municipalityIds: [] });
    const again = toggleMunicipalitySelection(withTown, "h1");
    assert.deepEqual(again.municipalityIds, []);
  });

  it("is called from the form and is not posted as a city", () => {
    const form = readFileSync(new URL("../../components/alert-form.tsx", import.meta.url), "utf8");
    const picker = readFileSync(new URL("../../components/alert-region-picker.tsx", import.meta.url), "utf8");
    assert.match(form, /stageRegionAlertSelection/);
    assert.doesNotMatch(form, /name="regionIds"/);
    assert.doesNotMatch(picker, /name="regionIds"/);
    assert.doesNotMatch(picker, /name="municipalityIds"/);
  });
});
