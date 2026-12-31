'use client';
export const dynamic = 'force-dynamic';

import { refusedLanguageText } from '@/utils/saveError';
import { useEffect, useRef, useState, ChangeEvent } from 'react';
import Modal from '@/components/ui/Modal';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { useTranslation } from 'react-i18next';
import { initFirebase, auth, ensureFirebaseSignedIn } from '@/firebase/client';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { useUserStore } from '@/store/UserStore';
import { useMemberStore } from '@/store/MemberStore';
import { useSiteStore } from '@/store/SiteStore';
import { useReadOnlyStore } from '@/store/ReadOnlyStore';
import { apiFetch } from '@/utils/apiFetch';
import { ApiRoute, AppRoute } from '@/entities/Routes';
import { getPath } from '@/utils/urls';
import styles from './page.module.css';
import AddFab from '@/components/ui/AddFab';
import { Button } from '@/components/ui/button';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { AnniversaryEvent } from '@/entities/Anniversary';
import { useAddAction } from '@/hooks/useAddAction';
import EventFormContent from '@/components/calendar/EventFormContent';
import EventSearchBox from '@/components/calendar/EventSearchBox';

// The popup shows the event's own date. Hebrew-tracked events come back from the month
// query with day/month/year overwritten to the occurrence being browsed, so prefer the
// original* fields when present (see the Hebrew-events landmine in CLAUDE.md).
function formatEventDate(event: AnniversaryEvent): string {
  const source = event as any;
  const day = source.originalDay ?? event.day;
  const month = source.originalMonth ?? event.month;
  const year = source.originalYear ?? event.year;
  const dayMonth = `${day}/${month + 1}`;
  return typeof year === 'number' ? `${dayMonth}/${year}` : dayMonth;
}

