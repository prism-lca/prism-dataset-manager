import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  from: vi.fn(), rpc: vi.fn(), range: vi.fn(), remove: vi.fn(),
}))
vi.mock("@/lib/supabase", () => ({
  supabase: { from: mocks.from, rpc: mocks.rpc },
}))
import { deleteDataset, getCatalogFacets, getDatasetDependencies, listDatasetSummaries, listDatasets } from "./datasets"

const query = {
  select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
  order: vi.fn().mockReturnThis(), range: mocks.range, delete: mocks.remove,
  or: vi.fn().mockReturnThis(), filter: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(),
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.from.mockReturnValue(query)
  mocks.rpc.mockReturnValue(query)
  mocks.remove.mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) })
})

describe("dataset queries", () => {
  it("fetches catalog summaries without transferring payloads, with pagination lookahead", async () => {
    mocks.range.mockResolvedValue({ data: [{ id: "row" }], error: null })
    const rows = await listDatasetSummaries("flow", 2, 50, true)
    expect(rows).toEqual([{ id: "row" }])
    expect(query.select).toHaveBeenCalledWith("id,type,name,description,created_by,visibility,created_at,"
      + "dataset_type:payload->modellingAndValidation->>typeOfDataSet,"
      + "location:payload->flowInformation->geography->>locationOfSupply")
    expect(query.eq).toHaveBeenCalledWith("type", "flow")
    expect(mocks.range).toHaveBeenCalledWith(100, 150)
  })

  it("applies keyword search and multi-choice filters to the process list", async () => {
    mocks.range.mockResolvedValue({ data: [], error: null })
    await listDatasetSummaries("process", 0, 50, true, {
      keywords: "fiber wool", years: ["2022", "2023"], datasetTypes: ["Unit process"],
      locations: ["RER", "US"], classifications: ["Textiles", "Energy / Fossil fuels"],
    })
    expect(query.in).toHaveBeenCalledWith("payload->processInformation->time->>referenceYear", ["2022", "2023"])
    expect(query.in).toHaveBeenCalledWith("payload->modellingAndValidation->>typeOfDataSet", ["Unit process"])
    expect(query.in).toHaveBeenCalledWith("payload->processInformation->geography->>location", ["RER", "US"])
    const cls = "payload->processInformation->dataSetInformation->classification"
    expect(query.or).toHaveBeenCalledWith(
      'and(and(or(name.ilike."*fiber*",description.ilike."*fiber*"),or(name.ilike."*wool*",description.ilike."*wool*")),'
      + `or(${cls}.cs."[\\"Textiles\\"]",${cls}.cs."[\\"Energy\\",\\"Fossil fuels\\"]"))`)
  })

  it("returns nothing without querying when a filter has every box unticked", async () => {
    expect(await listDatasetSummaries("flow", 0, 50, true, { locations: [] })).toEqual([])
    expect(mocks.range).not.toHaveBeenCalled()
  })

  it("sorts by year (blank years last) or by Index in either direction", async () => {
    mocks.range.mockResolvedValue({ data: [], error: null })
    await listDatasetSummaries("process", 0, 50, true, {}, { key: "year", ascending: true })
    expect(query.order).toHaveBeenCalledWith("payload->processInformation->time->>referenceYear",
      { ascending: true, nullsFirst: false })
    query.order.mockClear()
    await listDatasetSummaries("process", 0, 50, true, {}, { key: "index", ascending: true })
    expect(query.order.mock.calls).toEqual([["created_at", { ascending: true }], ["id", { ascending: true }]])
  })

  it("builds Index numbers and filter options from a light catalog scan", async () => {
    mocks.range.mockResolvedValue({ data: [
      { id: "b", created_at: "2025-01-02", reference_year: "2023", classification: ["A", "B"] },
      { id: "a", created_at: "2025-01-01", reference_year: null, dataset_type: "Unit process", location: "US" },
    ], error: null })
    const facets = await getCatalogFacets("process")
    expect(facets.indexById.get("a")).toBe(1)
    expect(facets.indexById.get("b")).toBe(2)
    expect(facets.years).toEqual(["2023"])
    expect(facets.locations).toEqual(["US"])
    expect(facets.classifications).toEqual([["A"], ["A", "B"]])
  })

  it("loads only reachable dependencies, including more than one server page", async () => {
    mocks.range.mockResolvedValueOnce({ data: Array.from({ length: 500 }, (_, i) => ({ id: `${i}` })), error: null })
      .mockResolvedValueOnce({ data: [{ id: "last" }], error: null })
    const rows = await getDatasetDependencies("root")
    expect(rows).toHaveLength(501)
    expect(mocks.rpc).toHaveBeenCalledWith("dataset_dependencies", { p_dataset_id: "root" })
    expect(mocks.from).not.toHaveBeenCalled()
    expect(mocks.range.mock.calls).toEqual([[0, 499], [500, 999]])
  })

  it("does not truncate full datasets used by exports at the server's row limit", async () => {
    mocks.range.mockResolvedValueOnce({ data: Array.from({ length: 500 }, (_, i) => ({ id: `${i}` })), error: null })
      .mockResolvedValueOnce({ data: [], error: null })
    expect(await listDatasets("model")).toHaveLength(500)
    expect(mocks.range.mock.calls).toEqual([[0, 499], [500, 999]])
  })

  it("reports a protected delete as a useful user-facing error", async () => {
    mocks.remove.mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: { code: "23503" } }) })
    await expect(deleteDataset("used-flow")).rejects.toThrow("Remove those references before deleting")
  })

  it("propagates dependency lookup failures instead of showing incomplete data", async () => {
    const error = { code: "42501", message: "Denied" }
    mocks.range.mockResolvedValue({ data: null, error })
    await expect(getDatasetDependencies("root")).rejects.toBe(error)
  })
})
