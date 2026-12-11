"""Offline tests for Trick's publishing policy (Homebrew owns the bottle DSL)."""

import hashlib
import json
import os
import tempfile
import unittest
from contextlib import chdir
from pathlib import Path
from unittest.mock import patch

import publish_bottles as pub

REPO, TAG = "nasa/trick", "1.2.4"
BASE = f'class Trick < Formula\n  url "https://github.com/{REPO}/archive/refs/tags/1.2.3.tar.gz"\n  sha256 "{"a" * 64}"\n  revision 2\nend\n'
BUMP = (
    BASE.replace("1.2.3", TAG).replace("a" * 64, "b" * 64).replace("  revision 2\n", "")
)


class ReviewTests(unittest.TestCase):
    def setUp(self):
        root = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(chdir(root))
        pub.git("init", "-qb", "master")
        pub.git("config", "user.name", "Test")
        pub.git("config", "user.email", "test@example.invalid")
        pub.git("config", "commit.gpgsign", "false")
        formula = Path(pub.FORMULA)
        formula.parent.mkdir()
        formula.write_text(BASE)
        pub.git("add", ".")
        pub.git("commit", "-qm", "base")
        pub.git("switch", "-qc", "bump")
        formula.write_text(BUMP)
        pub.git("commit", "-qam", "bump")
        self.sha = pub.git("rev-parse", "HEAD").strip()
        pub.git("switch", "-q", "master")
        self.pr = {
            "state": "open",
            "draft": False,
            "commits": 1,
            "user": {"login": "github-actions[bot]"},
            "base": {"ref": "master", "repo": {"full_name": REPO}},
            "head": {
                "sha": self.sha,
                "ref": "brew-" + TAG,
                "repo": {"full_name": REPO},
            },
        }
        self.run = {
            "head_sha": self.sha,
            "head_branch": "brew-" + TAG,
            "head_repository": {"full_name": REPO},
            "event": "pull_request",
            "conclusion": "success",
            "pull_requests": [{"number": 17}],
            "id": 123,
            "run_attempt": 2,
        }

    def preflight(self, *, platforms=pub.PLATFORMS):
        artifacts = [
            {"name": "bottles_123_" + name, "expired": False} for name in platforms
        ]
        with patch.object(
            pub,
            "api",
            side_effect=[
                self.pr,
                {"workflow_runs": [self.run]},
                {"artifacts": artifacts},
            ],
        ):
            return pub.preflight(REPO, "17", self.sha)

    def test_reviewed_bump_selects_exact_run_and_attempt(self):
        self.assertEqual(self.preflight(), (TAG, 123, 2))

    def test_missing_artifact_prevents_pr_pull(self):
        with self.assertRaisesRegex(ValueError, "Incomplete CI bottle set"):
            self.preflight(platforms=["macos-26", "macos-15"])

    def test_other_pr_fork_failed_run_or_stale_head(self):
        for key, value in (
            ("pull_requests", [{"number": 18}]),
            ("head_repository", None),
            ("conclusion", "failure"),
            ("head_sha", "f" * 40),
        ):
            with (
                self.subTest(key=key),
                patch.dict(self.run, {key: value}),
                self.assertRaisesRegex(ValueError, "No successful"),
            ):
                self.preflight()
        for change in (
            {"commits": 2},
            {"user": None},
            {"head": dict(self.pr["head"], repo=None)},
            {"head": dict(self.pr["head"], sha="f" * 40)},
        ):
            with (
                self.subTest(change=change),
                patch.dict(self.pr, change),
                self.assertRaisesRegex(ValueError, "reviewed SHA"),
            ):
                self.preflight()

    def test_recipe_edits_and_nonforward_bumps(self):
        with self.assertRaisesRegex(ValueError, "changes more"):
            pub.check_formula(
                BASE, BUMP.replace("end\n", "  revision 3\nend\n"), REPO, TAG
            )
        with self.assertRaisesRegex(ValueError, "forward bump"):
            pub.check_formula(BASE, BUMP, REPO, "1.2.3")

    def test_producer_changed_since_reviewed_parent(self):
        workflow = Path(".github/workflows") / pub.WORKFLOW
        workflow.parent.mkdir(parents=True)
        workflow.write_text("changed")
        pub.git("add", ".")
        pub.git("commit", "-qm", "new producer")
        with self.assertRaisesRegex(ValueError, "rebase"):
            self.preflight()

    def test_bump_based_on_unmerged_commit_needs_rebase(self):
        self.sha = pub.git(
            "commit-tree", "bump^{tree}", "-p", "bump", "-m", "bump"
        ).strip()
        self.pr["head"]["sha"] = self.sha
        with self.assertRaisesRegex(ValueError, "not on master; rebase"):
            self.preflight()

    def test_formula_bump_cannot_change_workflow_or_other_files(self):
        pub.git("switch", "-q", "bump")
        Path("other").touch()
        pub.git("add", "other")
        pub.git("commit", "--amend", "--no-edit", "-q")
        self.pr["head"]["sha"] = self.sha = pub.git("rev-parse", "HEAD").strip()
        pub.git("switch", "-q", "master")
        with self.assertRaisesRegex(ValueError, "formula-only bump"):
            self.preflight()


class BottleTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.sha = "f" * 40
        self.release = {"tag_name": TAG, "draft": False, "assets": []}
        for platform in pub.PLATFORMS.values():
            stem = f"trick--{TAG}.{platform}.bottle"
            archive = self.root / (stem + ".tar.gz")
            archive.write_bytes(platform.encode())
            entry = {
                "filename": archive.name.replace("--", "-"),
                "local_filename": archive.name,
                "sha256": hashlib.sha256(archive.read_bytes()).hexdigest(),
            }
            self.record = {
                "formula": {
                    "path": f"Library/Taps/nasa/homebrew-trick/{pub.FORMULA}",
                    "pkg_version": TAG,
                    "tap_git_revision": self.sha,
                },
                "bottle": {
                    "root_url": f"https://github.com/{REPO}/releases/download/{TAG}",
                    "rebuild": 0,
                    "cellar": "any",
                    "tags": {platform: entry},
                },
            }
            self.manifest = self.root / (stem + ".json")
            self.manifest.write_text(json.dumps({REPO + "/trick": self.record}))

    def plan(self):
        return pub.bottle_files(self.root, REPO, TAG, self.sha, self.release)

    def test_partial_retry_skips_only_identical_asset(self):
        manifests, files = self.plan()
        self.assertEqual(len(manifests), 3)
        local, remote = files[-1]
        asset = {
            "name": remote.name,
            "state": "uploaded",
            "digest": "sha256:" + hashlib.sha256(local.read_bytes()).hexdigest(),
        }
        self.release["assets"] = [asset]
        self.assertEqual(self.plan(), (manifests, files[:-1]))
        asset["digest"] = "different"
        with self.assertRaisesRegex(ValueError, "Conflicting asset"):
            self.plan()

    def test_rerun_during_pr_pull_prevents_any_upload_or_merge(self):
        with (
            patch.dict(
                os.environ,
                TAG=TAG,
                RUN_ID="123",
                ATTEMPT="1",
                BOTTLE_DIR=str(self.root),
                TAP_DIR=str(self.root),
            ),
            patch.object(pub, "git", return_value=self.sha),
            patch.object(
                pub,
                "api",
                side_effect=[self.release, {"run_attempt": 2, "conclusion": "success"}],
            ),
            patch("subprocess.run") as write,
            self.assertRaisesRegex(ValueError, "rerun"),
        ):
            pub.finish(REPO, "17", self.sha)
        write.assert_not_called()

    def test_missing_platform_or_wrong_release(self):
        with (
            patch.dict(self.release, tag_name="other"),
            self.assertRaisesRegex(ValueError, "published release"),
        ):
            self.plan()
        self.manifest.unlink()
        with self.assertRaisesRegex(ValueError, "Missing"):
            self.plan()

    def test_wrong_formula_path_or_provenance(self):
        for key, value in (
            ("path", "another/Formula.rb"),
            ("pkg_version", "0.0.0"),
            ("tap_git_revision", "0" * 40),
        ):
            with (
                self.subTest(key=key),
                patch.dict(self.record["formula"], {key: value}),
            ):
                self.manifest.write_text(json.dumps({REPO + "/trick": self.record}))
                with self.assertRaisesRegex(ValueError, "Unexpected source"):
                    self.plan()

    def test_wrong_bytes_or_symlink(self):
        archive = next(self.root.glob("*.tar.gz"))
        archive.write_bytes(b"incorrect")
        with self.assertRaisesRegex(ValueError, "checksum"):
            self.plan()
        target = archive.rename(self.root / "other")
        archive.symlink_to(target)
        with self.assertRaisesRegex(ValueError, "unsafe"):
            self.plan()

    def test_wrong_release_url_or_unsafe_cellar(self):
        for key, value in (
            ("root_url", "https://example.invalid"),
            ("cellar", "other"),
        ):
            with self.subTest(key=key), patch.dict(self.record["bottle"], {key: value}):
                self.manifest.write_text(json.dumps({REPO + "/trick": self.record}))
                with self.assertRaises(ValueError):
                    self.plan()
