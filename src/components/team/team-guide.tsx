import { useState } from "react"
import { BookOpen, X } from "lucide-react"
import { Button } from "@/components/ui/button"

const STORAGE_KEY = "prism.teamGuide.hidden"

// GitHub ideas in plain words, for people who have never used GitHub.
const TERMS: [string, string, string][] = [
  ["Repository", "Team", "A shared place your group works from"],
  ["Your branch", "My Data", "Your private workspace. Only you can see or change it."],
  ["Commit", "Snapshot", "A saved copy of your dataset at the moment you submit"],
  ["Pull request", "Submission", "“Here's my work, please add it to the team”"],
  ["Review and merge", "Review (coming soon)", "A teammate checks it, then accepts or declines it"],
]

const STEPS: [string, string][] = [
  ["Join a team", "Under My teams, create a team and share its join code, or type in a code a teammate gave you."],
  ["Work on your own copy", "Build or edit a dataset in My Data. Nobody else sees it, so you can try things safely."],
  ["Submit it", "Open the dataset, click Submit to team, and write one sentence on what you added or changed. Later edits to your copy don't change what the team sees."],
  ["Wait for review", "It shows under Submissions as Waiting for review, and ends as Merged, Not accepted or Withdrawn."],
  ["Made more changes?", "Withdraw the waiting submission and submit again. A dataset can have one waiting submission per team."],
]

function readHidden() {
  try { return localStorage.getItem(STORAGE_KEY) === "1" } catch { return false }
}

// First-visit guide for the team pages. Once hidden it stays hidden on this
// browser, and a small link brings it back.
export function TeamGuide() {
  const [hidden, setHidden] = useState(readHidden)

  function update(next: boolean) {
    setHidden(next)
    try { localStorage.setItem(STORAGE_KEY, next ? "1" : "0") } catch { /* private mode */ }
  }

  if (hidden) {
    return (
      <Button variant="ghost" size="sm" className="self-start" onClick={() => update(false)}>
        <BookOpen className="size-4" />
        How team sharing works
      </Button>
    )
  }

  return (
    <section aria-labelledby="team-guide-title" className="flex flex-col gap-5 rounded-lg border bg-muted/30 p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="team-guide-title" className="font-semibold">How team sharing works</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            PRISM borrows a few ideas from GitHub, the tool programmers use to work on code together.
            You don't need to know GitHub to use them.
          </p>
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Hide the guide" onClick={() => update(true)}>
          <X className="size-4" />
        </Button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th scope="col" className="py-2 pr-4 font-medium">In GitHub</th>
              <th scope="col" className="py-2 pr-4 font-medium">In PRISM</th>
              <th scope="col" className="py-2 font-medium">What it means for you</th>
            </tr>
          </thead>
          <tbody>
            {TERMS.map(([github, prism, meaning]) => (
              <tr key={github} className="border-b last:border-0">
                <td className="py-2 pr-4 text-muted-foreground">{github}</td>
                <th scope="row" className="py-2 pr-4 text-left font-medium">{prism}</th>
                <td className="py-2">{meaning}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {STEPS.map(([title, text], i) => (
          <li key={title} className="flex gap-3 rounded-md border bg-background p-3">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-medium text-primary-foreground">
              {i + 1}
            </span>
            <div>
              <p className="text-sm font-medium">{title}</p>
              <p className="text-sm text-muted-foreground">{text}</p>
            </div>
          </li>
        ))}
      </ol>

      <Button size="sm" className="self-start" onClick={() => update(true)}>Got it</Button>
    </section>
  )
}
