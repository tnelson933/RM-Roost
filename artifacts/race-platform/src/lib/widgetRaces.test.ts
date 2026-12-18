import assert from "node:assert/strict";
import test from "node:test";
import { classOverallRows, classRaces, raceLabel, raceRows } from "./widgetRaces";

const CLS = "Washed up Group 1";
// The 2026-12-18 race: a 9-rider heat, then a 3-rider main.
const motos = [
  { id: 614, motoNumber: 2, type: "main", status: "completed", raceClass: CLS, name: `${CLS} Main Event` },
  { id: 613, motoNumber: 1, type: "heat", status: "completed", raceClass: CLS, name: `${CLS} Heat` },
  { id: 600, motoNumber: 0, type: "practice", status: "completed", raceClass: CLS, name: "Practice" },
  { id: 615, motoNumber: 3, type: "moto", status: "scheduled", raceClass: CLS, name: "Moto 3" },
];
const heat = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => ({ riderId: i, motoId: 613, raceClass: CLS, position: i, points: 0 }));
const main = [
  { riderId: 2, motoId: 614, raceClass: CLS, position: 1, points: 0 },
  { riderId: 1, motoId: 614, raceClass: CLS, position: 2, points: 0 },
  { riderId: 3, motoId: 614, raceClass: CLS, position: 3, points: 0 },
];
const results = [...heat, ...main, { riderId: 1, motoId: 600, raceClass: CLS, position: 1 }];

test("every race of the class, in running order, without practice or unrun races", () => {
  assert.deepEqual(classRaces(motos, results, CLS).map(m => m.id), [613, 614]);
});

test("race tabs drop the class name", () => {
  assert.equal(raceLabel(motos[0], CLS, 1), "Main Event");
  assert.equal(raceLabel(motos[1], CLS, 0), "Heat");
  assert.equal(raceLabel({ id: 1, name: null }, CLS, 2), "Moto 3");
  assert.equal(raceLabel({ id: 1, name: CLS }, CLS, 0), CLS);
});

test("a race lists all of its riders in finishing order, DNF then DNS last", () => {
  const rows = raceRows([
    { riderId: 1, motoId: 9, position: null, dns: true },
    { riderId: 2, motoId: 9, position: 2 },
    { riderId: 3, motoId: 9, position: null, dnf: true },
    { riderId: 4, motoId: 9, position: 1 },
  ], 9);
  assert.deepEqual(rows.map(r => r.riderId), [4, 2, 3, 1]);
});

test("with a main event, the overall keeps every rider: main order first, then the rest by heat", () => {
  const rows = classOverallRows(results, motos, CLS);
  assert.equal(rows.length, 9, "nobody who raced drops off");
  assert.deepEqual(rows.map(r => r.riderId), [2, 1, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(rows.map(r => r.position), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test("without a main event, every race counts toward the overall", () => {
  const twoMotos = [
    { id: 1, motoNumber: 1, type: "moto", status: "completed", raceClass: "A", name: "A Moto 1" },
    { id: 2, motoNumber: 2, type: "moto", status: "completed", raceClass: "A", name: "A Moto 2" },
  ];
  const rows = classOverallRows([
    { riderId: 10, motoId: 1, raceClass: "A", position: 1, points: 25 },
    { riderId: 11, motoId: 1, raceClass: "A", position: 2, points: 22 },
    { riderId: 10, motoId: 2, raceClass: "A", position: 2, points: 22 },
    { riderId: 11, motoId: 2, raceClass: "A", position: 1, points: 25 },
  ], twoMotos, "A");
  assert.equal(rows.length, 2);
  // Tied on points: the better last-moto finish wins.
  assert.deepEqual(rows.map(r => r.riderId), [11, 10]);
});
