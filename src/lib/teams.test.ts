import { describe, expect, it } from "vitest"
import { PERMISSIONS, activityCategory, can, formatWhen, shortName } from "@/lib/teams"

describe("team permissions", () => {
  it("only the owner edits the team and changes roles", () => {
    expect(can.editTeam("owner")).toBe(true)
    expect(can.editTeam("admin")).toBe(false)
    expect(can.changeRoles("member")).toBe(false)
  })
  it("owners and admins invite and review; members do not", () => {
    for (const r of ["owner", "admin"] as const) {
      expect(can.invite(r)).toBe(true)
      expect(can.review(r)).toBe(true)
    }
    expect(can.invite("member")).toBe(false)
    expect(can.review("member")).toBe(false)
    expect(can.inviteAdmins("admin")).toBe(false)
  })
  it("admins remove members but not admins or the owner", () => {
    expect(can.removeMember("admin", "member")).toBe(true)
    expect(can.removeMember("admin", "admin")).toBe(false)
    expect(can.removeMember("owner", "admin")).toBe(true)
    expect(can.removeMember("owner", "owner")).toBe(false)
    expect(can.removeMember("member", "member")).toBe(false)
  })
  it("permission table agrees with the checks", () => {
    const row = (a: string) => PERMISSIONS.find(p => p.action.startsWith(a))!.roles
    expect(row("Invite people")).toEqual(["owner", "admin"])
    expect(row("Edit team")).toEqual(["owner"])
    expect(row("Submit")).toEqual(["owner", "admin", "member"])
  })
})

describe("helpers", () => {
  const now = new Date("2026-12-18T12:00:00Z")
  it("formats relative times", () => {
    expect(formatWhen("2026-12-18T11:59:30Z", now)).toBe("just now")
    expect(formatWhen("2026-12-18T11:30:00Z", now)).toBe("30 min ago")
    expect(formatWhen("2026-12-18T09:00:00Z", now)).toBe("3 h ago")
    expect(formatWhen("2026-12-16T12:00:00Z", now)).toBe("2 d ago")
  })
  it("shortens emails and categorises actions", () => {
    expect(shortName("kezia@fitnyc.edu")).toBe("kezia")
    expect(shortName(null)).toBe("Someone")
    expect(activityCategory("invitation.sent")).toBe("invitation")
    expect(activityCategory("data.updated")).toBe("data")
  })
})
