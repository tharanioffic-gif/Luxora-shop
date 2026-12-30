import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Totals } from "../src/components/commerce/Totals";
import { CountdownTimer } from "../src/components/ui/CountdownTimer";
import { Modal } from "../src/components/ui/Modal";
import { PhotoPicker } from "../src/components/ui/PhotoPicker";
import { periodPoint, RankChart, ticksFor } from "../src/pages/admin/Charts";
import { formatINR } from "../src/lib/format";

afterEach(() => vi.useRealTimers());

describe("Totals", () => {
  const amounts = { subtotal: 4000, discount_amount: 600, loyalty_discount: 0, tax_amount: 170, shipping_amount: 0, coupon_code: "LUXORA15" };
  it("shows every part of the price, and only the discounts that apply", () => {
    render(<Totals amounts={amounts} total={3570} />);
    expect(screen.getByText("Coupon LUXORA15")).toBeInTheDocument();
    expect(screen.getByText("−₹600")).toBeInTheDocument();
    expect(screen.getByText("Free")).toBeInTheDocument();
    expect(screen.queryByText("Points")).not.toBeInTheDocument();
    expect(screen.getByTestId("total")).toHaveTextContent("₹3,570");
  });
});

describe("CountdownTimer", () => {
  it("counts to the launch and calls back once", () => {
    vi.useFakeTimers();
    const done = vi.fn();
    render(<CountdownTimer targetDate={new Date(Date.now() + 2 * 86400e3 + 3000).toISOString()} onDone={done} />);
    expect(screen.getByRole("timer")).toHaveAccessibleName("2 days, 0 hours and 0 minutes to launch");
    act(() => void vi.advanceTimersByTime(2 * 86400e3 + 6000));
    expect(screen.getByText("Now available")).toBeInTheDocument();
    expect(done).toHaveBeenCalledOnce();
  });
});

describe("Modal", () => {
  const Demo = () => {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>Open</button>
        <Modal open={open} onClose={() => setOpen(false)} title="Size guide">
          <button>Last</button>
        </Modal>
      </>
    );
  };
  it("keeps focus inside, closes on Escape and gives focus back", () => {
    render(<Demo />);
    const opener = screen.getByText("Open");
    opener.focus();
    fireEvent.click(opener);
    expect(screen.getByRole("dialog", { name: "Size guide" })).toHaveFocus();
    screen.getByText("Last").focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(opener).toHaveFocus();
  });
});

describe("PhotoPicker", () => {
  it("refuses other file types and large files", () => {
    const [pick, reject] = [vi.fn(), vi.fn()];
    render(<PhotoPicker label="Add a photo" onPick={pick} onReject={reject} />);
    const input = screen.getByLabelText(/Add a photo/);
    fireEvent.change(input, { target: { files: [new File(["x"], "a.svg", { type: "image/svg+xml" })] } });
    fireEvent.change(input, { target: { files: [new File([new Uint8Array(6 * 1024 * 1024)], "a.png", { type: "image/png" })] } });
    expect(reject).toHaveBeenCalledTimes(2);
    expect(pick).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { files: [new File(["x"], "a.png", { type: "image/png" })] } });
    expect(pick).toHaveBeenCalledOnce();
  });
});

describe("Charts", () => {
  it("picks round axis steps that cover the data", () => {
    expect(ticksFor(214000)).toEqual([0, 100000, 200000, 300000]);
    expect(ticksFor(2)).toEqual([0, 1, 2]);
    expect(ticksFor(0)).toEqual([0, 1]);
  });
  it("labels periods without shifting them across time zones", () => {
    expect(periodPoint("2026-03", 1)).toMatchObject({ label: "Mar", full: "Mar 2026" });
    expect(periodPoint("2026-03-01", 1).label).toBe("1 Mar");
    expect(periodPoint("2026", 1).label).toBe("2026");
  });
  it("has a table with the same figures", () => {
    render(<RankChart title="Sales" valueName="Revenue" data={[{ label: "Tops", value: 1200 }]} format={formatINR} />);
    fireEvent.click(screen.getByRole("button", { name: "Show table" }));
    expect(screen.getByRole("rowheader", { name: "Tops" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "₹1,200" })).toBeInTheDocument();
  });
});
