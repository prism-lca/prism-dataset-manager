import { DatasetSourceData } from '@/components/ilcd/dataset-source-data'
import { DatasetTeamPanel } from "@/components/teams/dataset-team-panel"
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
      return <><ModelDetail /><DatasetTeamPanel /><DatasetSourceData /></>
    case "process":
      return <><ProcessDetail /><DatasetTeamPanel /><DatasetSourceData /></>
    case "flow":
      return <><FlowDetail /><DatasetTeamPanel /><DatasetSourceData /></>
    case "flow_property":
      return <><FlowPropertyDetail /><DatasetTeamPanel /><DatasetSourceData /></>
    case "unit_group":
      return <><UnitGroupDetail /><DatasetTeamPanel /><DatasetSourceData /></>
    case "source":
      return <><SourceDetail /><DatasetTeamPanel /><DatasetSourceData /></>
    case "contact":
      return <><ContactDetail /><DatasetTeamPanel /><DatasetSourceData /></>
  }
}
