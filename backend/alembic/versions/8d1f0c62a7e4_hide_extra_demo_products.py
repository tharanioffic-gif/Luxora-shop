"""hide the extra demo products

Seventy-six sample products were added to demonstration shops for a short time. They shared a handful of
photographs, so they are taken off sale here. Orders and invoices keep them, and staff can show any of them
again in the admin area.

Revision ID: 8d1f0c62a7e4
Revises: 53bcc3bbcbfd
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '8d1f0c62a7e4'
down_revision: Union[str, None] = '53bcc3bbcbfd'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

NUMBERS = {
    "DRS": [101, 102, 103, 104, 105, 106, 107, 108],
    "TOP": [109, 110, 111, 112, 113, 114, 115, 116, 117, 118],
    "SHR": [119, 120, 121, 122, 123, 124],
    "TRS": [125, 126, 127, 128, 129, 130, 131, 132, 133, 134],
    "JNS": [135, 136, 137, 138, 139],
    "SKT": [140, 141, 142, 143, 144],
    "JKT": [145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155],
    "ETH": [156, 157, 158, 159, 160],
    "ACC": [161, 162, 163, 164, 165, 166, 167, 168, 169, 170, 171, 172],
    "KID": [173, 174, 175, 176],
}
SKUS = [f"LUX-{prefix}-{number}" for prefix, numbers in NUMBERS.items() for number in numbers]
products = sa.table("products", sa.column("sku", sa.String), sa.column("is_active", sa.Boolean))


def upgrade() -> None:
    op.execute(products.update().where(products.c.sku.in_(SKUS)).values(is_active=False))


def downgrade() -> None:
    op.execute(products.update().where(products.c.sku.in_(SKUS)).values(is_active=True))
