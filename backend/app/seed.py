"""Database seeding.

Core data (roles, the first administrator, categories, size charts) is needed by every installation.
Demo data (catalogue, customers, orders) is for development only; see SEED_DEMO_DATA. Every demo figure the
store shows (units sold, ratings, likes, points) is counted from demo rows, never typed in.
"""
import random
import re
from datetime import datetime, timedelta
from decimal import Decimal

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.routes.reviews import recompute_product_rating
from app.core.config import settings
from app.core.database import SessionLocal
from app.core.security import hash_password, utcnow
from app.demo_catalogue import rows as extra_rows
from app.models.catalog import Category, Collection, Inventory, Product, ProductImage, ProductVariant, SizeChart
from app.models.commerce import Cart, CartItem, Coupon, CouponUsage, Order, OrderItem, Payment, ReturnRequest, Wishlist
from app.models.community import CommunityComment, CommunityPost, Notification, NotificationPreference, PostLike
from app.models.engagement import Review
from app.models.user import Address, CustomerProfile, Role, User
from app.services.loyalty_service import apply_reward_transaction, calculate_earned_points, get_or_create_reward_account
from app.services.pricing_service import build_quote
from app.services.sizing_service import KIDS_CHART, MEN_CHART, WOMEN_CHART

ROLES = [
    ("customer", "Customer"),
    ("moderator", "Community and review moderator"),
    ("admin", "Store administrator"),
    ("superadmin", "Full platform administrator"),
]

CATEGORIES = [
    ("Dresses", "dresses", "Evening and day dresses", "/images/dress-editorial.webp"),
    ("Tops", "tops", "Camisoles and fine knitwear", "/images/satin-camisole.webp"),
    ("Shirts", "shirts", "Crisp poplin and everyday cotton", "/images/poplin-shirt.webp"),
    ("Trousers", "trousers", "Wide-leg and pleated tailoring", "/images/beige-trousers.webp"),
    ("Jeans", "jeans", "Clean, dark denim", "/images/wide-trousers.webp"),
    ("Skirts", "skirts", "Bias-cut satin", "/images/satin-skirt.webp"),
    ("Jackets", "jackets", "Blazers, coats and trenches", "/images/trench-detail.webp"),
    ("Ethnic Wear", "ethnic-wear", "Draped pieces for weddings and festivals", "/images/gown-full.webp"),
    ("Accessories", "accessories", "Bags, eyewear and jewellery", "/images/accessories-editorial.webp"),
    ("Kids", "kids", "Soft linen for small celebrations", "/images/kids-linen-set.svg"),
]

SIZE_CHARTS = {
    ("women", "top"): ("Women's Tops", "tops", WOMEN_CHART, "Cut with a relaxed shoulder. Take your usual size."),
    ("women", "bottom"): ("Women's Bottoms", "bottoms", WOMEN_CHART, "Sits at the natural waist."),
    ("women", "dress"): ("Women's Dresses", "dresses", WOMEN_CHART, "Bias-cut styles follow the body. Size up for a looser drape."),
    ("women", "jacket"): ("Women's Jackets", "jackets", WOMEN_CHART, "Leaves room for a fine knit underneath."),
    ("women", "ethnic"): ("Women's Ethnic Wear", "ethnic", WOMEN_CHART, "Lightly fitted through the waist."),
    ("men", "top"): ("Men's Tops", "tops", MEN_CHART, "Regular fit through the chest."),
    ("men", "bottom"): ("Men's Bottoms", "bottoms", MEN_CHART, "Straight leg with a mid rise."),
    ("men", "jacket"): ("Men's Jackets", "jackets", MEN_CHART, "Leaves room for a knit underneath."),
    ("kids", "dress"): ("Kids", "kids", KIDS_CHART, "Choose by height first."),
}


def seed_core(db: Session) -> None:
    roles = {r.name: r for r in db.query(Role)}
    for name, description in ROLES:
        if name not in roles:
            roles[name] = Role(name=name, description=description)
            db.add(roles[name])
    db.flush()

    if not db.query(User.id).filter(User.role_id == roles["superadmin"].id).first():
        _create_user(db, roles["superadmin"], settings.FIRST_ADMIN_EMAIL.lower(), settings.FIRST_ADMIN_PASSWORD, "LUXORA Administrator", "LUXADMIN1")

    if not db.query(Category.id).first():
        for order, (name, slug, description, image) in enumerate(CATEGORIES, start=1):
            db.add(Category(name=name, slug=slug, description=description, image_url=image, sort_order=order))
    if not db.query(SizeChart.id).first():
        for name, kind, rows, notes in SIZE_CHARTS.values():
            db.add(SizeChart(name=name, category_type=kind, measurements=rows, fit_notes=notes))
    db.flush()


