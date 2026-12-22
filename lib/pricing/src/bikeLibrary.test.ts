import { test } from "node:test";
import assert from "node:assert/strict";
import { bikeChoiceProblem, bikeMakes, bikeModels, bikeYears, findLibraryBike, makeKey, modelKey, NO_BIKE, type LibraryBike } from "./bikeLibrary";

const NOW = new Date(2026, 11, 22);
const bikes: LibraryBike[] = [
  { category: "Dirt Bike", make: "Yamaha", model: "YZ250F", yearStart: 2001, yearEnd: null },
  { category: "Dirt Bike", make: "Yamaha", model: "YZ85", yearStart: 2002, yearEnd: null },
  { category: "Quad", make: "Yamaha", model: "Raptor 700", yearStart: 2006, yearEnd: null },
  { category: "Dirt Bike", make: "GASGAS", model: "MC 250F", yearStart: 2021, yearEnd: null },
  { category: "Dirt Bike", make: "Alta", model: "Redshift EX", yearStart: 2018, yearEnd: 2019 },
  { category: "Dirt Bike", make: "Beta", model: "350 RX", yearStart: 2028, yearEnd: null },
];

test("years run from next year back to the oldest bike", () => {
  const years = bikeYears(bikes, NOW);
  assert.equal(years[0], 2027);
  assert.equal(years.at(-1), 2001);
  assert.deepEqual(bikeYears([], NOW), []);
});

test("makes are only those sold that year, both ends included", () => {
  assert.deepEqual(bikeMakes(bikes, 2017), ["Yamaha"]);
  assert.deepEqual(bikeMakes(bikes, 2018), ["Alta", "Yamaha"]);
  assert.deepEqual(bikeMakes(bikes, 2019), ["Alta", "Yamaha"]);
  assert.deepEqual(bikeMakes(bikes, 2020), ["Yamaha"]);
});

test("models are grouped by category and sorted by number", () => {
  assert.deepEqual(bikeModels(bikes, 2024, "Yamaha"), [
    { category: "Dirt Bike", models: ["YZ85", "YZ250F"] },
    { category: "Quad", models: ["Raptor 700"] },
  ]);
  assert.deepEqual(bikeModels(bikes, 2001, "Yamaha"), [{ category: "Dirt Bike", models: ["YZ250F"] }]);
});

test("a typed bike finds its library entry however it's written, for its years only", () => {
  assert.equal(makeKey("Gas Gas"), makeKey("GASGAS"));
  assert.equal(modelKey("YZ-250 f"), "yz250f");
  assert.equal(findLibraryBike(bikes, { year: "2024", make: "gas gas", model: "mc250f" })?.model, "MC 250F");
  assert.equal(findLibraryBike(bikes, { year: "2020", make: "gas gas", model: "mc250f" }), null);
  assert.equal(findLibraryBike(bikes, { year: "", make: "Yamaha", model: "YZ85" }), null);
});

test("a bike needs a year, make and model", () => {
  assert.equal(bikeChoiceProblem(NO_BIKE, NOW), "Choose the bike's year.");
  assert.equal(bikeChoiceProblem({ year: "2024", make: "", model: "", notListed: true }, NOW), "Enter the bike's make.");
  assert.equal(bikeChoiceProblem({ year: "2031", make: "KTM", model: "X", notListed: true }, NOW), "Enter a year like 2026.");
  assert.equal(bikeChoiceProblem({ year: "1998", make: "KTM", model: "X", notListed: true }, NOW), null);
});
