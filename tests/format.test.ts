import { describe, expect, it } from "vitest";
import { formatLeadTime } from "@/lib/format";

describe("formatLeadTime (Europe/Chisinau)", () => {
  it("зимнее время: UTC+2", () => {
    expect(formatLeadTime("2026-12-05T12:30:00Z")).toBe("05.12.2026, 14:30");
  });
  it("летнее время: UTC+3", () => {
    expect(formatLeadTime("2026-07-01T12:00:00Z")).toBe("01.07.2026, 15:00");
  });
  it("принимает Date и формат Postgres timestamptz", () => {
    expect(formatLeadTime(new Date("2026-12-05T12:30:00Z"))).toBe("05.12.2026, 14:30");
    expect(formatLeadTime("2026-12-05T12:30:59.123456+00:00")).toBe("05.12.2026, 14:30");
  });
});
