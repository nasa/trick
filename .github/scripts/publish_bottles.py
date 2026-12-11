"""Trick release policy around Homebrew's pr-pull and bottle --merge."""

import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path

FORMULA = "Formula/trick.rb"
WORKFLOW = "brew_tests.yml"
PLATFORMS = {
    "xcode-27": "arm64_golden_gate",
    "macos-26": "arm64_tahoe",
    "macos-15": "arm64_sequoia",
}
VERSION = r"[0-9]+\.[0-9]+\.[0-9]+"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def git(*args):
    return subprocess.check_output(["git", *args], text=True)


def api(path):
    return json.loads(subprocess.check_output(["gh", "api", path]))


def reviewed_tag(pr, repo, sha):
    branch = re.fullmatch(rf"brew-({VERSION})", pr["head"]["ref"])
    require(
        branch
        and pr["state"] == "open"
        and not pr["draft"]
        and pr["commits"] == 1
        and (pr["user"] or {}).get("login") == "github-actions[bot]"
        and (pr["head"]["repo"] or {}).get("full_name") == repo
        and pr["base"]["repo"]["full_name"] == repo
        and pr["base"]["ref"] == "master"
        and pr["head"]["sha"] == sha,
        "Expected the open release bot PR to master at the reviewed SHA",
    )
    return branch[1]


def check_formula(base, proposed, repo, tag):
    # pr-pull loads Ruby. Reconstruct the bot's only allowed edit before brew sees it.
    archive = f"https://github.com/{repo}/archive/refs/tags/"
    old = re.search(
        rf'^  url "{re.escape(archive)}({VERSION})\.tar\.gz"$', base, re.MULTILINE
    )
    checksum = re.search(r'^  sha256 "[a-f0-9]{64}"$', proposed, re.MULTILINE)
    require(old and checksum, "Unexpected source URL or checksum")
    require(
        tuple(map(int, old[1].split("."))) < tuple(map(int, tag.split("."))),
        "Not a forward bump",
    )
    expected = base.replace(old[0], f'  url "{archive}{tag}.tar.gz"')
    expected = re.sub(
        r'^  sha256 "[a-f0-9]{64}"$', checksum[0], expected, count=1, flags=re.MULTILINE
    )
    expected = re.sub(r"^  revision [0-9]+\n", "", expected, flags=re.MULTILINE)
    require(
        proposed == expected,
        "PR changes more than the release URL, checksum and revision",
    )


def preflight(repo, number, sha):
    tag = reviewed_tag(api(f"repos/{repo}/pulls/{number}"), repo, sha)
    parent = f"{sha}^"
    require(
        len(git("rev-list", "--parents", "-n1", sha).split()) == 2,
        "Not a single-parent bump",
    )
    try:
        git("merge-base", "--is-ancestor", parent, "HEAD")
    except subprocess.CalledProcessError as error:
        if error.returncode != 1:  # Only status 1 means "not an ancestor".
            raise
        raise ValueError(
            "Bump parent is not on master; rebase, review and rebuild"
        ) from error
    require(
        git("diff", "--name-status", "--no-renames", parent, sha) == f"M\t{FORMULA}\n"
        and git("ls-tree", sha, FORMULA).startswith("100644 blob ")
        and not git(
            "diff",
            "--name-only",
            parent,
            "HEAD",
            "--",
            FORMULA,
            f".github/workflows/{WORKFLOW}",
        ),
        "Expected a formula-only bump on the current recipe and producer; rebase, review and rebuild",
    )
    check_formula(
        git("show", f"HEAD:{FORMULA}"), git("show", f"{sha}:{FORMULA}"), repo, tag
    )
    runs = api(
        f"repos/{repo}/actions/workflows/{WORKFLOW}/runs?event=pull_request&status=success&head_sha={sha}"
    )
    for run in runs["workflow_runs"]:
        if (
            run["head_sha"] == sha
            and run["head_branch"] == f"brew-{tag}"
            and (run["head_repository"] or {}).get("full_name") == repo
            and run["event"] == "pull_request"
            and run["conclusion"] == "success"
            and any(p["number"] == int(number) for p in run["pull_requests"])
        ):
            run_id = run["id"]
            prefix = f"bottles_{run_id}_"
            artifacts = api(f"repos/{repo}/actions/runs/{run_id}/artifacts")
            names = {
                a["name"]
                for a in artifacts["artifacts"]
                if not a["expired"] and a["name"].startswith(prefix)
            }
            require(
                names == {prefix + os_name for os_name in PLATFORMS},
                "Incomplete CI bottle set",
            )
            return tag, run_id, run["run_attempt"]
    raise ValueError(f"No successful {WORKFLOW} for PR #{number} at {sha}")


