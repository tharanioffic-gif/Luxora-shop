"""Transparent size guidance: compare the customer's numbers with the product's own chart, row by row."""
from typing import Any, Optional

Row = dict[str, Any]


def _chart(sizes: list[str], chest: list[int], waist: list[int], hip: list[int], height: list[int], weight: list[int]) -> list[Row]:
    """Each list holds the lower bound per size plus a final upper bound."""
    def span(edges: list[int], i: int, overlap: int = 0) -> list[int]:
        return [edges[i], edges[i + 1] - 1 + overlap]

    return [
        {
            "size": size,
            "chest": span(chest, i),
            "waist": span(waist, i),
            "hip": span(hip, i),
            "height": span(height, i, 5),
            "weight": span(weight, i),
        }
        for i, size in enumerate(sizes)
    ]


WOMEN_CHART = _chart(
    ["XS", "S", "M", "L", "XL"],
    [78, 84, 90, 97, 105, 114], [60, 66, 72, 79, 87, 96], [84, 90, 96, 103, 111, 120],
    [152, 157, 162, 167, 171, 180], [42, 50, 58, 67, 77, 90],
)
MEN_CHART = _chart(
    ["XS", "S", "M", "L", "XL"],
    [82, 88, 96, 104, 112, 122], [68, 74, 82, 90, 98, 108], [84, 90, 97, 104, 111, 120],
    [160, 165, 170, 175, 180, 192], [50, 57, 66, 76, 87, 102],
)
KIDS_CHART = _chart(
    ["4-5Y", "6-7Y", "8-9Y", "10-12Y"],
    [55, 60, 65, 71, 80], [52, 55, 58, 61, 67], [58, 63, 68, 74, 84],
    [100, 112, 124, 136, 153], [15, 19, 24, 30, 43],
)
DEFAULT_CHART = WOMEN_CHART

# How much each measurement matters for each kind of garment.
WEIGHTS = {
    "tops": {"chest": 4, "waist": 1.5, "hip": 0.5},
    "jackets": {"chest": 4, "waist": 1.5, "hip": 0.5},
    "dresses": {"chest": 3, "waist": 3, "hip": 2},
    "ethnic": {"chest": 3, "waist": 3, "hip": 2},
    "bottoms": {"chest": 0, "waist": 4, "hip": 3},
    "kids": {"chest": 2, "waist": 1, "hip": 1},
}
BODY_WEIGHTS = {"height": 1, "weight": 2}
LABELS = {"chest": "Chest", "waist": "Waist", "hip": "Hip", "height": "Height", "weight": "Weight"}


def _distance(value: float, bounds: list[float]) -> float:
    """0 at the middle of the range, 1 at either edge, growing outside it."""
    low, high = bounds
    return abs(value - (low + high) / 2) / max((high - low) / 2, 0.5)


def recommend_size(
    height_cm: float,
    weight_kg: float,
    preferred_fit: str = "regular",
    chest_cm: Optional[float] = None,
    waist_cm: Optional[float] = None,
    hip_cm: Optional[float] = None,
    size_chart_rows: Optional[list[Row]] = None,
    category_type: str = "tops",
) -> dict[str, Any]:
    chart = size_chart_rows or DEFAULT_CHART
    girths = {k: v for k, v in {"chest": chest_cm, "waist": waist_cm, "hip": hip_cm}.items() if v}
    values = {**girths, "height": height_cm, "weight": weight_kg}
    weights = {**WEIGHTS.get(category_type, WEIGHTS["tops"]), **BODY_WEIGHTS}
    if category_type == "kids":
        weights["height"] = 5  # children are sized by height first
    useful = [k for k in girths if weights[k]]

    def score(row: Row) -> float:
        used = [(k, weights[k]) for k in values if weights[k] and row.get(k)]
        return sum(_distance(values[k], row[k]) * w for k, w in used) / (sum(w for _, w in used) or 1)

    best = min(range(len(chart)), key=lambda i: score(chart[i]))
    chosen, note = best, "This is the closest match to your measurements."
    if preferred_fit in ("relaxed", "oversized") and best < len(chart) - 1:
        chosen = best + 1
        note = f"Your measurements match {chart[best]['size']}; we went up one size for a {preferred_fit} fit."
    elif preferred_fit == "slim" and best > 0:
        # Only size down when the smaller size still covers the key measurement.
        key = max(useful, key=lambda k: weights[k]) if useful else "weight"
        if values[key] <= chart[best - 1][key][1] + 1:
            chosen = best - 1
            note = f"Your measurements sit between {chart[chosen]['size']} and {chart[best]['size']}; we chose the smaller for a slim fit."

    row = chart[chosen]
    comparison = []
    for key, value in values.items():
        if not row.get(key):
            continue
        low, high = row[key]
        verdict = "within" if low <= value <= high else ("below" if value < low else "above")
        comparison.append({"measurement": LABELS[key], "yours": value, "range": [low, high], "verdict": verdict})

    smallest, largest = chart[0], chart[-1]
    outside = None
    for key in useful or ["weight"]:
        if values[key] > largest[key][1]:
            outside = f"Your {LABELS[key].lower()} is above our largest size for this piece, so it may feel tight."
        elif values[key] < smallest[key][0]:
            outside = f"Your {LABELS[key].lower()} is below our smallest size for this piece, so it may feel loose."

    alternatives = []
    if chosen > 0:
        alternatives.append({"size": chart[chosen - 1]["size"], "fit": "Closer fit"})
    if chosen < len(chart) - 1:
        alternatives.append({"size": chart[chosen + 1]["size"], "fit": "Roomier fit"})

    return {
        "recommended_size": row["size"],
        "confidence": "Low" if outside else ("High" if len(useful) >= 2 else "Moderate" if useful else "Low"),
        "fit_explanation": f"{note} {outside}" if outside else note,
        "comparison": comparison,
        "alternatives": alternatives,
        "size_chart": chart,
        "disclaimer": "This is guidance, not a guarantee. Fabric and personal preference also affect fit."
        + ("" if useful else " Adding chest, waist or hip measurements makes it more reliable."),
    }
