import { describe, expect, it } from "vitest";
import { receipt } from "./moments";

describe("Feierabend receipt", () => {
  it("counts, names the favourites and the streak", () => {
    expect(receipt(3, 1, 5)).toBe("3 HEFTE · 1 FAVORIT · 5. ABEND IN FOLGE");
    expect(receipt(3, 2, 0)).toBe("3 HEFTE · 2 FAVORITEN");
  });
  it("leaves out favourites when there are none and the streak on a first evening", () => {
    expect(receipt(1, 0, 1)).toBe("1 HEFT");
  });
});
