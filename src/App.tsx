/**

 * @license

 * SPDX-License-Identifier: Apache-2.0

 */

import React, { useState, useEffect, useRef } from 'react';


import type { TabType, ClassSession } from './types';

import { UNIVERSITY_INFO } from './data/campusData';

import { Header } from './components/Header';

import { Footer } from './components/Footer';

import { ExploreView } from './components/ExploreView';

import { TimetableView } from './components/TimetableView';

import { WayfinderView } from './components/WayfinderView';

import { DirectoryView } from './components/DirectoryView';

import { ProfileView } from './components/ProfileView';

import { SurveyView } from './components/SurveyView';

import { UploadScheduleModal } from './components/UploadScheduleModal';

import { AdminView } from './components/AdminView';

import type {

  SruxOptionsResponse,

  SruxPreview,

  SruxSubscription,

} from './components/UploadScheduleModal';

import { VoiceNavigationModal } from './components/VoiceNavigationModal';

import { NotificationsModal } from './components/NotificationsModal';

import { InfoDeskChatModal } from './components/InfoDeskChatModal';

import { QuickSearchModal } from './components/QuickSearchModal';

import { AuthModal } from './components/AuthModal';
import { useCampusMap } from './hooks/useCampusMap';
import {
  resolveClassDestination,
  type ClassDestinationHandoff,
} from './data/resolveClassDestination';
import { CAMPUS_PROTOTYPE_LOCATIONS } from './data/campusPrototype';
import { parseSruxRoomLabel } from './data/parseSruxRoomLabel';

import type { AuthUser } from './components/AuthModal';


const API_URL = (

  import.meta.env.VITE_API_URL || 'http://localhost:8000/api/v1'

).replace(/\/+$/, '');

const AUTH_TOKEN_STORAGE_KEY = 'sr-campus-auth-token';
const THEME_STORAGE_KEY = 'sr-campus-theme';

interface TimetableApiEntry {

  id: string;

  code: string;

  title: string;

  day: string;

  start_time: string;

  end_time: string;

  lecturer: string | null;

  room: string | null;

  source: 'manual' | 'upload' | 'official';

}

interface TimetableApiPayload {

  code: string;

  title: string;

  day: string;

  start_time: string;

  end_time: string;

  lecturer: string | null;

  room: string | null;

}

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

async function readResponseData(

  response: Response,

): Promise<unknown> {

  return response.json().catch(() => null);

}

function apiEntryToClass(entry: TimetableApiEntry): ClassSession {
  const originalRoomLabel = (entry.room || '').trim();

  const sruxLocation = parseSruxRoomLabel(originalRoomLabel);

  let savedBuilding = '';
  let savedRoom = originalRoomLabel;
  let savedFloor = '';

  if (sruxLocation) {
    savedBuilding = sruxLocation.building;
    savedRoom = sruxLocation.room;
    savedFloor = sruxLocation.floor;
  } else {
    // Preserve support for the existing manual timetable format.
    const roomParts = originalRoomLabel.split(' • ', 2);

    savedBuilding =
      roomParts.length > 1 ? roomParts[0].trim() : '';

    savedRoom =
      roomParts.length > 1
        ? roomParts[1].trim()
        : roomParts[0].trim();
  }

  return {
    id: entry.id,
    code: entry.code,
    title: entry.title,
    startTime: entry.start_time,
    endTime: entry.end_time,
    tag: 'Class',
    major: '',
    professor: {
      name: entry.lecturer || '',
      avatar: '',
    },
    building: savedBuilding || 'Building not specified',
    floor: savedFloor,
    room: savedRoom || 'Room not specified',
    walkMinutes: 0,
    walkMeters: 0,
    day: entry.day,
    dateNumber: 0,
    source: entry.source,
  };
}

function classToApiPayload(

  cls: ClassSession,

): TimetableApiPayload {

  const building = cls.building.trim();

  const room = cls.room.trim();

  let roomLabel: string | null = null;

  if (

    building &&

    room &&

    building !== 'Building not specified' &&

    room !== 'Room not specified'

  ) {

    roomLabel = `${building} • ${room}`;

  } else if (

    building &&

    building !== 'Building not specified'

  ) {

    roomLabel = building;

  } else if (

    room &&

    room !== 'Room not specified'

  ) {

    roomLabel = room;

  }

  return {

    code: cls.code,

    title: cls.title,

    day: cls.day,

    start_time: cls.startTime,

    end_time: cls.endTime,

    lecturer: cls.professor.name.trim() || null,

    room: roomLabel,

  };

}

