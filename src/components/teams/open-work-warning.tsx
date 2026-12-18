import type { TeamDataset, TeamSubmission } from "@/lib/teams"

/** Warning listing someone's pending submissions and claims before they leave or are removed. */
export function OpenWorkWarning({ subs, claims, you }: { subs: TeamSubmission[]; claims: TeamDataset[]; you: boolean }) {
  if (!subs.length && !claims.length) return null
  return <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm dark:bg-amber-950/30">
    ⚠️ {you ? "You have" : "They have"} open work in this team. It will be cleaned up automatically:
    <ul className="mt-1 list-inside list-disc">
      {subs.map(s => <li key={s.id}>Pending submission <b>{s.name}</b> will be withdrawn</li>)}
      {claims.map(d => <li key={d.id}>Claim on <b>{d.name}</b> will be released</li>)}
    </ul>
  </div>
}

