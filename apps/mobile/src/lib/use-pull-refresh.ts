import { useCallback, useState } from "react"

/**
 * Pull-to-refresh state that only spins for an actual pull. Binding a RefreshControl to a query's
 * `isFetching` pushes the page down on every background refetch, e.g. returning to a tab.
 */
export function usePullRefresh(load: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false)
  const onRefresh = useCallback(() => {
    setRefreshing(true)
    void load()
      .catch(() => {})
      .finally(() => setRefreshing(false))
  }, [load])
  return { refreshing, onRefresh }
}
