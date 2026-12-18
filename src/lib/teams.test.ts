import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn(), limit: vi.fn() }))
vi.mock("@/lib/supabase", () => ({ supabase: { from: mocks.from, rpc: mocks.rpc } }))
import { createTeam, joinTeam, listSubmissions, submitDataset, withdrawSubmission } from "./teams"

const query = {
  select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
  order: vi.fn().mockReturnThis(), limit: mocks.limit,
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.from.mockReturnValue(query)
})

describe("team submissions", () => {
  it("submits through the database function so the snapshot is taken server-side", async () => {
    mocks.rpc.mockResolvedValue({ data: { id: "s1", status: "open" }, error: null })
    expect(await submitDataset("team", "dataset", "Added steel flow")).toEqual({ id: "s1", status: "open" })
    expect(mocks.rpc).toHaveBeenCalledWith("submit_dataset", {
      p_team_id: "team", p_dataset_id: "dataset", p_message: "Added steel flow",
    })
    expect(mocks.from).not.toHaveBeenCalled()
  })

  it("shows the database's plain-language reason when a submission is refused", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: {
      code: "23505", message: "This dataset is already waiting for review in this team. Withdraw that submission first.",
    } })
    await expect(submitDataset("team", "dataset", "again")).rejects.toThrow("already waiting for review")
  })

  it("hides unexpected technical errors behind a general message", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "internal stack trace" } })
    await expect(withdrawSubmission("s1")).rejects.toThrow("Couldn't withdraw the submission.")
  })

  it("passes the team name and join code to their functions", async () => {
    mocks.rpc.mockResolvedValue({ data: { id: "t1" }, error: null })
    await createTeam("Green Lab")
    await joinTeam("ab12cd34")
    expect(mocks.rpc.mock.calls).toEqual([
      ["create_team", { p_name: "Green Lab" }],
      ["join_team", { p_join_code: "ab12cd34" }],
    ])
  })

  it("lists submission summaries without payloads, applying only the filters given", async () => {
    mocks.limit.mockResolvedValue({ data: [{ id: "s1" }], error: null })
    expect(await listSubmissions({ teamId: "t1", status: "open" })).toEqual([{ id: "s1" }])
    expect(mocks.from).toHaveBeenCalledWith("team_submissions")
    expect(query.select.mock.calls[0][0]).not.toContain("payload")
    expect(query.eq.mock.calls).toEqual([["team_id", "t1"], ["status", "open"]])
  })
})
