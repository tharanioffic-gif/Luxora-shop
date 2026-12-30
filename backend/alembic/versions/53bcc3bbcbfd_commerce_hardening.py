"""commerce hardening

Revision ID: 53bcc3bbcbfd
Revises: cfc67420bb70
Create Date: 2026-12-30 14:06:56.532703
"""
import secrets
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = '53bcc3bbcbfd'
down_revision: Union[str, None] = 'cfc67420bb70'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('newsletter_campaigns',
    sa.Column('id', sa.String(length=36), nullable=False),
    sa.Column('subject', sa.String(length=160), nullable=False),
    sa.Column('body', sa.Text(), nullable=False),
    sa.Column('recipient_count', sa.Integer(), nullable=False),
    sa.Column('delivery', sa.String(length=20), nullable=False),
    sa.Column('created_by_id', sa.String(length=36), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['created_by_id'], ['users.id'], ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('newsletter_subscriptions', schema=None) as batch_op:
        batch_op.add_column(sa.Column('unsubscribe_token', sa.String(length=64), nullable=True))
        batch_op.create_unique_constraint('uq_newsletter_unsubscribe_token', ['unsubscribe_token'])

    # Subscribers who joined before this column existed also need a working unsubscribe link.
    connection = op.get_bind()
    subscriptions = sa.table('newsletter_subscriptions', sa.column('id', sa.String), sa.column('unsubscribe_token', sa.String))
    for (row_id,) in connection.execute(sa.select(subscriptions.c.id)).fetchall():
        connection.execute(
            subscriptions.update().where(subscriptions.c.id == row_id).values(unsubscribe_token=secrets.token_urlsafe(24))
        )

    with op.batch_alter_table('order_items', schema=None) as batch_op:
        batch_op.add_column(sa.Column('gst_rate', sa.Numeric(precision=5, scale=4), nullable=True))
        batch_op.add_column(sa.Column('tax_amount', sa.Numeric(precision=10, scale=2), nullable=True))

    with op.batch_alter_table('products', schema=None) as batch_op:
        batch_op.add_column(sa.Column('gst_rate', sa.Numeric(precision=5, scale=4), nullable=True))

    with op.batch_alter_table('return_requests', schema=None) as batch_op:
        batch_op.add_column(sa.Column('exchange_item_id', sa.String(length=36), nullable=True))
        batch_op.add_column(sa.Column('exchange_variant_id', sa.String(length=36), nullable=True))
        batch_op.create_foreign_key('fk_return_exchange_item', 'order_items', ['exchange_item_id'], ['id'], ondelete='SET NULL')
        batch_op.create_foreign_key('fk_return_exchange_variant', 'product_variants', ['exchange_variant_id'], ['id'], ondelete='SET NULL')

    with op.batch_alter_table('try_on_jobs', schema=None) as batch_op:
        batch_op.add_column(sa.Column('provider_job_id', sa.String(length=120), nullable=True))



def downgrade() -> None:
    with op.batch_alter_table('try_on_jobs', schema=None) as batch_op:
        batch_op.drop_column('provider_job_id')

    with op.batch_alter_table('return_requests', schema=None) as batch_op:
        batch_op.drop_constraint('fk_return_exchange_variant', type_='foreignkey')
        batch_op.drop_constraint('fk_return_exchange_item', type_='foreignkey')
        batch_op.drop_column('exchange_variant_id')
        batch_op.drop_column('exchange_item_id')

    with op.batch_alter_table('products', schema=None) as batch_op:
        batch_op.drop_column('gst_rate')

    with op.batch_alter_table('order_items', schema=None) as batch_op:
        batch_op.drop_column('tax_amount')
        batch_op.drop_column('gst_rate')

    with op.batch_alter_table('newsletter_subscriptions', schema=None) as batch_op:
        batch_op.drop_constraint('uq_newsletter_unsubscribe_token', type_='unique')
        batch_op.drop_column('unsubscribe_token')

    op.drop_table('newsletter_campaigns')
