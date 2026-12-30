import html

from app.core.config import settings
from app.models.commerce import Order


def render_invoice_html(order: Order) -> str:
    addr = order.shipping_address or {}
    seller = " &bull; ".join(
        part for part in (
            f"GSTIN: {html.escape(settings.SELLER_GSTIN)}" if settings.SELLER_GSTIN else "",
            html.escape(settings.SELLER_ADDRESS),
        ) if part
    )
    heading = "TAX INVOICE" if settings.SELLER_GSTIN else "ORDER SUMMARY"
    rows = []
    for item in order.items:
        rows.append(
            f"""
            <tr>
              <td style="padding:10px;border-bottom:1px solid #e6dccb;">{html.escape(item.product_name)}<br/>
                <span style="font-size:12px;color:#6e6256;">SKU: {html.escape(item.sku)} &bull; {html.escape(item.size)} / {html.escape(item.color)}{f' &bull; GST {float(item.gst_rate) * 100:g}%' if item.gst_rate is not None else ''}</span>
              </td>
              <td style="padding:10px;border-bottom:1px solid #e6dccb;text-align:center;">{item.quantity}</td>
              <td style="padding:10px;border-bottom:1px solid #e6dccb;text-align:right;">₹{float(item.unit_price):,.2f}</td>
              <td style="padding:10px;border-bottom:1px solid #e6dccb;text-align:right;">₹{float(item.line_total):,.2f}</td>
            </tr>
            """
        )

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <title>LUXORA Invoice {html.escape(order.order_number)}</title>
</head>
<body style="font-family:Georgia,serif;background:#f7f3ec;color:#111;margin:0;padding:32px;">
  <div style="max-width:780px;margin:0 auto;background:#fff;border:1px solid #e6dccb;padding:40px;">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #111;padding-bottom:20px;">
      <div>
        <div style="letter-spacing:0.3em;font-size:26px;">LUXORA</div>
        <div style="font-size:12px;color:#6e6256;margin-top:4px;">{heading}{' &bull; ' + seller if seller else ''}</div>
      </div>
      <div style="text-align:right;font-size:13px;">
        <strong>Invoice #{html.escape(order.order_number)}</strong><br/>
        Date: {order.created_at.strftime('%d %b %Y') if order.created_at else ''}<br/>
        Payment: {html.escape(order.payment_method.upper())} ({html.escape(order.payment_status.upper())})
      </div>
    </div>

    <div style="margin:24px 0;font-size:13px;line-height:1.6;">
      <div style="text-transform:uppercase;letter-spacing:0.12em;color:#9a7b3e;font-size:11px;margin-bottom:4px;">Billed &amp; Shipped To</div>
      <strong>{html.escape(str(addr.get('recipient_name', '')))}</strong><br/>
      {html.escape(str(addr.get('line1', '')))} {html.escape(str(addr.get('line2', '')))}<br/>
      {html.escape(str(addr.get('city', '')))}, {html.escape(str(addr.get('state', '')))} {html.escape(str(addr.get('postal_code', '')))}<br/>
      {html.escape(str(addr.get('country', 'India')))} &bull; Phone: {html.escape(str(addr.get('phone', '')))}
    </div>

    <table style="width:100%;border-collapse:collapse;font-size:14px;">
      <thead>
        <tr style="background:#f7f3ec;">
          <th style="padding:10px;text-align:left;font-weight:normal;letter-spacing:0.08em;font-size:12px;">ITEM</th>
          <th style="padding:10px;text-align:center;font-weight:normal;letter-spacing:0.08em;font-size:12px;">QTY</th>
          <th style="padding:10px;text-align:right;font-weight:normal;letter-spacing:0.08em;font-size:12px;">RATE</th>
          <th style="padding:10px;text-align:right;font-weight:normal;letter-spacing:0.08em;font-size:12px;">AMOUNT</th>
        </tr>
      </thead>
      <tbody>{"".join(rows)}</tbody>
    </table>

    <div style="margin-top:24px;margin-left:auto;max-width:300px;font-size:14px;line-height:1.9;">
      <div style="display:flex;justify-content:space-between;"><span>Subtotal</span><span>₹{float(order.subtotal):,.2f}</span></div>
      <div style="display:flex;justify-content:space-between;"><span>Coupon Discount</span><span>-₹{float(order.discount_amount):,.2f}</span></div>
      <div style="display:flex;justify-content:space-between;"><span>Loyalty Discount</span><span>-₹{float(order.loyalty_discount):,.2f}</span></div>
      <div style="display:flex;justify-content:space-between;"><span>Shipping</span><span>₹{float(order.shipping_amount):,.2f}</span></div>
      <div style="display:flex;justify-content:space-between;"><span>GST</span><span>₹{float(order.tax_amount):,.2f}</span></div>
      <div style="display:flex;justify-content:space-between;border-top:2px solid #111;padding-top:8px;font-weight:bold;font-size:16px;">
        <span>Total</span><span>₹{float(order.total_amount):,.2f}</span>
      </div>
    </div>

    <div style="margin-top:36px;padding-top:16px;border-top:1px solid #e6dccb;font-size:12px;color:#6e6256;text-align:center;">
      This is a computer-generated document issued by LUXORA. Thank you for your patronage.
    </div>
  </div>
</body>
</html>"""
