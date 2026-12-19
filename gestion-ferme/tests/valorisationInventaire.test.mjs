import test from "node:test";
import assert from "node:assert/strict";
import {
  getPoultryValueProfile,
  estimateWeightKg,
  POULTRY_VALUE_PROFILES,
} from "../src/volailles/valorisationInventaire.ts";

test("Inventaire : les pintades partagent la courbe de poids mais chaque filière garde son tarif", () => {
  const sica = getPoultryValueProfile("sica", "pintade");
  const direct = getPoultryValueProfile("direct", "pintade");
  assert.equal(POULTRY_VALUE_PROFILES[sica].priceKg, 6.87);
  assert.equal(POULTRY_VALUE_PROFILES[direct].priceKg, 11);
  for (let age = 0; age <= 100; age++)
    assert.equal(estimateWeightKg(sica, age), estimateWeightKg(direct, age));
  assert.equal(estimateWeightKg(sica, 90), 1.4);
  assert.equal(
    POULTRY_VALUE_PROFILES[getPoultryValueProfile("sica", "poulet")].priceKg,
    3.5,
  );
  assert.equal(
    POULTRY_VALUE_PROFILES[getPoultryValueProfile("direct", "poulet")].priceKg,
    8.5,
  );
});
