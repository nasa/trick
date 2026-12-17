# Security Policy

## Supported Versions

Trick does not maintain prior releases or back-patch older versions. Fixes
are made against the current development branch (`master`); there is no
support commitment for older tags or releases.

## Scope

In scope: Trick core itself — the executive, scheduler, memory manager,
variable server, checkpoint/restart, Monte Carlo, `trick-ICG`, the SWIG
layer, and other `trick_source/` components.

Out of scope: user-written simulation models/code in `trick_sims/` or a
user's own `S_define`/input files, and vulnerabilities in third-party
dependencies (report those upstream).

## Reporting a Vulnerability

If you believe you have found a security vulnerability in Trick, please
report it privately. **Do not** open a public GitHub issue or pull request
for a suspected security risk.

Send a report by email to:

**JSC-ER7-OSS-Security@mail.nasa.gov**

Start the subject line with `TRICK:`, followed by a short description of
the issue, for example:

```
Subject: TRICK: <short description of the vulnerability>
```

Please include as much of the following as you can in the body of the
email:

- A description of the vulnerability and its potential impact.
- Steps to reproduce, including affected version/commit, configuration,
  and environment (OS, compiler, build system used).
- Any proof-of-concept code, sample sim, or input files needed to
  reproduce the issue.
- Any known mitigations or workarounds.

We will acknowledge receipt of your report. There is no guaranteed
resolution timeline. Please give us a reasonable amount of time to
investigate before any public disclosure.

If a report leads to a fix, credit/attribution will be given to the
reporter in the pull request that implements the change.