def _create_user(db: Session, role: Role, email: str, password: str, name: str, referral_code: str, created_at: datetime | None = None, **profile) -> User:
    user = User(
        email=email, password_hash=hash_password(password), full_name=name, role_id=role.id,
        is_verified=True, referral_code=referral_code, created_at=created_at or utcnow(),
    )
    db.add(user)
    db.flush()
    db.add_all([CustomerProfile(user_id=user.id, **profile), Cart(user_id=user.id), Wishlist(user_id=user.id), NotificationPreference(user_id=user.id)])
    get_or_create_reward_account(db, user.id)
    return user


# ---------- Demo data ----------
IVORY, BLACK = ("Ivory", "#F5F0E6"), ("Black", "#141414")
BEIGE, CHAMPAGNE = ("Warm Beige", "#D2C0A4"), ("Champagne", "#DFC9A6")
WOMEN, MEN, ONE = ["XS", "S", "M", "L", "XL"], ["S", "M", "L", "XL"], ["ONE SIZE"]

# sku, name, category, collection, gender, slot, price, sale price, colours, sizes, images, occasions, styles, description, fabric
CATALOGUE = [
    ("DRS-001", "Aurelia Ivory Silk Gown", "dresses", "evening", "women", "dress", 18900, 15900, [IVORY, CHAMPAGNE], WOMEN[:4],
     ["gown-full", "gown-bodice", "hero-campaign"], "party wedding", "luxury chic feminine",
     "A floor-length gown cut on the bias, with a cowl neckline and soft gathers at the waist. It moves like water.", "100% mulberry silk, cupro lining"),
    ("DRS-002", "Noir Sculpted Midi Dress", "dresses", "evening", "women", "dress", 8490, 6990, [BLACK], WOMEN,
     ["dress-editorial", "dress-bodice"], "party", "chic luxury minimalist",
     "One draped shoulder, a close waist and a clean midi hem. The only evening dress you need to pack.", "Crepe-backed satin: 78% acetate, 22% silk"),
    ("JKT-003", "Sovereign Wool Blazer", "jackets", "essentials", "women", "jacket", 11900, None, [BLACK, BEIGE], WOMEN,
     ["women-editorial", "blazer-detail"], "office party casual", "minimalist formal luxury",
     "A single-breasted blazer with a firm shoulder and a long, narrow lapel. Wear it over satin or over nothing much at all.", "100% merino wool, satin lining"),
    ("JKT-004", "Belted Trench Coat", "jackets", "essentials", "women", "jacket", 14500, 12490, [("Sand", "#CBB89D"), ("Espresso", "#2B211A")], WOMEN[1:4],
     ["lookbook-coat", "trench-detail"], "casual office vacation", "minimalist vintage chic",
     "A double-breasted trench with storm flaps and a tie belt, made to be thrown on and forgotten about.", "100% water-repellent cotton gabardine"),
    ("JKT-005", "Milan Double-Breasted Overcoat", "jackets", "essentials", "men", "jacket", 16900, None, [("Charcoal", "#1C1C1C"), ("Camel", "#B99A72")], MEN,
     ["men-editorial", "overcoat-detail"], "office party", "luxury formal minimalist",
     "A long, double-breasted overcoat with peak lapels and enough weight to hang perfectly straight.", "85% wool, 15% cashmere"),
    ("TOP-006", "Satin Lace-Trim Camisole", "tops", "essentials", "women", "top", 1890, 1490, [IVORY, CHAMPAGNE, BLACK], WOMEN[:4],
     ["satin-camisole", "women-editorial"], "office party casual", "minimalist chic feminine",
     "A satin camisole with a fine lace edge at the neckline. It sits quietly under a blazer and holds its own at dinner.", "95% recycled satin, 5% elastane"),
    ("SHR-007", "Atelier Poplin Shirt", "shirts", "essentials", "women", "top", 1950, 1650, [("Crisp White", "#FAF8F5"), BLACK], WOMEN,
     ["poplin-shirt", "trench-detail"], "office casual vacation", "minimalist formal casual",
     "A straight, slightly roomy shirt with a collar that stays where you put it.", "100% two-ply cotton poplin"),
    ("SHR-008", "Everyday Cotton Shirt", "shirts", "essentials", "women", "top", 990, 790, [("Crisp White", "#FAF8F5"), BEIGE], WOMEN,
     ["poplin-shirt"], "office casual", "minimalist formal casual chic",
     "The white shirt you reach for on a Monday. Washes well and needs very little ironing.", "60% cotton, 40% recycled polyester"),
    ("TRS-009", "Pleated Wide-Leg Trousers", "trousers", "essentials", "women", "bottom", 4490, 3790, [BLACK, ("Stone", "#D4C8B8")], WOMEN,
     ["wide-trousers", "lookbook-coat"], "office casual party", "minimalist formal chic",
     "High-waisted trousers with a long, fluid leg that lengthens everything above and below.", "65% merino wool, 35% lyocell"),
    ("TRS-010", "Straight Tailored Trousers", "trousers", "essentials", "women", "bottom", 1190, 890, [BLACK], WOMEN,
     ["wide-trousers"], "office casual", "minimalist formal chic",
     "A pressed crease, a flat front and real pockets. Smart enough for the interview, easy enough for the commute.", "Polyester-viscose twill with 3% elastane"),
    ("TRS-011", "Pleated Wool Trousers", "trousers", "essentials", "men", "bottom", 4290, None, [BEIGE, ("Charcoal", "#2A2A2A")], MEN,
     ["beige-trousers", "men-editorial"], "office vacation casual", "minimalist casual vintage",
     "Soft wool trousers with a single pleat and a relaxed, straight leg.", "70% wool, 30% linen"),
    ("TRS-012", "Everyday Cotton Chinos", "trousers", "essentials", "men", "bottom", 1690, 1390, [BEIGE, BLACK], MEN,
     ["beige-trousers"], "office casual vacation", "casual minimalist",
     "Straight-leg chinos in brushed cotton. The pair that goes with every shirt you own.", "98% cotton, 2% elastane"),
    ("JNS-013", "Washed Black Wide Jeans", "jeans", "essentials", "women", "bottom", 3990, 3290, [("Washed Black", "#1F1F1F")], WOMEN,
     ["wide-trousers"], "casual vacation", "streetwear minimalist casual",
     "High-rise jeans with a wide, even leg in a dark, understated wash.", "100% organic cotton denim, 13 oz"),
    ("SKT-014", "Bias Satin Midi Skirt", "skirts", "evening", "women", "bottom", 3490, None, [BLACK, CHAMPAGNE], WOMEN,
     ["satin-skirt", "dress-editorial"], "party office vacation", "chic feminine luxury",
     "A slim satin midi cut on the bias, with a hidden elastic waist so it sits comfortably all evening.", "100% silk charmeuse"),
    ("ETH-015", "Ivory Draped Reception Gown", "ethnic-wear", "festive", "women", "dress", 24900, 21500, [("Ivory Gold", "#F0E5CE")], WOMEN,
     ["gown-bodice", "gown-full"], "wedding party", "luxury feminine vintage",
     "A softly draped ivory gown for sangeets and receptions. Wear it with heirloom gold and let the jewellery talk.", "Silk crepe, hand-finished seams"),
    ("ACC-016", "Structured Leather Handbag", "accessories", "essentials", "women", "accessory", 12900, 10900, [("Black Gold", "#111111")], ONE,
     ["bag-detail", "accessories-editorial"], "office party casual", "luxury minimalist chic",
     "A small, architectural handbag with a top handle and a brushed gold clasp.", "Full-grain leather, suede lining"),
    ("ACC-017", "Sculptural Gold Cuff", "accessories", "essentials", "women", "accessory", 1850, None, [("Brushed Gold", "#C6A464")], ONE,
     ["cuff-detail", "accessories-editorial"], "party office wedding casual", "luxury minimalist chic",
     "An open cuff with one soft fold. Adjusts gently to fit most wrists.", "Gold-plated brass"),
    ("ACC-018", "Tortoiseshell Sunglasses", "accessories", "essentials", "unisex", "accessory", 1290, 990, [("Tortoiseshell", "#5B3A21")], ONE,
     ["sunglasses-detail"], "vacation casual", "vintage chic casual",
     "Rounded frames in warm tortoiseshell with brown lenses. UV400 protection.", "Acetate frame, UV400 lenses"),
    ("ACC-019", "Ivory Satin Scarf", "accessories", "essentials", "women", "accessory", 390, 290, [IVORY], ONE,
     ["accessories-editorial"], "office casual vacation", "minimalist feminine chic",
     "A soft satin square for a collar, a ponytail or the handle of a bag.", "100% recycled satin, 70 x 70 cm"),
    ("TOP-020", "Cashmere Roll-Neck", "tops", "essentials", "men", "top", 5990, 4990, [("Cream", "#F4EFE6"), BLACK], MEN,
     ["cream-knit", "men-editorial"], "office casual party", "luxury minimalist formal",
     "A fine-gauge roll-neck that layers flat under a coat and stands alone at dinner.", "100% cashmere"),
    ("TOP-021", "Fine-Knit Roll-Neck", "tops", "essentials", "men", "top", 1490, 1190, [("Cream", "#F4EFE6"), ("Charcoal", "#2A2A2A")], MEN,
     ["cream-knit"], "office casual", "minimalist casual",
     "The same clean line as our cashmere knit, in an easy cotton blend you can machine wash.", "80% cotton, 20% recycled nylon"),
    ("KID-022", "Petit Linen Occasion Set", "kids", "festive", "kids", "dress", 2490, 1990, [IVORY, ("Sand", "#D6C5AE")], ["4-5Y", "6-7Y", "8-9Y", "10-12Y"],
     ["kids-linen-set.svg"], "wedding casual party", "minimalist casual",
     "A collarless linen shirt and matching trousers, soft enough to survive a long family wedding.", "100% pre-washed linen"),
    ("LTD-023", "Noir Evening Blazer", "jackets", "noir", "women", "jacket", 15900, None, [BLACK], WOMEN[:4],
     ["blazer-detail", "women-editorial"], "party wedding", "luxury formal chic",
     "Our house blazer in a denser evening wool, finished with a satin-faced lapel. Made once, in a small run.", "Wool barathea, satin facings"),
    ("LTD-024", "Gold Clasp Evening Bag", "accessories", "noir", "women", "accessory", 14900, None, [("Black Gold", "#111111")], ONE,
     ["bag-detail"], "party wedding", "luxury chic",
     "A scaled-down version of our structured handbag, sized for a phone, a card and a lipstick.", "Full-grain leather, gold-tone hardware"),
]

