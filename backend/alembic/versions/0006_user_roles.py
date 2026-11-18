
"""Add role-based access control to users."""

from alembic import op
import sqlalchemy as sa


revision = "0006_user_roles"
down_revision = "0005_user_profile_pictures"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "role",
            sa.Text(),
            nullable=False,
            server_default=sa.text("'student'"),
        ),
        schema="public",
    )

    op.create_check_constraint(
        "users_role_check",
        "users",
        "role IN ('student', 'surveyor', 'admin')",
        schema="public",
    )


def downgrade() -> None:
    op.drop_constraint(
        "users_role_check",
        "users",
        schema="public",
        type_="check",
    )

    op.drop_column(
        "users",
        "role",
        schema="public",
    )