function getStoredAuthToken(): string | null {

  try {

    return window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);

  } catch {

    return null;

  }

}

function saveAuthToken(token: string): boolean {

  try {

    window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);

    return true;

  } catch {

    return false;

  }

}

function removeStoredAuthToken(): void {

  try {

    window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);

  } catch {

    // Continue signing out even if browser storage is unavailable.

  }

}

function getStoredTheme(): boolean {
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
  } catch {
    return false;
  }
}

export default function App() {

  const [isDarkTheme, setIsDarkTheme] = useState<boolean>(() => getStoredTheme());

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('theme-dark', isDarkTheme);
    root.dataset.theme = isDarkTheme ? 'dark' : 'light';

    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, isDarkTheme ? 'dark' : 'light');
    } catch {
      // The active theme still applies for this session when storage is unavailable.
    }
  }, [isDarkTheme]);

  const [activeTab, setActiveTab] =

    useState<TabType>('explore');

  // Restore the saved authentication token when the app starts.

  const [authToken, setAuthToken] =

    useState<string | null>(() => getStoredAuthToken());

  const [currentUser, setCurrentUser] =

    useState<AuthUser | null>(null);

  const [isAuthRestoring, setIsAuthRestoring] =

    useState<boolean>(() => Boolean(getStoredAuthToken()));

  // Load the shared campus map only after authentication is validated.
  const campusMap = useCampusMap(
    authToken,
    Boolean(authToken) && !isAuthRestoring,
  );

  const [isAuthOpen, setIsAuthOpen] = useState(false);

  const [pendingTab, setPendingTab] =

    useState<TabType>('timetable');

  const [pendingNavigation, setPendingNavigation] =

    useState(false);

  // Campus navigation state. No default locations are assumed.
  const [destination, setDestination] = useState<string>('');
  const [wayfinderStartId, setWayfinderStartId] = useState(
    'prototype-main-entrance',
  );
  const [classDestinationHandoff, setClassDestinationHandoff] =
    useState<ClassDestinationHandoff | null>(null);
  const classNavigationSequence = useRef(0);
// Database-backed timetable state.

  const [timetableClasses, setTimetableClasses] =

    useState<ClassSession[]>([]);

  const [isTimetableLoading, setIsTimetableLoading] =

    useState(false);

  // Official SRUX timetable subscription state.

  const [sruxSubscription, setSruxSubscription] =

    useState<SruxSubscription | null>(null);

  const [sruxSubscriptionKnown, setSruxSubscriptionKnown] =

    useState(false);

  const [timetableReloadKey, setTimetableReloadKey] =

    useState(0);

  /*

   * Manual timetable editing remains disabled until

   * the backend confirms the SRUX subscription status.

   */

  const sruxActive =

    Boolean(authToken) &&

    (!sruxSubscriptionKnown || Boolean(sruxSubscription));

  // Modal state.

  const [isUploadOpen, setIsUploadOpen] = useState(false);

  const [isVoiceNavOpen, setIsVoiceNavOpen] = useState(false);

  const [isNotificationsOpen, setIsNotificationsOpen] =

    useState(false);

  const [isChatSupportOpen, setIsChatSupportOpen] =

    useState(false);

  const [isQuickSearchOpen, setIsQuickSearchOpen] =

    useState(false);

  const [toastMessage, setToastMessage] =

    useState<string | null>(null);