CUSTOMERS = [
    ("ananya@luxora.fashion", "Ananya Sharma", "women", "Mumbai", "Maharashtra", "400050", 178),
    ("meera@luxora.fashion", "Meera Iyer", "women", "Chennai", "Tamil Nadu", "600004", 172),
    ("kabir@luxora.fashion", "Kabir Malhotra", "men", "New Delhi", "Delhi", "110021", 150),
    ("tara@luxora.fashion", "Tara Fernandes", "women", "Panaji", "Goa", "403001", 121),
    ("rohan@luxora.fashion", "Rohan Desai", "men", "Pune", "Maharashtra", "411001", 96),
    ("ishita@luxora.fashion", "Ishita Banerjee", "women", "Kolkata", "West Bengal", "700019", 64),
    ("dev@luxora.fashion", "Dev Nair", "men", "Kochi", "Kerala", "682001", 40),
    ("sana@luxora.fashion", "Sana Qureshi", "women", "Hyderabad", "Telangana", "500034", 22),
]
DEMO_PASSWORD = "LuxoraClient@2026"

REVIEWS = {
    "top": [(5, "Lovely fabric", "Feels far more expensive than it is, and it has kept its shape through several washes."),
            (4, "Good fit, slightly long", "Fits true to the size guide. I am petite, so the length is a touch long, but it tucks in neatly.")],
    "bottom": [(5, "My new work uniform", "The waist sits exactly where it should and the leg falls beautifully straight."),
               (4, "Comfortable all day", "Wore these on a ten-hour day and they still looked pressed. I would love more colours.")],
    "dress": [(5, "Compliments all night", "The drape is stunning in person. I took my usual size and it needed no alterations."),
              (4, "Elegant, handle with care", "Beautiful cut. The fabric creases when you sit, so steam it just before you leave.")],
    "jacket": [(5, "Worth it", "Sharp shoulders, proper lining and a really good weight. I have worn it every week since it arrived."),
               (5, "Perfect layer", "Fits over a knit without looking bulky. The colour is exactly as pictured.")],
    "accessory": [(5, "Simple and beautiful", "It goes with everything I own, and the finish still looks new."),
                  (3, "Nice, smaller than expected", "Well made, but do check the measurements. I imagined something larger.")],
}

