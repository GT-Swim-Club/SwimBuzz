import { useState } from "react"
import { Alert } from "react-native"
import { isHtmlEmpty, type IconName } from "@swimbuzz/shared"
import { BottomSheet, Button, Muted } from "@swimbuzz/ui"
import { spacing } from "@swimbuzz/tokens"
import { api } from "../../lib/api"
import { htmlPreview } from "../../lib/html-preview"
import { FormGroup, FormRow } from "../FormRows"
import { RichTextSheet } from "../practices/editor/RichTextSheet"

type TravelKey = "hotel" | "packingList" | "itinerary"
export type TravelDraft = Record<TravelKey, string>

const FIELDS: Array<{ key: TravelKey; label: string; icon: IconName; placeholder: string }> = [
  { key: "hotel", label: "Hotel", icon: "hotel", placeholder: "Name, address, check-in…" },
  { key: "packingList", label: "Packing list", icon: "packingList", placeholder: "Suit, cap, goggles…" },
  { key: "itinerary", label: "Itinerary", icon: "itinerary", placeholder: "Leave campus at…" },
]

/**
 * Staff: edit a meet's travel info with the same formatted text as web. Everything is saved together,
 * so the team hears about new travel info once.
 */
export function MeetTravelSheet({
  meetId,
  initial,
  onClose,
  onSaved,
}: {
  meetId: string
  initial: TravelDraft
  onClose: () => void
  onSaved: () => Promise<unknown>
}) {
  const [draft, setDraft] = useState(initial)
  const [editing, setEditing] = useState<TravelKey | null>(null)
  const [saving, setSaving] = useState(false)
  const changed = FIELDS.some(({ key }) => draft[key] !== initial[key])
  const field = FIELDS.find(({ key }) => key === editing)

  function close() {
    if (saving) return
    if (!changed) return onClose()
    Alert.alert("Discard travel changes?", undefined, [
      { text: "Keep editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: onClose },
    ])
  }

  async function save() {
    setSaving(true)
    try {
      await api.updateMeet(meetId, {
        hotel: draft.hotel.trim() || null,
        packingList: draft.packingList.trim() || null,
        itinerary: draft.itinerary.trim() || null,
      })
      await onSaved()
      onClose()
    } catch (err) {
      Alert.alert("Could not save travel", err instanceof Error ? err.message : "Something went wrong")
      setSaving(false)
    }
  }

  return (
    <BottomSheet
      visible
      dismissible={!changed && !saving}
      onDismissAttempt={close}
      onClose={onClose}
      title="Travel info"
    >
      <FormGroup>
        {FIELDS.map(({ key, label, icon }, index) => (
          <FormRow
            key={key}
            first={index === 0}
            icon={icon}
            label={label}
            value={isHtmlEmpty(draft[key]) ? "" : htmlPreview(draft[key])}
            placeholder="Add"
            onPress={() => setEditing(key)}
          />
        ))}
      </FormGroup>
      <Muted style={{ marginBottom: spacing.sm }}>Ride sign-ups and rooms links are added on the web.</Muted>
      <Button label="Save travel" loading={saving} disabled={!changed} onPress={() => void save()} />
      {field ? (
        <RichTextSheet
          title={field.label}
          initialHtml={draft[field.key]}
          placeholder={field.placeholder}
          onDone={(html) => setDraft((prev) => ({ ...prev, [field.key]: html }))}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </BottomSheet>
  )
}
