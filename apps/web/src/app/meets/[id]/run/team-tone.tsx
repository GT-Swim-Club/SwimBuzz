import TeamPill from "@/components/meet/TeamPill"
import { teamPillTones, type IntrasquadState } from "@swimbuzz/shared"

/** A team's pill in the color its name picks, as on the meet page. */
export function TeamPillToneFor({
  settings,
  team,
  className,
}: {
  settings: Pick<IntrasquadState["settings"], "teamOne" | "teamTwo">
  team: 1 | 2 | null
  className?: string
}) {
  if (!team) return null
  const name = team === 1 ? settings.teamOne : settings.teamTwo
  return <TeamPill team={name} tone={teamPillTones([settings.teamOne, settings.teamTwo])[name]} className={className} />
}
