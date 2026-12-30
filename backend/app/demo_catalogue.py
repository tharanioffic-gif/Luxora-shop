"""More demo products, so a demonstration shop feels full. Added once to a shop that already has the demo catalogue.

The first colour of every product is the one in its photograph. Photographs repeat, because the project ships only a few.
"""
W, M, K, ONE = ["XS", "S", "M", "L", "XL"], ["S", "M", "L", "XL"], ["4-5Y", "6-7Y", "8-9Y", "10-12Y"], ["ONE SIZE"]

BLACK, IVORY, WHITE = ("Black", "#141414"), ("Ivory", "#F5F0E6"), ("Crisp White", "#FAF8F5")
CHAMPAGNE, BEIGE, SAND = ("Champagne", "#DFC9A6"), ("Warm Beige", "#D2C0A4"), ("Sand", "#CBB89D")
CREAM, CHARCOAL, NAVY = ("Cream", "#F4EFE6"), ("Charcoal", "#2A2A2A"), ("Midnight Navy", "#1B2438")
ESPRESSO, STONE, CAMEL = ("Espresso", "#2B211A"), ("Stone", "#D4C8B8"), ("Camel", "#B99A72")
WASHED, GOLD, TORTOISE = ("Washed Black", "#1F1F1F"), ("Brushed Gold", "#C6A464"), ("Tortoiseshell", "#5B3A21")
BLACK_GOLD, IVORY_GOLD = ("Black Gold", "#111111"), ("Ivory Gold", "#F0E5CE")