def bottle_files(directory, repo, tag, sha, release):
    """Check the entire set before Homebrew reads metadata or any upload starts."""
    require(
        release["tag_name"] == tag and not release["draft"],
        f"Expected published release {tag}",
    )
    existing = {asset["name"]: asset for asset in release["assets"]}
    expected, manifests, missing = set(), [], []
    for platform in PLATFORMS.values():
        stem = f"trick--{tag}.{platform}.bottle"
        manifest, archive = directory / f"{stem}.json", directory / f"{stem}.tar.gz"
        expected.update((manifest, archive))
        require(
            all(p.is_file() and not p.is_symlink() for p in (manifest, archive)),
            f"Missing or unsafe {platform} bottle",
        )
        name = archive.name.replace("--", "-", 1)
        with archive.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        record = json.loads(manifest.read_bytes())
        full_name = f"{repo.lower()}/trick"
        require(set(record) == {full_name}, "Unexpected formula in bottle")
        formula, bottle = record[full_name]["formula"], record[full_name]["bottle"]
        # bottle --merge resolves this path relative to the Homebrew repository.
        owner, tap = repo.lower().split("/")
        require(
            formula["path"] == f"Library/Taps/{owner}/homebrew-{tap}/{FORMULA}"
            and formula["tap_git_revision"] == sha
            and formula["pkg_version"] == tag
            and bottle["root_url"]
            == f"https://github.com/{repo}/releases/download/{tag}"
            and bottle["rebuild"] == 0
            and set(bottle["tags"]) == {platform},
            f"Unexpected source or platform in {manifest.name}",
        )
        entry = bottle["tags"][platform]
        require(
            entry["filename"] == name
            and entry["local_filename"] == archive.name
            and entry["sha256"] == digest
            and entry.get("cellar", bottle.get("cellar"))
            in ("any", "any_skip_relocation", "/opt/homebrew/Cellar"),
            f"Unexpected bottle metadata or checksum for {name}",
        )
        manifests.append(manifest)
        if name not in existing:
            missing.append((archive, directory / name))
        else:
            asset = existing[name]
            require(
                asset["state"] == "uploaded"
                and asset.get("digest") == f"sha256:{digest}",
                f"Conflicting asset: {name}",
            )
    require(set(directory.iterdir()) == expected, "Unexpected files from pr-pull")
    return manifests, missing


def finish(repo, number, sha):
    tag, run, attempt = (os.environ[k] for k in ("TAG", "RUN_ID", "ATTEMPT"))
    require(os.environ.get("BOTTLE_DIR"), "pr-pull did not return bottles")
    directory = Path(os.environ["BOTTLE_DIR"])
    tap = Path(os.environ["TAP_DIR"])
    require(
        git("-C", tap, "rev-parse", "HEAD").strip() == sha,
        "pr-pull did not apply the reviewed head",
    )
    manifests, missing = bottle_files(
        directory, repo, tag, sha, api(f"repos/{repo}/releases/tags/{tag}")
    )
    current = api(f"repos/{repo}/actions/runs/{run}")
    require(
        str(current["run_attempt"]) == attempt and current["conclusion"] == "success",
        "Build rerun during download",
    )
    # Keep a distinct asset per target rather than synthesizing an `all` bottle.
    subprocess.run(
        ["brew", "bottle", "--merge", "--write", "--no-all-checks", *manifests],
        cwd=directory,
        check=True,
    )
    commit = git("-C", tap, "rev-parse", "HEAD").strip()
    require(
        git("-C", tap, "rev-parse", "HEAD^").strip() == sha
        and git("-C", tap, "diff", "--name-status", sha, commit) == f"M\t{FORMULA}\n",
        "Homebrew did not produce the expected formula commit",
    )
    reviewed_tag(api(f"repos/{repo}/pulls/{number}"), repo, sha)
    if missing:
        files = [archive.rename(remote) for archive, remote in missing]
        subprocess.run(
            ["gh", "release", "upload", "--repo", repo, "--", tag, *files], check=True
        )
    return commit


if __name__ == "__main__":
    repo, number, sha = (
        os.environ[k] for k in ("GITHUB_REPOSITORY", "PR_NUMBER", "HEAD_SHA")
    )
    try:
        require(
            re.fullmatch(r"[1-9][0-9]*", number) and re.fullmatch(r"[a-f0-9]{40}", sha),
            "Invalid PR number or SHA",
        )
        if sys.argv[1:] == ["preflight"]:
            tag, run, attempt = preflight(repo, number, sha)
            with Path(os.environ["GITHUB_OUTPUT"]).open("a") as output:
                print(f"tag={tag}\nrun={run}\nattempt={attempt}", file=output)
        elif sys.argv[1:] == ["finish"]:
            commit = finish(repo, number, sha)
            with Path(os.environ["GITHUB_OUTPUT"]).open("a") as output:
                print(f"commit={commit}", file=output)
        else:
            sys.exit("Expected preflight or finish")
    except (KeyError, ValueError, subprocess.CalledProcessError) as error:
        sys.exit(f"Bottle publication stopped: {error}")
