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

1. The GitHub release for a version is cut (release-please).
2. A maintainer opens the usual Homebrew bump PR (e.g. "brew: trick X.Y.Z")
   and labels it `pr-pull`, same as today.
3. That label fires `publish_packages.yml`, which builds a `.deb` (Ubuntu
   24.04 container) and a `.rpm` (AlmaLinux 9 container) from the release
   tag's source and uploads both to that release — no spec/debian edits,
   no local `rpmbuild`/`deb_build` steps required.

Both the `.deb` and `.rpm` are signed in CI with a dedicated "Trick release"
GPG key (not a maintainer's personal key), stored as **repo** secrets:

- `TRICK_GPG_PRIVATE_KEY` — armored private key
- `TRICK_GPG_PASSPHRASE` — its passphrase
- `TRICK_GPG_KEY_ID` — the key's fingerprint or uid

### Generating the key (one-time, do this yourself — don't paste key material into chat)

```
gpg --batch --full-generate-key <<EOF
%no-protection
Key-Type: RSA
Key-Length: 4096
Name-Real: Trick Release Signing Key
Name-Email: trick-releases@nasa.gov   # or whatever address the team wants
Expire-Date: 2y
EOF
```
(Drop `%no-protection` and let it prompt if you want a passphrase on the key
itself — recommended; that's `TRICK_GPG_PASSPHRASE`.)

```
KEYID=$(gpg --list-secret-keys --with-colons | awk -F: '/^sec/{print $5; exit}')
gpg --armor --export-secret-keys "$KEYID" | gh secret set TRICK_GPG_PRIVATE_KEY --repo nasa/trick
gh secret set TRICK_GPG_PASSPHRASE --repo nasa/trick   # paste the passphrase when prompted
gh secret set TRICK_GPG_KEY_ID --repo nasa/trick --body "$KEYID"
```

Before relying on a repo-only key: check whether NASA already maintains an
agency-wide release-signing key that Trick should use instead of minting a
new one — worth a quick check with release engineering/infosec rather than
assuming a new key is needed.

Each build also exports the public key and attaches it to the release
(`trick-release-public.asc`) so users can verify before trusting the
packages:
```
gpg --import trick-release-public.asc
rpm --import trick-release-public.asc        # for the rpm
dpkg-sig --verify trick_X.Y.Z-1_amd64.deb    # dpkg-sig embeds the sig in the .deb
rpm -K trick-X.Y.Z-1.x86_64.rpm              # checks the embedded rpm signature
```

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
