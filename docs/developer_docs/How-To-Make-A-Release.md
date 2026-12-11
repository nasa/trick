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

**For a bot PR already open during rollout, rebase last.** First merge the
publisher workflow into `master`. Then land any recipe fixes from the bot PR
through a separate reviewed PR; do not squash them into the version bump.
Only after those changes are on `master`, rebase the single version-bump
commit onto it. Use the **new head SHA** for the review, builds, and dispatch
below. A change to `Formula/trick.rb` or `brew_tests.yml` after the bump's
parent makes earlier build results ineligible.

1. Review the bot's `brew-X.Y.Z` PR: it should change only the source URL and
   checksum in `Formula/trick.rb` and remove any old `revision`. If held,
   click **Approve and run workflows**. Wait for every job in **test and build
   bottles** to pass for the commit you reviewed.
2. **Do not merge the PR yet.** Open **Actions → publish bottles → Run
   workflow**, select `master`, and enter the PR number and the full
   40-character SHA of that reviewed commit. Labels do not publish bottles.
3. The publisher checks the formula-only diff before letting `brew pr-pull`
   apply the reviewed SHA and download artifacts from its successful CI run.
   Homebrew writes the bottle block. The publisher attaches only missing
   bottles to the existing `X.Y.Z` release (not whichever release is Latest).
   It prints the checksum commit SHA and requests a normal squash merge.
   If that commit is on the PR but the merge did not finish, **do not run the
   publisher again**. Review the checksum commit. GitHub can hold checks for
   [bot-updated PRs](https://docs.github.com/en/actions/concepts/security/github_token#when-github_token-triggers-workflow-runs)
   for approval. If a bottle check is required on the checksum commit, approving
   it rebuilds the bottles for CI; it does not replace the release assets.
   Satisfy the normal merge requirements and squash-merge that commit. If the
   `brew-X.Y.Z` branch remains afterward, delete it from the merged PR.

If publication stops **before** the checksum commit, retry the dispatch with
the same inputs. Identical already-uploaded assets are skipped; a conflicting
digest stops publication without replacing the asset. Investigate a conflict
rather than deleting the asset or rebuilding blindly. A moved PR, expired
artifacts, or an outdated formula/build workflow requires a new review and a
successful matching build; do not substitute artifacts from a different run.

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
  files. The macOS bottles arrive after the maintainer dispatches **publish bottles**.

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
**Generate release notes**. For a missing prerelease bump PR, make the change
by hand as described above. A hand-opened formula PR can run the Homebrew
tests but is not eligible for the release bot's bottle publisher.