COPY = {
    "placed": "Order placed", "confirmed": "Cash on delivery order confirmed", "processing": "Your order is being prepared.",
    "packed": "Packed and ready to leave us.", "shipped": "On its way with our courier.", "out_for_delivery": "Out for delivery today.",
    "delivered": "Delivered. We hope you love it.",
}
TIMELINE = [("placed", 0), ("confirmed", 0), ("processing", 5), ("packed", 20), ("shipped", 28), ("out_for_delivery", 72), ("delivered", 78)]


def _slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def _seed_catalogue(db: Session) -> list[Product]:
    now = utcnow()
    collections = {
        "essentials": Collection(
            name="Atelier Essentials", slug="atelier-essentials", season="All season", banner_image_url="/images/lookbook-coat.webp", is_featured=True,
            launch_at=now - timedelta(days=200), description="Tailoring, shirting and knitwear in ivory, black and sand. The pieces everything else is built on."),
        "evening": Collection(
            name="Solstice Evening", slug="solstice-evening", season="Winter", banner_image_url="/images/dress-editorial.webp", is_featured=True, is_exclusive=True,
            launch_at=now - timedelta(days=185), description="Silk and satin for long evenings, cut to move."),
        "festive": Collection(
            name="The Festive Edit", slug="festive-edit", season="Wedding season", banner_image_url="/images/hero-campaign.webp", is_featured=True,
            launch_at=now - timedelta(days=185), description="Quietly dressed-up pieces for weddings, sangeets and family celebrations."),
        "noir": Collection(
            name="Noir & Gold", slug="noir-gold", season="Limited drop", banner_image_url="/images/accessories-editorial.webp", is_featured=True,
            is_exclusive=True, is_limited_edition=True, early_access_tier="Gold", launch_at=now + timedelta(days=12, hours=6),
            description="Evening pieces in black and brushed gold, made in one small run and never repeated."),
    }
    db.add_all(collections.values())
    db.flush()
    categories = {c.slug: c for c in db.query(Category)}
    charts = {c.name: c for c in db.query(SizeChart)}

    products = []
    for index, row in enumerate(CATALOGUE):
        limited = row[3] == "noir"
        products.append(_add_product(
            db, row, categories, collections, charts, now - timedelta(days=200 - index * 8, minutes=index),
            stock=lambda size, index=index, limited=limited: 8 if limited else 3 if size == "M" and index % 7 == 0 else 24,
            is_featured=index in (0, 2, 3, 4, 14, 15), is_limited_edition=limited, is_new_arrival=index in (7, 9, 11, 17, 18, 20, 21, 1),
        ))
    db.flush()
    return products


