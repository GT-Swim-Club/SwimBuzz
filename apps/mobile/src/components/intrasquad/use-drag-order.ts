import { useEffect, useRef, useState, type ComponentRef, type RefObject } from "react"
import { PanResponder, useWindowDimensions, type GestureResponderHandlers, type ScrollView, type View } from "react-native"
import { dropIndex } from "@swimbuzz/shared/intrasquad"
import { selectionTick } from "../../lib/haptics"

/** The page a list is in, which scrolls when a row is dragged to its top or bottom. */
export type PageScroll = {
  ref: RefObject<ComponentRef<typeof ScrollView> | null>
  /** How far it's scrolled now. */
  offset: () => number
  /** Held still while a row is dragged. */
  setDragging: (dragging: boolean) => void
  /** Covered at the top by the header, and at the bottom by the tab bar. */
  top: number
  bottom: number
}

/** Dragging this near the top or bottom scrolls the page, faster the nearer. */
const EDGE = 70
const MAX_SPEED = 14

type Moving = {
  id: string
  to: number
  /** The finger, on the screen. */
  y: number
  /** Each row's box on the screen when the drag began, by event id. */
  boxes: Map<string, { top: number; height: number }>
  /** The page's offset then, and how far the drag has scrolled it since. */
  offset: number
  scrolled: number
  frame: number | null
}

/** Drag rows into another order by their handles. `drag` is the row on the move and the place it would land in. */
export function useDragOrder(ids: readonly string[], onMove: (id: string, to: number) => void, page: PageScroll) {
  const { height } = useWindowDimensions()
  const rows = useRef(new Map<string, ComponentRef<typeof View>>())
  const handles = useRef(new Map<string, GestureResponderHandlers>())
  const active = useRef<Moving | null>(null)
  const latest = useRef({ ids, onMove, page, height })
  latest.current = { ids, onMove, page, height }
  const [drag, setDrag] = useState<{ id: string; to: number } | null>(null)
  useEffect(
    () => () => {
      if (active.current) latest.current.page.setDragging(false)
      stop()
    },
    []
  )

  function stop() {
    if (active.current?.frame != null) cancelAnimationFrame(active.current.frame)
    active.current = null
  }

  function begin(id: string) {
    const { ids: order, page: at } = latest.current
    const to = order.indexOf(id)
    const boxes: Moving["boxes"] = new Map()
    active.current = { id, to, y: 0, boxes, offset: at.offset(), scrolled: 0, frame: null }
    for (const other of order) {
      rows.current.get(other)?.measureInWindow((_x, top, _width, tall) => boxes.set(other, { top, height: tall }))
    }
    at.setDragging(true)
    setDrag({ id, to })
    selectionTick()
  }

  function aim() {
    const moving = active.current
    if (!moving) return
    const { ids: order } = latest.current
    const from = order.indexOf(moving.id)
    // Someone else took it out of the meet.
    if (from < 0) return end()
    if (order.some((id) => !moving.boxes.has(id))) return
    const middles = order.map((id) => {
      const box = moving.boxes.get(id)!
      return box.top + box.height / 2
    })
    const to = dropIndex(middles, from, moving.y + moving.scrolled)
    if (to === moving.to) return
    moving.to = to
    setDrag({ id: moving.id, to })
    selectionTick()
  }

  function scroll() {
    const moving = active.current
    if (!moving) return
    moving.frame = null
    const { ids: order, page: at, height: screen } = latest.current
    const first = moving.boxes.get(order[0]!)
    const last = moving.boxes.get(order[order.length - 1]!)
    if (!first || !last) return
    const top = at.top + EDGE
    const bottom = screen - at.bottom - EDGE
    // Only as far as brings the first or last row into view.
    const up = first.top - moving.scrolled < at.top ? top - moving.y : 0
    const down = last.top + last.height - moving.scrolled > screen - at.bottom ? moving.y - bottom : 0
    const near = Math.min(1, Math.max(up, down) / EDGE)
    if (near <= 0) return
    moving.scrolled += Math.ceil(near * MAX_SPEED) * (up > down ? -1 : 1)
    at.ref.current?.scrollTo({ y: moving.offset + moving.scrolled, animated: false })
    aim()
    if (active.current) active.current.frame = requestAnimationFrame(scroll)
  }

  function end() {
    stop()
    latest.current.page.setDragging(false)
    setDrag(null)
  }

  function handleProps(id: string): GestureResponderHandlers {
    const made = handles.current.get(id)
    if (made) return made
    const { panHandlers } = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => begin(id),
      onPanResponderMove: (_, gesture) => {
        const moving = active.current
        if (!moving) return
        moving.y = gesture.moveY
        aim()
        if (active.current && moving.frame == null) moving.frame = requestAnimationFrame(scroll)
      },
      onPanResponderRelease: () => {
        const moving = active.current
        end()
        if (moving && latest.current.ids.indexOf(moving.id) !== moving.to) latest.current.onMove(moving.id, moving.to)
      },
      onPanResponderTerminate: end,
    })
    handles.current.set(id, panHandlers)
    return panHandlers
  }

  return {
    drag,
    /** On the part of a row that's always there, whatever is open under it. */
    rowRef: (id: string) => (view: ComponentRef<typeof View> | null) => {
      if (view) rows.current.set(id, view)
      else rows.current.delete(id)
    },
    handleProps,
  }
}
