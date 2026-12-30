export interface UserSummary {
  id: string;
  email: string;
  full_name: string;
  phone?: string | null;
  role: string;
  is_verified: boolean;
  is_active: boolean;
  referral_code: string;
  tier: string;
  points_balance: number;
  created_at: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  image_url?: string | null;
  sort_order: number;
}

export interface Collection {
  id: string;
  name: string;
  slug: string;
  description: string;
  banner_image_url?: string | null;
  season?: string | null;
  is_exclusive: boolean;
  is_limited_edition: boolean;
  is_featured: boolean;
  early_access_tier?: string | null;
  launch_at?: string | null;
  ends_at?: string | null;
  is_live: boolean;
  product_count?: number;
  has_early_access?: boolean;
}

export interface ProductImage {
  id: string;
  url: string;
  alt_text: string;
  color?: string | null;
  is_primary: boolean;
  sort_order: number;
}

export interface ProductVariant {
  id: string;
  sku: string;
  size: string;
  color: string;
  color_hex: string;
  price_override?: number | null;
  available_stock: number;
  low_stock_threshold: number;
  is_active: boolean;
}

export interface SizeChartRow {
  size: string;
  chest: [number, number];
  waist: [number, number];
  hip: [number, number];
  height: [number, number];
  weight: [number, number];
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  slug: string;
  brand: string;
  gender: string;
  category_id: string;
  category_name: string;
  category_slug: string;
  collection_id?: string | null;
  collection_name?: string | null;
  size_chart_id?: string | null;
  gst_rate?: number | null;
  launch_at?: string | null;
  early_access_tier?: string | null;
  price: number;
  discount_price?: number | null;
  effective_price: number;
  discount_percent: number;
  description: string;
  fabric_details: string;
  care_instructions: string;
  video_url?: string | null;
  occasions: string[];
  style_tags: string[];
  outfit_slot: string;
  is_featured: boolean;
  is_new_arrival: boolean;
  is_best_seller: boolean;
  is_trending: boolean;
  is_limited_edition: boolean;
  is_active: boolean;
  rating_avg: number;
  review_count: number;
  sold_count: number;
  total_stock: number;
  images: ProductImage[];
  variants: ProductVariant[];
  size_chart?: SizeChartRow[];
  size_chart_notes?: string;
  created_at: string;
}

export interface CartItem {
  id: string;
  product_id: string;
  slug: string;
  name: string;
  brand: string;
  variant_id: string;
  sku: string;
  size: string;
  color: string;
  color_hex: string;
  image_url?: string | null;
  unit_price: number;
  quantity: number;
  line_total: number;
  gst_rate: number;
  available_stock: number;
  in_stock: boolean;
}

export interface CartSummary {
  items: CartItem[];
  item_count: number;
  subtotal: number;
  coupon_code?: string | null;
  coupon_message: string;
  discount_amount: number;
  loyalty_discount: number;
  points_used: number;
  max_redeemable_points: number;
  tax_amount: number;
  shipping_amount: number;
  free_shipping_threshold: number;
  free_shipping_eligible: boolean;
  amount_to_free_shipping: number;
  total: number;
}

export interface WishlistItem {
  id: string;
  product_id: string;
  slug: string;
  name: string;
  brand: string;
  price: number;
  effective_price: number;
  saved_price: number;
  price_dropped: boolean;
  image_url?: string | null;
  default_variant_id?: string | null;
  in_stock: boolean;
  is_live: boolean;
  variants: { id: string; size: string; color: string; available_stock: number }[];
  notify_on_restock: boolean;
}

export interface Address {
  id: string;
  label: string;
  recipient_name: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  is_default: boolean;
}

export interface Order {
  id: string;
  order_number: string;
  status: string;
  payment_method: string;
  payment_status: string;
  delivery_option: string;
  shipping_address: Record<string, string>;
  coupon_code?: string | null;
  subtotal: number;
  discount_amount: number;
  loyalty_discount: number;
  loyalty_points_used: number;
  loyalty_points_earned: number;
  shipping_amount: number;
  tax_amount: number;
  total_amount: number;
  tracking_number?: string | null;
  notes: string;
  status_history: { status: string; at: string; note: string }[];
  cancelled_reason?: string | null;
  created_at: string;
  refunds: { id: string; amount: number; status: string; reason: string; created_at: string }[];
  customer?: { id: string; name: string; email: string };
  items: {
    id: string;
    product_id?: string;
    variant_id?: string;
    product_name: string;
    sku: string;
    size: string;
    color: string;
    image_url?: string | null;
    unit_price: number;
    quantity: number;
    line_total: number;
  }[];
  return_requests: {
    id: string;
    request_type: string;
    reason: string;
    details: string;
    status: string;
    admin_note: string;
    created_at: string;
  }[];
}

export interface Review {
  id: string;
  product_id: string;
  author_name: string;
  rating: number;
  title: string;
  body: string;
  photos: string[];
  is_verified_purchase: boolean;
  helpful_count: number;
  created_at: string;
}

export interface CommunityPost {
  id: string;
  author_name: string;
  caption: string;
  image_url: string;
  style_tag: string;
  occasion: string;
  is_mine: boolean;
  tagged_products: { id: string; name: string; slug: string }[];
  likes_count: number;
  comments_count: number;
  liked_by_me: boolean;
  saved_by_me: boolean;
  created_at: string;
  comments: { id: string; author_name: string; body: string; created_at: string }[];
}

/** A product as the stylist returns it. */
export interface ProductBrief {
  id: string;
  slug: string;
  name: string;
  effective_price: number;
  outfit_slot: string;
  colors: string[];
  image_url?: string | null;
}

export interface OutfitView {
  id: string;
  name: string;
  occasion: string;
  pieces: { variant_id: string | null; product: Product }[];
  unavailable_count: number;
  total_price: number;
  share_token: string | null;
  created_at: string;
}

export interface Facets {
  brands: string[];
  sizes: string[];
  colors: { name: string; hex: string }[];
  occasions: string[];
  collections: { slug: string; name: string }[];
  min_price: number;
  max_price: number;
}

export interface Offers {
  max_discount_percent: number;
  sale_count: number;
  coupon: { code: string; percent: number; min_order: number } | null;
  free_shipping_threshold: number;
}
