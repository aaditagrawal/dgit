import { describe, expect, it } from "vitest"
import { parseRepoUrl } from "./parse-url"

describe("parseRepoUrl", () => {
  it.each([".git/HEAD", "docs%2F..%2F.git/config", "%2F"])(
    "rejects a selection outside the working tree: %s",
    (path) => {
      expect(() =>
        parseRepoUrl(`https://git.example/org/project/tree/main/${path}`)
      ).toThrow("working tree")
    }
  )

  it.each(["", "/", ".git/", "?tab=readme#top", ".git#readme"])(
    "normalizes a repository link ending in '%s'",
    (ending) => {
      expect(parseRepoUrl(` git.example:8443/org/project${ending} `)).toEqual({
        url: "https://git.example:8443/org/project.git",
        repoName: "project",
        subpath: null,
      })
    }
  )

  it.each(["tree", "-/tree", "src"])(
    "recognizes the %s branch root",
    (route) => {
      expect(
        parseRepoUrl(`https://git.example/org/project/${route}/release/`)
      ).toEqual({
        url: "https://git.example/org/project.git",
        repoName: "project",
        ref: "release",
        subpath: null,
      })
    }
  )

  it.each(["tree", "blob", "-/tree", "-/blob", "src"])(
    "preserves the port, ref and decoded %s path",
    (route) => {
      const group = route.startsWith("-/") ? "org/team" : "org"
      const base = `https://git.example:8443/${group}/project`
      expect(
        parseRepoUrl(`${base}/${route}/feature%2Fone/my%20dir/lib#L1`)
      ).toEqual({
        url: base + ".git",
        repoName: "project",
        ref: "feature/one",
        subpath: "my dir/lib",
      })
    }
  )
})
