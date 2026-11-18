"""Create campus survey submissions."""

from alembic import op
import sqlalchemy as sa


revision = "0007_survey_submissions"
down_revision = "0006_user_roles"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "survey_submissions",

        sa.Column("id", sa.Text(), primary_key=True),

        sa.Column(
            "submitted_by",
            sa.Text(),
            nullable=False,
        ),

        sa.Column(
            "submission_type",
            sa.Text(),
            nullable=False,
        ),

        sa.Column(
            "category",
            sa.Text(),
            nullable=False,
        ),

        sa.Column(
            "name",
            sa.Text(),
            nullable=False,
        ),

        sa.Column(
            "description",
            sa.Text(),
            nullable=True,
        ),

        sa.Column(
            "building_name",
            sa.Text(),
            nullable=True,
        ),

        sa.Column(
            "floor_label",
            sa.Text(),
            nullable=True,
        ),

        sa.Column(
            "room_number",
            sa.Text(),
            nullable=True,
        ),

        sa.Column(
            "latitude",
            sa.Float(),
            nullable=False,
        ),

        sa.Column(
            "longitude",
            sa.Float(),
            nullable=False,
        ),

        sa.Column(
            "photo_urls",
            sa.ARRAY(sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::text[]"),
        ),

        sa.Column(
            "status",
            sa.Text(),
            nullable=False,
            server_default=sa.text("'pending'"),
        ),

        sa.Column(
            "reviewed_by",
            sa.Text(),
            nullable=True,
        ),

        sa.Column(
            "review_notes",
            sa.Text(),
            nullable=True,
        ),

        sa.Column(
            "reviewed_at",
            sa.DateTime(timezone=True),
            nullable=True,
        ),

        sa.Column(
            "published_place_id",
            sa.Text(),
            nullable=True,
        ),

        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),

        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),

        sa.ForeignKeyConstraint(
            ["submitted_by"],
            ["public.users.id"],
            ondelete="CASCADE",
        ),

        sa.ForeignKeyConstraint(
            ["reviewed_by"],
            ["public.users.id"],
            ondelete="SET NULL",
        ),

        schema="public",
    )

    op.create_check_constraint(
        "survey_submissions_type_check",
        "survey_submissions",
        "submission_type IN ('new', 'correction')",
        schema="public",
    )

    op.create_check_constraint(
        "survey_submissions_status_check",
        "survey_submissions",
        "status IN ('pending', 'approved', 'rejected', 'revision_requested')",
        schema="public",
    )

    op.create_check_constraint(
        "survey_submissions_latitude_check",
        "survey_submissions",
        "latitude BETWEEN -90 AND 90",
        schema="public",
    )

    op.create_check_constraint(
        "survey_submissions_longitude_check",
        "survey_submissions",
        "longitude BETWEEN -180 AND 180",
        schema="public",
    )

    op.create_index(
        "ix_survey_submissions_submitted_by",
        "survey_submissions",
        ["submitted_by"],
        schema="public",
    )

    op.create_index(
        "ix_survey_submissions_status",
        "survey_submissions",
        ["status"],
        schema="public",
    )

    op.create_index(
        "ix_survey_submissions_created_at",
        "survey_submissions",
        ["created_at"],
        schema="public",
    )


def downgrade() -> None:
    op.drop_index(
        "ix_survey_submissions_created_at",
        table_name="survey_submissions",
        schema="public",
    )

    op.drop_index(
        "ix_survey_submissions_status",
        table_name="survey_submissions",
        schema="public",
    )

    op.drop_index(
        "ix_survey_submissions_submitted_by",
        table_name="survey_submissions",
        schema="public",
    )

    op.drop_table(
        "survey_submissions",
        schema="public",
    )