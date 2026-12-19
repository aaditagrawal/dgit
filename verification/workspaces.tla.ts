// Two tabs using the same origin's LightningFS. A store is live from
// construction until cleanup, including while git.clone is waiting on HTTP.
let stores = ["", ""]
let finished = [false, false]
let startedAt = [-1, -1]

export function begin(tab: 0 | 1, millisecond: 0 | 1) {
  if (stores[tab] || finished[tab]) return
  startedAt[tab] = millisecond
  // One start per tab. Model randomUUID as a fresh value, independent of time.
  stores[tab] = "dgit-" + (tab === 0 ? "uuid-a" : "uuid-b")
}

export function wipe(tab: 0 | 1) {
  if (!stores[tab]) return
  stores[tab] = ""
  finished[tab] = true
}

export const isolatedStores = () => !stores[0] || stores[0] !== stores[1]