def _add_product(db: Session, row: tuple, categories: dict, collections: dict, charts: dict, created_at: datetime, stock, **flags) -> Product:
    sku, name, category, collection, gender, slot, price, sale, colours, sizes, images, occasions, styles, description, fabric = row
    chart = charts.get(SIZE_CHARTS.get((gender, "ethnic" if category == "ethnic-wear" else slot), [None])[0])
    product = Product(
        sku=f"LUX-{sku}", name=name, slug=_slug(name), category_id=categories[category].id,
        collection_id=collections[collection].id if collection in collections else None, size_chart_id=chart.id if chart else None,
        gender=gender, price=Decimal(price), discount_price=Decimal(sale) if sale else None,
        gst_rate=Decimal("0.03") if "Cuff" in name else Decimal("0.18") if name.endswith(("Bag", "Handbag", "Sunglasses")) else None,
        description=description, fabric_details=fabric,
        care_instructions="Wipe with a soft, dry cloth and store in the pouch provided." if slot == "accessory" and "Scarf" not in name
        else "Machine wash cold, inside out. Dry in shade." if "cotton" in fabric.lower() or "linen" in fabric.lower()
        else "Dry clean recommended. Steam gently on low heat.",
        occasions=occasions.split(), style_tags=styles.split(), outfit_slot=slot, created_at=created_at, **flags,
    )
    db.add(product)
    db.flush()
    for order, image in enumerate(images):
        db.add(ProductImage(product_id=product.id, url=f"/images/{image if '.' in image else image + '.webp'}", alt_text=name, is_primary=order == 0, sort_order=order))
    for colour, hex_code in colours:
        for size in sizes:
            variant = ProductVariant(product_id=product.id, sku=f"LUX-{sku}-{size.replace(' ', '')}-{_slug(colour)}".upper(), size=size, color=colour, color_hex=hex_code)
            variant.inventory = Inventory(quantity=stock(size), low_stock_threshold=5)
            db.add(variant)
    return product


