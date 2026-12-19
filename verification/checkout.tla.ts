import { planCheckout } from "../src/lib/git.ts"

// Abstract the await boundaries in cloneAndCollect. The fixture in git.test.ts
// has different docs/guide bytes on main (the default) and release.
type Selection = "repo" | "docs" | "docs/guide" | "missing"
let phase = "idle"
let selected = ""
let branch = ""
let shallow = true
let checkedOut = ""
let history = false
let root = ""
let truncated = false

function plan() {
  return planCheckout({
    url: "https://git.example/org/project.git",
    ref: branch,
    shallow,
    subpath: selected === "repo" ? null : selected,
  })
}

export function start(
  path: Selection,
  ref: "main" | "release",
  snapshot: boolean
) {
  if (phase !== "idle") return
  selected = path
  branch = ref
  shallow = snapshot
  phase = "fetching"
}

export function clone(success: boolean) {
  if (phase !== "fetching") return
  if (success) {
    const settings = plan().git
    checkedOut = settings.ref ?? "main"
    truncated = settings.depth !== undefined || settings.singleBranch
    phase = "stat"
  } else {
    phase = "failed"
  }
}

export function stat() {
  if (phase !== "stat") return
  root = plan().root
  if (root === "/repo/missing") phase = "failed"
  else phase = root === "/repo/docs/guide" ? "readFile" : "readdir"
}

export function collect() {
  if (phase === "readFile") {
    phase = "done"
    return
  }
  if (phase !== "readdir") return
  // LightningFS readdir rejects files. Only the root contains Git metadata.
  phase = root === "/repo/docs/guide" ? "ENOTDIR" : "done"
  history = root === "/repo" && plan().includeHistory
}

export const correctCheckout = () => checkedOut === "" || checkedOut === branch
export const readableSelection = () => phase !== "ENOTDIR"
export const correctHistory = () =>
  phase !== "done" ||
  (shallow || selected !== "repo" ? !history : history && !truncated)
export const correctRoot = () =>
  !root || root === (selected === "repo" ? "/repo" : "/repo/" + selected)
export const noMissingDownload = () =>
  phase !== "done" || selected !== "missing"
