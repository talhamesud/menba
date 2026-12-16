import React, { useState } from 'react';
import type { Note } from '../types/models';
import { MonthlyCalendar } from './MonthlyCalendar';

interface DashboardCalendarWidgetProps {
  notes: Note[];
}

export const DashboardCalendarWidget: React.FC<DashboardCalendarWidgetProps> = ({ notes }) => {
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);

  return (
    <section aria-labelledby="calendar-widget-heading">
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <MonthlyCalendar
          notes={notes}
          selectedDateKey={selectedDateKey}
          onSelectDate={(dateKey) =>
            setSelectedDateKey((prev) => (prev === dateKey ? null : dateKey))
          }
          headingId="calendar-widget-heading"
          showDateSummaryFooter
        />
      </div>
    </section>
  );
};
