import { test } from "node:test";
import assert from "node:assert/strict";
import { inScheduleOrder } from "./scheduleOrder";

const ids = (list: Array<{ id: number }>) => list.map(m => m.id);

test("a finished test keeps its place on the schedule", () => {
  const motos = [
    { id: 14, motoNumber: 4, status: "scheduled" },
    { id: 12, motoNumber: 2, status: "in_progress" },
    { id: 11, motoNumber: 1, status: "completed" },
    { id: 13, motoNumber: 3, status: "scheduled" },
  ];
  assert.deepEqual(ids(inScheduleOrder(motos)), [11, 12, 13, 14]);
});

test("linked starts stay together at the group's first race", () => {
  const motos = [
    { id: 1, motoNumber: 1, staggeredGroupId: 9, staggeredOrder: 1 },
    { id: 2, motoNumber: 2 },
    { id: 3, motoNumber: 3, staggeredGroupId: 9, staggeredOrder: 2 },
  ];
  assert.deepEqual(ids(inScheduleOrder(motos)), [1, 3, 2]);
});

test("an order still being saved wins; a race added meanwhile goes last", () => {
  const motos = [{ id: 1, motoNumber: 1 }, { id: 2, motoNumber: 2 }, { id: 3, motoNumber: 3 }, { id: 4, motoNumber: 4 }];
  assert.deepEqual(ids(inScheduleOrder(motos, [3, 1, 2])), [3, 1, 2, 4]);
  assert.deepEqual(ids(motos), [1, 2, 3, 4], "the input isn't changed");
});
