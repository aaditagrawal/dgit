import { parseRepoLocation, type ParsedRepo } from "../src/lib/parse-url.ts"

let target: ParsedRepo | null = null
let input = ""
let remote = ""
let ref = ""
let path = ""

// Supply the URL fields that the host normally computes. JS.tla has no URL.
export function openLink(
  route: "" | ".git" | "/tree" | "/blob" | "/-/tree" | "/-/blob" | "/src",
  port: "" | ":8443",
  ending: "" | "/" | "?tab=readme#top",
  nested: boolean
) {
  if (target) return
  const grouped = route.startsWith("/-/") || !route.startsWith("/")
  const root = grouped && nested ? "/org/team/project" : "/org/project"
  const origin = "https://git.example" + port
  const revision = route.startsWith("/")
  const file = route.endsWith("/blob")
  const suffix = (nested ? "/my%20dir/lib" : "") + (file ? "/README.md" : "")
  const pathname =
    root +
    route +
    (revision ? "/release" + suffix : "") +
    (ending === "/" ? "/" : "")
  input = origin + pathname + (ending === "/" ? "" : ending)
  remote = origin + root + ".git"
  ref = revision ? "release" : ""
  path = revision && nested ? "my dir/lib" : ""
  if (file) path = nested ? "my dir/lib/README.md" : "README.md"
  const location = {
    href: input,
    protocol: "https:",
    hostname: "git.example",
    origin,
    pathname,
  }
  target = parseRepoLocation(location)
}

export const correctPath = () =>
  target === null || (target.subpath ?? "") === path
export const correctName = () =>
  target === null || target.repoName === "project"
export const correctRemote = () => target === null || target.url === remote
export const correctRef = () => target === null || (target.ref ?? "") === ref
