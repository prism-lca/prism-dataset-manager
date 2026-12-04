import { useEffect, useState } from "react"
import { Link, Navigate, useParams } from "react-router-dom"
import { Eye, ExternalLink, Pencil, Plus, Trash2 } from "lucide-react"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  deleteDataset,
  type DatasetSummary,
  type DatasetType,
  getDatasetTypeInfo,
  listDatasetSummaries,
  getCatalogFacets,
} from "@/lib/datasets"
import { useSessionStore } from "@/state/session"
import { HeaderWithHelp, type HeaderSort } from "@/components/ilcd/header-with-help"
import { DatasetListSearch } from "@/components/dataset-list-search"
import {
  hasActiveFilters,
  hasEmptySelection,
  isSearchableType,
  type CatalogFacets,
  type DatasetFilters,
  type DatasetSort,
  DEFAULT_SORT,
} from "@/lib/dataset-search"

const EMPTY = "-"

const TYPE_HELP: Record<string, string> = {
  process: "What kind of record this is, e.g. a single step (unit process) or combined results.",
  flow: "Product: something made or used, like fiber. Elementary: taken from or released to nature, like CO₂. Waste: something thrown away.",
}

export function DatasetList() {
  const { type } = useParams<{ type: string }>()
  const typeInfo = type ? getDatasetTypeInfo(type) : undefined
  const session = useSessionStore((s) => s.session)
  const [datasets, setDatasets] = useState<DatasetSummary[]>([])
  const [cursor, setCursor] = useState({ type, page: 0 })
  const page = cursor.type === type ? cursor.page : 0
  const [hasMore, setHasMore] = useState(false)
  // Filters belong to one list type; switching between Processes and Flows clears them.
  const [search, setSearch] = useState<{ type?: string; filters: DatasetFilters; sort: DatasetSort }>(
    { type, filters: {}, sort: DEFAULT_SORT })
  const filters = search.type === type ? search.filters : {}
  const sort = search.type === type ? search.sort : DEFAULT_SORT
  const [facets, setFacets] = useState<CatalogFacets | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<DatasetSummary | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  useEffect(() => {
    if (!typeInfo) return
    let cancelled = false
    setLoading(true)
    setLoadError(null)
    setDatasets([])
    const searchable = isSearchableType(typeInfo.type)
    Promise.all([
      listDatasetSummaries(typeInfo.type as DatasetType, page, 50, true, filters, sort),
      searchable ? getCatalogFacets(typeInfo.type as DatasetType) : Promise.resolve(null),
    ]).then(([rows, nextFacets]) => {
      if (cancelled) return
      setDatasets(rows.slice(0, 50))
      setHasMore(rows.length > 50)
      setFacets(nextFacets)
      setLastUpdated(new Date())
    }).catch(() => {
      if (!cancelled) setLoadError("Couldn't load datasets. Please try again.")
    }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
    // filters is derived from search/type; depend on the stored object instead.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typeInfo, page, session?.user.id, search, reloadKey])

  if (!typeInfo) {
    return <Navigate to="/open-data/process" replace />
  }

  const showType = isSearchableType(typeInfo.type)
  const showYear = typeInfo.type === "process"
  // Index follows the order records were added: oldest = 1. Lists show newest
  // first, so the top row has the highest number. Each record keeps its number
  // when the list is searched or filtered.
  const showIndex = showType
  const indexFor = (id: string) => facets?.indexById.get(id) ?? ""
  const filtering = hasActiveFilters(filters)

  function updateFilters(next: DatasetFilters) {
    setSearch({ type, filters: next, sort })
    setCursor({ type, page: 0 })
  }

  // Click a column's arrow to sort by it; click again to flip ascending/descending.
  function sortFor(key: DatasetSort["key"]): HeaderSort {
    const active = sort.key === key
    return {
      ascending: active ? sort.ascending : null,
      onToggle: () => {
        setSearch({ type, filters, sort: { key, ascending: active ? !sort.ascending : false } })
        setCursor({ type, page: 0 })
      },
    }
  }

  const columnCount = 4 + (showIndex ? 1 : 0) + (showType ? 2 : 0) + (showYear ? 1 : 0)

  async function handleDeleteConfirm() {
    if (!deleteTarget) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await deleteDataset(deleteTarget.id)
      setDeleteTarget(null)
      setReloadKey((k) => k + 1) // reload so Index numbers and filters stay correct
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Failed to delete.")
    } finally {
      setDeleting(false)
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <CardTitle>{typeInfo.label}</CardTitle>
        <Button asChild size="sm" className="self-start sm:self-auto">
          <Link to={`/open-data/${typeInfo.type}/new`}>
            <Plus className="size-4" />
            Add
          </Link>
        </Button>
      </CardHeader>
      <CardContent>
        {showType && (
          <DatasetListSearch
            key={type}
            kind={typeInfo.type as "process" | "flow"}
            facets={facets}
            filters={filters}
            onChange={updateFilters}
            onRefresh={() => setReloadKey((k) => k + 1)}
            refreshing={loading}
            lastUpdated={lastUpdated}
          />
        )}
        {loadError && <p className="text-destructive text-sm" role="alert">{loadError}</p>}
        <Table>
          <TableHeader>
            <TableRow>
              {showIndex && (
                <TableHead className="w-12 whitespace-nowrap">
                  <HeaderWithHelp
                    label="Index"
                    help="Order the record was added: 1 is the first one added. Use the arrow to show oldest or newest first."
                    sort={sortFor("index")}
                  />
                </TableHead>
              )}
              <TableHead className="whitespace-nowrap">Name</TableHead>
              <TableHead>Description</TableHead>
              {showType && (
                <>
                  <TableHead className="whitespace-nowrap">
                    <HeaderWithHelp label="Type" help={TYPE_HELP[typeInfo.type]} />
                  </TableHead>
                  <TableHead className="whitespace-nowrap">
                    <HeaderWithHelp
                      label="Location"
                      help={typeInfo.type === "process"
                        ? "Where this step happens, e.g. US, RER (Europe), GLO (global). Shows - if not filled in yet."
                        : "Where this flow is supplied from, e.g. US, RER (Europe), GLO (global). Shows - if not filled in yet."}
                    />
                  </TableHead>
                </>
              )}
              {showYear && (
                <TableHead className="whitespace-nowrap">
                  <HeaderWithHelp
                    label="Year"
                    help="The year the data represents. Older data may no longer match today. Shows - if not filled in yet. Use the arrow to sort by year; records without a year go last."
                    sort={sortFor("year")}
                  />
                </TableHead>
              )}
              <TableHead className="whitespace-nowrap">Scope</TableHead>
              <TableHead className="whitespace-nowrap">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {datasets.map((d) => (
              <TableRow key={d.id}>
                {showIndex && <TableCell className="text-muted-foreground">{indexFor(d.id)}</TableCell>}
                <TableCell className="whitespace-nowrap">
                  <Link
                    to={`/open-data/${typeInfo.type}/${d.id}`}
                    className="text-primary hover:underline"
                  >
                    {d.name}
                  </Link>
                </TableCell>
                <TableCell
                  className="max-w-0 w-full truncate text-muted-foreground"
                  title={d.description ?? undefined}
                >
                  {d.description}
                </TableCell>
                {showType && (
                  <>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {d.dataset_type || EMPTY}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {d.location || EMPTY}
                    </TableCell>
                  </>
                )}
                {showYear && (
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {d.reference_year ?? EMPTY}
                  </TableCell>
                )}
                <TableCell className="whitespace-nowrap text-muted-foreground">
                  {d.visibility === "public" ? "Open Data" : "My Data"}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  <div className="flex items-center gap-1">
                    <Button
                      asChild
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`View ${d.name}`}
                    >
                      <Link to={`/open-data/${typeInfo.type}/${d.id}`}>
                        <Eye className="size-4" />
                      </Link>
                    </Button>
                    {typeInfo.type === "model" && (
                      <Button
                        asChild
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Open ${d.name} in Product Graph Editor`}
                      >
                        <a
                          href="https://calvinw.github.io/product-graph-editor/"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <ExternalLink className="size-4" />
                        </a>
                      </Button>
                    )}
                    {session?.user.id === d.created_by && (
                      <>
                        <Button
                          asChild
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Edit ${d.name}`}
                        >
                          <Link to={`/open-data/${typeInfo.type}/${d.id}/edit`}>
                            <Pencil className="size-4" />
                          </Link>
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Delete ${d.name}`}
                          onClick={() => {
                            setDeleteError(null)
                            setDeleteTarget(d)
                          }}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {datasets.length === 0 && (
              <TableRow>
                <TableCell colSpan={columnCount} className="text-muted-foreground">
                  {loading ? "Loading..." : loadError ? "Unable to load data." : hasEmptySelection(filters)
                    ? "Nothing selected in a filter. Tick Select all or choose at least one option."
                    : filtering
                    ? `No ${typeInfo.label.toLowerCase()} match your search. Try fewer keywords or clear the filters.`
                    : `No ${typeInfo.label.toLowerCase()} on this page.`}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        <div className="mt-4 flex items-center justify-end gap-3">
          <Button variant="outline" size="sm" disabled={page === 0 || loading}
            onClick={() => setCursor({ type, page: page - 1 })}>Previous</Button>
          <span className="text-muted-foreground text-sm">Page {page + 1}</span>
          <Button variant="outline" size="sm" disabled={!hasMore || loading || Boolean(loadError)}
            onClick={() => setCursor({ type, page: page + 1 })}>Next</Button>
        </div>
      </CardContent>

      <Dialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null)
            setDeleteError(null)
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {deleteTarget?.name}?</DialogTitle>
            <DialogDescription>
              This can't be undone.
            </DialogDescription>
          </DialogHeader>
          {deleteError && (
            <p className="text-destructive text-sm">{deleteError}</p>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDeleteConfirm}
              disabled={deleting}
            >
              {deleting ? "Deleting..." : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
