import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import "fake-indexeddb/auto"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { createTarGz } from "./archive"
import { cloneAndCollect } from "./git"

const url = "https://git.example/org/project.git"
const repo = mkdtempSync(join(tmpdir(), "dgit-"))
const git = (...args: string[]) => execFileSync("git", args, { cwd: repo })

beforeAll(() => {
  git("init", "-q", "-b", "main")
  git("config", "commit.gpgsign", "false")
  git("config", "user.name", "Test")
  git("config", "user.email", "test@example.com")
  mkdirSync(join(repo, "docs"))
  writeFileSync(join(repo, "README"), "project")
  writeFileSync(join(repo, "docs/guide"), "main")
  git("add", ".")
  git("commit", "-qm", "first")
  git("switch", "-qc", "release")
  writeFileSync(join(repo, "docs/guide"), "release")
  git("commit", "-qam", "second")
  git("switch", "-q", "main")

  // Keep the browser HTTP client and LightningFS, but serve Git locally.
  vi.stubGlobal("fetch", async (request: string, init: RequestInit) => {
    if (request.endsWith("/info/refs?service=git-upload-pack")) {
      const refs = git(
        "upload-pack",
        "--stateless-rpc",
        "--advertise-refs",
        "."
      )
      return new Response(
        Buffer.concat([
          Buffer.from("001e# service=git-upload-pack\n0000"),
          refs,
        ]),
        {
          headers: {
            "Content-Type": "application/x-git-upload-pack-advertisement",
          },
        }
      )
    }
    if (!request.endsWith("/git-upload-pack")) throw new Error(request)
    const input = new Uint8Array(await new Response(init.body).arrayBuffer())
    const pack = execFileSync("git", ["upload-pack", "--stateless-rpc", "."], {
      cwd: repo,
      input,
    })
    return new Response(new Uint8Array(pack), {
      headers: { "Content-Type": "application/x-git-upload-pack-result" },
    })
  })
})

afterAll(() => {
  vi.unstubAllGlobals()
  rmSync(repo, { recursive: true, force: true })
})

describe("cloneAndCollect", () => {
  it("isolates concurrent clones even in the same millisecond", async () => {
    const existing = new Set((await indexedDB.databases()).map((db) => db.name))
    const clock = vi.spyOn(Date, "now").mockReturnValue(1700000000000)
    try {
      const results = await Promise.allSettled([
        cloneAndCollect({ url, shallow: true }),
        cloneAndCollect({ url, shallow: true }),
      ])
      const stores = (await indexedDB.databases()).filter(
        (db) =>
          !existing.has(db.name) &&
          db.name?.startsWith("dgit-") &&
          !db.name.endsWith("_lock")
      )
      expect(stores).toHaveLength(2)
      expect(results.map((result) => result.status)).toEqual([
        "fulfilled",
        "fulfilled",
      ])
    } finally {
      clock.mockRestore()
    }
  })

  it("rejects a missing path instead of returning the full checkout", async () => {
    await expect(
      cloneAndCollect({ url, shallow: true, subpath: "missing" })
    ).rejects.toThrow('Path "missing" not found')
  })

  it("uses the requested branch and keeps a directory relative and history-free", async () => {
    const options = { url, ref: "release", shallow: false, subpath: "docs" }
    const files = await cloneAndCollect(options)
    expect([...files.keys()]).toEqual(["guide"])
    expect(new TextDecoder().decode(files.get("guide"))).toBe("release")
  })

  it("collects a selected file under its basename", async () => {
    const files = await cloneAndCollect({
      url,
      shallow: true,
      subpath: "docs/guide",
    })
    expect([...files.keys()]).toEqual(["guide"])
    expect(new TextDecoder().decode(files.get("guide"))).toBe("main")
  })

  it("includes usable history only for full-history repository downloads", async () => {
    const options = { url, ref: "release", shallow: false }
    const files = await cloneAndCollect(options)
    expect(files.has(".git/HEAD")).toBe(true)
    const extracted = mkdtempSync(join(tmpdir(), "dgit-check-"))
    try {
      execFileSync("tar", ["-xzf", "-"], {
        cwd: extracted,
        input: createTarGz(files),
      })
      const history = execFileSync("git", ["log", "--format=%s"], {
        cwd: extracted,
      })
      expect(history.toString()).toBe("second\nfirst\n")
      expect(
        execFileSync("git", ["rev-parse", "origin/main"], { cwd: extracted })
      ).toEqual(git("rev-parse", "main"))
    } finally {
      rmSync(extracted, { recursive: true, force: true })
    }
    const snapshot = await cloneAndCollect({ url, shallow: true })
    expect(new Set(snapshot.keys())).toEqual(new Set(["README", "docs/guide"]))
  })
})