def seed_extra_catalogue(db: Session) -> int:
    """Fill out a demonstration shop. Keyed on the demo products themselves, not on SEED_DEMO_DATA, so an
    existing demonstration gets them after it moves to production mode and a real shop never does."""
    skus = {sku for (sku,) in db.query(Product.sku)}
    extra = extra_rows()
    if f"LUX-{CATALOGUE[0][0]}" not in skus or any(f"LUX-{row[0]}" in skus for row in extra):
        return 0
    slugs = {slug for (slug,) in db.query(Product.slug)}
    categories = {c.slug: c for c in db.query(Category)}
    by_slug = {c.slug: c for c in db.query(Collection)}
    collections = {key: by_slug[slug] for key, slug in (("essentials", "atelier-essentials"), ("evening", "solstice-evening"), ("festive", "festive-edit")) if slug in by_slug}
    charts = {c.name: c for c in db.query(SizeChart)}
    # An administrator may have removed a category or used one of these names. Skip those products.
    wanted = [row for row in extra if row[2] in categories and _slug(row[1]) not in slugs]
    for index, row in enumerate(wanted):
        _add_product(db, row, categories, collections, charts, utcnow() - timedelta(days=205 + index), stock=lambda size: 24)
    db.flush()
    return len(wanted)


def _demo_order(db: Session, number: int, user: User, address: Address, picks: list[tuple[Product, ProductVariant, int]], placed: datetime, status: str, coupon: str | None) -> Order:
    # Priced by the live checkout code, so tax, shipping and totals are what the store would really charge.
    lines = [CartItem(product_id=p.id, variant_id=v.id, product=p, variant=v, quantity=n) for p, v, n in picks]
    quote = build_quote(db, user, lines, coupon)
    cancelled = status == "cancelled"
    reached = "confirmed" if cancelled else "delivered" if status == "return_requested" else status
    steps = TIMELINE[: [s for s, _ in TIMELINE].index(reached) + 1]
    history = [{"status": s, "at": (placed + timedelta(hours=h)).isoformat(), "note": COPY[s]} for s, h in steps]
    if cancelled:
        history.append({"status": "cancelled", "at": (placed + timedelta(hours=3)).isoformat(), "note": "Ordered the wrong size"})
    if status == "return_requested":
        history.append({"status": "return_requested", "at": (placed + timedelta(hours=100)).isoformat(), "note": "Return requested: Size too small"})
    delivered = reached == "delivered"
    order = Order(
        order_number=f"LUX-DEMO{number:04d}", user_id=user.id, status=status, payment_method="cod", payment_status="paid" if delivered else "pending",
        shipping_address={f: getattr(address, f) for f in ("label", "recipient_name", "phone", "line1", "line2", "city", "state", "postal_code", "country")},
        coupon_code=quote.coupon.code if quote.coupon else None, subtotal=quote.subtotal, discount_amount=quote.coupon_discount,
        shipping_amount=quote.shipping, tax_amount=quote.tax, total_amount=quote.total,
        loyalty_points_earned=calculate_earned_points(quote.net_goods, quote.tier),
        tracking_number=f"DEMO{number:06d}" if reached in ("shipped", "out_for_delivery", "delivered") else None,
        cancelled_reason="Ordered the wrong size" if cancelled else None, status_history=history, created_at=placed,
    )
    db.add(order)
    db.flush()
    for line in quote.lines:
        p, v = line.item.product, line.item.variant
        db.add(OrderItem(
            order_id=order.id, product_id=p.id, variant_id=v.id, product_name=p.name, sku=v.sku, size=v.size, color=v.color, image_url=p.images[0].url,
            unit_price=line.unit_price, quantity=line.item.quantity, line_total=line.line_total, gst_rate=line.gst_rate, tax_amount=line.tax_amount,
        ))
        if not cancelled:
            p.sold_count = (p.sold_count or 0) + line.item.quantity
    db.add(Payment(order_id=order.id, provider="cod", method="cod", amount=quote.total, status="paid" if delivered else "created", created_at=placed))
    if quote.coupon and not cancelled:
        quote.coupon.used_count += 1
        db.add(CouponUsage(coupon_id=quote.coupon.id, user_id=user.id, order_id=order.id, discount_applied=quote.coupon_discount, used_at=placed))
    if delivered and order.loyalty_points_earned:
        entry = apply_reward_transaction(db, user.id, order.loyalty_points_earned, "earn_purchase", f"Earned from order {order.order_number}", order.id)
        entry.created_at = placed + timedelta(hours=78)
    if status == "return_requested":
        db.add(ReturnRequest(order_id=order.id, user_id=user.id, request_type="return", reason="Size too small", details="Lovely piece, but too tight across the shoulders."))
    db.flush()
    return order


