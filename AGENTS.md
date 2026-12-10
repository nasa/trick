# AGENTS.md

This guide covers development in the Trick checkout, including its example and test simulations.

## What Trick is

Trick is NASA JSC's simulation development framework: a code generator and
runtime (executive, scheduler, memory manager, variable server, data
recording, checkpoint/restart, Monte Carlo, etc.) that users build
spacecraft/vehicle simulations against. Trick itself is C/C++; simulations
are defined by users in an `S_define` file and driven by a Python input
processor at runtime. Two separate build systems exist right now (see
Build system below) — know which one you're touching.

## Build system (mid-migration: autotools+make -> CMake)

Trick's own build is actively migrating from autoconf/make to CMake. Both
work today; CMake does not yet install or cover everything. Full rationale,
decisions, option table, and phase plan: `docs/developer_docs/CMake-Migration.md`.

**Autotools/Make (current default, full coverage):**
```
./configure
make                    # builds no_dp and dp, plus java when enabled
make install            # optional: install to the configured prefix
```
The top-level Makefile sets `TRICK_HOME` to the checkout. You can build and
run `make test` there without installing.

Regenerating `configure` after editing `autoconf/configure.ac` or `autoconf/m4/*`:
```
cd autoconf && aclocal && autoconf -o ../configure
```

**CMake (in progress: libraries and `trick-ICG`, no install yet):**
```
cmake --workflow --preset dev      # configure, build, and test (Debug, tests on)
cmake --preset release -DTRICK_ENABLE_HDF5=ON
```
Presets: `dev` (debug, local work), `release` (optimized build), `ci`, `parity`
(comparing against the Make build during migration). Put personal overrides
in `CMakeUserPresets.json` (gitignored). Out-of-source builds only — never
build in the source tree.

When comparing the two builds for parity, use `tools/build-parity.sh`
(`capture`, `compare`, `check-cmake`, `check-icg` subcommands) — see the
migration doc for the exact invocations and what each checks.

A simulation's own build is unaffected by any of this: sims always build via
`trick-CP` and `share/trick/makefiles/`. `TRICK_HOME` can be a built checkout
or an installed tree.

Default to **autotools/make** unless the task is specifically about the CMake
migration itself (or the user asks for CMake) — it's the only build that
currently installs Trick and builds the Java and data products tools.

If you suspect stale generated files in a default sim build, run `make clean`
in the sim directory, then `trick-CP`. The clean target removes the generated
makefile as well as `S_source.hh` and `build/`.

Use `trick-gte` to inspect environment values and defaults such as `TRICK_HOME`
and `TRICK_HOST_CPU`. Use `trick-config --cxxflags` for Trick's configured C++
flags or `trick-config --libs` for its libraries. In a sim directory, use
`make print-TRICK_CXXFLAGS` to see that makefile variable after sim overrides.

## Testing

Full detail: `docs/developer_docs/Testing.md`. From the Trick checkout:

```
make test           # everything: unit_test + sim_test
make unit_test      # unit tests, including those under trick_source/{sim_services,trick_utils}/*/test
make sim_test       # integration tests: sims under trick_sims/ and test/, run via TrickOps
```

- **Unit tests** live beside the code they test. For example, in
  `trick_source/sim_services/MemoryManager/test/`, add new tests to `TESTS`
  in the Makefile. Run `make MM_creation_unittest && ./MM_creation_unittest`
  to build and run one test, or `make all` to build and run the directory's
  suite. These tests require GTest.
- **Integration tests** are full sims with embedded tests, listed in
  `test_sims.yml`, run through TrickOps (`share/trick/trickops/`). TrickOps
  needs `PyYAML` and `psutil` (see `share/trick/trickops/requirements.txt`);
  `make sim_test` writes logs to `trickops_logs/` in the checkout, with failing
  logs dumped to console at the end. For a single sim's own compile failure
  (as opposed to a test failure), check the sim's `build/MAKE_out` and `build/MAKE_err`
  directly rather than re-running the whole TrickOps suite.
- `make clean_test` / `make clean_unit_test` to clean up test artifacts.
- Coverage: rebuild with `-fprofile-arcs -ftest-coverage -O0` in
  `CFLAGS`/`CXXFLAGS`/`LDFLAGS`/`TRICK_*FLAGS`, then `make code-coverage`
  (produces `coverage.info`, uploaded to Coveralls in CI).

## Debugging Trick and Trick sims

`trick-CP`/make generate `S_source.hh` (top-level aggregator header) and
`build/` (ICG output, object files, `.d` dependency files,
`Makefile_ICG`/`Makefile_src`/`Makefile_io_src`/`Makefile_swig`).
Running the sim produces per-`RUN_*` output (`log_<group>.{csv,header,trk}` for data recording,
`send_hs` for the message/health-status log, `varserver_log` for variable
server traffic if enabled, `S_job_execution`, `S_run_summary`).

**Triage a failing/misbehaving sim build in this order** — the three failure
modes look similar ("sim doesn't work") but have different signatures:
- Check `build/MAKE_out` for the ICG and compiler commands and their stdout;
  check `build/MAKE_err` for stderr. Inspect both before rebuilding: make
  resets `MAKE_out` but appends to `MAKE_err`, so errors can be from earlier
  builds. `make clean` removes both.
- ICG-specific failure: `trick-ICG` aborts with `Trick build was terminated
  due to error in user code!` in `MAKE_out`/`MAKE_err` on a Clang diagnostic
  in *user* code (vs. Trick/system headers). `build/ICG_no_found` lists
  headers skipped because they are marked `ICG: (No)`, not parse failures.
