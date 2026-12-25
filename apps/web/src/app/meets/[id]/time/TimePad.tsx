"use client"

import { useSyncExternalStore } from "react"
import { AppIcon } from "@/components/ui/AppIcon"
import { TIME_PAD_ROWS } from "@swimbuzz/shared"

const TOUCH = "(pointer: coarse)"

/** Whether typing is on a touch screen, where the page shows its own number pad. */
export function useTouch(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(TOUCH)
      query.addEventListener("change", onChange)
      return () => query.removeEventListener("change", onChange)
    },
    () => window.matchMedia(TOUCH).matches,
    () => false
  )
}

/** Room for the pad below the page. */
export const TIME_PAD_SPACE = "pb-84"

/** A number pad with a colon, along the bottom of the screen in place of the phone's keyboard. */
export function TimePad({ onKey, onDone }: { onKey: (key: string) => void; onDone: () => void }) {
  return (
    <div
      data-time-pad
      role="group"
      aria-label="Number pad"
      className="fixed inset-x-0 bottom-0 z-40 touch-manipulation select-none border-t border-border bg-background-layout px-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))]"
    >
      <div className="mx-auto flex max-w-2xl justify-end">
        <button type="button" aria-label="Done" onClick={onDone} className="flex h-10 w-14 items-center justify-center rounded-lg text-accent active:bg-background-hover">
          <AppIcon name="check" className="h-6 w-6" />
        </button>
      </div>
      <div className="mx-auto grid max-w-2xl grid-cols-3 gap-1.5">
        {TIME_PAD_ROWS.flat().map((keys) => (
          <div key={keys} className="flex gap-1.5">
            {[...keys].map((key) => (
              <button
                key={key}
                type="button"
                aria-label={key === "<" ? "Delete" : key === ":" ? "Colon" : key === "." ? "Decimal point" : undefined}
                // On the way down, like a keyboard; and the time box keeps the cursor.
                onPointerDown={(e) => {
                  e.preventDefault()
                  onKey(key)
                }}
                onMouseDown={(e) => e.preventDefault()}
                // A screen reader's press has no pointer.
                onClick={(e) => e.detail === 0 && onKey(key)}
                className="flex h-12 flex-1 items-center justify-center rounded-lg border border-border bg-background text-2xl tabular-nums text-foreground active:bg-background-hover"
              >
                {key === "<" ? <AppIcon name="backspace" className="h-6 w-6" /> : key}
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