def seed_demo(db: Session) -> None:
    now, rng = utcnow(), random.Random(2026)
    products = _seed_catalogue(db)
    db.add_all([
        Coupon(code="LUXORA15", description="15% off orders above ₹2,500", discount_type="percent", discount_value=15, min_order_amount=2500, max_discount_amount=3000, per_user_limit=5),
        Coupon(code="ATELIER500", description="₹500 off orders above ₹3,999", discount_type="fixed", discount_value=500, min_order_amount=3999, per_user_limit=5),
        Coupon(code="FREESHIP", description="Free delivery on orders above ₹999", discount_type="free_shipping", discount_value=0, min_order_amount=999, per_user_limit=5),
    ])
    db.flush()

    role = db.query(Role).filter(Role.name == "customer").one()
    people = []
    for n, (email, name, gender, city, state, pin, days) in enumerate(CUSTOMERS):
        style = {"preferred_style": "Minimalist", "preferred_colors": ["Ivory", "Black", "Beige"], "preferred_occasions": ["office", "party"], "height_cm": "165", "weight_kg": "56"} if n == 0 else {}
        user = _create_user(db, role, email, DEMO_PASSWORD, name, f"{name.split()[0].upper()}26", now - timedelta(days=days), gender_preference=gender, **style)
        address = Address(
            user_id=user.id, label="Home", recipient_name=name, phone=f"+91 98201 445{n:02d}", line1=f"{12 + n * 7} Demo Residency", line2="Main Road",
            city=city, state=state, postal_code=pin, country="India", is_default=True,
        )
        db.add(address)
        welcome = apply_reward_transaction(db, user.id, 100, "welcome", "Welcome to LUXORA")
        welcome.created_at = user.created_at
        people.append((user, address, gender, days))
    db.flush()

    noir = db.query(Collection).filter(Collection.slug == "noir-gold").one()
    shelf = [p for p in products if p.collection_id != noir.id]
    # Orders are spread from each customer's sign-up to today, more of them recently as the store grows.
    schedule = sorted((round(days * rng.random() ** 1.3, 2), i) for i, (_, _, _, days) in enumerate(people) for _ in range(9 if i < 2 else 6 if i < 5 else 4))[::-1]
    delivered: list[tuple[Order, User]] = []
    for number, (days_ago, i) in enumerate(schedule, start=1):
        user, address, gender, _ = people[i]
        wearable = [p for p in shelf if p.gender in (gender, "unisex")]
        picks = [
            (p, rng.choice([v for v in p.variants if v.size in ("S", "M", "L", "ONE SIZE") or p.gender == "kids"]), 1)
            for p in rng.sample(wearable, rng.choice([1, 1, 2, 2, 3]))
        ]
        # Whole days old plus a daytime hour, so statuses line up with how long ago the order was placed.
        placed = now - timedelta(days=days_ago, hours=1)
        status = "delivered"
        if days_ago < 0.6:
            status = "confirmed"
        elif days_ago < 1:
            status = "processing"
        elif days_ago < 1.5:
            status = "packed"
        elif days_ago < 3.4:
            status = "shipped"
        elif number in (9, 24, 38):
            status = "cancelled"
        elif 5 < days_ago < 14 and not any(o.status == "return_requested" for o, _ in delivered):
            status = "return_requested"
        order = _demo_order(db, number, user, address, picks, placed, status, rng.choice([None, None, None, "LUXORA15", "ATELIER500", "FREESHIP"]))
        if status in ("delivered", "return_requested"):
            delivered.append((order, user))
    # One order in each early stage, whatever the dates above produced, so the admin has something to work on.
    for offset, (hours, i, status) in enumerate([(2, 3, "confirmed"), (9, 0, "processing"), (30, 4, "packed"), (44, 0, "shipped")], start=len(schedule) + 1):
        user, address, gender, _ = people[i]
        p = rng.choice([p for p in shelf if p.gender == gender])
        _demo_order(db, offset, user, address, [(p, p.variants[0], 1)], now - timedelta(hours=hours), status, None)

    for rank, p in enumerate(sorted(shelf, key=lambda p: -p.sold_count)):
        p.is_best_seller = rank < 8
        p.is_trending = p.sold_count > 0 and rank < 14 and rank % 2 == 0 or p.is_featured

    by_id = {p.id: p for p in products}
    reviewed, used = set(), {}
    for order, user in delivered:
        for item in order.items or db.query(OrderItem).filter(OrderItem.order_id == order.id):
            p = by_id[item.product_id]
            choices = REVIEWS[p.outfit_slot]
            n = used.get(p.id, 0)
            if (p.id, user.id) in reviewed or n >= len(choices) or p.gender == "kids":
                continue
            rating, title, body = choices[n]
            db.add(Review(product_id=p.id, user_id=user.id, order_id=order.id, rating=rating, title=title, body=body, is_verified_purchase=True,
                          created_at=min(order.created_at + timedelta(days=6), now)))
            reviewed.add((p.id, user.id))
            used[p.id] = n + 1
    db.flush()
    for p in products:
        recompute_product_rating(db, p.id)

    posts = [
        (0, "women-editorial", "Minimalist", "Office", "Black wool over ivory satin. My answer to every meeting that turns into dinner.", ["LUX-JKT-003", "LUX-TOP-006"]),
        (2, "men-editorial", "Luxury", "Casual", "First cold morning of the year. Roll-neck, pleats and the big coat.", ["LUX-JKT-005", "LUX-TOP-020", "LUX-TRS-011"]),
        (3, "accessories-editorial", "Chic", "Party", "Packing light: one bag, one cuff, one pair of sunglasses.", ["LUX-ACC-016", "LUX-ACC-017", "LUX-ACC-018"]),
        (1, "gown-full", "Feminine", "Wedding", "Ivory for my cousin's reception, with my grandmother's earrings.", ["LUX-ETH-015"]),
        (5, "lookbook-coat", "Vintage", "Vacation", "A trench and a white shirt. Some things do not need improving.", ["LUX-JKT-004", "LUX-SHR-007"]),
    ]
    comments = ["This is exactly the look I have been trying to put together.", "The proportions are perfect.", "Saving this for December!", "So elegant. How is the fit?", "Timeless."]
    by_sku = {p.sku: p for p in products}
    for n, (author, image, style, occasion, caption, skus) in enumerate(posts):
        fans = [u for i, (u, *_) in enumerate(people) if i != author][: 3 + n % 4]
        post = CommunityPost(
            user_id=people[author][0].id, caption=caption, image_url=f"/images/{image}.webp", style_tag=style, occasion=occasion,
            tagged_product_ids=[by_sku[s].id for s in skus], likes_count=len(fans), comments_count=1, created_at=now - timedelta(days=3 + n * 5),
        )
        db.add(post)
        db.flush()
        db.add_all(PostLike(post_id=post.id, user_id=u.id) for u in fans)
        db.add(CommunityComment(post_id=post.id, user_id=fans[0].id, body=comments[n], created_at=post.created_at + timedelta(hours=5)))

    db.add(Notification(user_id=people[0][0].id, category="drop", title="Noir & Gold is coming", message="Our next limited drop has a launch date. Gold members can shop it early.", link="/drops"))


def seed_database(db: Session) -> None:
    """Safe to run on every start: each part only fills an empty table."""
    seed_core(db)
    if settings.seed_demo_data and not db.query(func.count(Product.id)).scalar():
        seed_demo(db)
    seed_extra_catalogue(db)
    db.commit()


if __name__ == "__main__":
    with SessionLocal() as session:
        seed_database(session)
    print("LUXORA database seeded.")
