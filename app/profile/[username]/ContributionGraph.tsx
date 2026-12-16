"use client";

import { useRef } from "react";
import { Activity } from "lucide-react";

const dayMs = 86_400_000;

const colors = ["#24242c", "#104638", "#087958", "#10b981", "#6ee7b7"];
const labels = ["0", "1", "2–3", "4–6", "7+"];
const month = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" });
const date = new Intl.DateTimeFormat("en", { dateStyle: "full", timeZone: "UTC" });

export default function ContributionGraph({ start, end, counts, incomplete }: {
  start: Date; end: Date; counts: Record<string, number>; incomplete: boolean;
}) {
  const tooltip = useRef<HTMLOutputElement>(null);
  const startTime = start.getTime();
  const endTime = end.getTime();
  const firstMonday = startTime - ((start.getUTCDay() + 6) % 7) * dayMs;
  const weeks = Math.floor((endTime - firstMonday) / (7 * dayMs)) + 1;
  const days = Array.from({ length: Math.round((endTime - startTime) / dayMs) + 1 }, (_, index) => {
    const time = startTime + index * dayMs;
    const day = new Date(time);
    const key = day.toISOString().slice(0, 10);
    const count = counts[key] ?? 0;
    const offset = Math.round((time - firstMonday) / dayMs);
    return { day, key, count, column: Math.floor(offset / 7), row: offset % 7 };
  });
  const total = days.reduce((sum, { count }) => sum + count, 0);
  const heading = `${total.toLocaleString("en")} ${total === 1 ? "contribution" : "contributions"} in the last year`;
  const step = 13;
  const left = 30;
  const width = left + weeks * step;
  const monthMarkers = days.filter(({ day, column }, index) =>
    day.getUTCDate() === 1 && column < weeks - 1 || index === 0 && start.getUTCDate() < 18);

  function showDay(index: number) {
    const current = days[index];
    if (!current || !tooltip.current) return;
    tooltip.current.textContent = current.count + (current.count === 1 ? " contribution" : " contributions") + " · " + date.format(current.day);
    tooltip.current.hidden = false;
  }
  function clearDay() {
    if (tooltip.current) tooltip.current.hidden = true;
  }

  return (
    <section className="builder-activity" aria-labelledby="builder-activity-heading">
      <div className="builder-section-heading">
        <Activity size={18} aria-hidden="true" />
        <h2 id="builder-activity-heading">{heading}</h2>
      </div>
      {incomplete && <p className="muted">Some contribution data is temporarily unavailable.</p>}
      <output className="day-tooltip" ref={tooltip} hidden />
      <div className="builder-graph-scroll" role="region" aria-label="Contribution calendar"
        onPointerLeave={clearDay} onBlur={clearDay}
        onKeyDown={event=>{
          if (event.key === "Escape") clearDay();
          const delta = {ArrowLeft:-7,ArrowRight:7,ArrowDown:1,ArrowUp:-1}[event.key];
          if (!delta || !(event.target instanceof SVGRectElement)) return;
          event.preventDefault();
          const next = Number(event.target.dataset.index)+delta;
          event.currentTarget.querySelector<SVGRectElement>('rect[data-index="'+next+'"]')?.focus();
        }}>
        <svg viewBox={`0 0 ${width} 113`} role="img" aria-label={`${heading}, from ${date.format(start)} to ${date.format(end)}, UTC`}>
          {monthMarkers.map(({ key, day, column }) => (
            <text key={key} x={left + column * step} y="12">{month.format(day)}</text>
          ))}
          {["Mon", "Wed", "Fri"].map((label, index) => (
            <text key={label} x="0" y={31 + index * 2 * step}>{label}</text>
          ))}
          {days.map(({ key, day, count, column, row },index) => (
            <rect key={key} data-index={index} tabIndex={index===days.length-1 ? 0 : -1}
              onFocus={()=>showDay(index)} onPointerEnter={()=>showDay(index)} onClick={()=>showDay(index)}
              aria-label={date.format(day)+": "+count} x={left + column * step} y={22 + row * step}
              width="10" height="10" rx="2" fill={colors[count === 0 ? 0 : count === 1 ? 1 : count < 4 ? 2 : count < 7 ? 3 : 4]}>
            </rect>
          ))}
        </svg>
      </div>
      <div className="builder-graph-footer">
        <span>Systems, feedback, and stars · UTC</span>
        <div className="builder-graph-legend">
          <span>Less</span>
          {colors.map((color, index) => <span key={color} className="builder-graph-key" style={{ backgroundColor: color }}
            title={labels[index] + " contributions"} aria-label={labels[index] + " contributions"} />)}
          <span>More</span>
        </div>
      </div>
    </section>
  );
}
