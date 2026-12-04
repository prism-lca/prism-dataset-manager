import { StoredAdminFields } from '@/components/ilcd/stored-admin-fields'
import { useEffect, useState } from "react"
import { Link, useParams } from "react-router-dom"
import { CircleCheck, CircleX, Info } from "lucide-react"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { getDatasetDependents, type Dataset } from "@/lib/datasets"
import { useDatasetGraph } from "@/hooks/use-dataset-graph"
import { toFlowDataSet, toFlowPropertyDataSet, toProcessDataSet, toUnitGroupDataSet } from "@/lib/ilcd"
import { LangRow } from "@/components/ilcd/lang-row"

function referenceUnitFor(
  flowPropertyId: string | null,
  flowPropertiesById: Map<string, Dataset>,
  unitGroupsById: Map<string, Dataset>,
): string {
  const propertyDataset = flowPropertyId ? flowPropertiesById.get(flowPropertyId) : undefined
  if (!propertyDataset) return "-"
  const property = toFlowPropertyDataSet(propertyDataset.payload)
  const unitGroupId =
    property.flowPropertiesInformation.quantitativeReference.referenceToReferenceUnitGroup
      .refObjectId
  const unitGroupDataset = unitGroupId ? unitGroupsById.get(unitGroupId) : undefined
  if (!unitGroupDataset) return "-"
  const unitGroup = toUnitGroupDataSet(unitGroupDataset.payload)
  const refUnitId = unitGroup.unitGroupInformation.quantitativeReference.referenceToReferenceUnit
  const unit = unitGroup.units.find((u) => u.dataSetInternalID === refUnitId)
  return unit ? `${unitGroupDataset.name} (${unit.name})` : "-"
}

function HeaderWithHelp({ label, help }: { label: string; help: string }) {
  return (
    <Tooltip>
      <TooltipTrigger className="inline-flex cursor-help items-center gap-1">
        {label}
        <Info className="size-3.5" aria-hidden />
      </TooltipTrigger>
      <TooltipContent className="max-w-64">{help}</TooltipContent>
    </Tooltip>
  )
}

function UsedInProcesses({ flowId, unit }: { flowId: string; unit: string }) {
  const [state, setState] = useState<{ id: string; processes?: Dataset[]; error?: string }>()

  useEffect(() => {
    let cancelled = false
    getDatasetDependents(flowId, "process")
      .then((processes) => { if (!cancelled) setState({ id: flowId, processes }) })
      .catch((e: unknown) => {
        if (!cancelled) setState({ id: flowId,
          error: e instanceof Error ? e.message : "Couldn't load processes." })
      })
    return () => { cancelled = true }
  }, [flowId])

  const current = state?.id === flowId ? state : undefined
  if (current?.error) return <p className="text-destructive text-sm" role="alert">{current.error}</p>
  if (!current?.processes) return <p className="text-muted-foreground text-sm">Loading…</p>

  const rows = current.processes.flatMap((process) => {
    const ds = toProcessDataSet(process.payload)
    const refId = ds.processInformation.quantitativeReference.referenceToReferenceFlow
    return ds.exchanges
      .filter((ex) => ex.referenceToFlowDataSet.refObjectId === flowId)
      .map((ex) => ({ process, ex, isReference: ex.dataSetInternalID === refId }))
  })

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>
            <HeaderWithHelp
              label="Process"
              help="A step in making a product, like pumping oil or weaving fabric. Click a name to open that step."
            />
          </TableHead>
          <TableHead>
            <HeaderWithHelp
              label="Role"
              help="How this step involves this flow. Output (made by): it comes out of the step, so this is where it comes from. Input (used by): it goes into the step, so this is where it goes next."
            />
          </TableHead>
          <TableHead>
            <HeaderWithHelp
              label="Amount"
              help="How much of this flow the step makes or uses, for one batch of the step's main product."
            />
          </TableHead>
          <TableHead>
            <HeaderWithHelp
              label="Unit"
              help="What the amount is measured in, such as kg for mass."
            />
          </TableHead>
          <TableHead>
            <HeaderWithHelp
              label="Reference product"
              help="✓ means this step exists to make this flow (its main product). ✗ means the flow is just an ingredient or a side effect, like pollution."
            />
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(({ process, ex, isReference }) => (
          <TableRow key={`${process.id}-${ex.dataSetInternalID}`}>
            <TableCell className="whitespace-normal">
              <Link to={`/open-data/process/${process.id}`} className="text-primary hover:underline">
                {process.name}
              </Link>
            </TableCell>
            <TableCell>
              {ex.exchangeDirection === "Output" ? "Output (made by)" : "Input (used by)"}
            </TableCell>
            <TableCell>{ex.resultingAmount ?? ex.meanAmount ?? "-"}</TableCell>
            <TableCell>{unit}</TableCell>
            <TableCell>
              {isReference ? (
                <CircleCheck className="size-4 text-primary" />
              ) : (
                <CircleX className="text-muted-foreground size-4" />
              )}
            </TableCell>
          </TableRow>
        ))}
        {rows.length === 0 && (
          <TableRow>
            <TableCell colSpan={5} className="text-muted-foreground">
              No processes use or produce this flow yet.
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  )
}

