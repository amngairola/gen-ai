/**
 * Deterministic Date & Time Intelligence for Pragya AI.
 * Resolves natural language date expressions to precise UTC ranges.
 * Respects user timezone, handles DST, month/year boundaries, and executes with the actual real-time clock.
 */

const MONTH_NAMES = {
  january: 0, jan: 0,
  february: 1, feb: 1,
  march: 2, mar: 2,
  april: 3, apr: 3,
  may: 4,
  june: 5, jun: 5,
  july: 6, jul: 6,
  august: 7, aug: 7,
  september: 8, sep: 8, sept: 8,
  october: 9, oct: 9,
  november: 10, nov: 10,
  december: 11, dec: 11,
};

const DAY_NAMES = {
  sunday: 0, sun: 0,
  monday: 1, mon: 1,
  tuesday: 2, tue: 2, tues: 2,
  wednesday: 3, wed: 3,
  thursday: 4, thu: 4, thur: 4, thurs: 4,
  friday: 5, fri: 5,
  saturday: 6, sat: 6,
};

/**
 * Calculates exact millisecond offset between local time in timeZone and UTC at a specific instant.
 * Handles daylight saving transitions and non-hour offsets (e.g. IST +5:30).
 */
export function getTimezoneOffsetMs(date, timeZone = "UTC") {
  try {
    const dtfUTC = new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
    const dtfTZ = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });

    const parseParts = (parts) => {
      const p = {};
      for (const { type, value } of parts) p[type] = parseInt(value, 10);
      return Date.UTC(p.year, p.month - 1, p.day, p.hour === 24 ? 0 : p.hour, p.minute, p.second);
    };

    return parseParts(dtfTZ.formatToParts(date)) - parseParts(dtfUTC.formatToParts(date));
  } catch {
    return 0;
  }
}

/**
 * Converts a local calendar date [year, month, day] in a given timezone
 * into exact UTC start-of-day and end-of-day bounds.
 */
export function getUTCDayBounds(year, month, day, timeZone = "UTC") {
  const m = String(month + 1).padStart(2, "0");
  const d = String(day).padStart(2, "0");

  // Approximate noon UTC on that day to evaluate offset in target timezone
  const testDate = new Date(Date.UTC(year, month, day, 12, 0, 0));
  const offsetMs = getTimezoneOffsetMs(testDate, timeZone);

  const startUTC = new Date(Date.UTC(year, month, day, 0, 0, 0, 0) - offsetMs);
  const endUTC = new Date(Date.UTC(year, month, day, 23, 59, 59, 999) - offsetMs);

  return {
    startISO: startUTC.toISOString(),
    endISO: endUTC.toISOString(),
    displayDate: `${year}-${m}-${d}`,
  };
}

/**
 * Resolves natural language date references deterministically.
 */