export default function AnniversariesPage() {
  const [events, setEvents] = useState<AnniversaryEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    name: '',
    description: '',
    date: '',
    type: 'birthday',
    isAnnual: true,
    imageUrl: '',
    useHebrew: false,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const calendarMonthKey = 'calendar-selected-month';
  const [selectedEvent, setSelectedEvent] = useState<AnniversaryEvent | null>(null);
  const [editEvent, setEditEvent] = useState<AnniversaryEvent | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AnniversaryEvent | null>(null);
  const [occurrences, setOccurrences] = useState<Array<{ id: string; date: any }>>([]);
  const [monthOccs, setMonthOccs] = useState<Array<{ id: string; eventId: string; date: any; images?: string[]; eventName?: string }>>([]);
  const [occLoading, setOccLoading] = useState(false);
  const [occError, setOccError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [creatingBlessingPage, setCreatingBlessingPage] = useState(false);
  const [blessingPageError, setBlessingPageError] = useState('');
  const [highlightedDay, setHighlightedDay] = useState<{ year: number; month: number; day: number } | null>(null);
  const user = useUserStore((s) => s.user);
  const checkAuth = useUserStore((s) => s.checkAuth);
  const member = useMemberStore((state) => state.member);
  const fetchMember = useMemberStore((s) => s.fetchMember);
  const siteInfo = useSiteStore((s) => s.siteInfo);
  const isReadOnly = useReadOnlyStore((s) => s.isReadOnly);
  const { t, i18n } = useTranslation();
  const router = useRouter();

  // Register add action - navigate to new event page
  useAddAction(() => router.push('/app/calendar/new'));

  const [imageSrc, setImageSrc] = useState('');
  const [offsetY, setOffsetY] = useState(0);
  const [maxOffsetY, setMaxOffsetY] = useState(0);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const cropRef = useRef<HTMLDivElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const [isSmUp, setIsSmUp] = useState(false);
  const truncateName = (name: string, max = 6) =>
    name && name.length > max ? `${name.slice(0, max)}…` : name;
  const truncateResponsive = (name: string, mobileLen: number, desktopLen: number) =>
    truncateName(name, isSmUp ? desktopLen : mobileLen);
  const preloaded = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (imgRef.current) {
      imgRef.current.style.setProperty('--offset-y', `${offsetY}px`);
    }
  }, [offsetY]);

  // Restore selected month from sessionStorage on mount
  useEffect(() => {
    const stored = sessionStorage.getItem(calendarMonthKey);
    if (stored) {
      const [y, m] = stored.split('-').map(Number);
      if (!isNaN(y) && !isNaN(m)) {
        setSelectedDate(new Date(y, m - 1, 1));
      }
    }
  }, []);

  // Persist selected month to sessionStorage whenever it changes
  useEffect(() => {
    const key = `${selectedDate.getFullYear()}-${String(selectedDate.getMonth() + 1).padStart(2, '0')}`;
    sessionStorage.setItem(calendarMonthKey, key);
  }, [selectedDate]);

  // Auto-clear the search-result highlight after a moment, so it reads as a
  // pointer rather than a permanent marker.
  useEffect(() => {
    if (!highlightedDay) return;
    const handle = setTimeout(() => setHighlightedDay(null), 2500);
    return () => clearTimeout(handle);
  }, [highlightedDay]);

  const handleSearchSelect = (event: AnniversaryEvent) => {
    const month = (event as any).originalMonth ?? event.month;
    const day = (event as any).originalDay ?? event.day;
    const storedYear = (event as any).originalYear ?? event.year;

    // For a recurring annual event, the original entry year (e.g. the wedding
    // year itself) isn't the useful jump target - land on the nearest real
    // occurrence (this year, or next year if this year's date already passed).
    let year = storedYear;
    if (event.isAnnual) {
      const today = new Date();
      const thisYearOccurrence = new Date(today.getFullYear(), month, day);
      year = thisYearOccurrence >= new Date(today.getFullYear(), today.getMonth(), today.getDate())
        ? today.getFullYear()
        : today.getFullYear() + 1;
    }

    setSelectedDate(new Date(year, month, 1));
    setHighlightedDay({ year, month, day });
  };

  const fetchEvents = async (y: number, m: number) => {
    setLoading(true);
    try {
      const data = await apiFetch<{ events: AnniversaryEvent[] }>(ApiRoute.SITE_ANNIVERSARIES, {
        queryParams: { year: String(y), month: String(m) },
      });
      setEvents(data.events || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    initFirebase();
    const y = selectedDate.getFullYear();
    const m = selectedDate.getMonth();
    fetchEvents(y, m);
    // also fetch month occurrences (events that happened this month)
    (async () => {
      try {
        const res = await apiFetch<{ items: Array<{ id: string; eventId: string; date: any; images?: string[]; eventName?: string }> }>(
          ApiRoute.SITE_CALENDAR_OCCURRENCES,
          { queryParams: { year: String(y), month: String(m) } }
        );
        setMonthOccs(Array.isArray(res.items) ? res.items : []);
      } catch (e) {
        console.error('[Anniversaries] month occurrences fetch failed', e);
        setMonthOccs([]);
      }
    })();
  }, [selectedDate]);

  // Track breakpoint (Tailwind 'sm': 640px)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mql = window.matchMedia('(min-width: 640px)');
    const set = () => setIsSmUp(mql.matches);
    set();
    mql.addEventListener?.('change', set);
    return () => mql.removeEventListener?.('change', set);
  }, []);

  // Preload event images to reduce perceived lag when opening modal
  useEffect(() => {
    const con: any = (navigator as any).connection;
    const saveData = !!con?.saveData;
    const slow = con?.effectiveType && /^(2g|slow-2g)$/i.test(con.effectiveType);
    if (saveData || slow) return; // respect data saver / very slow connections

    const urls = events
      .map((e) => e.imageUrl || '')
      .filter((u) => u && !preloaded.current.has(u));
    // Cap preloads to a reasonable number
    const toLoad = urls.slice(0, 12);
    toLoad.forEach((u) => {
      const img = new Image();
      img.decoding = 'async';
      img.src = u;
      preloaded.current.add(u);
    });
  }, [events]);

  // Load linked events (formerly occurrences) for the currently selected event
  useEffect(() => {
    const load = async () => {
      if (!selectedEvent) {
        setOccurrences([]);
        return;
      }
      setOccLoading(true);
      setOccError('');
      try {
        const data = await apiFetch<{ events: Array<{ id: string; date: any }> }>(
          ApiRoute.SITE_ANNIVERSARY_EVENTS,
          { pathParams: { anniversaryId: selectedEvent.id } }
        );
        setOccurrences(Array.isArray(data.events) ? data.events : []);
        return true;
      } catch (e) {
        console.error('[Anniversaries] events fetch failed', e);
        setOccError('load');
        throw e;
      } finally {
        setOccLoading(false);
      }
    };
    load();
  }, [selectedEvent?.id]);

  

  // Ensure user session is populated on this route too (not only in app layout)
  useEffect(() => {
    (async () => {
      try {
        await checkAuth();
      } catch (e) {
        console.error('[Anniversaries][debug] checkAuth failed', e);
      }
    })();
  }, [checkAuth]);

  // After user + site are known, fetch member to populate role
  useEffect(() => {
    (async () => {
      const uid = user?.user_id;
      const sid = siteInfo?.id;
      if (!uid || !sid) return;
      try {
        await fetchMember(uid, sid);
      } catch (e) {
        console.error('[Anniversaries][debug] fetchMember failed', e);
      }
    })();
  }, [user?.user_id, siteInfo?.id, fetchMember]);

  const onFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageFile(file);
    const reader = new FileReader();
    reader.onload = () => setImageSrc(reader.result as string);
    reader.readAsDataURL(file);
  };

  const onImageLoad = () => {
    const img = imgRef.current;
    const container = cropRef.current;
    if (!img || !container) return;
    const scaledHeight = (img.naturalHeight * container.offsetWidth) / img.naturalWidth;
    const excess = Math.max(0, scaledHeight - container.offsetHeight);
    setMaxOffsetY(excess);
    setOffsetY(excess / 2);
  };

  const handleCrop = () => {
    const img = imgRef.current;
    const container = cropRef.current;
    if (!img || !container) return;
    const scale = img.naturalWidth / container.offsetWidth;
    const canvas = document.createElement('canvas');
    canvas.width = container.offsetWidth;
    canvas.height = container.offsetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(
      img,
      0,
      offsetY * scale,
      container.offsetWidth * scale,
      container.offsetHeight * scale,
      0,
      0,
      canvas.width,
      canvas.height
    );
    const dataUrl = canvas.toDataURL('image/jpeg');
    canvas.toBlob((blob) => {
      if (!blob) return;
      const fileName = imageFile?.name || 'cropped.jpg';
      const croppedFile = new File([blob], fileName, { type: 'image/jpeg' });
      setImageFile(croppedFile);
    }, 'image/jpeg');
    setForm((prev) => ({ ...prev, imageUrl: dataUrl }));
    setImageSrc(''); // Hide the original image
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      let imageUrl = editEvent?.imageUrl || '';
      if (imageFile) {
        // Ensure Firebase Auth is aligned with the app session before Storage ops
        try {
          await ensureFirebaseSignedIn();
        } catch (e) {
          setError('Failed to authenticate with Firebase');
          throw e instanceof Error ? e : new Error('firebase-auth-failed');
        }
        const currentUser = auth().currentUser;
        if (!currentUser) {
          const err = new Error('Not signed in to Firebase');
          setError(err.message);
          throw err;
        }
        const storage = getStorage();
        const storageRef = ref(
          storage,
          `anniversaries/${currentUser.uid}/${Date.now()}_${imageFile.name}`
        );
        await uploadBytes(storageRef, imageFile, {
          cacheControl: 'public, max-age=31536000, immutable',
        });
        imageUrl = await getDownloadURL(storageRef);
      }

      const payload = { ...form, imageUrl };
      if (editEvent) {
        await apiFetch<void>(ApiRoute.SITE_ANNIVERSARY_BY_ID, {
          pathParams: { anniversaryId: editEvent.id },
          method: 'PUT',
          body: payload,
        });
      } else {
        await apiFetch<void>(ApiRoute.SITE_ANNIVERSARIES, {
          method: 'POST',
          body: payload,
        });
      }
      setForm({ name: '', description: '', date: '', type: 'birthday', isAnnual: true, imageUrl: '', useHebrew: false });
      setImageFile(null);
      setEditEvent(null);
      setIsModalOpen(false);
      setImageSrc('');
      fetchEvents(selectedDate.getFullYear(), selectedDate.getMonth());
    } catch (err) {
      setError(refusedLanguageText(err, t) ?? (err instanceof Error ? err.message : 'Failed to save'));
    } finally {
      setSaving(false);
    }
  };

  const handleCreateBlessingPage = async () => {
    if (!selectedEvent) return;
    setCreatingBlessingPage(true);
    setBlessingPageError('');
    try {
      // Call API to create blessing page
      const { blessingPage } = await apiFetch<{ blessingPage: { year?: number; slug: string } }>(
        ApiRoute.SITE_ANNIVERSARY_BLESSING_PAGES,
        {
          pathParams: { anniversaryId: selectedEvent.id },
          method: 'POST',
          body: selectedEvent.type === 'death' ? {} : { year: new Date().getFullYear() },
        }
      );

      // Update selected event to include the new blessing page
      setSelectedEvent({
        ...selectedEvent,
        blessingPages: selectedEvent.type === 'death'
          ? [
              { year: blessingPage.year, slug: blessingPage.slug },
              ...((selectedEvent.blessingPages || []).filter((bp: any) => bp.slug !== blessingPage.slug))
            ]
          : [
              ...(selectedEvent.blessingPages || []),
              { year: blessingPage.year, slug: blessingPage.slug }
            ]
      } as any);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create blessing page';
      setBlessingPageError(msg);
    } finally {
      setCreatingBlessingPage(false);
    }
  };

  const handleCopyBlessingPageLink = (slug: string) => {
    const link = `${window.location.origin}/public/memorial/${slug}`;
    navigator.clipboard.writeText(link);
  };

  const openConfirmDelete = (event: AnniversaryEvent) => {
    setDeleteTarget(event);
    setDeleteError('');
    setConfirmOpen(true);
  };

  const handleConfirmDelete = async (): Promise<void> => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await apiFetch<void>(ApiRoute.SITE_ANNIVERSARY_BY_ID, {
        pathParams: { anniversaryId: deleteTarget.id },
        method: 'DELETE',
      });
      setConfirmOpen(false);
      setDeleteTarget(null);
      setSelectedEvent(null);
      fetchEvents(selectedDate.getFullYear(), selectedDate.getMonth());
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to delete';
      setDeleteError(msg);
      // Rethrow so callers can handle (e.g., toast)
      throw err;
    } finally {
      setDeleting(false);
    }
  };

  const year = selectedDate.getFullYear();
  const month = selectedDate.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const eventsThisMonth = events.filter((ev) => ev.month === month);
  const today = new Date();

  const prevMonthDate = new Date(year, month, 0);
  const daysInPrevMonth = prevMonthDate.getDate();
  const prevMonth = prevMonthDate.getMonth();
  const prevYear = prevMonthDate.getFullYear();
  const nextMonthDate = new Date(year, month + 1, 1);
  const nextMonth = nextMonthDate.getMonth();
  const nextYear = nextMonthDate.getFullYear();
  const totalCells = Math.ceil((firstDay + daysInMonth) / 7) * 7;

  const dayCells = [];
  for (let i = 0; i < totalCells; i++) {
    let cellDay;
    let cellMonth = month;
    let cellYear = year;
    let isCurrentMonth = true;

    if (i < firstDay) {
      cellDay = daysInPrevMonth - firstDay + i + 1;
      cellMonth = prevMonth;
      cellYear = prevYear;
      isCurrentMonth = false;
    } else if (i >= firstDay + daysInMonth) {
      cellDay = i - (firstDay + daysInMonth) + 1;
      cellMonth = nextMonth;
      cellYear = nextYear;
      isCurrentMonth = false;
    } else {
      cellDay = i - firstDay + 1;
    }

    const baseDayEvents = events.filter(
      (ev) => ev.month === cellMonth && ev.day === cellDay
    );
    const dayOccs = monthOccs.filter((occ) => {
      const d = occ.date as any;
      const sec = d?._seconds ?? d?.seconds;
      const js = typeof sec === 'number' ? new Date(sec * 1000) : (d?.toDate ? d.toDate() : new Date(d));
      return js.getFullYear() === cellYear && js.getMonth() === cellMonth && js.getDate() === cellDay;
    });
    const occEventIds = new Set(dayOccs.map((occ) => occ.eventId));
    const dayEvents = baseDayEvents.filter((ev) => !occEventIds.has(ev.id));
    const totalItems = dayEvents.length + dayOccs.length;
    const hasUniqueOccurrence = totalItems === 1 && dayEvents.length === 0 && dayOccs.length === 1;
    const showOccurrenceChips = dayOccs.length > 0 && !hasUniqueOccurrence;
    const isToday =
      cellDay === today.getDate() &&
      cellMonth === today.getMonth() &&
      cellYear === today.getFullYear();
    const isSearchHighlighted =
      !!highlightedDay &&
      cellDay === highlightedDay.day &&
      cellMonth === highlightedDay.month &&
      cellYear === highlightedDay.year;

    dayCells.push(
      <div
        key={`${cellYear}-${cellMonth}-${cellDay}`}
        className={`border p-1 sm:p-2 h-24 sm:h-32 rounded-xl shadow-md transition-colors relative overflow-hidden ${
          isCurrentMonth ? 'hover:bg-emerald-50' : 'text-gray-400 bg-gray-50'
        } ${isToday ? 'ring-2 ring-emerald-500' : ''} ${isSearchHighlighted ? 'ring-4 ring-amber-400 animate-pulse' : ''}`}
        dir={i18n.dir()}
      >
        <div
          className={`absolute top-1 left-0 right-0 px-1 pointer-events-none flex items-center gap-2`}
          dir={i18n.dir()}
        >
          <span className={`font-bold text-sm flex-shrink-0 ${isToday ? styles.todayNumber : ''}`}>{cellDay}</span>
          {totalItems === 1 && dayEvents.length === 1 && (
            <span className="text-[10px] sm:text-[11px] whitespace-nowrap opacity-70 overflow-hidden text-ellipsis">
              {dayEvents[0].name}
            </span>
          )}
        </div>
        {/* same-day occurrences (actual celebrations) — show small chips near the top */}
        {showOccurrenceChips && (
          <div className={`mt-5 flex flex-col gap-1 ${isCurrentMonth ? '' : 'opacity-50'}`}>
            {dayOccs.map((occ) => {
              const ev = events.find((e) => e.id === occ.eventId);
              const label = occ.eventName || ev?.name || 'Event';
              return (
                <a
                  key={occ.id}
                  href={getPath(AppRoute.APP_ANNIVERSARY_EVENT, { id: occ.eventId, eventId: occ.id })}
                  className="bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded text-[10px] sm:text-xs"
                >
                  {label}
                </a>
              );
            })}
          </div>
        )}
        {/* If more than one item (anniversary + occurrences), show text chips (no image) —
            except the exactly-2-plain-events case, which gets a side-by-side photo collage. */}
        {totalItems > 1 ? (
          dayEvents.length === 2 && dayOccs.length === 0 ? (
            <div className={`mt-4 sm:mt-6 flex flex-row gap-1 h-16 sm:h-20 ${isCurrentMonth ? '' : 'opacity-50'}`}>
              {dayEvents.map((ev) => {
                const fallbackImages = Array.isArray((ev as unknown as { images?: string[] })?.images)
                  ? (ev as unknown as { images?: string[] }).images
                  : [];
                const imageUrl = ev.imageUrl || fallbackImages[0];
                const firstName = ev.name?.trim().split(/\s+/)[0] || ev.name;
                return (
                  <div
                    key={ev.id}
                    onClick={async () => {
                      // Fetch full event details including blessing pages
                      try {
                        const { event } = await apiFetch<{ event: AnniversaryEvent }>(ApiRoute.SITE_ANNIVERSARY_BY_ID, {
                          pathParams: { anniversaryId: ev.id },
                        });
                        setSelectedEvent(event);
                      } catch (err) {
                        console.error('Failed to fetch event details:', err);
                        setSelectedEvent(ev);
                      }
                    }}
                    className="flex-1 min-w-0 h-full cursor-pointer rounded overflow-hidden flex flex-col"
                  >
                    {imageUrl ? (
                      <>
                        <span
                          className={`${styles.nameMobile} text-[8px] sm:text-[9px] text-center leading-tight truncate px-0.5`}
                        >
                          {truncateResponsive(firstName, 6, 16)}
                        </span>
                        <img src={imageUrl} alt="" className="w-full flex-1 min-h-0 object-cover rounded" />
                      </>
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-blue-100 text-blue-800 rounded text-center px-0.5">
                        <span className={`${styles.nameMobile} text-[9px] sm:text-[10px]`}>
                          {truncateResponsive(ev.name, 6, 16)}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className={`mt-4 sm:mt-6 flex flex-col gap-1 ${isCurrentMonth ? '' : 'opacity-50'}`}>
              {dayEvents.map((ev) => (
                <div
                  key={ev.id}
                  onClick={async () => {
                    // Fetch full event details including blessing pages
                    try {
                      const { event } = await apiFetch<{ event: AnniversaryEvent }>(ApiRoute.SITE_ANNIVERSARY_BY_ID, {
                        pathParams: { anniversaryId: ev.id },
                      });
                      setSelectedEvent(event);
                    } catch (err) {
                      console.error('Failed to fetch event details:', err);
                      setSelectedEvent(ev);
                    }
                  }}
                  className="bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded cursor-pointer text-[10px] sm:text-xs"
                >
                  <span className={styles.nameMobile}>{truncateResponsive(ev.name, 6, 16)}</span>
                </div>
              ))}
            </div>
          )
        ) : (
          (() => {
            const renderEventCard = (
              ev: AnniversaryEvent,
              key: string | number,
              imageOverride?: string
            ) => {
              const fallbackImages = Array.isArray((ev as unknown as { images?: string[] })?.images)
                ? (ev as unknown as { images?: string[] }).images
                : [];
              const imageUrl = imageOverride || ev.imageUrl || fallbackImages[0];
              return (
                <div
                  key={key}
                onClick={async () => {
                  // Fetch full event details including blessing pages
                  try {
                    const { event } = await apiFetch<{ event: AnniversaryEvent }>(ApiRoute.SITE_ANNIVERSARY_BY_ID, {
                      pathParams: { anniversaryId: ev.id },
                    });
                    setSelectedEvent(event);
                  } catch (err) {
                    console.error('Failed to fetch event details:', err);
                    setSelectedEvent(ev);
                  }
                  }}
                  className={`mt-6 sm:mt-7 flex flex-col items-center gap-1 text-xs cursor-pointer ${
                  imageUrl ? 'p-0 bg-transparent' : 'bg-blue-100 text-blue-800 px-2 py-1 rounded-full'
                } ${isCurrentMonth ? '' : 'opacity-50'}`}
                >
                {imageUrl ? (
                  <img
                    src={imageUrl}
                    alt=""
                    className={styles.eventThumbnail}
                    loading="lazy"
                    decoding="async"
                  />
                ) : (
                  <span className={styles.nameMobile}>{truncateResponsive(ev.name, 6, 16)}</span>
                )}
              </div>
            );
            };

            if (dayEvents.length === 1) {
              const ev = dayEvents[0];
              return (
                renderEventCard(ev, ev.id)
              );
            }
            if (hasUniqueOccurrence) {
              const occ = dayOccs[0];
              const ev = events.find((e) => e.id === occ.eventId);
              const label = occ.eventName || ev?.name || 'Event';
              if (!ev) {
                return (
                  <a
                    key={occ.id}
                    href={getPath(AppRoute.APP_ANNIVERSARY_EVENT, { id: occ.eventId, eventId: occ.id })}
                    className={`mt-6 sm:mt-7 bg-emerald-100 text-emerald-800 px-2 py-1 rounded-full text-xs ${
                      isCurrentMonth ? '' : 'opacity-50'
                    }`}
                  >
                    {label}
                  </a>
                );
              }
              const imageOverride = Array.isArray(occ.images) ? occ.images[0] : undefined;
              return renderEventCard(ev, occ.id, imageOverride);
            }
            return null;
          })()
        )}
      </div>
    );
  }

  const handlePrevMonth = () => {
    setSelectedDate(new Date(year, month - 1, 1));
  };

  const handleNextMonth = () => {
    setSelectedDate(new Date(year, month + 1, 1));
  };

  const handlePrevYear = () => {
    setSelectedDate(new Date(year - 1, month, 1));
  };

  const handleNextYear = () => {
    setSelectedDate(new Date(year + 1, month, 1));
  };

  const handleToday = () => {
    const now = new Date();
    setSelectedDate(new Date(now.getFullYear(), now.getMonth(), 1));
  };

  const onGridTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const onGridTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    if (!start) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    // Horizontal swipe with limited vertical movement
    if (Math.abs(dx) > 50 && Math.abs(dy) < 40) {
      if (dx < 0) handleNextMonth();
      else handlePrevMonth();
    }
    touchStartRef.current = null;
  };

  return (
    <div className="container mx-auto px-2 py-2 sm:px-4 sm:py-4">
      <h1 className="text-2xl font-bold mb-2 sm:mb-4">{t('familyCalendar')}</h1>
      <div className="mb-3 sm:mb-4 flex items-center justify-center gap-2">
        <EventSearchBox onSelect={handleSearchSelect} />
        <Button
          aria-label={t('calendarPrevYear') as string}
          onClick={handlePrevYear}
          className="px-3 py-2 rounded-full"
        >
          <ChevronsLeft className={styles.yearNavIcon} size={16} aria-hidden="true" />
        </Button>
        <Button
          aria-label={t('calendarPrevMonth') as string}
          onClick={handlePrevMonth}
          className="px-3 py-2 rounded-full"
        >
          <span className={styles.monthNavArrow + ' ' + styles.monthNavPrev} aria-hidden="true" />
        </Button>
        <input
          type="month"
          value={`${year}-${String(month + 1).padStart(2, '0')}`}
          onChange={(e) => {
            const [y, m] = e.target.value.split('-').map(Number);
            setSelectedDate(new Date(y, m - 1, 1));
          }}
          className="border rounded px-3 py-2"
        />
        <Button
          aria-label={t('calendarNextMonth') as string}
          onClick={handleNextMonth}
          className="px-3 py-2 rounded-full"
        >
          <span className={styles.monthNavArrow + ' ' + styles.monthNavNext} aria-hidden="true" />
        </Button>
        <Button
          aria-label={t('calendarNextYear') as string}
          onClick={handleNextYear}
          className="px-3 py-2 rounded-full"
        >
          <ChevronsRight className={styles.yearNavIcon} size={16} aria-hidden="true" />
        </Button>
        <Button
          aria-label="Today"
          onClick={handleToday}
          className="ml-1 text-xs sm:text-sm"
        >
          {t('today')}
        </Button>
      </div>
      {loading ? (
        <div>{t('loading')}</div>
      ) : (
        <>
          {eventsThisMonth.length === 0 && (
            <div className="mb-2">{t('noEventsThisMonth')}</div>
          )}
          <div
            className="grid grid-cols-7 gap-1 sm:gap-2 mb-6 sm:mb-8 text-center p-2 sm:p-4 rounded-lg bg-gradient-to-b from-slate-50 to-slate-200"
            onTouchStart={onGridTouchStart}
            onTouchEnd={onGridTouchEnd}
          >
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="font-semibold text-lg">
                {d}
              </div>
            ))}
            {dayCells}
          </div>
        </>
      )}

      <AddFab
        ariaLabel={t('add') as string}
        onClick={() => {
      setForm({ name: '', description: '', date: '', type: 'birthday', isAnnual: true, imageUrl: '', useHebrew: false });
          setEditEvent(null);
          setImageFile(null);
          setImageSrc('');
          setIsModalOpen(true);
        }}
      />

      <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)}>
        <EventFormContent
          editEvent={editEvent}
          onSuccess={() => {
            setIsModalOpen(false);
            setEditEvent(null);
            setImageFile(null);
            setImageSrc('');
            fetchEvents(selectedDate.getFullYear(), selectedDate.getMonth());
          }}
          onViewSimilarEvent={(event) => {
            setIsModalOpen(false);
            setEditEvent(null);
            setImageFile(null);
            setImageSrc('');
            handleSearchSelect(event);
          }}
        />
      </Modal>

      <Modal isOpen={!!selectedEvent} onClose={() => setSelectedEvent(null)}>
        {selectedEvent && (
          <div className="space-y-2">
            <h2 className="text-xl font-semibold">{selectedEvent.name}</h2>
            {selectedEvent.imageUrl && (
              <img
                src={selectedEvent.imageUrl}
                alt=""
                className="mb-2 max-h-60 w-full object-cover"
                loading="eager"
                decoding="async"
              />
            )}
            <div>
              {t('date')}: {formatEventDate(selectedEvent)}
            </div>
            {selectedEvent.hebrewDate && (
              <div>
                {t('hebrewDate')}: {selectedEvent.hebrewDate}
              </div>
            )}
            <div>
              {t('type')}: {t(selectedEvent.type)}
            </div>
            {selectedEvent.description && (
              <div>
                {t('description')}: {selectedEvent.description}
              </div>
            )}
            {/* Add event and linked items on a single row */}
            <div className="flex flex-wrap items-center gap-2 pt-2">
              {!isReadOnly && (
                <button
                  onClick={() => router.push(getPath(AppRoute.APP_ANNIVERSARY_EVENT_NEW, { id: selectedEvent.id }))}
                  className="px-3 py-1 bg-primary text-white rounded"
                >
                  {t('addEvent')}
                </button>
              )}
              {(() => {
                const currentYear = new Date().getFullYear();
                const blessingPages = (selectedEvent as any).blessingPages || [];
                // Death events use one standing page; other events stay pinned to the selected year.
                const blessingPage = selectedEvent.type === 'death'
                  ? blessingPages[0]
                  : blessingPages.find((bp: any) => bp.year === currentYear);

                const isMemorial = selectedEvent.type === 'death';

                if (blessingPage) {
                  return (
                    <div className="flex items-center gap-2 px-3 py-1 bg-secondary/10 rounded">
                      <span className="text-sm">{t(isMemorial ? 'memorialPage' : 'blessingPage')}:</span>
                      <button
                        onClick={() => handleCopyBlessingPageLink(blessingPage.slug)}
                        className="px-2 py-0.5 bg-primary text-white text-xs rounded hover:opacity-90"
                      >
                        {t('copy')}
                      </button>
                      <a
                        href={`/app/blessing/${blessingPage.slug}`}
                        className="px-2 py-0.5 bg-primary text-white text-xs rounded hover:opacity-90"
                      >
                        {t('visit')}
                      </a>
                    </div>
                  );
                } else if (isReadOnly) {
                  return null;
                } else {
                  return (
                    <button
                      onClick={handleCreateBlessingPage}
                      disabled={creatingBlessingPage}
                      className="px-3 py-1 bg-primary text-white rounded disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {creatingBlessingPage ? t('creating') : t(isMemorial ? 'createMemorialPage' : 'createBlessingPage')}
                    </button>
                  );
                }
              })()}
              {occurrences.map((occ) => {
                const d = (occ.date as any);
                const sec = d?._seconds ?? d?.seconds;
                const jsDate = typeof sec === 'number' ? new Date(sec * 1000) : (d?.toDate ? d.toDate() : new Date(d));
                const yearText = jsDate instanceof Date && !isNaN(jsDate.getTime()) ? jsDate.getFullYear() : '';
                return (
                  <a
                    key={occ.id}
                    href={getPath(AppRoute.APP_ANNIVERSARY_EVENT, { id: selectedEvent.id, eventId: occ.id })}
                    className="px-3 py-1 bg-primary text-white rounded text-sm"
                  >
                    {String(yearText)}
                  </a>
                );
              })}
            </div>
            {!isReadOnly && (user?.user_id === selectedEvent.ownerId || member?.role === 'admin') && (
              <div className="flex gap-2 pt-2">
                <button
                  onClick={() => {
                    // selectedEvent can be a Hebrew-tracked event's *display* object, with
                    // month/day/year overwritten to whichever occurrence is being shown for
                    // the queried month - not its true stored date (see AnniversaryEvent's
                    // originalDate/... doc comment). Must prefer the original* fields here,
                    // same as EventFormContent's own pre-fill, or this edit path re-saves
                    // the wrong date as if it were the original (famcircle#120's class of bug,
                    // fixed once already for EventFormContent by 6e0af29 but missed here).
                    const year = (selectedEvent as any).originalYear ?? selectedEvent.year;
                    const month = (selectedEvent as any).originalMonth ?? selectedEvent.month;
                    const day = (selectedEvent as any).originalDay ?? selectedEvent.day;
                    setForm({
                      name: selectedEvent.name,
                      description: selectedEvent.description || '',
                      date: `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
                      type: selectedEvent.type,
                      isAnnual: selectedEvent.isAnnual,
                      imageUrl: '',
                      useHebrew: Boolean((selectedEvent as any).useHebrew),
                    });
                    setEditEvent(selectedEvent);
                    setImageFile(null);
                    setImageSrc('');
                    setSelectedEvent(null);
                    setIsModalOpen(true);
                  }}
                  className="px-3 py-1 bg-primary text-white rounded"
                >
                  {t('edit')}
                </button>
                <button
                  onClick={() => openConfirmDelete(selectedEvent)}
                  className="px-3 py-1 bg-red-500 text-white rounded"
                >
                  {t('delete')}
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>
      <ConfirmDialog
        isOpen={confirmOpen}
        title={t('deleteEventTitle', { defaultValue: 'Delete event?' })}
        message={
          deleteTarget
            ? t('deleteEventMessage', {
                defaultValue: '{{name}} — {{date}}',
                name: deleteTarget.name,
                date: `${deleteTarget.day}/${deleteTarget.month + 1}/${deleteTarget.year}`,
              })
            : ''
        }
        confirmLabel={t('delete', { defaultValue: 'Delete' })}
        cancelLabel={t('cancel', { defaultValue: 'Cancel' })}
        destructive
        loading={deleting}
        error={deleteError}
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          if (deleting) return;
          setConfirmOpen(false);
          setDeleteTarget(null);
          setDeleteError('');
        }}
      />
    </div>
  );
}
