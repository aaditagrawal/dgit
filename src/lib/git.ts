export type CloneProgress = {
  phase: string
  loaded: number
  total: number
}

export type CloneOptions = {
  url: string
  ref?: string
  shallow: boolean
  subpath?: string | null
  onProgress?: (progress: CloneProgress) => void
}

const CORS_PROXY = "https://dgit-cors-proxy.spanner.workers.dev"
const CLONE_DIR = "/repo"

export function planCheckout(options: CloneOptions) {
  return {
    git: {
      url: options.url,
      ref: undefined,
      singleBranch: true,
      depth: options.shallow ? 1 : undefined,
    },
    root: options.subpath ? CLONE_DIR + "/" + options.subpath : CLONE_DIR,
    includeHistory: false,
  }
}

async function ensureBuffer(): Promise<void> {
  if (globalThis.Buffer !== undefined) return

  const { Buffer } = await import("buffer")
  Object.defineProperty(globalThis, "Buffer", {
    value: Buffer,
    writable: true,
    configurable: true,
  })
}

export async function cloneAndCollect(
  options: CloneOptions
): Promise<Map<string, Uint8Array>> {
  // Buffer must exist before isomorphic-git runs (ESM build checks global Buffer).
  await ensureBuffer()

  // Dynamic imports to avoid SSR issues - these are browser-only modules
  const [git, { default: http }, { default: LightningFS }] = await Promise.all([
    import("isomorphic-git"),
    import("isomorphic-git/http/web"),
    import("@isomorphic-git/lightning-fs"),
  ])

  const fsName = "dgit-" + Date.now()
  const fs = new LightningFS(fsName)
  const pfs = fs.promises
  const plan = planCheckout(options)

  try {
    await pfs.mkdir(CLONE_DIR)

    await git.clone({
      fs,
      http,
      dir: CLONE_DIR,
      corsProxy: CORS_PROXY,
      ...plan.git,
      onProgress(event) {
        options.onProgress?.({
          phase: event.phase,
          loaded: event.loaded,
          total: event.total,
        })
      },
    })

    const files = new Map<string, Uint8Array>()

    try {
      await pfs.stat(plan.root)
    } catch {
      throw new Error(`Path "${options.subpath}" not found in the repository`)
    }

    await walkFs(pfs, plan.root, plan.root, files, plan.includeHistory)
    return files
  } finally {
    fs.init(fsName, { wipe: true })
  }
}

type PromisifiedFS = {
  readdir: (path: string) => Promise<Array<string>>
  stat: (path: string) => Promise<{ isDirectory: () => boolean }>
  readFile: (path: string) => Promise<Uint8Array>
}

async function walkFs(
  pfs: PromisifiedFS,
  baseDir: string,
  currentDir: string,
  files: Map<string, Uint8Array>,
  includeHistory = false
): Promise<void> {
  const entries = await pfs.readdir(currentDir)

  for (const entry of entries) {
    if (entry === ".git" && !includeHistory) continue

    const fullPath = currentDir + "/" + entry
    const stat = await pfs.stat(fullPath)

    if (stat.isDirectory()) {
      await walkFs(pfs, baseDir, fullPath, files)
    } else {
      const data = await pfs.readFile(fullPath)
      const relativePath = fullPath.slice(baseDir.length + 1)
      files.set(relativePath, data)
    }
  }
}