export function resolveDateReference(query, options = {}) {
  if (!query || typeof query !== "string") return null;

  const timeZone = options.timeZone || "UTC";
  const now = options.now instanceof Date ? options.now : new Date();
  const lower = query.toLowerCase();

  // Get current local date components in user timezone
  let localNow;
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "numeric",
      day: "numeric",
      weekday: "short",
    }).formatToParts(now);

    const get = (type) => parts.find((p) => p.type === type)?.value;
    const weekdayShort = (get("weekday") || "").toLowerCase().slice(0, 3);
    localNow = {
      year: parseInt(get("year"), 10),
      month: parseInt(get("month"), 10) - 1,
      day: parseInt(get("day"), 10),
      weekday: DAY_NAMES[weekdayShort] ?? now.getUTCDay(), // Strictly in target timeZone
    };
  } catch {
    localNow = {
      year: now.getUTCFullYear(),
      month: now.getUTCMonth(),
      day: now.getUTCDate(),
      weekday: now.getUTCDay(),
    };
  }

  // 1. Explicit calendar date: "3 November", "3rd of November", "November 3", "on 3rd Nov", "2026-11-03"
  const monthDayMatch = lower.match(
    /\b(?:on\s+)?(?:(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([a-z]+)|([a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?)(?:\s+(\d{4}))?\b/
  );

  if (monthDayMatch) {
    const rawDay = monthDayMatch[1] || monthDayMatch[4];
    const rawMonth = monthDayMatch[2] || monthDayMatch[3];
    const rawYear = monthDayMatch[5];

    if (rawMonth && MONTH_NAMES[rawMonth] !== undefined && rawDay) {
      const monthIndex = MONTH_NAMES[rawMonth];
      const dayNum = parseInt(rawDay, 10);

      // Validate valid calendar day
      const daysInMonth = new Date(Date.UTC(rawYear ? parseInt(rawYear, 10) : localNow.year, monthIndex + 1, 0)).getUTCDate();
      if (dayNum >= 1 && dayNum <= daysInMonth) {
        let yearNum = rawYear ? parseInt(rawYear, 10) : localNow.year;

        // Year Ambiguity:
        // If year was not specified, and candidate date is in the future relative to localNow,
        // it refers to the past occurrence (last year)
        if (!rawYear) {
          const candidate = new Date(Date.UTC(yearNum, monthIndex, dayNum));
          const currentLocal = new Date(Date.UTC(localNow.year, localNow.month, localNow.day));
          if (candidate.getTime() > currentLocal.getTime()) {
            yearNum = localNow.year - 1;
          }
        }

        const bounds = getUTCDayBounds(yearNum, monthIndex, dayNum, timeZone);
        return {
          resolved: true,
          type: "exact_day",
          label: `${dayNum} ${rawMonth.charAt(0).toUpperCase() + rawMonth.slice(1)} ${yearNum}`,
          ...bounds,
        };
      }
    }
  }

  // 2. ISO Date string: "2026-11-03"
  const isoMatch = lower.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (isoMatch) {
    const y = parseInt(isoMatch[1], 10);
    const m = parseInt(isoMatch[2], 10) - 1;
    const d = parseInt(isoMatch[3], 10);
    const daysInMonth = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    if (m >= 0 && m <= 11 && d >= 1 && d <= daysInMonth) {
      const bounds = getUTCDayBounds(y, m, d, timeZone);
      return {
        resolved: true,
        type: "exact_day",
        label: `${y}-${isoMatch[2]}-${isoMatch[3]}`,
        ...bounds,
      };
    }
    return null;
  }

  // 3. Day of week resolution:
  // "previous Tuesday" vs "this Tuesday" / "Tuesday of current week" vs "last Tuesday"
  const dayNamesRegex = "(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)";
  
  const thisWeekDayMatch = lower.match(new RegExp(`\\b(this|this\\s+past)\\s+${dayNamesRegex}\\b`));
  const previousWeekDayMatch = lower.match(new RegExp(`\\b(previous)\\s+${dayNamesRegex}\\b`));
  const lastDayMatch = lower.match(new RegExp(`\\b(last|past)\\s+${dayNamesRegex}\\b`));
  const bareDayMatch = lower.match(new RegExp(`\\b(on\\s+)?${dayNamesRegex}\\b`));

  if (thisWeekDayMatch || previousWeekDayMatch || lastDayMatch || bareDayMatch) {
    const token = thisWeekDayMatch ? thisWeekDayMatch[2]
      : previousWeekDayMatch ? previousWeekDayMatch[2]
      : lastDayMatch ? lastDayMatch[2]
      : bareDayMatch[2];

    if (token && DAY_NAMES[token] !== undefined) {
      const targetDayIndex = DAY_NAMES[token];
      const currentDayIndex = localNow.weekday;

      let diff;
      if (thisWeekDayMatch) {
        // Tuesday of current week: e.g. if today is Thursday (4), this Tuesday (2) was 2 days ago
        diff = (currentDayIndex - targetDayIndex + 7) % 7;
      } else if (previousWeekDayMatch) {
        // Explicit previous week's Tuesday: always at least 7 days ago
        diff = (currentDayIndex - targetDayIndex + 7) % 7 + (currentDayIndex >= targetDayIndex ? 7 : 0);
      } else if (lastDayMatch) {
        // "last Tuesday": if today is Tuesday, go back 7 days; otherwise go back to previous Tuesday
        diff = (currentDayIndex - targetDayIndex + 7) % 7;
        if (diff === 0) diff = 7;
      } else {
        // "on Tuesday": most recent past occurrence
        diff = (currentDayIndex - targetDayIndex + 7) % 7;
        if (diff === 0) diff = 7;
      }

      const d = new Date(Date.UTC(localNow.year, localNow.month, localNow.day));
      d.setUTCDate(d.getUTCDate() - diff);
      const bounds = getUTCDayBounds(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), timeZone);

      const prefix = thisWeekDayMatch ? "This" : previousWeekDayMatch ? "Previous" : "Last";
      return {
        resolved: true,
        type: "exact_day",
        label: `${prefix} ${token.charAt(0).toUpperCase() + token.slice(1)}`,
        ...bounds,
      };
    }
  }

  // 4. "Two weeks ago" / "N weeks ago" / "N days ago"
  const weeksAgoMatch = lower.match(/\b(\d+|two|three|four)\s+weeks?\s+ago\b/);
  if (weeksAgoMatch) {
    const numWords = { two: 2, three: 3, four: 4 };
    const weeks = numWords[weeksAgoMatch[1]] || parseInt(weeksAgoMatch[1], 10) || 2;
    const start = new Date(now.getTime() - weeks * 7 * 24 * 60 * 60 * 1000);
    const end = new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000);
    return {
      resolved: true,
      type: "date_range",
      label: `${weeks} weeks ago`,
      startISO: start.toISOString(),
      endISO: end.toISOString(),
    };
  }

  const daysAgoMatch = lower.match(/\b(\d+)\s+days?\s+ago\b/);
  if (daysAgoMatch) {
    const days = parseInt(daysAgoMatch[1], 10);
    const d = new Date(Date.UTC(localNow.year, localNow.month, localNow.day));
    d.setUTCDate(d.getUTCDate() - days);
    const bounds = getUTCDayBounds(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), timeZone);
    return {
      resolved: true,
      type: "exact_day",
      label: `${days} days ago`,
      ...bounds,
    };
  }

  // 5. "Last month" (Handles year boundaries, e.g. January -> December of previous year)
  if (/\blast month\b/.test(lower)) {
    let y = localNow.year;
    let m = localNow.month - 1;
    if (m < 0) {
      m = 11;
      y -= 1;
    }
    const start = new Date(Date.UTC(y, m, 1, 0, 0, 0, 0));
    const end = new Date(Date.UTC(y, m + 1, 0, 23, 59, 59, 999));
    return {
      resolved: true,
      type: "date_range",
      label: "Last month",
      startISO: start.toISOString(),
      endISO: end.toISOString(),
    };
  }

  // 6. "Earlier this year"
  if (/\bearlier this year\b/.test(lower)) {
    const start = new Date(Date.UTC(localNow.year, 0, 1, 0, 0, 0, 0));
    const end = new Date(now.getTime());
    return {
      resolved: true,
      type: "date_range",
      label: `Earlier in ${localNow.year}`,
      startISO: start.toISOString(),
      endISO: end.toISOString(),
    };
  }

  // 7. "Yesterday" (Handles month and leap-year boundaries)
  if (/\byesterday\b/.test(lower)) {
    const d = new Date(Date.UTC(localNow.year, localNow.month, localNow.day));
    d.setUTCDate(d.getUTCDate() - 1);
    const bounds = getUTCDayBounds(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), timeZone);
    return {
      resolved: true,
      type: "exact_day",
      label: "Yesterday",
      ...bounds,
    };
  }

  // 8. "Today" - only if it is the target subject rather than a verification modifier
  if (/\btoday\b/.test(lower) && !/\b(still\s+(accurate|correct)\s+today|as\s+of\s+today)\b/.test(lower)) {
    const bounds = getUTCDayBounds(localNow.year, localNow.month, localNow.day, timeZone);
    return {
      resolved: true,
      type: "exact_day",
      label: "Today",
      ...bounds,
    };
  }

  // 9. Bare month reference without a day (e.g. "in November") -> flag ambiguity rather than guessing a day
  const bareMonthMatch = lower.match(/\b(?:in|from|during)\s+(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sep|sept|october|oct|november|nov|december|dec)\b/);
  if (bareMonthMatch) {
    const monthToken = bareMonthMatch[1];
    return {
      resolved: false,
      ambiguous: true,
      label: monthToken.charAt(0).toUpperCase() + monthToken.slice(1),
      clarification: `You mentioned ${monthToken} without an exact day. Could you specify which day in ${monthToken} you mean?`,
    };
  }

  return null;
}
