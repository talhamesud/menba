import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';
import type { Note } from '../types/models';
import {
  formatCalendarMonthYear,
  formatLocalDateLong,
  parseLocalDateKey,
  toLocalDateKey,
} from '../utils/formatters';

interface MonthlyCalendarProps {
  notes: Note[];
  selectedDateKey?: string | null;
  onSelectDate: (dateKey: string) => void;
  onClearDate?: () => void;
  onClose?: () => void;
  headingId?: string;
  showDateSummaryFooter?: boolean;
}

const WEEKDAY_LABELS = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'] as const;

function buildDateKey(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export const MonthlyCalendar: React.FC<MonthlyCalendarProps> = ({
  notes,
  selectedDateKey = null,
  onSelectDate,
  onClearDate,
  onClose,
  headingId = 'calendar-heading',
  showDateSummaryFooter = false,
}) => {
  const [todayKey, setTodayKey] = useState<string>(() => toLocalDateKey(new Date()));

  const [viewMonth, setViewMonth] = useState<{ year: number; month: number }>(() => {
    const initial = (selectedDateKey ? parseLocalDateKey(selectedDateKey) : null) ?? new Date();
    return { year: initial.getFullYear(), month: initial.getMonth() };
  });

  // Keep "today" synced automatically with the user's local date (midnight rollover & tab resume)
  useEffect(() => {
    let midnightTimer: number | undefined;

    const syncToday = () => {
      const freshKey = toLocalDateKey(new Date());
      setTodayKey((prevKey) => {
        if (prevKey === freshKey) return prevKey;
        const freshDate = parseLocalDateKey(freshKey);
        if (freshDate) {
          setViewMonth((prevMonth) => {
            const prevToday = parseLocalDateKey(prevKey);
            if (
              prevToday &&
              prevMonth.year === prevToday.getFullYear() &&
              prevMonth.month === prevToday.getMonth()
            ) {
              return { year: freshDate.getFullYear(), month: freshDate.getMonth() };
            }
            return prevMonth;
          });
        }
        return freshKey;
      });
    };

    const scheduleNextMidnight = () => {
      const now = new Date();
      const nextMidnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
        0,
        0,
        1,
      );
      const msUntilMidnight = Math.max(1000, nextMidnight.getTime() - now.getTime());
      midnightTimer = window.setTimeout(() => {
        syncToday();
        scheduleNextMidnight();
      }, msUntilMidnight);
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        syncToday();
      }
    };

    scheduleNextMidnight();
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      if (midnightTimer !== undefined) {
        window.clearTimeout(midnightTimer);
      }
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, []);

  // Count notes strictly by local creation date (createdAt), never updatedAt
  const noteCountByCreatedDate = useMemo(() => {
    const counts = new Map<string, number>();
    for (const note of notes) {
      const key = toLocalDateKey(note.createdAt);
      if (!key) continue;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [notes]);

  const todayDate = useMemo(() => parseLocalDateKey(todayKey) ?? new Date(), [todayKey]);

  const isViewingCurrentMonth =
    viewMonth.year === todayDate.getFullYear() && viewMonth.month === todayDate.getMonth();

  const { leadingEmptyCount, daysInMonth } = useMemo(() => {
    const firstDayJs = new Date(viewMonth.year, viewMonth.month, 1).getDay();
    const leading = (firstDayJs + 6) % 7; // Monday-first offset (Pzt=0 .. Paz=6)
    const totalDays = new Date(viewMonth.year, viewMonth.month + 1, 0).getDate();
    return { leadingEmptyCount: leading, daysInMonth: totalDays };
  }, [viewMonth.year, viewMonth.month]);

  const changeMonth = (delta: -1 | 1) => {
    const target = new Date(viewMonth.year, viewMonth.month + delta, 1);
    setViewMonth({ year: target.getFullYear(), month: target.getMonth() });
  };

  const handleGoToCurrentMonth = () => {
    const freshToday = toLocalDateKey(new Date());
    const freshDate = parseLocalDateKey(freshToday) ?? new Date();
    setTodayKey(freshToday);
    setViewMonth({ year: freshDate.getFullYear(), month: freshDate.getMonth() });
  };

  const monthTitle = useMemo(() => {
    return formatCalendarMonthYear(viewMonth.year, viewMonth.month);
  }, [viewMonth.year, viewMonth.month]);

  return (
    <div>
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2 min-w-0">
          <CalendarIcon className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
          <h3
            id={headingId}
            className="font-display text-[15px] font-semibold text-[var(--text-primary)] truncate"
          >
            {monthTitle}
          </h3>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!isViewingCurrentMonth && (
            <button
              type="button"
              onClick={handleGoToCurrentMonth}
              className="mr-0.5 rounded-md px-2 py-1 text-[11.5px] font-medium text-[var(--accent-text)] hover:bg-[var(--accent-soft)] transition-colors"
            >
              Bugün
            </button>
          )}
          <button
            type="button"
            onClick={() => changeMonth(-1)}
            aria-label="Önceki ay"
            title="Önceki ay"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => changeMonth(1)}
            aria-label="Sonraki ay"
            title="Sonraki ay"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Takvimi kapat"
              title="Kapat"
              className="ml-0.5 flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Weekday Headers (Monday-first, Turkish) */}
      <div className="mt-3 grid grid-cols-7 text-center">
        {WEEKDAY_LABELS.map((label) => (
          <span
            key={label}
            className="py-1 text-[11px] font-medium text-[var(--text-muted)] select-none"
          >
            {label}
          </span>
        ))}
      </div>

      {/* Calendar Days Grid */}
      <div className="mt-1 grid grid-cols-7 gap-y-0.5 text-center">
        {Array.from({ length: leadingEmptyCount }).map((_, idx) => (
          <div key={`empty-${idx}`} aria-hidden="true" className="min-h-[44px]" />
        ))}

        {Array.from({ length: daysInMonth }, (_, idx) => {
          const day = idx + 1;
          const dateKey = buildDateKey(viewMonth.year, viewMonth.month, day);
          const noteCount = noteCountByCreatedDate.get(dateKey) ?? 0;
          const isToday = dateKey === todayKey;
          const isSelected = dateKey === selectedDateKey;
          const dotCount = Math.min(noteCount, 3);

          const fullLabel = formatLocalDateLong(dateKey);
          const ariaLabel =
            noteCount > 0
              ? `${fullLabel}, ${noteCount} not oluşturuldu`
              : fullLabel;

          return (
            <button
              key={dateKey}
              type="button"
              onClick={() => onSelectDate(dateKey)}
              aria-label={ariaLabel}
              aria-pressed={isSelected}
              aria-current={isToday ? 'date' : undefined}
              title={noteCount > 0 ? `${noteCount} not oluşturuldu` : undefined}
              className="group flex min-h-[44px] w-full flex-col items-center justify-center py-1 rounded-lg focus-visible:outline-2"
            >
              <span className="flex h-8 w-full items-center justify-center">
                {isToday && isSelected ? (
                  <span className="inline-flex h-8 w-[36px] shrink-0 items-center justify-center rounded-full border-2 border-[var(--accent-primary)] bg-[var(--accent-soft)]">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[var(--accent-primary)] text-[var(--accent-on-primary)] text-[12px] font-semibold leading-none tabular-nums">
                      {day}
                    </span>
                  </span>
                ) : isToday ? (
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent-primary)] text-[var(--accent-on-primary)] text-[12.5px] font-semibold leading-none tabular-nums hover:bg-[var(--accent-hover)] transition-colors">
                    {day}
                  </span>
                ) : isSelected ? (
                  <span className="inline-flex h-[30px] w-[34px] shrink-0 items-center justify-center rounded-full border-2 border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)] text-[12.5px] font-semibold leading-none tabular-nums transition-colors">
                    {day}
                  </span>
                ) : (
                  <span
                    className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[12.5px] leading-none tabular-nums transition-colors ${
                      noteCount > 0
                        ? 'font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                        : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    {day}
                  </span>
                )}
              </span>

              <span
                aria-hidden="true"
                className="mt-0.5 flex h-1.5 items-center justify-center gap-0.5"
              >
                {dotCount > 0 &&
                  Array.from({ length: dotCount }).map((_, dotIdx) => (
                    <span
                      key={dotIdx}
                      className={`h-1 w-1 rounded-full ${
                        isToday || isSelected
                          ? 'bg-[var(--accent-primary)]'
                          : 'bg-[var(--accent-primary)]/75'
                      }`}
                    />
                  ))}
              </span>
            </button>
          );
        })}
      </div>

      {selectedDateKey && onClearDate && (
        <div className="mt-2.5 pt-2.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
          <span className="text-[12px] font-medium text-[var(--text-secondary)] truncate">
            {formatLocalDateLong(selectedDateKey)}
          </span>
          <button
            type="button"
            onClick={onClearDate}
            className="text-[12px] font-medium text-[var(--accent-text)] hover:underline whitespace-nowrap shrink-0"
          >
            Filtreyi temizle
          </button>
        </div>
      )}

      {showDateSummaryFooter && selectedDateKey && !onClearDate && (() => {
        const selectedDateLabel = formatLocalDateLong(selectedDateKey);
        const selectedDateNoteCount = noteCountByCreatedDate.get(selectedDateKey) ?? 0;

        return (
          <div
            aria-live="polite"
            className="mt-2.5 pt-2.5 border-t border-[var(--border-subtle)] flex items-center gap-2 text-[12px] leading-snug"
          >
            {selectedDateNoteCount > 0 ? (
              <p className="text-[var(--text-secondary)] min-w-0">
                <span className="font-medium text-[var(--text-primary)]">
                  {selectedDateLabel}
                </span>
                {' – Eklenen not sayısı: '}
                <span className="font-semibold text-[var(--accent-text)] tabular-nums">
                  {selectedDateNoteCount}
                </span>
              </p>
            ) : (
              <p className="flex items-center gap-1.5 text-[var(--text-secondary)] min-w-0">
                <AlertCircle
                  aria-hidden="true"
                  className="h-3.5 w-3.5 shrink-0 text-[var(--status-warning)]"
                />
                <span>Bugüne dair eklenen not yok</span>
              </p>
            )}
          </div>
        );
      })()}
    </div>
  );
};
