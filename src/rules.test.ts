import { expect, it } from "vitest";

import { EMPTY, fits } from "./rules";

it("a rule means a message by one text of each field it names, in any case", () => {
  const email = { from: [{ name: "Shop", email: "news@shop.example" }], to: [{ name: null, email: "jane@example.com" }], subject: "Your Order" };
  const rule = (change: object) => fits({ ...EMPTY, ...change }, email);
  expect(rule({ from: ["bank", "SHOP.example"] })).toBe(true);
  expect(rule({ from: ["shop"], subject: ["order"] })).toBe(true);
  expect(rule({ from: ["shop"], subject: ["invoice"] })).toBe(false);
  expect(rule({ to: ["joe"] })).toBe(false);
});
