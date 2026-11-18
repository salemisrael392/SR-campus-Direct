
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CampusSetupPanel } from './CampusSetupPanel';

const API_URL = (
  import.meta.env.VITE_API_URL || 'http://localhost:8000/api/v1'
).replace(/\/+$/, '');

type ReviewStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'revision_requested';

type SubmissionType = 'new' | 'correction';

type SurveyCategory =
  | 'building'
  | 'classroom'
  | 'laboratory'
  | 'library'
  | 'study_area'
  | 'toilet'
  | 'cafeteria'
  | 'office'
  | 'parking'
  | 'transport'
  | 'accessibility'
  | 'other';

type StatusFilter = 'all' | ReviewStatus;

interface SurveySubmission {
  id: string;
  submitted_by: string;
  submission_type: SubmissionType;
  category: SurveyCategory;
  name: string;
  description: string | null;
  building_name: string | null;
  floor_label: string | null;
  room_number: string | null;
  latitude: number | null;
  longitude: number | null;
  photo_urls: string[];
  status: ReviewStatus;
  reviewed_by: string | null;
  review_notes: string | null;
  reviewed_at: string | null;
  campus_id?: string | null;
  feature_type?: string | null;
  geometry?: unknown;
  target_feature_type?: string | null;
  target_feature_id?: string | null;
  published_place_id: string | null;
  published_building_id?: string | null;
  published_route_edge_id?: string | null;
  published_route_node_id?: string | null;
  published_at?: string | null;
  created_at: string;
  updated_at: string;
}

interface AdminViewProps {
  authToken: string;
  onShowToast: (message: string) => void;
}

interface SubmissionsResponse {
  items: SurveySubmission[];
  total: number;
}

const FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All submissions' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'revision_requested', label: 'Revisions requested' },
];

const STATUS_LABELS: Record<ReviewStatus, string> = {
  pending: 'Pending review',
  approved: 'Approved',
  rejected: 'Rejected',
  revision_requested: 'Revision requested',
};

const STATUS_STYLES: Record<ReviewStatus, string> = {
  pending: 'bg-amber-50 text-amber-700 ring-amber-200',
  approved: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  rejected: 'bg-red-50 text-red-700 ring-red-200',
  revision_requested: 'bg-blue-50 text-blue-700 ring-blue-200',
};

const CATEGORY_LABELS: Record<SurveyCategory, string> = {
  building: 'Building',
  classroom: 'Classroom',
  laboratory: 'Laboratory',
  library: 'Library',
  study_area: 'Study area',
  toilet: 'Toilet / Restroom',
  cafeteria: 'Cafeteria',
  office: 'Office',
  parking: 'Parking',
  transport: 'Transport',
  accessibility: 'Accessibility',
  other: 'Other',
};

function getErrorMessage(data: unknown, fallback: string): string {
  if (
    typeof data === 'object' &&
    data !== null &&
    'detail' in data &&
    typeof data.detail === 'string'
  ) {
    return data.detail;
  }

  return fallback;
}