# (sku prefix, category, collection, gender, slot, sizes, images, occasions, styles), then
# (name, price, sale price, colours, description, fabric) for each product.
GROUPS = [
    (("DRS", "dresses", "evening", "women", "dress", W, ["dress-editorial", "dress-bodice"], "party", "chic minimalist feminine"), [
        ("Selene One-Shoulder Dress", 5490, 4490, [BLACK, NAVY], "A single gathered shoulder and a skirt that skims rather than clings.", "Satin-back crepe: 95% polyester, 5% elastane"),
        ("Vesper Draped Midi Dress", 7290, None, [BLACK], "Soft folds across the front do the work, so you hardly need jewellery.", "72% acetate, 28% viscose"),
        ("After Hours Satin Dress", 2990, 2390, [BLACK, ESPRESSO], "An easy satin midi for birthdays, dinners and last-minute plans.", "97% recycled polyester satin, 3% elastane"),
        ("Celeste Ruched Dress", 3890, 3190, [BLACK, NAVY], "Ruched through the waist with a little stretch, so it is as comfortable at midnight as at eight.", "94% viscose, 6% elastane"),
    ]),
    (("DRS", "dresses", "evening", "women", "dress", W, ["gown-full", "gown-bodice"], "party wedding", "luxury feminine chic"), [
        ("Liora Cowl-Neck Gown", 9990, 8490, [IVORY, CHAMPAGNE], "A fluid gown with a low cowl and a narrow, floor-skimming skirt.", "Satin-faced viscose, fully lined"),
        ("Isolde Bias Maxi Dress", 6490, 5290, [IVORY], "Cut on the bias so it finds its own shape on you.", "60% viscose, 40% recycled polyester"),
        ("Camille Sleeveless Gown", 12900, None, [IVORY, CHAMPAGNE], "Clean lines, a gathered waist and a small sweep at the hem.", "Silk-blend satin: 55% silk, 45% viscose"),
        ("Odette Column Dress", 4490, 3690, [IVORY], "A simple column with a draped neckline, made for warm evenings outdoors.", "Matte crepe: 96% polyester, 4% elastane"),
    ]),
    (("TOP", "tops", "essentials", "women", "top", W, ["satin-camisole", "women-editorial"], "party office casual", "minimalist chic feminine"), [
        ("Elodie V-Neck Camisole", 1290, 990, [IVORY, BLACK], "A lace-edged camisole with fine adjustable straps.", "Recycled polyester satin"),
        ("Pure Silk Slip Top", 3490, 2990, [IVORY, CHAMPAGNE], "Real silk with a soft sheen. The simplest way to dress up trousers.", "100% mulberry silk"),
        ("Delphine Satin Vest Top", 1590, None, [IVORY, CHAMPAGNE, BLACK], "A little longer in the body, so it stays tucked in all day.", "95% viscose, 5% elastane"),
        ("Everyday Lace-Edge Cami", 790, 590, [IVORY, BLACK], "A light layer for under a shirt, a blazer or a cardigan.", "92% modal, 8% elastane"),
        ("Margaux Evening Camisole", 2190, 1790, [IVORY, CHAMPAGNE], "A heavier satin with a neat neckline that never needs adjusting.", "Triacetate satin, bound seams"),
    ]),
    (("TOP", "tops", "essentials", "men", "top", M, ["cream-knit", "overcoat-detail"], "office casual party", "minimalist casual luxury"), [
        ("Merino Roll-Neck Sweater", 3490, 2890, [CREAM, CHARCOAL, NAVY], "Light, warm and fine enough to wear under a jacket.", "100% extra-fine merino wool"),
        ("Ribbed Cotton Roll-Neck", 1790, 1390, [CREAM, BLACK], "A close rib with plenty of stretch and a neck that keeps its shape.", "96% cotton, 4% elastane"),
        ("Alpine Wool-Blend Sweater", 2690, None, [CREAM, CHARCOAL], "A mid-weight knit for early flights and cold offices.", "60% wool, 40% recycled nylon"),
        ("Weekend Soft-Knit Roll-Neck", 1290, 990, [CREAM, NAVY], "Brushed inside for warmth. Good with jeans, better with a long coat.", "70% cotton, 30% recycled acrylic"),
        ("Silk-Cashmere Roll-Neck", 7490, 6490, [CREAM], "Barely there in weight, with a quiet lustre from the silk.", "70% cashmere, 30% silk"),
    ]),
    (("SHR", "shirts", "essentials", "women", "top", W, ["poplin-shirt", "trench-detail"], "office casual vacation", "minimalist formal casual"), [
        ("Oxford Button-Down Shirt", 1490, 1190, [WHITE, NAVY], "A sturdy Oxford weave that softens with every wash.", "100% cotton Oxford"),
        ("Relaxed Linen Shirt", 2290, 1890, [WHITE, SAND], "Loose, airy and happy to be creased.", "100% washed linen"),
        ("Slim Stretch Poplin Shirt", 1350, None, [WHITE, BLACK], "A neater fit with enough stretch to reach for the top shelf.", "97% cotton, 3% elastane"),
        ("Studio Oversized Shirt", 1790, 1450, [WHITE], "Dropped shoulders and a long back hem. Wear it open over a camisole too.", "100% organic cotton poplin"),
        ("Fine Twill Office Shirt", 2490, None, [WHITE, BEIGE], "A smooth twill with a crisp collar, made for long meeting days.", "100% two-ply cotton twill"),
        ("Easy-Care Cotton Shirt", 890, 690, [WHITE], "Hang it up damp and skip the iron.", "65% cotton, 35% recycled polyester"),
    ]),
    (("TRS", "trousers", "essentials", "women", "bottom", W, ["wide-trousers", "lookbook-coat"], "office casual party", "minimalist formal chic"), [
        ("Fluid Palazzo Trousers", 2290, 1790, [BLACK, STONE], "A full, floating leg on a flat waistband.", "Viscose crepe"),
        ("High-Rise Crepe Trousers", 2790, None, [BLACK, NAVY], "Sits high, falls straight and does not crease on the commute.", "96% recycled polyester crepe, 4% elastane"),
        ("Linen-Blend Wide Trousers", 1990, 1590, [BLACK, SAND], "Cool and roomy, for summer offices and slow holidays.", "55% linen, 45% cotton"),
        ("Signature Wool Trousers", 5490, 4690, [BLACK], "Our sharpest trouser, with a pressed front crease and a half lining.", "100% virgin wool"),
        ("Pull-On Ponte Trousers", 1390, 1090, [BLACK, CHARCOAL], "They look tailored and feel like loungewear.", "Ponte jersey: 68% viscose, 27% nylon, 5% elastane"),
    ]),
    (("TRS", "trousers", "essentials", "men", "bottom", M, ["beige-trousers", "men-editorial"], "office casual vacation", "minimalist casual formal"), [
        ("Single-Pleat Smart Trousers", 2490, 1990, [BEIGE, NAVY], "One pleat, side adjusters and room to sit comfortably.", "65% recycled polyester, 35% viscose"),
        ("Italian Flannel Trousers", 5990, None, [BEIGE, CHARCOAL], "A soft brushed flannel that holds a crease all day.", "100% wool flannel"),
        ("Relaxed Linen Trousers", 2290, 1850, [BEIGE, STONE], "Loose through the leg, for heat and long lunches.", "100% washed linen"),
        ("Stretch Travel Chinos", 1890, 1490, [BEIGE, BLACK], "A zipped inner pocket and enough give for a long journey.", "97% cotton, 3% elastane"),
        ("Heritage Twill Trousers", 3190, None, [BEIGE, ESPRESSO], "A dense cotton twill with a straight, old-fashioned leg.", "100% cotton cavalry twill"),
    ]),
    (("JNS", "jeans", "essentials", "women", "bottom", W, ["wide-trousers"], "casual vacation", "casual streetwear minimalist"), [
        ("High-Rise Straight Jeans", 2490, 1990, [WASHED], "A straight leg that works with boots, flats and trainers.", "99% cotton denim, 1% elastane"),
        ("Loose Column Jeans", 2990, 2490, [WASHED], "Relaxed from the hip in a steady, dark wash.", "100% cotton denim, 12 oz"),
        ("Soft Stretch Wide Jeans", 1890, 1490, [WASHED, NAVY], "The look of rigid denim without the breaking-in.", "92% cotton, 6% recycled polyester, 2% elastane"),
        ("Raw Edge Wide Jeans", 2790, None, [WASHED], "Left unhemmed, so you can cut them to your own length.", "100% organic cotton denim"),
        ("Everyday Dark Jeans", 1390, 1090, [WASHED], "Dark, plain and easy to wear five days a week.", "98% cotton, 2% elastane"),
    ]),
    (("SKT", "skirts", "evening", "women", "bottom", W, ["satin-skirt", "dress-editorial"], "party office casual", "chic feminine minimalist"), [
        ("Column Satin Skirt", 1990, 1590, [BLACK, CHAMPAGNE], "A slim midi with a small slit at the back for walking.", "Recycled polyester satin"),
        ("Noor Crepe Midi Skirt", 2490, None, [BLACK, NAVY], "Matte and softly weighted, for the office and after.", "Viscose crepe, half lined"),
        ("Pure Silk Slip Skirt", 5490, 4690, [BLACK, CHAMPAGNE], "Bias-cut silk on a covered elastic waist.", "100% mulberry silk"),
        ("Everyday Slip Skirt", 1290, 990, [BLACK], "Pair it with a big knit by day and a camisole by night.", "97% polyester, 3% elastane"),
        ("Tailored Pencil Skirt", 2190, 1790, [BLACK, CHARCOAL], "A close, knee-covering skirt with a neat waistband.", "64% viscose, 32% nylon, 4% elastane"),
    ]),
    (("JKT", "jackets", "essentials", "women", "jacket", W, ["blazer-detail", "women-editorial"], "office party", "formal minimalist chic"), [
        ("Relaxed Single-Button Blazer", 4990, 3990, [BLACK, BEIGE], "A longer, looser blazer with one button and deep pockets.", "Recycled polyester and viscose suiting"),
        ("Satin-Lapel Blazer", 8490, None, [BLACK], "A matte body and a satin lapel. Enough on its own for a party.", "Wool blend, satin facings"),
        ("Everyday Knit Blazer", 2990, 2490, [BLACK, NAVY], "Shaped like a blazer, comfortable like a cardigan.", "Double-knit jersey: 70% viscose, 26% nylon, 4% elastane"),
        ("Longline Crepe Blazer", 6290, 5290, [BLACK], "A long, lean line that sharpens jeans and softens tailoring.", "Wool crepe, viscose lining"),
    ]),
    (("JKT", "jackets", "essentials", "women", "jacket", W, ["trench-detail", "lookbook-coat"], "casual office vacation", "vintage minimalist chic"), [
        ("Short Cotton Trench", 5490, 4490, [SAND], "The classic details, cut for days when a long coat is too much.", "100% cotton gabardine"),
        ("Lightweight Travel Trench", 3990, 3290, [SAND, BLACK], "Folds into a tote and shrugs off a shower.", "70% cotton, 30% recycled nylon"),
        ("Storm-Flap Long Trench", 9990, None, [SAND, ESPRESSO], "Full length, fully lined and generous enough for a thick knit.", "Water-repellent cotton twill"),
    ]),
    (("JKT", "jackets", "essentials", "men", "jacket", M, ["overcoat-detail", "men-editorial"], "office party casual", "formal luxury minimalist"), [
        ("Peak-Lapel Wool Coat", 9990, 8490, [CHARCOAL, CAMEL], "A strong shoulder and a deep lapel, with a clean fall to the knee.", "80% wool, 20% recycled nylon"),
        ("City Double-Breasted Coat", 6990, 5790, [CHARCOAL, NAVY], "A lighter coat for mild winters and warm trains.", "55% wool, 45% recycled polyester"),
        ("Pure Cashmere Overcoat", 24900, None, [CHARCOAL], "Soft, warm and quietly extravagant. A coat for decades.", "100% cashmere, cupro lining"),
        ("Short Wool Reefer Jacket", 5490, 4590, [CHARCOAL, NAVY], "The overcoat's shape in a hip-length jacket.", "Wool-blend melton"),
    ]),
    (("ETH", "ethnic-wear", "festive", "women", "dress", W, ["gown-bodice", "gown-full"], "wedding party", "feminine luxury chic"), [
        ("Meher Draped Festive Gown", 8990, 7490, [IVORY_GOLD], "Soft pleats and an easy drape for a long evening of dancing.", "Viscose satin, cotton lining"),
        ("Zoya Cowl Sangeet Gown", 6990, 5690, [IVORY_GOLD, CHAMPAGNE], "Light enough for the dance floor, polished enough for the photographs.", "Satin-faced crepe"),
        ("Anaya Reception Gown", 15900, None, [IVORY_GOLD], "A heavier silk with a fluid skirt. Add a dupatta to make it yours.", "Silk-blend satin, hand-finished hem"),
        ("Tara Mehendi Maxi Dress", 4290, 3490, [IVORY_GOLD], "A simple, floaty shape for daytime celebrations.", "Modal satin"),
        ("Rukmini Heirloom Gown", 19900, 17500, [IVORY_GOLD], "Hand-gathered at the waist and made to be worn with family gold.", "100% silk satin, silk lining"),
    ]),
    (("ACC", "accessories", "essentials", "women", "accessory", ONE, ["bag-detail", "accessories-editorial"], "office party casual", "minimalist luxury chic"), [
        ("Petite Top-Handle Bag", 4990, 3990, [BLACK_GOLD], "Small, stiff-sided and roomier than it looks.", "Vegan leather, cotton lining"),
        ("Soft Leather Day Bag", 8490, None, [BLACK_GOLD], "Holds a tablet, a book and everything at the bottom of the last bag.", "Grained leather, cotton lining"),
        ("Compact Flap Handbag", 3290, 2690, [BLACK_GOLD], "A neat flap bag with one inner pocket and a gold-tone clasp.", "Vegan leather, recycled lining"),
        ("Atelier Work Bag", 10900, 9490, [BLACK_GOLD], "A larger version of our structured bag, with a padded sleeve inside.", "Full-grain leather, suede lining"),
    ]),
    (("ACC", "accessories", "essentials", "women", "accessory", ONE, ["cuff-detail", "accessories-editorial"], "party wedding office", "minimalist luxury chic"), [
        ("Slim Fold Gold Cuff", 990, 790, [GOLD], "A lighter cuff for wearing two or three at a time.", "Gold-plated brass"),
        ("Wide Statement Cuff", 2490, None, [GOLD], "One broad, brushed curve. Wear nothing else on that arm.", "Gold-plated brass, brushed finish"),
        ("Sterling Vermeil Cuff", 5990, 5190, [GOLD], "Thick gold over silver, made to last with care.", "18k gold vermeil on sterling silver"),
    ]),
    (("ACC", "accessories", "essentials", "unisex", "accessory", ONE, ["sunglasses-detail"], "vacation casual", "vintage casual chic"), [
        ("Riviera Square Sunglasses", 1690, 1390, [TORTOISE], "A softened square frame that suits most faces.", "Acetate frame, UV400 lenses"),
        ("Polarised Drive Sunglasses", 2490, 1990, [TORTOISE], "Cuts the glare from wet roads and bright water.", "Acetate frame, polarised UV400 lenses"),
        ("Weekend Sunglasses", 790, 590, [TORTOISE], "An easy pair to keep in the car or the beach bag.", "Recycled polycarbonate, UV400 lenses"),
    ]),
    (("ACC", "accessories", "essentials", "women", "accessory", ONE, ["accessories-editorial"], "office casual vacation", "feminine minimalist chic"), [
        ("Pure Silk Square Scarf", 1890, 1590, [IVORY], "A generous square with hand-rolled edges.", "100% silk twill, 90 x 90 cm"),
        ("Long Satin Hair Scarf", 490, 390, [IVORY, CHAMPAGNE], "Long enough to wrap twice and tie in a bow.", "Recycled polyester satin, 10 x 140 cm"),
    ]),
    (("KID", "kids", "festive", "kids", "dress", K, ["kids-linen-set.svg"], "casual party wedding", "casual minimalist"), [
        ("Little Weekend Linen Set", 1690, 1390, [IVORY, SAND], "A soft shirt and pull-on trousers with grow-room at the hem.", "55% linen, 45% cotton"),
        ("Mini Festive Shirt Set", 1990, None, [IVORY], "Smart enough for the family photograph, loose enough to run in.", "100% cotton, garment washed"),
        ("Everyday Cotton Play Set", 990, 790, [IVORY, SAND], "Hard-wearing cotton that comes clean.", "100% organic cotton"),
        ("Petit Holiday Set", 1490, 1190, [IVORY], "Cool, light and quick to dry between swims.", "Cotton gauze"),
    ]),
]


def rows() -> list[tuple]:
    """The products above in the same shape as CATALOGUE in seed.py, numbered from 101."""
    result = []
    for (prefix, category, collection, gender, slot, sizes, images, occasions, styles), items in GROUPS:
        for name, price, sale, colours, description, fabric in items:
            sku = f"{prefix}-{101 + len(result)}"
            result.append((sku, name, category, collection, gender, slot, price, sale, colours, sizes, images, occasions, styles, description, fabric))
    return result
