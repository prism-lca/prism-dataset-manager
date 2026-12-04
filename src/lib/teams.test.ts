import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }))
vi.mock("@/lib/supabase", () => ({ supabase: { from: mocks.from, rpc: mocks.rpc } }))
import { saveDatasetEdit, type Dataset } from "./datasets"
import { changedKeys, reviewChange } from "./teams"

const base: Dataset = {
  id: "d1", type: "flow", name: "Cotton", description: null, payload: { a: 1 },
  created_by: "u1", visibility: "team", team_id: "t1", team_version: 4,
  import_batch_id: null, created_at: "", updated_at: "2026-12-04T00:00:00Z",
  schema_version: 1, source_id: null, source_version: null,
}
const input = { type: "flow" as const, name: "Cotton, organic", description: null, payload: { a: 2 } }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.rpc.mockResolvedValue({ data: {}, error: null })
})

describe("team baseline edits", () => {
  it("turns a save on a baseline dataset into a proposal against its current version", async () => {
    const result = await saveDatasetEdit("d1", input, base)
    expect(result).toBe(base)
    expect(mocks.from).not.toHaveBeenCalled()
    expect(mocks.rpc).toHaveBeenCalledWith("submit_dataset_change", {
      p_team_id: "t1", p_dataset_id: "d1", p_kind: "edit", p_base_version: 4,
      p_name: "Cotton, organic", p_description: null, p_payload: { a: 2 }, p_message: "",
    })
  })

  it("still updates private datasets directly", async () => {
    const single = vi.fn().mockResolvedValue({ data: { id: "d1" }, error: null })
    const chain = { update: vi.fn(), eq: vi.fn(), select: vi.fn(() => ({ single })) }
    chain.update.mockReturnValue(chain)
    chain.eq.mockReturnValue(chain)
    mocks.from.mockReturnValue(chain)
    await saveDatasetEdit("d1", input, { ...base, visibility: "private", team_id: null, team_version: null })
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(chain.update).toHaveBeenCalledWith(input)
    expect(chain.eq).toHaveBeenCalledWith("updated_at", base.updated_at)
  })

  it("explains a stale approval instead of showing a raw database error", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "40001", message: "The baseline changed after this proposal was made." } })
    await expect(reviewChange("r1", true, "")).rejects.toThrow("The baseline changed after this proposal was made.")
  })

  it("lists top-level sections that differ", () => {
    expect(changedKeys({ a: 1, b: { c: 1 }, d: 1 }, { a: 1, b: { c: 2 }, e: 1 })).toEqual(["b", "d", "e"])
  })
})
