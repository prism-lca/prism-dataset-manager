import { describe, expect, it } from "vitest"
import { hasActiveFilters, keywordFilter, splitKeywords } from "./dataset-search"

describe("dataset search helpers", () => {
  it("splits keywords on any whitespace", () => {
    expect(splitKeywords("  polyester   fiber ")).toEqual(["polyester", "fiber"])
    expect(splitKeywords(undefined)).toEqual([])
  })

  it("requires every keyword and quotes characters that would break the filter", () => {
    expect(keywordFilter("")).toBeUndefined()
    expect(keywordFilter('a,(b) "c"')).toBe(
      'and(or(name.ilike."*a,(b)*",description.ilike."*a,(b)*"),'
      + 'or(name.ilike."*\\"c\\"*",description.ilike."*\\"c\\"*"))')
  })

  it("ignores wildcard-only keywords", () => {
    expect(keywordFilter("* %")).toBeUndefined()
  })

  it("detects when any filter is active", () => {
    expect(hasActiveFilters({})).toBe(false)
    expect(hasActiveFilters({ keywords: "  " })).toBe(false)
    expect(hasActiveFilters({ years: ["2023"] })).toBe(true)
    expect(hasActiveFilters({ locations: [] })).toBe(true)
  })
})
