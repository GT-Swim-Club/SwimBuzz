"use client"

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react"
import { getPageScrollArea } from "@/lib/page-scroll"
import { dropIndex } from "@swimbuzz/shared/intrasquad"

/** Dragging this near the top or bottom of the page scrolls it, faster the nearer. */
const EDGE = 80
const MAX_SPEED = 18

type Drag = { id: string; to: number }

/**
 * Drag rows into another order by their handles, by touch too. Arrow keys on a handle move its row by one.
 * `drag` is the row on the move and the place it would land in.
 */
export function useDragOrder(ids: readonly string[], onMove: (id: string, to: number) => void) {
  const rows = useRef(new Map<string, HTMLElement>())
  const active = useRef<{ id: string; to: number; y: number; frame: number | null } | null>(null)
  const latest = useRef({ ids, onMove })
  const [drag, setDrag] = useState<Drag | null>(null)
  useEffect(() => {
    latest.current = { ids, onMove }
  })
  useEffect(() => stop, [])

  function stop() {
    if (active.current?.frame != null) cancelAnimationFrame(active.current.frame)
    active.current = null
  }

  function aim() {
    const moving = active.current
    if (!moving) return
    const { ids: order } = latest.current
    const from = order.indexOf(moving.id)
    // Someone else took it out of the meet.
    if (from < 0) return end()
    const middles = order.map((id) => {
      const box = rows.current.get(id)?.getBoundingClientRect()
      return box ? box.top + box.height / 2 : 0
    })
    const to = dropIndex(middles, from, moving.y)
    if (to === moving.to) return
    moving.to = to
    setDrag({ id: moving.id, to })
  }

  function scroll() {
    const moving = active.current
    const area = getPageScrollArea()
    if (!moving || !area) return
    const above = area.top + EDGE - moving.y
    const below = moving.y - (area.top + area.height - EDGE)
    const near = Math.min(1, Math.max(above, below) / EDGE)
    moving.frame = null
    if (near <= 0) return
    area.scroller.scrollBy(0, Math.ceil(near * MAX_SPEED) * (above > 0 ? -1 : 1))
    aim()
    if (active.current) active.current.frame = requestAnimationFrame(scroll)
  }

  function end() {
    stop()
    setDrag(null)
  }

  return {
    drag,
    /** On the part of a row that's always there, whatever is open under it. */
    rowRef: (id: string) => (element: HTMLElement | null) => {
      if (element) rows.current.set(id, element)
      else rows.current.delete(id)
    },
    handleProps: (id: string) => ({
      onPointerDown(event: PointerEvent<HTMLElement>) {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        const to = latest.current.ids.indexOf(id)
        active.current = { id, to, y: event.clientY, frame: null }
        setDrag({ id, to })
      },
      onPointerMove(event: PointerEvent<HTMLElement>) {
        const moving = active.current
        if (!moving) return
        moving.y = event.clientY
        aim()
        if (active.current && moving.frame == null) moving.frame = requestAnimationFrame(scroll)
      },
      onPointerUp() {
        const moving = active.current
        end()
        if (moving && latest.current.ids.indexOf(moving.id) !== moving.to) latest.current.onMove(moving.id, moving.to)
      },
      onPointerCancel: end,
      onLostPointerCapture: end,
      onKeyDown(event: KeyboardEvent<HTMLElement>) {
        const by = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0
        const to = latest.current.ids.indexOf(id) + by
        if (by === 0) return
        event.preventDefault()
        if (to >= 0 && to < latest.current.ids.length) latest.current.onMove(id, to)
      },
    }),
  }
}
