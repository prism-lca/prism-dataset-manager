import { describe, expect, it } from "vitest"
import { PERMISSIONS, activityCategory, can, formatWhen, inviteCodeFrom, memberStats, parseTags, permissionRows, shortName, toCsv } from "@/lib/teams"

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
    expect(row("Invite by email")).toEqual(["owner", "admin"])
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

describe("review rules", () => {
  it("members review only when the team allows it", () => {
    expect(can.review("member", { members_can_review: false })).toBe(false)
    expect(can.review("member", { members_can_review: true })).toBe(true)
    const row = permissionRows({ members_can_review: true }).find(p => p.action.startsWith("Approve"))!
    expect(row.roles).toContain("member")
  })
  it("tags are editable by the contributor or a manager", () => {
    expect(can.editTags("member", "u1", "u1")).toBe(true)
    expect(can.editTags("member", "u2", "u1")).toBe(false)
    expect(can.editTags("admin", "u2", "u1")).toBe(true)
  })
})

describe("collaboration helpers", () => {
  it("parses tags and invite codes", () => {
    expect(parseTags(" Jacket, cotton ,, Jacket")).toEqual(["Jacket", "cotton"])
    expect(inviteCodeFrom("https://x.org/prism/join/ab12cd/")).toBe("AB12CD")
    expect(inviteCodeFrom(" ab12 ")).toBe("AB12")
  })
  it("counts contributions per member", () => {
    const s = memberStats("u1",
      [{ contributed_by: "u1" }, { contributed_by: "u2" }],
      [{ id: "s1", submitted_by: "u1", status: "rejected", reviewed_by: "u2" }, { id: "s2", submitted_by: "u2", status: "rejected", reviewed_by: "u1" }, { id: "s3", submitted_by: "u2", status: "approved", reviewed_by: "u3" }],
      [{ submission_id: "s3", user_id: "u1" }],
      [{ actor_id: "u1", created_at: "2026-01-01" }, { actor_id: "u1", created_at: "2026-02-01" }])
    expect(s).toEqual({ shared: 1, submitted: 1, reviewed: 2, rejected: 1, lastActive: "2026-02-01" })
  })
  it("quotes CSV fields", () => {
    expect(toCsv([["a", 'say "hi"', null]])).toBe('"a","say ""hi""",""')
  })
})
