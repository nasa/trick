# .deb / .rpm packaging

Inputs for the Linux native packages attached to each GitHub release,
built and published automatically by
`.github/workflows/publish_packages.yml`.

- `deb/debian/` — Debian packaging metadata (`control`, `rules`, `changelog`,
  `copyright`, `compat`). `debian/rules` derives the install path from
  `debian/changelog`'s version (via `dpkg-parsebuildinfo`'s
  `pkg-info.mk`), so nothing here is version-specific. CI appends a fresh
  changelog entry for the release version with `dch` before building; that
  entry is not committed back.
- `rpm/trick.spec` — RPM spec. Version is passed in at build time via
  `rpmbuild --define "_version X.Y.Z"`, not edited in the file.

## How a release gets packages

1. release-please creates the GitHub release for a version.
2. `release-please.yml` then starts `publish_packages.yml` with the new tag.
   (It also runs when a person publishes a release.)
3. `publish_packages.yml` builds a `.deb` (Ubuntu 24.04 container) and a
   `.rpm` (AlmaLinux 9 container) from the release tag's source and uploads
   both to that release — no spec/debian edits, no local
   `rpmbuild`/`deb_build` steps required.

If the packages are missing from a release, open **Actions → publish deb/rpm
packages → Run workflow**, select `master`, and enter the release tag. Check
**Replace existing .deb/.rpm assets** only to overwrite packages already
attached to that release.

Maintainer-only setup (generating the signing key, loading repo secrets)
lives in `packaging/MAINTAINERS.md`, not here — this file is for anyone
building, installing, or verifying the packages.

## Package signatures

Every `.deb` and `.rpm` attached to a release is signed with a GPG key
dedicated to Trick releases (not a maintainer's personal key). This is a
courtesy signature, not an enforced one: `rpm -i`/`dnf install`/`dpkg -i`/
`apt install` on these files works exactly as normal, with no prompts and no
dependency on GPG — verifying the signature is entirely optional and only
matters if you want to confirm a package actually came from this project.

- Public key fingerprint: `520873439284AF901D2A5DDD2571A46C76A22651`
- The public key itself is attached to every release as
  `trick-release-public.asc`.

### Verifying a download

```
# Import the public key once (download trick-release-public.asc from
# the release you're installing from, or any release -- it's the same key).
gpg --import trick-release-public.asc

# rpm (signature is embedded in the .rpm itself)
rpm --import trick-release-public.asc
rpm -K trick-X.Y.Z-1.x86_64.rpm

# deb (detached signature -- download trick_X.Y.Z-1_amd64.deb.asc too)
gpg --verify trick_X.Y.Z-1_amd64.deb.asc trick_X.Y.Z-1_amd64.deb
```

Before trusting a key you found bundled with the same release you're
verifying, cross-check its fingerprint against the one published above (or
another independent source, e.g. a public keyserver) — a release that was
tampered with could just as easily ship a tampered key alongside it.

## Building locally (for testing changes to these files)

```
# deb
mkdir -p build && cd build
wget https://github.com/nasa/trick/archive/refs/tags/<VERSION>.tar.gz
tar -xzf <VERSION>.tar.gz
cp -r ../packaging/deb/debian trick-<VERSION>/debian
cd trick-<VERSION>
sudo mk-build-deps --install --remove debian/control
(cd debian && dch --newversion <VERSION>-1 --distribution noble --package trick "test build")
dpkg-buildpackage -b --no-sign

# rpm
rpmdev-setuptree
cp packaging/rpm/trick.spec ~/rpmbuild/SPECS/
cd ~/rpmbuild
spectool -g --define "_version <VERSION>" -C SOURCES SPECS/trick.spec
rpmbuild -ba --define "_version <VERSION>" SPECS/trick.spec
```
