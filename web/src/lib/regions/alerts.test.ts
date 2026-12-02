import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { subscribeInputFromFormData } from "../validate.ts";
import {
  emptyRegionAlertSelection,
  stageRegionAlertSelection,
  toggleMunicipalitySelection,
  toggleRegionSelection,
} from "./alerts.ts";

const MUNI = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("region alert selection", () => {
  it("stages deduped ids for the signup RPC", () => {
    const staged = stageRegionAlertSelection({
      regionIds: ["tel_aviv", "tel_aviv", "haifa"],
      municipalityIds: [MUNI, MUNI],
      municipalityRegions: { [MUNI]: "haifa", leftover: "sharon" },
    });
    assert.deepEqual(staged.regionIds, ["tel_aviv", "haifa"]);
    assert.deepEqual(staged.municipalityIds, [MUNI]);
    assert.deepEqual(staged.municipalityRegions, { [MUNI]: "haifa" });
    const source = readFileSync(new URL("./alerts.ts", import.meta.url), "utf8");
    assert.doesNotMatch(source, /TODO\(regions-rpc\)/);
    const rpc = readFileSync(new URL("../data/supabase.ts", import.meta.url), "utf8");
    assert.match(rpc, /p_region_ids: input\.regionIds/);
    assert.match(rpc, /p_municipality_ids: input\.municipalityIds/);
  });

  it("clears a region's municipalities when the region is deselected", () => {
    const selected = toggleMunicipalitySelection(
      toggleRegionSelection(emptyRegionAlertSelection, "haifa"),
      MUNI,
      "haifa",
    );
    const other = toggleMunicipalitySelection(
      toggleRegionSelection(selected, "tel_aviv"),
      "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      "tel_aviv",
    );
    const cleared = toggleRegionSelection(other, "haifa");
    assert.deepEqual(cleared.regionIds, ["tel_aviv"]);
    assert.deepEqual(cleared.municipalityIds, ["bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"]);
    assert.equal(cleared.municipalityRegions[MUNI], undefined);
    assert.equal(cleared.municipalityRegions["bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"], "tel_aviv");
  });

  it("posts region and municipality ids without naming them as city checkboxes", () => {
    const form = new FormData();
    form.append("regionIds", "haifa");
    form.append("municipalityIds", MUNI);
    form.append("municipalityRegions", `${MUNI}:haifa`);
    const raw = subscribeInputFromFormData(form);
    assert.deepEqual(raw.regionIds, ["haifa"]);
    assert.deepEqual(raw.municipalityIds, [MUNI]);
    const formSource = readFileSync(new URL("../../components/alert-form.tsx", import.meta.url), "utf8");
    const picker = readFileSync(new URL("../../components/alert-region-picker.tsx", import.meta.url), "utf8");
    assert.match(formSource, /formData\.append\("regionIds"/);
    assert.match(formSource, /formData\.append\("municipalityIds"/);
    assert.match(picker, /aria-controls=\{panelId\}/);
    assert.doesNotMatch(picker, /name="regionIds"/);
    assert.doesNotMatch(picker, /name="municipalityIds"/);
  });
});