const showToast = React.useCallback((message: string) => {

    setToastMessage(message);

    window.setTimeout(() => {

      setToastMessage((previous) =>

        previous === message ? null : previous,

      );

    }, 2800);

  }, []);

  /*

   * Restore the user's profile from the backend.

   * The backend is the source of truth for profile information.

   */

  useEffect(() => {

    if (!authToken) {

      setCurrentUser(null);

      setIsAuthRestoring(false);

      return;

    }

    let cancelled = false;

    const restoreSession = async () => {

      try {

        const response = await fetch(`${API_URL}/auth/me`, {

          method: 'GET',

          headers: {

            Authorization: `Bearer ${authToken}`,

            Accept: 'application/json',

          },

        });

        const data = await readResponseData(response);

        if (!response.ok) {

          if (response.status === 401 || response.status === 403) {

            removeStoredAuthToken();

            if (!cancelled) {

              setAuthToken(null);

              setCurrentUser(null);

              setTimetableClasses([]);

              setSruxSubscription(null);

              setSruxSubscriptionKnown(true);

              setActiveTab('explore');

              setIsAuthOpen(false);

              setPendingNavigation(false);

              showToast(

                'Your session has expired. Please sign in again.',

              );

            }

            return;

          }

          throw new Error(

            getErrorMessage(

              data,

              'Could not restore your account session.',

            ),

          );

        }

        const user = data as AuthUser;

        if (

          !user ||

          typeof user.id !== 'string' ||

          typeof user.email !== 'string'

        ) {

          throw new Error(

            'The server returned an invalid profile response.',

          );

        }

        if (!cancelled) {

          setCurrentUser(user);

        }

      } catch (error) {

        if (!cancelled) {

          /*

           * A network error does not necessarily mean

           * the token is invalid. Keep it for another attempt.

           */

          showToast(

            error instanceof TypeError

              ? 'Unable to reach the server. Your saved session could not be checked.'

              : error instanceof Error

                ? error.message

                : 'Could not restore your account session.',

          );

        }

      } finally {

        if (!cancelled) {

          setIsAuthRestoring(false);

        }

      }

    };

    setIsAuthRestoring(true);

    void restoreSession();

    return () => {

      cancelled = true;

    };

  }, [authToken, showToast]);

  /*

   * Complete a protected navigation requested while

   * the saved login session was being restored.

   */

  useEffect(() => {

    if (

      isAuthRestoring ||

      !currentUser ||

      !pendingNavigation

    ) {

      return;

    }

    if (

      pendingTab === 'survey' &&

      currentUser.role !== 'surveyor' &&

      currentUser.role !== 'admin'

    ) {

      setActiveTab('explore');

      showToast('Survey Studio access is restricted to authorised surveyors.');

    } else if (

      pendingTab === 'admin' &&

      currentUser.role !== 'admin'

    ) {

      setActiveTab('explore');

      showToast('Administration access is restricted to administrators.');

    } else {

      setActiveTab(pendingTab);

    }

    setPendingNavigation(false);

  }, [

    isAuthRestoring,

    currentUser,

    pendingNavigation,

    pendingTab,

    showToast,

  ]);

  /*

   * Load the signed-in student's timetable.

   * Wait until the saved session has been validated.

   */

  useEffect(() => {

    if (!authToken || isAuthRestoring) {

      if (!authToken) {

        setTimetableClasses([]);

        setIsTimetableLoading(false);

      }

      return;

    }

    let cancelled = false;

    const loadTimetable = async () => {

      setIsTimetableLoading(true);

      try {

        const response = await fetch(`${API_URL}/timetable`, {

          method: 'GET',

          headers: {

            Authorization: `Bearer ${authToken}`,

            Accept: 'application/json',

          },

        });

        const data = await readResponseData(response);

        if (!response.ok) {

          throw new Error(

            getErrorMessage(

              data,

              'Could not load your timetable.',

            ),

          );

        }

        if (!Array.isArray(data)) {

          throw new Error(

            'The server returned an unexpected timetable response.',

          );

        }

        if (!cancelled) {

          setTimetableClasses(

            (data as TimetableApiEntry[]).map(apiEntryToClass),

          );

        }

      } catch (error) {

        if (!cancelled) {

          setTimetableClasses([]);

          showToast(

            error instanceof TypeError

              ? 'Unable to reach the timetable API. Check that the backend is running.'

              : error instanceof Error

                ? error.message

                : 'Could not load your timetable.',

          );

        }

      } finally {

        if (!cancelled) {

          setIsTimetableLoading(false);

        }

      }

    };

    void loadTimetable();

    return () => {

      cancelled = true;

    };

  }, [authToken, isAuthRestoring, showToast, timetableReloadKey]);

  /*

   * Load the student's SRUX subscription.

   */

  useEffect(() => {

    if (!authToken || isAuthRestoring) {

      if (!authToken) {

        setSruxSubscription(null);

        setSruxSubscriptionKnown(true);

      }

      return;

    }

    let cancelled = false;

    const loadSubscription = async () => {

      setSruxSubscriptionKnown(false);

      try {

        const response = await fetch(`${API_URL}/srux/imports`, {

          method: 'GET',

          headers: {

            Authorization: `Bearer ${authToken}`,

            Accept: 'application/json',

          },

        });

        const data = await readResponseData(response);

        if (!response.ok) {

          throw new Error(

            getErrorMessage(

              data,

              'Could not check your SRUX subscription.',

            ),

          );

        }

        const result = data as {

          imports: SruxSubscription[];

        };

        if (!Array.isArray(result?.imports)) {

          throw new Error(

            'Unexpected SRUX subscription response.',

          );

        }

        if (!cancelled) {

          setSruxSubscription(result.imports[0] ?? null);

          setSruxSubscriptionKnown(true);

        }

      } catch (error) {

        if (!cancelled) {

          setSruxSubscriptionKnown(false);

          showToast(

            error instanceof TypeError

              ? 'Unable to check your SRUX subscription. Manual timetable editing remains disabled.'

              : error instanceof Error

                ? error.message

                : 'Could not check your SRUX subscription.',

          );

        }

      }

    };

    void loadSubscription();

    return () => {

      cancelled = true;

    };

  }, [authToken, isAuthRestoring, showToast]);