function formatDate(value: string | null): string {
  if (!value) return 'Not available';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return 'Date unavailable';
  }

  return date.toLocaleString([], {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function formatSubmissionType(value: SubmissionType): string {
  return value === 'new' ? 'New location' : 'Location correction';
}

export const AdminView: React.FC<AdminViewProps> = ({
  authToken,
  onShowToast,
}) => {
  const [submissions, setSubmissions] = useState<SurveySubmission[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [reviewNotes, setReviewNotes] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isReviewing, setIsReviewing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const loadSubmissions = useCallback(async () => {
    setIsLoading(true);
    setLoadError('');

    try {
      const query =
        statusFilter === 'all'
          ? ''
          : `?status=${encodeURIComponent(statusFilter)}`;

      const response = await fetch(
        `${API_URL}/survey/admin/submissions${query}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${authToken}`,
            Accept: 'application/json',
          },
        },
      );

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          getErrorMessage(data, 'Could not load survey submissions.'),
        );
      }

      if (!data || !Array.isArray(data.items)) {
        throw new Error('The server returned an unexpected response.');
      }

      const result = data as SubmissionsResponse;

      setSubmissions(result.items);

      setSelectedId((current) => {
        if (
          current &&
          result.items.some((item) => item.id === current)
        ) {
          return current;
        }

        return result.items[0]?.id ?? null;
      });
    } catch (error) {
      setLoadError(
        error instanceof TypeError
          ? 'Unable to reach the server. Check that the backend is running.'
          : error instanceof Error
            ? error.message
            : 'Could not load submissions.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [authToken, statusFilter]);

  useEffect(() => {
    void loadSubmissions();
  }, [loadSubmissions]);

  const selectedSubmission = useMemo(
    () =>
      submissions.find((item) => item.id === selectedId) ?? null,
    [submissions, selectedId],
  );

  const selectedIsMapSubmission = Boolean(
    selectedSubmission?.campus_id && selectedSubmission?.feature_type,
  );

  const selectedIsPublished = Boolean(
    selectedSubmission?.published_at ||
    selectedSubmission?.published_place_id ||
    selectedSubmission?.published_building_id ||
    selectedSubmission?.published_route_edge_id ||
    selectedSubmission?.published_route_node_id,
  );

  const counts = useMemo(() => {
    return {
      total: submissions.length,
      pending: submissions.filter((item) => item.status === 'pending').length,
      approved: submissions.filter((item) => item.status === 'approved').length,
      rejected: submissions.filter((item) => item.status === 'rejected').length,
      revision_requested: submissions.filter(
        (item) => item.status === 'revision_requested',
      ).length,
    };
  }, [submissions]);

  const filteredSubmissions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    if (!query) return submissions;

    return submissions.filter((item) => {
      return [
        item.name,
        item.building_name,
        item.room_number,
        item.description,
        item.category,
        item.feature_type,
        item.submitted_by,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    });
  }, [submissions, searchQuery]);

  useEffect(() => {
    if (
      selectedId &&
      !filteredSubmissions.some((item) => item.id === selectedId)
    ) {
      setSelectedId(filteredSubmissions[0]?.id ?? null);
    }
  }, [filteredSubmissions, selectedId]);

  const handleReview = async (
    newStatus: Exclude<ReviewStatus, 'pending'>,
  ) => {
    if (!selectedSubmission || isReviewing) return;

    if (
      newStatus === 'rejected' &&
      !reviewNotes.trim()
    ) {
      onShowToast('Please provide a reason before rejecting a submission.');
      return;
    }

    if (
      newStatus === 'revision_requested' &&
      !reviewNotes.trim()
    ) {
      onShowToast('Please explain what needs to be revised.');
      return;
    }

    const actionLabels: Record<
      Exclude<ReviewStatus, 'pending'>,
      string
    > = {
      approved: selectedIsMapSubmission
        ? selectedIsPublished
          ? 'confirm publication of'
          : 'approve and publish'
        : 'approve',
      rejected: 'reject',
      revision_requested: 'request revisions for',
    };

    const confirmed = window.confirm(
      `Are you sure you want to ${actionLabels[newStatus]} "${selectedSubmission.name}"?`,
    );

    if (!confirmed) return;

    setIsReviewing(true);

    try {
      const response = await fetch(
        `${API_URL}/survey/admin/submissions/${encodeURIComponent(
          selectedSubmission.id,
        )}/review`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${authToken}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            status: newStatus,
            review_notes: reviewNotes.trim() || null,
          }),
        },
      );

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          getErrorMessage(data, 'Could not update the submission.'),
        );
      }

      onShowToast(
        newStatus === 'approved'
          ? selectedIsMapSubmission
            ? 'Submission approved and map feature published successfully.'
            : 'Submission approved successfully.'
          : newStatus === 'rejected'
            ? 'Submission rejected.'
            : 'Revision request sent successfully.',
      );

      setReviewNotes('');
      await loadSubmissions();
    } catch (error) {
      onShowToast(
        error instanceof TypeError
          ? 'Unable to reach the server. Please try again.'
          : error instanceof Error
            ? error.message
            : 'Could not review this submission.',
      );
    } finally {
      setIsReviewing(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-12">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">

        {/* Page heading */}
        <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="mb-2 flex items-center gap-2">
              <span className="rounded-lg bg-indigo-100 p-2 text-indigo-700">
                <span className="material-symbols-outlined block text-xl">
                  admin_panel_settings
                </span>
              </span>
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-700">
                Administrator workspace
              </span>
            </div>

            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              Administration
            </h1>

            <p className="mt-1 text-sm text-slate-500">
              Review campus information submitted by your survey team.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadSubmissions()}
            disabled={isLoading}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span
              className={`material-symbols-outlined text-lg ${
                isLoading ? 'animate-spin' : ''
              }`}
            >
              refresh
            </span>
            Refresh submissions
          </button>
        </div>

        {/* Official campus registration and management */}
        <CampusSetupPanel
          authToken={authToken}
          onShowToast={onShowToast}
        />

        {/* Summary cards */}
        <div className="mb-7 grid grid-cols-2 gap-3 lg:grid-cols-5">
          <SummaryCard
            label="Total"
            value={counts.total}
            icon="inventory_2"
            color="slate"
          />
          <SummaryCard
            label="Pending"
            value={counts.pending}
            icon="schedule"
            color="amber"
          />
          <SummaryCard
            label="Approved"
            value={counts.approved}
            icon="check_circle"
            color="emerald"
          />
          <SummaryCard
            label="Rejected"
            value={counts.rejected}
            icon="cancel"
            color="red"
          />
          <SummaryCard
            label="Revisions"
            value={counts.revision_requested}
            icon="rate_review"
            color="blue"
          />
        </div>

        {/* Review workspace */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">

          {/* Toolbar */}
          <div className="border-b border-slate-200 p-4 sm:p-5">
            <div className="mb-4 flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Campus submissions
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Select a submission to inspect and review it.
                </p>
              </div>

              <div className="relative w-full lg:max-w-xs">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-lg text-slate-400">
                  search
                </span>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Search submissions..."
                  className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-3 text-sm outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
                />
              </div>
            </div>

            <div className="flex gap-2 overflow-x-auto pb-1">
              {FILTERS.map((filter) => (
                <button
                  key={filter.value}
                  type="button"
                  onClick={() => setStatusFilter(filter.value)}
                  className={`shrink-0 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                    statusFilter === filter.value
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {filter.label}
                </button>
              ))}
            </div>
          </div>

          {loadError && (
            <div className="m-4 flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2">
                <span className="material-symbols-outlined text-red-600">
                  error
                </span>
                <p className="text-sm text-red-700">{loadError}</p>
              </div>
              <button
                type="button"
                onClick={() => void loadSubmissions()}
                className="rounded-lg bg-red-600 px-3 py-2 text-xs font-bold text-white hover:bg-red-700"
              >
                Try again
              </button>
            </div>
          )}

          {isLoading ? (
            <div className="flex min-h-72 flex-col items-center justify-center gap-3 text-slate-500">
              <span className="material-symbols-outlined animate-spin text-3xl text-indigo-600">
                progress_activity
              </span>
              <p className="text-sm font-medium">
                Loading campus submissions...
              </p>
            </div>
          ) : loadError ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Unable to display submissions until the connection is restored.
            </div>
          ) : filteredSubmissions.length === 0 ? (
            <div className="flex min-h-72 flex-col items-center justify-center px-5 text-center">
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <span className="material-symbols-outlined text-3xl">
                  inbox
                </span>
              </div>
              <h3 className="font-bold text-slate-800">
                No submissions found
              </h3>
              <p className="mt-1 max-w-sm text-sm text-slate-500">
                There are no submissions matching this filter or search.
              </p>
            </div>
          ) : (
            <div className="grid min-h-[520px] lg:grid-cols-[minmax(280px,0.85fr)_minmax(0,1.5fr)]">

              {/* Submission list */}
              <div className="border-b border-slate-200 lg:border-b-0 lg:border-r">
                <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-3">
                  <span className="text-xs font-bold text-slate-700">
                    Submissions
                  </span>
                  <span className="rounded-full bg-white px-2 py-1 text-[10px] font-bold text-slate-500 ring-1 ring-slate-200">
                    {filteredSubmissions.length} results
                  </span>
                </div>

                <div className="max-h-[680px] overflow-y-auto">
                  {filteredSubmissions.map((item) => {
                    const isSelected = selectedId === item.id;

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setSelectedId(item.id);
                          setReviewNotes(item.review_notes ?? '');
                        }}
                        className={`w-full border-b border-slate-100 p-4 text-left transition ${
                          isSelected
                            ? 'bg-indigo-50/80 ring-1 ring-inset ring-indigo-200'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="mb-2 flex items-start justify-between gap-2">
                          <span className="line-clamp-1 text-sm font-bold text-slate-900">
                            {item.name}
                          </span>
                          <span
                            className={`shrink-0 rounded-full px-2 py-1 text-[9px] font-bold ring-1 ${
                              STATUS_STYLES[item.status]
                            }`}
                          >
                            {STATUS_LABELS[item.status]}
                          </span>
                        </div>

                        <p className="text-xs text-slate-500">
                          {CATEGORY_LABELS[item.category]}
                          {item.feature_type ? ` · ${item.feature_type}` : ''}
                          {item.building_name
                            ? ` · ${item.building_name}`
                            : ''}
                        </p>

                        <div className="mt-3 flex items-center justify-between gap-2">
                          <span className="text-[10px] font-medium text-slate-400">
                            {formatDate(item.created_at)}
                          </span>
                          <span className="material-symbols-outlined text-base text-slate-400">
                            chevron_right
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Selected submission details */}
              <div className="min-w-0">
                {selectedSubmission ? (
                  <div className="p-4 sm:p-6">

                    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                      <span
                        className={`rounded-full px-3 py-1.5 text-[10px] font-bold ring-1 ${
                          STATUS_STYLES[selectedSubmission.status]
                        }`}
                      >
                        {STATUS_LABELS[selectedSubmission.status]}
                      </span>

                      <span className="text-[10px] text-slate-400">
                        ID: {selectedSubmission.id.slice(0, 8)}
                      </span>
                    </div>

                    <h3 className="text-xl font-extrabold text-slate-900">
                      {selectedSubmission.name}
                    </h3>

                    <p className="mt-1 text-xs font-medium text-slate-500">
                      {CATEGORY_LABELS[selectedSubmission.category]} ·{' '}
                      {formatSubmissionType(selectedSubmission.submission_type)}
                    </p>

                    {/* Details */}
                    <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <DetailItem
                        label="Building"
                        value={selectedSubmission.building_name || 'Not specified'}
                        icon="location_city"
                      />
                      <DetailItem
                        label="Floor"
                        value={selectedSubmission.floor_label || 'Not specified'}
                        icon="layers"
                      />
                      <DetailItem
                        label="Room number"
                        value={selectedSubmission.room_number || 'Not specified'}
                        icon="meeting_room"
                      />
                      <DetailItem
                        label="Submitted on"
                        value={formatDate(selectedSubmission.created_at)}
                        icon="calendar_month"
                      />
                      <DetailItem
                        label={selectedIsMapSubmission ? 'Geometry latitude' : 'Submitted latitude'}
                        value={
                          selectedSubmission.latitude != null
                            ? String(selectedSubmission.latitude)
                            : 'Not provided'
                        }
                        icon="north"
                      />
                      <DetailItem
                        label={selectedIsMapSubmission ? 'Geometry longitude' : 'Submitted longitude'}
                        value={
                          selectedSubmission.longitude != null
                            ? String(selectedSubmission.longitude)
                            : 'Not provided'
                        }
                        icon="east"
                      />
                    </div>

                    {/* Description */}
                    <div className="mt-5">
                      <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                        Description
                      </h4>
                      <div className="rounded-xl bg-slate-50 p-4 text-sm leading-relaxed text-slate-700">
                        {selectedSubmission.description ||
                          'No additional description provided.'}
                      </div>
                    </div>

                    {selectedIsMapSubmission ? (
                    <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50/60 p-4">
                      <h4 className="text-xs font-bold text-slate-800">
                        Verified map submission
                      </h4>
                      <dl className="mt-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                        <div>
                          <dt className="font-semibold text-slate-500">Feature</dt>
                          <dd className="mt-0.5 text-slate-800">
                            {selectedSubmission.feature_type}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-semibold text-slate-500">Campus ID</dt>
                          <dd className="mt-0.5 break-all font-mono text-slate-800">
                            {selectedSubmission.campus_id}
                          </dd>
                        </div>
                        {selectedSubmission.target_feature_id && (
                          <div className="sm:col-span-2">
                            <dt className="font-semibold text-slate-500">
                              Correction target
                            </dt>
                            <dd className="mt-0.5 break-all font-mono text-slate-800">
                              {selectedSubmission.target_feature_type}: {selectedSubmission.target_feature_id}
                            </dd>
                          </div>
                        )}
                      </dl>
                      <details className="mt-3">
                        <summary className="cursor-pointer text-xs font-semibold text-indigo-800">
                          Inspect submitted GeoJSON
                        </summary>
                        <pre className="mt-2 max-h-48 overflow-auto rounded-lg bg-white p-3 text-[10px] text-slate-700">
                          {JSON.stringify(selectedSubmission.geometry, null, 2)}
                        </pre>
                      </details>
                    </div>
                    ) : (
                    /* Submitted coordinates: legacy values are not verified map geometry. */
                    <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/60 p-4">
                      <div className="mb-2 flex items-center gap-2">
                        <span className="material-symbols-outlined text-lg text-amber-700">
                          pin_drop
                        </span>
                        <h4 className="text-xs font-bold text-slate-800">
                          Unverified submitted coordinates
                        </h4>
                      </div>

                      {selectedSubmission.latitude != null &&
                      selectedSubmission.longitude != null ? (
                        <>
                          <p className="break-all font-mono text-xs text-slate-700">
                            {selectedSubmission.latitude},{' '}
                            {selectedSubmission.longitude}
                          </p>

                          <a
                            href={`https://www.google.com/maps?q=${encodeURIComponent(
                              `${selectedSubmission.latitude},${selectedSubmission.longitude}`,
                            )}`}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-800"
                          >
                            View submitted coordinates on Google Maps
                            <span className="material-symbols-outlined text-sm">
                              open_in_new
                            </span>
                          </a>
                        </>
                      ) : (
                        <p className="text-xs text-slate-600">
                          No coordinates were provided.
                        </p>
                      )}

                      <p className="mt-3 text-xs leading-relaxed text-amber-800">
                        These are historical survey values. They are not
                        verified campus map geometry and must not be used to
                        publish or position a campus feature.
                      </p>

                      <div className="mt-3 border-t border-amber-200 pt-3">
                        <p className="text-xs font-semibold text-slate-700">
                          Verified map geometry
                        </p>
                        <p className="mt-1 text-xs text-slate-600">
                          No verified campus geometry is attached to this legacy submission.
                        </p>
                      </div>
                    </div>
                    )}

                    {/* Review history */}
                    {(selectedSubmission.reviewed_at ||
                      selectedSubmission.review_notes) && (
                      <div className="mt-5 rounded-xl border border-slate-200 p-4">
                        <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                          Previous review
                        </h4>

                        {selectedSubmission.reviewed_at && (
                          <p className="mb-2 text-xs text-slate-500">
                            Reviewed: {formatDate(selectedSubmission.reviewed_at)}
                          </p>
                        )}

                        <p className="whitespace-pre-wrap text-sm text-slate-700">
                          {selectedSubmission.review_notes ||
                            'No review notes recorded.'}
                        </p>
                      </div>
                    )}

                    {/* Review controls */}
                    <div className="mt-6 border-t border-slate-200 pt-5">
                      <div className="mb-3">
                        <h4 className="text-sm font-bold text-slate-900">
                          Review decision
                        </h4>
                        <p className="mt-1 text-xs text-slate-500">
                          Add notes to explain your decision to the surveyor.
                        </p>
                      </div>

                      <textarea
                        value={reviewNotes}
                        onChange={(event) =>
                          setReviewNotes(event.target.value)
                        }
                        rows={3}
                        maxLength={3000}
                        placeholder="Enter review notes or feedback..."
                        className="w-full resize-y rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
                      />

                      <div className="mt-1 text-right text-[10px] text-slate-400">
                        {reviewNotes.length}/3000 characters
                      </div>

                      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <button
                          type="button"
                          disabled={
                            isReviewing ||
                            (
                              selectedSubmission.status === 'approved' &&
                              (!selectedIsMapSubmission || selectedIsPublished)
                            )
                          }
                          onClick={() => void handleReview('approved')}
                          className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3 py-3 text-xs font-bold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <span className="material-symbols-outlined text-lg">
                            check_circle
                          </span>
                          {selectedIsMapSubmission
                            ? selectedIsPublished
                              ? 'Published'
                              : selectedSubmission.status === 'approved'
                                ? 'Publish feature'
                                : 'Approve & Publish'
                            : 'Approve'}
                        </button>

                        <button
                          type="button"
                          disabled={
                            isReviewing ||
                            selectedSubmission.status === 'revision_requested'
                          }
                          onClick={() =>
                            void handleReview('revision_requested')
                          }
                          className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-3 py-3 text-xs font-bold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <span className="material-symbols-outlined text-lg">
                            rate_review
                          </span>
                          Request revision
                        </button>

                        <button
                          type="button"
                          disabled={
                            isReviewing ||
                            selectedSubmission.status === 'rejected'
                          }
                          onClick={() => void handleReview('rejected')}
                          className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-3 py-3 text-xs font-bold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <span className="material-symbols-outlined text-lg">
                            cancel
                          </span>
                          Reject
                        </button>
                      </div>

                      {isReviewing && (
                        <p className="mt-3 text-center text-xs font-medium text-indigo-600">
                          Saving review decision...
                        </p>
                      )}

                      {selectedIsMapSubmission ? (
                        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                          {selectedIsPublished ? (
                            <>
                              <p className="text-xs font-bold text-emerald-700">
                                Map feature published
                              </p>
                              <p className="mt-1 text-[11px] text-slate-500">
                                This feature is now published to the official
                                campus map.
                              </p>
                              {selectedSubmission.published_at && (
                                <p className="mt-1 text-[10px] text-slate-400">
                                  Published: {formatDate(selectedSubmission.published_at)}
                                </p>
                              )}
                            </>
                          ) : (
                            <>
                              <p className="text-xs font-bold text-indigo-700">
                                Map publication pending
                              </p>
                              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                                Approving this map submission will publish the
                                feature to the official campus map. Publication
                                is performed by the server as part of the
                                approval transaction.
                              </p>
                            </>
                          )}
                        </div>
                      ) : (
                        <p className="mt-3 text-[10px] leading-relaxed text-slate-400">
                          This is a legacy survey submission. Approval records
                          the review decision; it does not publish a map feature.
                        </p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex min-h-80 flex-col items-center justify-center p-6 text-center">
                    <span className="material-symbols-outlined text-4xl text-slate-300">
                      description
                    </span>
                    <p className="mt-3 text-sm font-bold text-slate-700">
                      Select a submission
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Choose an item from the list to review its details.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <p className="mt-4 text-center text-[10px] text-slate-400">
          SR University Campus Companion · Administration workspace
        </p>
      </div>
    </div>
  );
};

interface SummaryCardProps {
  label: string;
  value: number;
  icon: string;
  color: 'slate' | 'amber' | 'emerald' | 'red' | 'blue';
}

const SUMMARY_COLORS: Record<
  SummaryCardProps['color'],
  { background: string; icon: string }
> = {
  slate: {
    background: 'bg-white border-slate-200',
    icon: 'bg-slate-100 text-slate-600',
  },
  amber: {
    background: 'bg-amber-50/60 border-amber-100',
    icon: 'bg-amber-100 text-amber-700',
  },
  emerald: {
    background: 'bg-emerald-50/60 border-emerald-100',
    icon: 'bg-emerald-100 text-emerald-700',
  },
  red: {
    background: 'bg-red-50/60 border-red-100',
    icon: 'bg-red-100 text-red-700',
  },
  blue: {
    background: 'bg-blue-50/60 border-blue-100',
    icon: 'bg-blue-100 text-blue-700',
  },
};

const SummaryCard: React.FC<SummaryCardProps> = ({
  label,
  value,
  icon,
  color,
}) => {
  const colors = SUMMARY_COLORS[color];

  return (
    <div
      className={`rounded-2xl border p-4 shadow-sm ${colors.background}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-500">
          {label}
        </span>
        <span
          className={`flex h-9 w-9 items-center justify-center rounded-xl ${colors.icon}`}
        >
          <span className="material-symbols-outlined text-lg">{icon}</span>
        </span>
      </div>

      <p className="mt-3 text-2xl font-extrabold tabular-nums text-slate-900">
        {value}
      </p>
    </div>
  );
};

interface DetailItemProps {
  label: string;
  value: string;
  icon: string;
}

const DetailItem: React.FC<DetailItemProps> = ({
  label,
  value,
  icon,
}) => {
  return (
    <div className="flex min-w-0 items-start gap-3 rounded-xl border border-slate-100 bg-white p-3">
      <span className="material-symbols-outlined mt-0.5 text-lg text-slate-400">
        {icon}
      </span>

      <div className="min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          {label}
        </p>
        <p className="mt-1 break-words text-xs font-semibold text-slate-700">
          {value}
        </p>
      </div>
    </div>
  );
};
