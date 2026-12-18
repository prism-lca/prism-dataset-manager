import { DatasetSourceData } from '@/components/ilcd/dataset-source-data'
import { SubmitToTeam } from '@/components/team/submit-to-team'
import { useParams } from "react-router-dom"
import { getDatasetTypeInfo } from "@/lib/datasets"
import { ModelDetail } from "@/pages/ModelDetail"
import { ProcessDetail } from "@/pages/ProcessDetail"
import { FlowDetail } from "@/pages/FlowDetail"
import { FlowPropertyDetail } from "@/pages/FlowPropertyDetail"
import { UnitGroupDetail } from "@/pages/UnitGroupDetail"
import { SourceDetail } from "@/pages/SourceDetail"
import { ContactDetail } from "@/pages/ContactDetail"

export function DatasetDetail() {
  const { type } = useParams<{ type: string }>()
  const typeInfo = type ? getDatasetTypeInfo(type) : undefined

  if (!typeInfo) return null
  switch (typeInfo.type) {
    case "model":
      return <><ModelDetail /><SubmitToTeam /><DatasetSourceData /></>
    case "process":
      return <><ProcessDetail /><SubmitToTeam /><DatasetSourceData /></>
    case "flow":
      return <><FlowDetail /><SubmitToTeam /><DatasetSourceData /></>
    case "flow_property":
      return <><FlowPropertyDetail /><SubmitToTeam /><DatasetSourceData /></>
    case "unit_group":
      return <><UnitGroupDetail /><SubmitToTeam /><DatasetSourceData /></>
    case "source":
      return <><SourceDetail /><SubmitToTeam /><DatasetSourceData /></>
    case "contact":
      return <><ContactDetail /><SubmitToTeam /><DatasetSourceData /></>
  }
}
