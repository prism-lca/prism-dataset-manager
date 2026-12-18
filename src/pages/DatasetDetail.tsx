import { DatasetSourceData } from '@/components/ilcd/dataset-source-data'
import { useParams } from "react-router-dom"
import { getDatasetTypeInfo } from "@/lib/datasets"
import { ModelDetail } from "@/pages/ModelDetail"
import { ProcessDetail } from "@/pages/ProcessDetail"
import { FlowDetail } from "@/pages/FlowDetail"
import { FlowPropertyDetail } from "@/pages/FlowPropertyDetail"
import { UnitGroupDetail } from "@/pages/UnitGroupDetail"
import { SourceDetail } from "@/pages/SourceDetail"
import { ContactDetail } from "@/pages/ContactDetail"
import { SubmitToTeam } from "@/components/teams/submit-to-team"

export function DatasetDetail() {
  const { type } = useParams<{ type: string }>()
  const typeInfo = type ? getDatasetTypeInfo(type) : undefined

  if (!typeInfo) return null
  switch (typeInfo.type) {
    case "model":
      return <><SubmitToTeam /><ModelDetail /><DatasetSourceData /></>
    case "process":
      return <><SubmitToTeam /><ProcessDetail /><DatasetSourceData /></>
    case "flow":
      return <><SubmitToTeam /><FlowDetail /><DatasetSourceData /></>
    case "flow_property":
      return <><SubmitToTeam /><FlowPropertyDetail /><DatasetSourceData /></>
    case "unit_group":
      return <><SubmitToTeam /><UnitGroupDetail /><DatasetSourceData /></>
    case "source":
      return <><SubmitToTeam /><SourceDetail /><DatasetSourceData /></>
    case "contact":
      return <><SubmitToTeam /><ContactDetail /><DatasetSourceData /></>
  }
}