/*

   * One navigation handler for Header, Footer and page actions.

   * Protected pages require authentication and appropriate roles.

   */

  const handleTabChange = React.useCallback(

    (tab: TabType) => {

      const requiresAuth = [

        'timetable',

        'profile',

        'survey',

        'admin',

      ].includes(tab);

      if (requiresAuth && isAuthRestoring) {

        setPendingTab(tab);

        setPendingNavigation(true);

        return;

      }

      if (requiresAuth && (!authToken || !currentUser)) {

        setPendingTab(tab);

        setIsAuthOpen(true);

        return;

      }

      if (

        tab === 'survey' &&

        currentUser?.role !== 'surveyor' &&

        currentUser?.role !== 'admin'

      ) {

        showToast('Survey Studio access is restricted to authorised surveyors.');

        return;

      }

      if (tab === 'admin' && currentUser?.role !== 'admin') {

        showToast('Administration access is restricted to administrators.');

        return;

      }

      setActiveTab(tab);

    },

    [authToken, currentUser, isAuthRestoring, showToast],

  );

  /*

   * Sign out and remove the saved authentication token.

   */

  /*
   * Save the token after a successful login or registration.
   * Check the requested destination against the authenticated role.
   */
  const handleAuthenticated = React.useCallback(
    (token: string, user: AuthUser) => {
      const saved = saveAuthToken(token);

      setTimetableClasses([]);
      setSruxSubscription(null);
      setSruxSubscriptionKnown(false);

      setAuthToken(token);
      setCurrentUser(user);
      setIsAuthRestoring(false);

      setIsAuthOpen(false);
      setPendingNavigation(false);

      const canOpenSurvey =
        pendingTab !== 'survey' ||
        user.role === 'surveyor' ||
        user.role === 'admin';

      const canOpenAdmin =
        pendingTab !== 'admin' ||
        user.role === 'admin';

      if (!canOpenSurvey || !canOpenAdmin) {
        setActiveTab('explore');
      } else {
        setActiveTab(pendingTab);
      }

      if (!saved) {
        showToast(
          'Signed in, but your browser could not save the session.',
        );
        return;
      }

      if (!canOpenSurvey) {
        showToast(
          'Your account does not have permission to access Survey Studio.',
        );
        return;
      }

      if (!canOpenAdmin) {
        showToast(
          'Your account does not have administrator permissions.',
        );
        return;
      }

      showToast(
        `Welcome${user.name ? `, ${user.name}` : ''}!`,
      );
    },
    [pendingTab, showToast],
  );

  const handleSignOut = React.useCallback(() => {

    removeStoredAuthToken();

    setAuthToken(null);

    setCurrentUser(null);

    setIsAuthRestoring(false);

    setTimetableClasses([]);

    setSruxSubscription(null);

    setSruxSubscriptionKnown(true);

    setIsTimetableLoading(false);

    setIsAuthOpen(false);

    setIsUploadOpen(false);

    setPendingNavigation(false);

    setActiveTab('explore');

    showToast('You have signed out.');

  }, [showToast]);

  // Campus destination navigation.

  const handleNavigateTo = React.useCallback(

    (destName: string, roomCode?: string) => {

      const formatted = roomCode

        ? `${destName} • ${roomCode}`

        : destName;

      setDestination(formatted);
      setClassDestinationHandoff(null);
      setActiveTab('wayfinder');

      showToast(`Routing to ${destName}...`);

    },

    [showToast],

  );

  const handleNavigateToClass = React.useCallback(

    (cls: ClassSession) => {
      const match = resolveClassDestination(cls.building, cls.room);
      if (!match) {
        showToast(
          `Could not match “${cls.building} · ${cls.room}” to a prototype campus location. The timetable entry was left unchanged.`,
        );
        return;
      }

      classNavigationSequence.current += 1;
      setDestination(
        CAMPUS_PROTOTYPE_LOCATIONS.find(
          (location) => location.id === match.destinationId,
        )?.name ?? match.buildingName,
      );
      setClassDestinationHandoff({
        ...match,
        requestId: `${cls.id}-${classNavigationSequence.current}`,
        classTitle: cls.title,
        originalFloor: cls.floor,
      });

      setActiveTab('wayfinder');

      showToast(match.roomStatus === 'unresolved'
        ? `Showing ${match.buildingName}. The original room “${match.originalRoom}” is not in the prototype room list.`
        : match.roomStatus === 'resolved'
          ? `Opening the illustrative indoor prototype for ${match.buildingName} — ${match.roomName}.`
          : `Showing ${match.buildingName} in the illustrative Wayfinder.`);

    },

    [showToast],
  );

  /*

   * Save a new class to the API first.

   * Return true only after the server confirms the save.

   */

  const handleAddClass = React.useCallback(

    async (newClass: ClassSession): Promise<boolean> => {

      if (!authToken) {

        showToast('Please sign in before adding a class.');

        return false;

      }

      try {

        const response = await fetch(`${API_URL}/timetable`, {

          method: 'POST',

          headers: {

            Authorization: `Bearer ${authToken}`,

            'Content-Type': 'application/json',

            Accept: 'application/json',

          },

          body: JSON.stringify(classToApiPayload(newClass)),

        });

        const data = await readResponseData(response);

        if (!response.ok) {

          throw new Error(

            getErrorMessage(data, 'Could not save this class.'),

          );

        }

        const savedClass = apiEntryToClass(

          data as TimetableApiEntry,

        );

        setTimetableClasses((current) => {

          if (current.some((cls) => cls.id === savedClass.id)) {

            return current;

          }

          return [...current, savedClass];

        });

        showToast(`${savedClass.code} saved to your timetable.`);

        return true;

      } catch (error) {

        showToast(

          error instanceof TypeError

            ? 'Unable to reach the API. Your class was not saved.'

            : error instanceof Error

              ? error.message

              : 'Could not save this class.',

        );

        return false;

      }

    },

    [authToken, showToast],

  );

  /*

   * Update a class in the API first.

   * Update local state only after server confirmation.

   */

  const handleUpdateClass = React.useCallback(

    async (updatedClass: ClassSession): Promise<boolean> => {

      if (!authToken) {

        showToast('Please sign in to manage your timetable.');

        return false;

      }

      try {

        const response = await fetch(

          `${API_URL}/timetable/${encodeURIComponent(updatedClass.id)}`,

          {

            method: 'PUT',

            headers: {

              Authorization: `Bearer ${authToken}`,

              'Content-Type': 'application/json',

              Accept: 'application/json',

            },

            body: JSON.stringify(classToApiPayload(updatedClass)),

          },

        );

        const data = await readResponseData(response);

        if (!response.ok) {

          throw new Error(

            getErrorMessage(data, 'Could not update this class.'),

          );

        }

        const savedClass = apiEntryToClass(

          data as TimetableApiEntry,

        );

        setTimetableClasses((current) =>

          current.map((cls) =>

            cls.id === savedClass.id ? savedClass : cls,

          ),

        );

        showToast(`${savedClass.code} updated successfully.`);

        return true;

      } catch (error) {

        showToast(

          error instanceof TypeError

            ? 'Unable to reach the API. Your changes were not saved.'

            : error instanceof Error

              ? error.message

              : 'Could not update this class.',

        );

        return false;

      }

    },

    [authToken, showToast],

  );

  /*

   * Delete a class from the API first.

   * Update local state only after server confirmation.

   */

  const handleRemoveClass = React.useCallback(

    async (id: string): Promise<boolean> => {

      if (!authToken) {

        showToast('Please sign in to manage your timetable.');

        return false;

      }

      try {

        const response = await fetch(

          `${API_URL}/timetable/${encodeURIComponent(id)}`,

          {

            method: 'DELETE',

            headers: {

              Authorization: `Bearer ${authToken}`,

              Accept: 'application/json',

            },

          },

        );

        if (!response.ok) {

          const data = await readResponseData(response);

          throw new Error(

            getErrorMessage(data, 'Could not remove this class.'),

          );

        }

        setTimetableClasses((current) =>

          current.filter((cls) => cls.id !== id),

        );

        showToast('Class removed from your timetable.');

        return true;

      } catch (error) {

        showToast(

          error instanceof TypeError

            ? 'Unable to reach the API. The class was not removed.'

            : error instanceof Error

              ? error.message

              : 'Could not remove this class.',

        );

        return false;

      }

    },

    [authToken, showToast],

  );

  // SRUX API operations.

  const loadSruxOptions = React.useCallback(

    async (): Promise<SruxOptionsResponse> => {

      if (!authToken) {

        throw new Error('Please sign in to load SRUX options.');

      }

      const response = await fetch(`${API_URL}/srux/options`, {

        method: 'GET',

        headers: {

          Authorization: `Bearer ${authToken}`,

          Accept: 'application/json',

        },

      });

      const data = await readResponseData(response);

      if (!response.ok) {

        throw new Error(

          getErrorMessage(data, 'Could not load SRUX options.'),

        );

      }

      return data as SruxOptionsResponse;

    },

    [authToken],

  );

  const previewSruxTimetable = React.useCallback(

    async (

      degree: string,

      academicYear: string,

      batchId: string,

    ): Promise<SruxPreview> => {

      if (!authToken) {

        throw new Error('Please sign in to preview a timetable.');

      }

      const params = new URLSearchParams({

        degree,

        academic_year: academicYear,

      });

      const response = await fetch(

        `${API_URL}/srux/timetable/${encodeURIComponent(batchId)}?${params.toString()}`,

        {

          method: 'GET',

          headers: {

            Authorization: `Bearer ${authToken}`,

            Accept: 'application/json',

          },

        },

      );

      const data = await readResponseData(response);

      if (!response.ok) {

        throw new Error(

          getErrorMessage(data, 'Could not preview this timetable.'),

        );

      }

      return data as SruxPreview;

    },

    [authToken],

  );

  const importSruxTimetable = React.useCallback(

    async (

      degree: string,

      academicYear: string,

      batchId: string,

    ): Promise<void> => {

      if (!authToken) {

        throw new Error('Please sign in before importing.');

      }

      const response = await fetch(`${API_URL}/srux/import`, {

        method: 'POST',

        headers: {

          Authorization: `Bearer ${authToken}`,

          'Content-Type': 'application/json',

          Accept: 'application/json',

        },

        body: JSON.stringify({

          degree,

          academic_year: academicYear,

          batch_id: batchId,

        }),

      });

      const data = await readResponseData(response);

      if (!response.ok) {

        throw new Error(

          getErrorMessage(data, 'Could not import the SRUX timetable.'),

        );

      }

      const result = data as {

        subscription: SruxSubscription;

      };

      if (!result?.subscription?.id) {

        throw new Error('Invalid SRUX subscription response.');

      }

      setSruxSubscription(result.subscription);

      setSruxSubscriptionKnown(true);

      setTimetableReloadKey((current) => current + 1);

    },

    [authToken],

  );

  const refreshSruxTimetable = React.useCallback(

    async (): Promise<void> => {

      if (!authToken || !sruxSubscription) {

        throw new Error('No active SRUX subscription was found.');

      }

      const response = await fetch(

        `${API_URL}/srux/imports/${encodeURIComponent(sruxSubscription.id)}/refresh`,

        {

          method: 'POST',

          headers: {

            Authorization: `Bearer ${authToken}`,

            Accept: 'application/json',

          },

        },

      );

      const data = await readResponseData(response);

      if (!response.ok) {

        throw new Error(

          getErrorMessage(data, 'Could not refresh the SRUX timetable.'),

        );

      }

      const result = data as {

        subscription: SruxSubscription;

      };

      if (!result?.subscription?.id) {

        throw new Error('Invalid refreshed subscription response.');

      }

      setSruxSubscription(result.subscription);

      setSruxSubscriptionKnown(true);

      setTimetableReloadKey((current) => current + 1);

    },

    [authToken, sruxSubscription],

  );

  const unsubscribeSruxTimetable = React.useCallback(

    async (): Promise<void> => {

      if (!authToken || !sruxSubscription) {

        throw new Error('No active SRUX subscription was found.');

      }

      const response = await fetch(

        `${API_URL}/srux/imports/${encodeURIComponent(sruxSubscription.id)}`,

        {

          method: 'DELETE',

          headers: {

            Authorization: `Bearer ${authToken}`,

            Accept: 'application/json',

          },

        },

      );

      if (!response.ok) {

        const data = await readResponseData(response);

        throw new Error(

          getErrorMessage(data, 'Could not unsubscribe from SRUX.'),

        );

      }

      setSruxSubscription(null);

      setSruxSubscriptionKnown(true);

      setTimetableReloadKey((current) => current + 1);

    },

    [authToken, sruxSubscription],

  );

  return (

    <div className="flex min-h-screen min-h-svh w-full flex-col bg-app-page text-app-text antialiased">

        <Header

          activeTab={activeTab}

          onTabChange={handleTabChange}

          onOpenNotifications={() => setIsNotificationsOpen(true)}

          onOpenProfile={() => handleTabChange('profile')}

          user={currentUser}

          unreadCount={0}

          isDarkTheme={isDarkTheme}
          onToggleTheme={() => setIsDarkTheme((current) => !current)}
        />

        <main className="mx-auto w-full max-w-7xl min-w-0 flex-1 px-4 py-5 sm:px-6 sm:py-7 lg:px-8">

          {activeTab === 'explore' && (

            <ExploreView

              mapData={campusMap.mapData}
              campuses={campusMap.campuses}
              selectedCampusId={campusMap.selectedCampusId}
              onSelectCampus={campusMap.setSelectedCampusId}
              isLoading={campusMap.isLoading}
              error={campusMap.error}
              onRefresh={campusMap.refresh}

              onNavigateTo={handleNavigateTo}

              onShowToast={showToast}

              onOpenAccessibilitySettings={() =>

                handleTabChange('profile')

              }

            />

          )}

          {activeTab === 'wayfinder' && (

            <WayfinderView

              origin=""

              destination={destination}
              initialStartId={wayfinderStartId}
              onStartingPointChange={setWayfinderStartId}
              classDestinationHandoff={classDestinationHandoff}
              onConsumeClassDestination={(requestId) => {
                setClassDestinationHandoff((current) =>
                  current?.requestId === requestId ? null : current,
                );
              }}
              mapData={campusMap.mapData}

              selectedCampusId={campusMap.selectedCampusId}

              onShowToast={showToast}

              onStartVoiceNav={() => setIsVoiceNavOpen(true)}

              onOpenChatSupport={() =>

                setIsChatSupportOpen(true)

              }

              onCallSecurity={() => {

                showToast(

                  `Connecting to Campus Security Dispatch (${UNIVERSITY_INFO.emergencyPhone})`,

                );

              }}

            />

          )}

          {activeTab === 'timetable' &&

            authToken &&

            currentUser && (

              <>

                {isTimetableLoading && (

                  <p

                    role="status"

                    className="mb-3 text-sm text-slate-500"

                  >

                    Loading your saved timetable...

                  </p>

                )}

                <TimetableView

                  classes={timetableClasses}
                  isDarkTheme={isDarkTheme}
                  onToggleTheme={() => setIsDarkTheme((current) => !current)}
                  sruxActive={sruxActive}

                  onAddClass={handleAddClass}

                  onUpdateClass={handleUpdateClass}

                  onRemoveClass={handleRemoveClass}

                  onNavigateToClass={handleNavigateToClass}

                  onOpenUploadSchedule={() =>

                    setIsUploadOpen(true)

                  }

                  onShowToast={showToast}

                />

              </>

            )}

          {activeTab === 'directory' && (

            <DirectoryView

              mapData={campusMap.mapData}

              onNavigateToDest={handleNavigateTo}

              onShowToast={showToast}

            />

          )}

          {activeTab === 'profile' &&

            authToken &&

            currentUser && (

              <ProfileView

                user={currentUser}

                authToken={authToken}

                onUserUpdated={setCurrentUser}

                onSignOut={handleSignOut}

                onShowToast={showToast}

                onNavigateToDest={handleNavigateTo}

                onOpenUploadSchedule={() =>

                  setIsUploadOpen(true)

                }

              />

            )}
          {activeTab === 'admin' &&
              authToken &&
              currentUser &&
              currentUser.role === 'admin' && (
                <AdminView
                  authToken={authToken}
                  onShowToast={showToast}
                />
              )}

        {activeTab === 'survey' &&
          authToken &&
          currentUser &&
          (currentUser.role === 'surveyor' ||
            currentUser.role === 'admin') && (
            <SurveyView
              authToken={authToken}
              onShowToast={showToast}
              campuses={campusMap.campuses}
              selectedCampusId={campusMap.selectedCampusId}
              onSelectCampus={campusMap.setSelectedCampusId}
              mapData={campusMap.mapData}
              isLoadingCampuses={campusMap.isLoading}
              campusError={campusMap.error}
            />
          )}

        </main>

        <Footer onTabChange={handleTabChange} />

        <div

          aria-live="polite"

          className={`pointer-events-none fixed bottom-6 right-6 z-50 max-w-sm transform transition-all duration-300 ${

            toastMessage

              ? 'translate-y-0 scale-100 opacity-100'

              : 'translate-y-8 scale-95 opacity-0'

          }`}

        >

          <div className="flex items-center gap-2.5 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-xs font-semibold text-white shadow-2xl">

            <span className="material-symbols-outlined text-secondary text-[20px]">

              check_circle

            </span>

            <span className="truncate">{toastMessage}</span>

          </div>

        </div>

        <QuickSearchModal

          isOpen={isQuickSearchOpen}

          onClose={() => setIsQuickSearchOpen(false)}

          onSelectDestination={handleNavigateTo}

          mapData={campusMap.mapData}

        />

        <UploadScheduleModal

          isOpen={isUploadOpen && sruxSubscriptionKnown}

          onClose={() => setIsUploadOpen(false)}

          onShowToast={showToast}

          subscription={sruxSubscription}

          loadOptions={loadSruxOptions}

          previewTimetable={previewSruxTimetable}

          onImport={importSruxTimetable}

          onRefresh={refreshSruxTimetable}

          onUnsubscribe={unsubscribeSruxTimetable}

        />

        <VoiceNavigationModal

          isOpen={isVoiceNavOpen}

          onClose={() => setIsVoiceNavOpen(false)}

          destination={destination}

          onShowToast={showToast}

        />

        <NotificationsModal

          isOpen={isNotificationsOpen}

          onClose={() => setIsNotificationsOpen(false)}

          onShowToast={showToast}

        />

        <InfoDeskChatModal

          isOpen={isChatSupportOpen}

          onClose={() => setIsChatSupportOpen(false)}

        />

        {isAuthOpen && (

          <AuthModal

            onClose={() => setIsAuthOpen(false)}

            onAuthenticated={handleAuthenticated}

          />

        )}

      </div>
);

}