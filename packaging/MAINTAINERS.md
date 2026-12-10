# Maintainer setup: package signing key

This is the maintainer-only half of `packaging/README.md`. If you're
looking for how to *verify* a signed `.deb`/`.rpm`, that's the other file —
this one is about generating and rotating the key CI signs releases with.

Both the `.deb` and `.rpm` are signed in CI with a dedicated "Trick release"
GPG key (not a maintainer's personal key), stored as **repo** secrets on
`nasa/trick`:

- `TRICK_GPG_PRIVATE_KEY` — armored private key
- `TRICK_GPG_PASSPHRASE` — its passphrase
- `TRICK_GPG_KEY_ID` — the key's fingerprint or uid

Confirmed: there is no NASA-wide release-signing key to reuse instead, so
this is a key dedicated to Trick.

## Generating the key (one-time, do this yourself — don't paste key material into chat)

```
gpg --full-generate-key
```
Choose RSA, 4096 bits, a real expiration (don't make it non-expiring — pick
something you're willing to come back and rotate, e.g. 2y), and **do** set a
passphrase when prompted — that passphrase is `TRICK_GPG_PASSPHRASE`. Use a
dedicated identity for it, not a maintainer's personal email, e.g.:
```
Name-Real: Trick Release Signing Key
Name-Email: trick-releases@nasa.gov
```

## Loading the secrets

```
KEYID=$(gpg --list-secret-keys --with-colons | awk -F: '/^sec/{print $5; exit}')

gpg --armor --export-secret-keys "$KEYID" | gh secret set TRICK_GPG_PRIVATE_KEY --repo nasa/trick
gh secret set TRICK_GPG_PASSPHRASE --repo nasa/trick   # paste the passphrase when prompted
gh secret set TRICK_GPG_KEY_ID --repo nasa/trick --body "$KEYID"
```

Double-check `$KEYID` actually resolved to the key you just made (`echo
"$KEYID"`) before piping it anywhere, especially if your keyring has other
secret keys in it.

## After generating the key

- **Back it up somewhere durable outside your laptop/keyring** — e.g. a
  NASA-approved secrets vault your team controls. `gh secret set` is
  write-only: once it's in GitHub, you can't read the private key back out
  of it. If your local keyring is lost before you've backed it up, signing
  capability for Trick releases is gone with it.
- **Publish the fingerprint** in `packaging/README.md` (the `<fill in...>`
  placeholder) so it's not solely sourced from the same releases it signs.
  Consider also publishing the public key to a keyserver:
  ```
  gpg --keyserver keys.openpgp.org --send-keys "$KEYID"
  ```

## Rotating the key

Generate a new key the same way, reload the three secrets with the new
key's values, update the fingerprint in `packaging/README.md`, and keep the
old public key around somewhere (e.g. attach it to the last release it
signed) so older releases remain verifiable against it.