- Runtime crash: Trick installs its own SIGSEGV/SIGBUS/SIGABRT handler
  (`Executive_signal_handler.cpp`) that prints `Process terminated by signal
  ...` to stderr. Stack traces are enabled by default. With a debugger
  configured, the handler uses `share/trick/gdb_commands` on Linux and
  `backtrace()` on macOS. For interactive debugging instead, set
  `trick.exec_set_attach_debugger(True)`; on macOS, attach to the suspended
  sim from a separate terminal. Build with `-g` in `TRICK_CXXFLAGS` if you
  need C++ source lines.

**Message/diagnostic verbosity** is not a single global level — Trick's
message system (`docs/documentation/simulation_capabilities/Status-Message-System.md`)
uses per-call levels (`MSG_NORMAL/INFO/WARNING/ERROR/DEBUG`, 0/1/2/3/10) routed
to subscribers you enable/disable from the input file, e.g.
`trick.message_subscribe(trick_message.mcout)` /
`trick_message.mcout.set_enabled(True)`, or a custom log via
`trick.open_custom_message_file(file_name, subscriber_name, level)` (`level` defaults to `-1`).

**Inspecting a live sim without restarting it**: the variable server
(`docs/documentation/simulation_capabilities/Variable-Server.md`,
`share/trick/pymods/trick/variable_server.py`) lets an external Python
client connect over TCP to a running sim and get/set variables live. It's
**disabled by default** (as of 25.1.0). For a trusted local client, call
`trick.var_allow_connections()` in the input file before initialization.
`trick.var_server_set_enabled(1)` alone does not allow connections.

## Style / CI checks

CI checks changed C/C++ lines with `clang-format`, but checks whole changed
Perl and Python files with `perltidy` and `ruff`. CI uses `--preview` for both
Ruff formatting and import checks. A Java change triggers
`spotless:check`; its scope is set by `ratchetFrom` in `trick_source/java/pom.xml`.
To check C/C++ changes locally (see `.github/workflows/_style.yml`):
```
git fetch origin master
git clang-format --diff $(git merge-base origin/master HEAD) \
    --extensions c,h,cpp,hpp,cc,hh
```
PR titles must be Conventional Commits (`feat:`, `fix:`, ...) — CI enforces
this and it drives changelog generation.

## Architecture

- `trick_source/sim_services/` — the simulation runtime, one directory per
  subsystem (`Executive`, `MemoryManager`, `VariableServer`, `Integrator`,
  `EventManager`, `DataRecord`, `CheckPointRestart`/`CheckPointAgent`,
  `MonteCarlo`/`MonteCarloGeneration`, `InputProcessor`, `JITInputFile`,
  `Sie`, `Clock`/`RealtimeSync`/`RealtimeInjector`, `MasterSlave`,
  `ScheduledJobQueue`, `ThreadBase`, `Message`, etc.). Each subsystem
  generally has its own `test/` directory. "Design docs" (possibly stale)
  for several of these subsystems live under `docs/developer_docs/Des*.md`.
- `trick_source/trick_utils/` — support code. Some utilities, such as `math`,
  have their own sim-facing archive; others, such as `interpolator`, are
  compiled into `libtrick.a`. See "Library layout" in the CMake migration doc.
- `trick_source/codegen/Interface_Code_Gen/` — `trick-ICG`, Trick's
  Clang/LLVM-based interface code generator. It parses user model headers to
  generate the `io_*` I/O source and class/enum maps used by Trick at runtime.
  For types missing from Python, check SWIG generation as well as ICG.
- `trick_source/trick_swig/` — hand-written and generated SWIG interfaces
  that expose sim_services classes to Python (the input processor).
- `trick_source/data_products/` and `trick_source/java/` — data products
  (plotting) tools and Java GUI tools, respectively.
- `trick_sims/` and `test/` — example and test simulations. A simulation is
  defined by an `S_define` file (parsed by `trick-CP`, documented at
  `docs/documentation/building_a_simulation/Simulation-Definition-File.md`)
  plus an input file; `S_define` wires user model code into Trick sim
  objects, job classes/phasing, and integration. `test_sims.yml` and
  `test_sims32.yml` enumerate which sims are exercised by CI/TrickOps.
- `share/trick/makefiles/` — the makefiles every simulation's own build
  includes (`Makefile.common`, `config_user.mk`); this is the primary
  sim-facing contract that both build systems must preserve (see CMake
  migration doc).
- `bin/` — CLI scripts such as `trick-CP`, `trick-config`, and `trick-gte`
  live here in the checkout; the Make build also writes `trick-ICG` here.

Key cross-cutting concept: Trick's runtime is split between C++ (the actual
simulation execution — executive, scheduling, integration) and Python (the
input processor that configures and drives it at runtime). `trick-ICG` and
the SWIG layer are what bridge user/Trick C++ types into that Python layer;
changes to C++ class structure often have ripple effects there.

## Contribution process (read before opening a PR)

Full rules in `CONTRIBUTING.md`. For human-submitted PRs:

- **Get maintainer agreement in an issue before opening a PR**, even for
  small changes. Link the issue and complete `.github/PULL_REQUEST_TEMPLATE.md`.
- **No trivial/cosmetic changes** (typo fixes, reformatting, renames,
  "modernization" with no demonstrated bug) — these are explicitly rejected.
- Disclose material AI assistance in the PR template. The author must build
  Trick, run the relevant tests, and be able to explain every line changed.
  Don't open issues/PRs from tool output alone — a human must reproduce
  and confirm the problem first.
