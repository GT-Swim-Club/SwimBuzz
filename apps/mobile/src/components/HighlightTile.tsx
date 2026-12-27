import { Text, View } from "react-native"
import type { StatCounter } from "@swimbuzz/shared"
import { spacing, type ColorPalette } from "@swimbuzz/tokens"
import { usePalette, withAlpha } from "@swimbuzz/ui"

function isDropValue(value: string | number) {
  return typeof value === "string" && /^[-−]/.test(value)
}

/** A 1st / 2nd / 3rd place's medal color; nothing past 3rd. */
export function medalColor(c: ColorPalette, place: number | undefined): string | null {
  if (place === 1) return c.medalGold
  if (place === 2) return c.medalSilver
  if (place === 3) return c.medalBronze
  return null
}

/**
 * One highlight: its value (a drop in green), caps label, hint and detail. Also drawn in the Results
 * PNG, which passes `hintBesideLabel` to set a counter's hint after its label ("BUSIEST · 12 races").
 * The carousel passes `medalPlaces` to color a team score's 1st–3rd place gold, silver or bronze,
 * and `clear` to let the page show through instead of a solid card.
 */
export function HighlightTile({
  counter,
  hintBesideLabel = false,
  medalPlaces = false,
  clear = false,
}: {
  counter: StatCounter
  hintBesideLabel?: boolean
  medalPlaces?: boolean
  clear?: boolean
}) {
  const c = usePalette()
  const medal = medalPlaces ? medalColor(c, counter.place) : null
  const besideLabel = hintBesideLabel && counter.hintBesideLabel && counter.hint
  const isText = typeof counter.value === "string" && !/^[-−+]?[\d.:]+$/.test(counter.value)
  return (
    <View
      style={{
        flex: 1,
        minWidth: 0,
        justifyContent: "center",
        alignItems: "center",
        paddingHorizontal: spacing.xs,
        paddingVertical: spacing.sm,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: clear ? withAlpha(c.text, 0.08) : c.borderSecondary,
        backgroundColor: clear ? undefined : c.bgContainer,
      }}
    >
      <Text
        // Room for names tied for a highlight ("Ann Lee, Bo Kim & Cy Diaz").
        numberOfLines={isText ? 3 : 1}
        adjustsFontSizeToFit
        minimumFontScale={0.6}
        style={{
          fontSize: isText ? 16 : 20,
          fontWeight: medal ? "700" : "600",
          textAlign: "center",
          fontVariant: ["tabular-nums"],
          color: medal ?? (isDropValue(counter.value) ? c.successText : c.text),
        }}
      >
        {String(counter.value)}
      </Text>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.75}
        style={{
          marginTop: 4,
          fontSize: 10,
          fontWeight: "500",
          letterSpacing: 0.25,
          textTransform: "uppercase",
          color: c.textTertiary,
        }}
      >
        {counter.label}
        {besideLabel ? (
          <Text style={{ fontSize: 12, fontWeight: "400", letterSpacing: 0, textTransform: "none", color: c.textSecondary }}>
            {` · ${counter.hint}`}
          </Text>
        ) : null}
      </Text>
      {counter.hint && !besideLabel ? (
        <Text numberOfLines={1} style={{ marginTop: 2, fontSize: 12, color: c.textSecondary }}>
          {counter.hint}
        </Text>
      ) : null}
      {counter.detail ? (
        <Text numberOfLines={1} style={{ marginTop: 1, fontSize: 11, color: c.textTertiary }}>
          {counter.detail}
        </Text>
      ) : null}
    </View>
  )
}
