import { describe, expect, it } from "vitest";
import { placePiece } from "../src/pages/OutfitBuilderPage";
import { makeProduct } from "./helpers";

const piece = (outfit_slot: string) => ({ product: makeProduct({ outfit_slot }), color: "Ivory", size: "M" });
const slots = (list: ReturnType<typeof piece>[]) => list.map((p) => p.product.outfit_slot).sort();

describe("placing pieces in an outfit", () => {
  it("replaces a piece in the same slot", () => {
    const [a, b] = [piece("top"), piece("top")];
    expect(placePiece([a], b)).toEqual([b]);
  });
  it("lets a dress take the place of a top and bottom, and the other way round", () => {
    const separates = [piece("top"), piece("bottom"), piece("jacket")];
    expect(slots(placePiece(separates, piece("dress")))).toEqual(["dress", "jacket"]);
    expect(slots(placePiece([piece("dress"), piece("jacket")], piece("top")))).toEqual(["jacket", "top"]);
  });
  it("keeps up to three accessories, dropping the oldest", () => {
    const four = [1, 2, 3, 4].map(() => piece("accessory"));
    expect(four.reduce<typeof four>(placePiece, [])).toEqual(four.slice(1));
  });
});
