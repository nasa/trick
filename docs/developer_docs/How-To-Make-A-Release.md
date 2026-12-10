| [Home](/trick) → [Developer Docs](Developer-Docs-Home) → How to make a release |
| ------------------------------------------------------------------------------ |

# How To Make A Trick Release

Trick releases are automated with
[release-please](https://github.com/googleapis/release-please). This guide
covers what a maintainer still does by hand.

## How it works

- Every pull request is squash-merged with a
  [conventional commit](https://www.conventionalcommits.org/) title, e.g.
  `fix: correct sleep timer overflow`. CI enforces this; allowed types are in
  [`pr-title-lint.yml`](https://github.com/nasa/trick/blob/master/.github/workflows/pr-title-lint.yml).
- On each push to `master`,
  [`release-please.yml`](https://github.com/nasa/trick/blob/master/.github/workflows/release-please.yml)
  keeps one open release pull request, `chore(master): release X.Y.Z`, up to
  date. It contains:
  - the next version, chosen from the commit types,
  - the new `CHANGELOG.md` section, built from the pull request titles,
  - `share/trick/trick_ver.txt` and `trick_source/java/pom.xml` set to that
    version.
- Merging the release pull request creates the release.

### How the version is chosen

| Commits since the last release | Version bump |
| --- | --- |
| A breaking change (`feat!:`, `fix!:`, or a `BREAKING CHANGE:` footer) | Major |
| At least one `feat:` | Minor |
| Only `fix:`, `perf:`, and other types | Patch |

### What goes in the changelog

- `feat` → Added; `fix` → Fixed; `perf`, `refactor` → Changed;
  `revert` → Removed; `security` → Security; `deprecated` → Deprecated.
- `chore`, `docs`, `test`, `ci`, `style`, and `build` are hidden.

The mapping is in
[`release-please-config.json`](https://github.com/nasa/trick/blob/master/release-please-config.json).

## Before the release

1. **Merge everything planned for the release** and close the issues it fixes.
2. **Check the release pull request** (label `autorelease: pending`):
   - The title shows the version you want.
   - The changelog lists the expected changes.
   - `trick_ver.txt` and `pom.xml` are set to the release version.
3. **If the version is wrong**, merge a `chore:` pull request that adds
   `"release-as": "X.Y.Z"` to the `"."` package in
   `release-please-config.json`. The release pull request regenerates with that
   version. The prerelease bump pull request removes the line after the
   release.
4. **Clean up the changelog right before merging**, after everything else is
   merged. Any later merge to `master` regenerates the release pull request and
   discards manual edits. Make the same edits in both places:
   - `CHANGELOG.md` on the `release-please--branches--master` branch, which
     becomes `CHANGELOG.md` on `master`.
   - The changelog section of the release pull request's description, which
     becomes the GitHub Release notes. Keep the `## [X.Y.Z]` heading and the
     bot's opening and closing lines.

   To change an entry for good, fix the pull request title before release
   instead; entries come straight from the titles.

## Make the release

1. On the release pull request, click **Approve and run workflows** if its
   checks are waiting for approval. Pull requests opened by the
   `github-actions` bot need a maintainer to start their checks.
2. Squash-merge the release pull request, keeping its title.

`release-please.yml` then:

| Result | Notes |
| --- | --- |
| Tag `X.Y.Z` and the GitHub Release | Marked Latest |
| Release notes | The changelog section, followed by GitHub's generated "What's Changed", "New Contributors", and "Full Changelog" |
| `vscode-trick-X.Y.Z.vsix` asset | Built and uploaded by `vscode-trick-release.yml` |
| `.deb`, `.rpm`, and signature assets | Built, signed, and uploaded by `publish_packages.yml` |
| Homebrew formula pull request | `chore: bump Homebrew formula to X.Y.Z` |
| Prerelease bump pull request | `chore: bump version to X.Y.(Z+1)-beta` |

The assets appear a few minutes after the release, when their workflows
finish.

## After the release

### Homebrew formula pull request

The bot updates `url` and `sha256` in `Formula/trick.rb` for the new tarball.

1. Click **Approve and run workflows** so `brew_tests` builds and tests the
   bottles on macOS.
2. When it passes, add the `pr-pull` label. `publish_commit` uploads the
   bottles to the release, writes the bottle checksums into the formula, and
   pushes it to `master`. The pull request is then marked merged.

### Prerelease bump pull request

The bot sets `trick_ver.txt` and `pom.xml` to `X.Y.(Z+1)-beta` and removes any
`release-as` line from `release-please-config.json`.

1. Review the diff. For a different prerelease version, edit the branch before
   merging and keep the `x-release-please-version` comments on the version
   lines.
2. Click **Approve and run workflows**, then merge.

The next release pull request replaces the `-beta` version with the release
version.

### Check the release

- The tag has no `v` prefix (`X.Y.Z`).
- The assets are attached: `.vsix`, `.deb`, `.rpm`, and the `.asc` signature
  files. The macOS bottles arrive after the formula pull request is labeled.

## If something is missing

The release is not affected when an asset step fails. Re-run the workflow from
**Actions → \<workflow\> → Run workflow**, select `master`, and enter the
release tag:

| Missing | Workflow |
| --- | --- |
| `.vsix` | vscode-trick release asset |
| `.deb` / `.rpm` | publish deb/rpm packages |

Leave the replace option unchecked unless you mean to overwrite an asset that
is already attached.

For missing release notes sections, edit the release and click
**Generate release notes**. For a missing formula or prerelease bump pull
request, make the change by hand as described above.
