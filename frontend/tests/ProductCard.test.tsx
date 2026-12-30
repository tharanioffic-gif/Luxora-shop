import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { ProductCard } from "../src/components/ui/ProductCard";
import { json, makeProduct, renderApp } from "./helpers";

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => json([])));
});

describe("ProductCard", () => {
  it("shows the name, both prices and the badge", () => {
    renderApp(<ProductCard product={makeProduct()} />);
    expect(screen.getByRole("link", { name: "Aurelia Silk Gown" })).toHaveAttribute("href", expect.stringContaining("/product/aurelia-silk-gown"));
    expect(screen.getByText("₹15,900")).toBeInTheDocument();
    expect(screen.getByText("₹18,900")).toBeInTheDocument();
    expect(screen.getByText("16% off")).toBeInTheDocument();
    expect(screen.getByText("Limited edition")).toBeInTheDocument();
  });

  it("offers only the sizes that are in stock", () => {
    const product = makeProduct();
    product.variants.push({ ...product.variants[0], id: "xs", size: "XS" });
    renderApp(<ProductCard product={product} />);
    fireEvent.click(screen.getByRole("button", { name: /Add Aurelia Silk Gown to bag/ }));
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(expect.arrayContaining(["XS", "M"]));
    expect(screen.queryByRole("button", { name: "L" })).not.toBeInTheDocument();
  });

  it("cannot be bought before its launch date or when sold out", () => {
    const launch = new Date(Date.now() + 864e5 * 5).toISOString();
    const { unmount } = renderApp(<ProductCard product={makeProduct({ launch_at: launch })} />);
    expect(screen.getByText(/^Arrives /)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /to bag/ })).not.toBeInTheDocument();
    unmount();
    const sold = makeProduct({ total_stock: 0 });
    sold.variants.forEach((v) => (v.available_stock = 0));
    renderApp(<ProductCard product={sold} />);
    expect(screen.getByText("Sold out")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /to bag/ })).not.toBeInTheDocument();
  });
});
