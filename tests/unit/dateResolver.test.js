import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  resolveDateReference,
  getUTCDayBounds,
  getTimezoneOffsetMs,
} from "../../server/utils/dateResolver.js";

describe("Date and Time Intelligence", () => {
  // Tuesday, 17 November 2026, 12:00:00 UTC
  const fixedNow = new Date("2026-11-17T12:00:00.000Z");

  it("should resolve 'today' correctly", () => {
    const res = resolveDateReference("What did we do today?", {
      timeZone: "UTC",
      now: fixedNow,
    });

    assert.ok(res);
    assert.equal(res.resolved, true);
    assert.equal(res.label, "Today");
    assert.equal(res.startISO, "2026-11-17T00:00:00.000Z");
    assert.equal(res.endISO, "2026-11-17T23:59:59.999Z");
  });

  it("should resolve 'yesterday' correctly", () => {
    const res = resolveDateReference("Tell me what I asked yesterday", {
      timeZone: "UTC",
      now: fixedNow,
    });

    assert.ok(res);
    assert.equal(res.resolved, true);
    assert.equal(res.label, "Yesterday");
    assert.equal(res.startISO, "2026-11-16T00:00:00.000Z");
    assert.equal(res.endISO, "2026-11-16T23:59:59.999Z");
  });

  it("should resolve 'last Tuesday' relative to current Tuesday (goes back 7 days)", () => {
    const res = resolveDateReference(
      "Last Tuesday I asked you about Postgres hosting. Has any pricing changed since then?",
      { timeZone: "UTC", now: fixedNow }
    );

    assert.ok(res);
    assert.equal(res.resolved, true);
    assert.equal(res.label, "Last Tuesday");
    assert.equal(res.startISO, "2026-11-10T00:00:00.000Z");
    assert.equal(res.endISO, "2026-11-10T23:59:59.999Z");
  });

  it("should distinguish 'this Tuesday' vs 'previous Tuesday' when evaluated from Thursday", () => {
    // Fixed now: Thursday, 19 November 2026
    const thursdayNow = new Date("2026-11-19T12:00:00.000Z");

    const thisTuesday = resolveDateReference("this Tuesday we discussed redis", {
      timeZone: "UTC",
      now: thursdayNow,
    });
    assert.equal(thisTuesday.startISO, "2026-11-17T00:00:00.000Z");

    const previousTuesday = resolveDateReference("previous Tuesday we discussed redis", {
      timeZone: "UTC",
      now: thursdayNow,
    });
    assert.equal(previousTuesday.startISO, "2026-11-10T00:00:00.000Z");
  });

  it("should handle IST (Asia/Kolkata) timezone offset correctly (+5:30)", () => {
    const offsetHours = getTimezoneOffsetMs(fixedNow, "Asia/Kolkata") / (3600 * 1000);
    assert.equal(offsetHours, 5.5);

    // Nov 3 in IST starts Nov 2 18:30 UTC
    const bounds = getUTCDayBounds(2026, 10, 3, "Asia/Kolkata");
    assert.equal(bounds.startISO, "2026-11-02T18:30:00.000Z");
    assert.equal(bounds.endISO, "2026-11-03T18:29:59.999Z");
  });

  it("should handle Daylight-Saving Time (DST) for America/New_York (EDT vs EST)", () => {
    // Summer (EDT, UTC-4)
    const summerDate = new Date("2026-06-15T12:00:00Z");
    const summerOffset = getTimezoneOffsetMs(summerDate, "America/New_York") / (3600 * 1000);
    assert.equal(summerOffset, -4);

    // Winter (EST, UTC-5)
    const winterDate = new Date("2026-12-15T12:00:00Z");
    const winterOffset = getTimezoneOffsetMs(winterDate, "America/New_York") / (3600 * 1000);
    assert.equal(winterOffset, -5);
  });

  it("should handle month boundaries (e.g. March 1 yesterday resolves to Feb 28)", () => {
    const march1 = new Date("2026-03-01T12:00:00.000Z");
    const res = resolveDateReference("what did I say yesterday?", {
      timeZone: "UTC",
      now: march1,
    });
    assert.ok(res.startISO.startsWith("2026-02-28"));
  });

  it("should handle year boundaries (e.g. Jan 2 'last month' resolves to December of previous year)", () => {
    const jan2 = new Date("2027-01-02T12:00:00.000Z");
    const res = resolveDateReference("what happened last month?", {
      timeZone: "UTC",
      now: jan2,
    });
    assert.ok(res.startISO.startsWith("2026-12-01"));
    assert.ok(res.endISO.startsWith("2026-12-31"));
  });

  it("should resolve exact date '3 November' with year ambiguity handling", () => {
    const res = resolveDateReference(
      "What did I ask you on 3 November? Is your answer still correct today?",
      { timeZone: "UTC", now: fixedNow }
    );

    assert.ok(res);
    assert.equal(res.resolved, true);
    assert.equal(res.startISO, "2026-11-03T00:00:00.000Z");
    assert.equal(res.endISO, "2026-11-03T23:59:59.999Z");
  });

  it("should gracefully return null for invalid or ambiguous dates without throwing", () => {
    const res1 = resolveDateReference("on 32 February I asked something");
    assert.equal(res1, null);

    const res2 = resolveDateReference("Tell me something general");
    assert.equal(res2, null);

    const res3 = resolveDateReference("What happened on 2026-02-30?");
    assert.equal(res3, null);
  });

  it("should resolve weekday relative to target timezone near midnight UTC (IST vs UTC day difference)", () => {
    // 2026-11-16T20:00:00Z is Tuesday 2026-11-17 01:30 AM in Asia/Kolkata (weekday = Tuesday)
    // but Monday 2026-11-16 in UTC. Asking "last Tuesday" in IST must go back 7 days to Nov 10.
    const lateUtcTuesdayIst = new Date("2026-11-16T20:00:00.000Z");
    const res = resolveDateReference("Last Tuesday I asked about Postgres", {
      timeZone: "Asia/Kolkata",
      now: lateUtcTuesdayIst,
    });

    assert.ok(res);
    assert.equal(res.displayDate, "2026-11-10");
    assert.equal(res.startISO, "2026-11-09T18:30:00.000Z");
    assert.equal(res.endISO, "2026-11-10T18:29:59.999Z");
  });

  it("should resolve '3rd of November' phrasing", () => {
    const res = resolveDateReference("What did I ask on 3rd of November?", {
      timeZone: "UTC",
      now: fixedNow,
    });
    assert.ok(res);
    assert.equal(res.resolved, true);
    assert.equal(res.displayDate, "2026-11-03");
  });

  it("should flag bare month references as ambiguous instead of guessing a day", () => {
    const res = resolveDateReference("What did we discuss in November?", {
      timeZone: "UTC",
      now: fixedNow,
    });
    assert.ok(res);
    assert.equal(res.resolved, false);
    assert.equal(res.ambiguous, true);
    assert.ok(res.clarification.includes("november"));
  });
});
