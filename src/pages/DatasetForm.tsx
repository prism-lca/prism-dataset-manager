import { Navigate, useParams } from "react-router-dom"
import { TeamProposalNotice } from "@/components/teams/dataset-team-panel"
import { getDatasetTypeInfo } from "@/lib/datasets"
import { ModelForm } from "@/pages/ModelForm"
import { ProcessForm } from "@/pages/ProcessForm"
import { FlowForm } from "@/pages/FlowForm"
import { FlowPropertyForm } from "@/pages/FlowPropertyForm"
import { UnitGroupForm } from "@/pages/UnitGroupForm"
import { SourceForm } from "@/pages/SourceForm"
import { ContactForm } from "@/pages/ContactForm"

export function DatasetForm() {
  const { type } = useParams<{ type: string }>()
  const typeInfo = type ? getDatasetTypeInfo(type) : undefined

  if (!typeInfo) return <Navigate to="/open-data/process" replace />
  switch (typeInfo.type) {
    case "model":
      return <><TeamProposalNotice /><ModelForm /></>
    case "process":
      return <><TeamProposalNotice /><ProcessForm /></>
    case "flow":
      return <><TeamProposalNotice /><FlowForm /></>
    case "flow_property":
      return <><TeamProposalNotice /><FlowPropertyForm /></>
    case "unit_group":
      return <><TeamProposalNotice /><UnitGroupForm /></>
    case "source":
      return <><TeamProposalNotice /><SourceForm /></>
    case "contact":
      return <><TeamProposalNotice /><ContactForm /></>
  }
}
