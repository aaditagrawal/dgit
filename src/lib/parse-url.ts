export type ParsedRepo = {
  url: string
  repoName: string
  subpath: string | null
  ref?: string
}

export function parseRepoUrl(input: string): ParsedRepo {
  let url = input.trim()

  if (!url) {
    throw new Error("Please enter a repository URL")
  }

  if (!/^https?:\/\//i.test(url)) {
    url = "https://" + url
  }

  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new Error("Invalid URL format")
  }

  if (!parsed.hostname) {
    throw new Error("Invalid URL: missing hostname")
  }

  return parseRepoLocation(parsed)
}

export function parseRepoLocation(
  parsed: Pick<URL, "origin" | "pathname">
): ParsedRepo {
  const path = parsed.pathname.replace(/\/+$/, "")
  // GitLab's /-/ separator allows nested groups. GitHub and Bitbucket
  // put the view immediately after the owner and repository.
  const view =
    path.match(/^(.+?)\/-\/(?:tree|blob)\/([^/]+)(?:\/(.+))?$/) ??
    path.match(/^(\/[^/]+\/[^/]+)\/(?:tree|blob|src)\/([^/]+)(?:\/(.+))?$/)
  const repoPath = (view ? view[1] : path).replace(/\.git$/, "")
  const pathParts = repoPath.split("/").filter(Boolean)

  if (pathParts.length < 2) {
    throw new Error(
      "Invalid repository URL. Expected format: https://github.com/user/repo"
    )
  }

  const subpath = view?.[3] ? decodeURIComponent(view[3]) : null
  if (
    subpath
      ?.split("/")
      .some((part) => !part || part === "." || part === ".." || part === ".git")
  ) {
    throw new Error("Expected a file or folder in the working tree")
  }

  return {
    url: `${parsed.origin}${repoPath}.git`,
    repoName: pathParts[pathParts.length - 1],
    ref: view ? decodeURIComponent(view[2]) : undefined,
    subpath,
  }
}