export function FlowDetail() {
  const { id } = useParams<{ id: string }>()
  const { dataset, dependencies, error } = useDatasetGraph(id)
  const flowPropertiesById = dependencies
  const unitGroupsById = dependencies

  if (error) return <p className="text-destructive" role="alert">{error}</p>
  if (dataset === undefined) return null
  if (dataset === null) {
    return <p className="text-muted-foreground">Not found.</p>
  }

  const ds = toFlowDataSet(dataset.payload)
  const info = ds.flowInformation
  const model = ds.modellingAndValidation
  const admin = ds.administrativeInformation
  const refProperty = ds.flowProperties.find(
    (p) => p.dataSetInternalID === info.quantitativeReference.referenceToReferenceFlowProperty,
  )
  const refUnit = referenceUnitFor(
    refProperty?.referenceToFlowPropertyDataSet.refObjectId ?? null,
    flowPropertiesById,
    unitGroupsById,
  )

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <Link to="/open-data/flow" className="text-sm text-muted-foreground hover:underline">
        ← Back to Flows
      </Link>
      <Card>
        <CardHeader>
          <CardTitle>{dataset.name}</CardTitle>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="info">
            <TabsList className="h-auto w-full flex-wrap items-start justify-start gap-2 p-2 group-data-horizontal/tabs:h-auto [&>*]:flex-none">
              <TabsTrigger value="info">Flow information</TabsTrigger>
              <TabsTrigger value="model">Modelling and validation</TabsTrigger>
              <TabsTrigger value="admin">Administrative information</TabsTrigger>
              <TabsTrigger value="property">Flow property</TabsTrigger>
              <TabsTrigger value="usedIn">Used in processes</TabsTrigger>
            </TabsList>

            <TabsContent value="info" className="flex flex-col gap-6 pt-6">
              <p className="text-muted-foreground text-xs">ID: {dataset.id}</p>
              <LangRow label="Base name" value={info.dataSetInformation.name.baseName} />
              <LangRow
                label="Treatment, standards, routes"
                value={info.dataSetInformation.name.treatmentStandardsRoutes}
              />
              <LangRow
                label="Mix and location types"
                value={info.dataSetInformation.name.mixAndLocationTypes}
              />
              {info.dataSetInformation.classification.length > 0 && (
                <div>
                  <p className="text-sm font-medium">Classification</p>
                  <p className="text-muted-foreground text-sm">
                    {info.dataSetInformation.classification.join(" / ")}
                  </p>
                </div>
              )}
              <div className="flex gap-8">
                {info.dataSetInformation.casNumber && (
                  <div>
                    <p className="text-sm font-medium">CAS number</p>
                    <p className="text-muted-foreground text-sm">{info.dataSetInformation.casNumber}</p>
                  </div>
                )}
                {info.dataSetInformation.sumFormula && (
                  <div>
                    <p className="text-sm font-medium">Sum formula</p>
                    <p className="text-muted-foreground text-sm">{info.dataSetInformation.sumFormula}</p>
                  </div>
                )}
              </div>
              <LangRow label="General comment" value={info.dataSetInformation.generalComment} />
            </TabsContent>

            <TabsContent value="model" className="flex flex-col gap-6 pt-6">
              {model.typeOfDataSet && (
                <div>
                  <p className="text-sm font-medium">Type of dataset</p>
                  <p className="text-muted-foreground text-sm">{model.typeOfDataSet}</p>
                </div>
              )}
              {model.complianceDeclarations.length > 0 && (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Compliance system</TableHead>
                      <TableHead>Approval</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {model.complianceDeclarations.map((c, i) => (
                      <TableRow key={i}>
                        <TableCell>{c.referenceToComplianceSystem}</TableCell>
                        <TableCell>{c.approvalOfOverallCompliance}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </TabsContent>

            <TabsContent value="admin" className="flex flex-col gap-6 pt-6">
              <StoredAdminFields value={dataset.payload.administrativeInformation} />
              <div>
                <p className="text-sm font-medium">Data set version</p>
                <p className="text-muted-foreground text-sm">{admin.dataSetVersion}</p>
              </div>
            </TabsContent>

            <TabsContent value="property" className="pt-6">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Index</TableHead>
                    <TableHead>Flow property</TableHead>
                    <TableHead>Mean value (of flow property)</TableHead>
                    <TableHead>Comment</TableHead>
                    <TableHead>Reference unit</TableHead>
                    <TableHead>Quantitative reference</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ds.flowProperties.map((p) => {
                    const isReference =
                      info.quantitativeReference.referenceToReferenceFlowProperty ===
                      p.dataSetInternalID
                    return (
                      <TableRow key={p.dataSetInternalID}>
                        <TableCell>{p.dataSetInternalID}</TableCell>
                        <TableCell>
                          {p.referenceToFlowPropertyDataSet.refObjectId ? (
                            <Link
                              to={`/open-data/flow_property/${p.referenceToFlowPropertyDataSet.refObjectId}`}
                              className="text-primary hover:underline"
                            >
                              {p.referenceToFlowPropertyDataSet.shortDescription}
                            </Link>
                          ) : (
                            p.referenceToFlowPropertyDataSet.shortDescription || "-"
                          )}
                        </TableCell>
                        <TableCell>{p.meanValue ?? ""}</TableCell>
                        <TableCell className="min-w-64 whitespace-normal"><LangRow label="Flow property comment" value={p.generalComment} /></TableCell>
                        <TableCell>
                          {referenceUnitFor(
                            p.referenceToFlowPropertyDataSet.refObjectId,
                            flowPropertiesById,
                            unitGroupsById,
                          )}
                        </TableCell>
                        <TableCell>
                          {isReference ? (
                            <CircleCheck className="size-4 text-primary" />
                          ) : (
                            <CircleX className="text-muted-foreground size-4" />
                          )}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                  {ds.flowProperties.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="text-muted-foreground">
                        No flow properties yet.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </TabsContent>
            <TabsContent value="usedIn" className="pt-6">
              <UsedInProcesses flowId={dataset.id} unit={refUnit} />
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  )
}
