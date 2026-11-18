import React, { useCallback, useEffect, useState } from 'react';

const API_URL = (
  import.meta.env.VITE_API_URL || 'http://localhost:8000/api/v1'
).replace(/\/+$/, '');

interface Campus {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  address: string | null;
  timezone: string;
  status: string;
  latitude: number | null;
  longitude: number | null;
  created_at: string;
  updated_at: string;
}

interface CampusListResponse {
  items: Campus[];
  total: number;
}

interface CampusSetupPanelProps {
  authToken: string;
  onShowToast: (message: string) => void;
}

interface CampusForm {
  name: string;
  slug: string;
  description: string;
  address: string;
  timezone: string;
}

const INITIAL_FORM: CampusForm = {
  name: '',
  slug: '',
  description: '',
  address: '',
  timezone: 'Asia/Kolkata',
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

export const CampusSetupPanel: React.FC<CampusSetupPanelProps> = ({
  authToken,
  onShowToast,
}) => {
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [total, setTotal] = useState(0);
  const [form, setForm] = useState<CampusForm>(INITIAL_FORM);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [loadError, setLoadError] = useState('');

  const loadCampuses = useCallback(async () => {
    setIsLoading(true);
    setLoadError('');

    try {
      const response = await fetch(`${API_URL}/campuses`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${authToken}`,
          Accept: 'application/json',
        },
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          getErrorMessage(data, 'Could not load registered campuses.'),
        );
      }

      if (!data || !Array.isArray(data.items)) {
        throw new Error('The server returned an unexpected campus list.');
      }

      const result = data as CampusListResponse;
      setCampuses(result.items);
      setTotal(
        typeof result.total === 'number'
          ? result.total
          : result.items.length,
      );
    } catch (error) {
      setLoadError(
        error instanceof TypeError
          ? 'Unable to reach the server. Check that the backend is running.'
          : error instanceof Error
            ? error.message
            : 'Could not load registered campuses.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadCampuses();
  }, [loadCampuses]);

  const updateField = (field: keyof CampusForm, value: string) => {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  };

  const handleCreateCampus = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();

    if (isCreating) return;

    if (form.name.trim().length < 2) {
      onShowToast('Campus name must contain at least 2 characters.');
      return;
    }

    setIsCreating(true);

    try {
      const payload = {
        name: form.name.trim(),
        slug: form.slug.trim() || null,
        description: form.description.trim() || null,
        address: form.address.trim() || null,
        timezone: form.timezone.trim() || 'Asia/Kolkata',
      };

      const response = await fetch(`${API_URL}/campuses`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${authToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          getErrorMessage(data, 'Could not create the campus.'),
        );
      }

      if (!data || !data.campus) {
        throw new Error('The server did not return the created campus.');
      }

      onShowToast(
        `Campus "${data.campus.name}" registered successfully.`,
      );

      setForm(INITIAL_FORM);
      await loadCampuses();
    } catch (error) {
      onShowToast(
        error instanceof TypeError
          ? 'Unable to reach the server. Please try again.'
          : error instanceof Error
            ? error.message
            : 'Could not create the campus.',
      );
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <section className="mb-7 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 bg-slate-50/70 p-4 sm:p-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
              <span className="material-symbols-outlined text-2xl">
                domain
              </span>
            </span>

            <div>
              <h2 className="text-base font-bold text-slate-900">
                Campus setup
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Register the official campus before publishing surveyed
                buildings, facilities and pathways.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadCampuses()}
            disabled={isLoading}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span
              className={`material-symbols-outlined text-base ${
                isLoading ? 'animate-spin' : ''
              }`}
            >
              refresh
            </span>
            Refresh campuses
          </button>
        </div>
      </div>

      <div className="grid gap-6 p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.9fr)]">
        {/* Campus registration form */}
        <div>
          <h3 className="mb-1 text-sm font-bold text-slate-900">
            Register a campus
          </h3>
          <p className="mb-4 text-xs text-slate-500">
            Enter the official campus details. You can add verified map
            geometry through Survey Studio later.
          </p>

          <form onSubmit={handleCreateCampus} className="space-y-3">
            <div>
              <label
                htmlFor="campus-name"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Campus name <span className="text-red-500">*</span>
              </label>
              <input
                id="campus-name"
                type="text"
                required
                minLength={2}
                maxLength={200}
                value={form.name}
                onChange={(event) =>
                  updateField('name', event.target.value)
                }
                placeholder="e.g. SR University Main Campus"
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            <div>
              <label
                htmlFor="campus-slug"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Campus slug <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <input
                id="campus-slug"
                type="text"
                maxLength={100}
                value={form.slug}
                onChange={(event) =>
                  updateField('slug', event.target.value)
                }
                placeholder="sr-university-main-campus"
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
              />
              <p className="mt-1 text-[10px] text-slate-400">
                Leave blank to generate it automatically from the campus name.
              </p>
            </div>

            <div>
              <label
                htmlFor="campus-address"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Campus address
              </label>
              <input
                id="campus-address"
                type="text"
                maxLength={500}
                value={form.address}
                onChange={(event) =>
                  updateField('address', event.target.value)
                }
                placeholder="Official campus address"
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            <div>
              <label
                htmlFor="campus-description"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Description
              </label>
              <textarea
                id="campus-description"
                rows={3}
                maxLength={3000}
                value={form.description}
                onChange={(event) =>
                  updateField('description', event.target.value)
                }
                placeholder="A short description of this campus..."
                className="w-full resize-y rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            <div>
              <label
                htmlFor="campus-timezone"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Timezone
              </label>
              <input
                id="campus-timezone"
                type="text"
                maxLength={100}
                value={form.timezone}
                onChange={(event) =>
                  updateField('timezone', event.target.value)
                }
                placeholder="Asia/Kolkata"
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-3">
              <div className="flex items-start gap-2">
                <span className="material-symbols-outlined text-lg text-blue-600">
                  info
                </span>
                <p className="text-[11px] leading-relaxed text-blue-800">
                  Coordinates are intentionally not requested here. The
                  campus location and map features should be added using
                  verified survey data, not estimates.
                </p>
              </div>
            </div>

            <button
              type="submit"
              disabled={isCreating}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span
                className={`material-symbols-outlined text-lg ${
                  isCreating ? 'animate-spin' : ''
                }`}
              >
                {isCreating ? 'progress_activity' : 'add_business'}
              </span>
              {isCreating ? 'Registering campus...' : 'Register campus'}
            </button>
          </form>
        </div>

        {/* Registered campus list */}
        <div className="border-t border-slate-100 pt-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Registered campuses
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Active campus records
              </p>
            </div>

            <span className="rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700">
              {total}
            </span>
          </div>

          {loadError ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4">
              <p className="text-xs leading-relaxed text-red-700">
                {loadError}
              </p>
              <button
                type="button"
                onClick={() => void loadCampuses()}
                className="mt-3 text-xs font-bold text-red-700 underline"
              >
                Try again
              </button>
            </div>
          ) : isLoading ? (
            <div className="flex min-h-36 flex-col items-center justify-center gap-2 rounded-xl bg-slate-50 text-slate-500">
              <span className="material-symbols-outlined animate-spin text-2xl text-indigo-600">
                progress_activity
              </span>
              <p className="text-xs">Loading campuses...</p>
            </div>
          ) : campuses.length === 0 ? (
            <div className="flex min-h-36 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 text-center">
              <span className="material-symbols-outlined text-3xl text-slate-300">
                location_city
              </span>
              <p className="mt-2 text-xs font-bold text-slate-700">
                No active campuses registered
              </p>
              <p className="mt-1 max-w-xs text-[11px] leading-relaxed text-slate-500">
                Register the official campus using the form. Surveyed map
                features can be added afterwards.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {campuses.map((campus) => (
                <article
                  key={campus.id}
                  className="rounded-xl border border-slate-200 p-4 transition hover:border-indigo-200 hover:bg-indigo-50/20"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h4 className="break-words text-sm font-bold text-slate-900">
                        {campus.name}
                      </h4>
                      <p className="mt-1 break-all font-mono text-[10px] text-slate-400">
                        {campus.slug}
                      </p>
                    </div>

                    <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-1 text-[9px] font-bold uppercase text-emerald-700 ring-1 ring-emerald-100">
                      {campus.status}
                    </span>
                  </div>

                  {campus.address && (
                    <div className="mt-3 flex items-start gap-2 text-xs text-slate-600">
                      <span className="material-symbols-outlined text-base text-slate-400">
                        location_on
                      </span>
                      <span className="break-words">{campus.address}</span>
                    </div>
                  )}

                  {campus.description && (
                    <p className="mt-2 text-xs leading-relaxed text-slate-500">
                      {campus.description}
                    </p>
                  )}

                  <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-[10px] text-slate-400">
                    <span>{campus.timezone}</span>
                    <span>
                      {campus.latitude !== null &&
                      campus.longitude !== null
                        ? 'Coordinates recorded'
                        : 'Coordinates not set'}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
