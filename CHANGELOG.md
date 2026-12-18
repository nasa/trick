# Changelog

## [26.0.0](https://github.com/nasa/trick/compare/25.2.0...26.0.0) (2026-12-18)


### ⚠ BREAKING CHANGES

* prevent unintended implicit construction of Trick objects ([#2303](https://github.com/nasa/trick/issues/2303))

### Added

* Add SECURITY.md for private bug reports ([#2318](https://github.com/nasa/trick/issues/2318)) ([be7aeb0](https://github.com/nasa/trick/commit/be7aeb05f413abc6786bd248b33178b89f8d7107))
* Allow building with C++20+ ([#2302](https://github.com/nasa/trick/issues/2302)) ([e8dd015](https://github.com/nasa/trick/commit/e8dd01529739f6e7a2e6f85337c07145d7b9f0ba))
* Check Monte Carlo master address on slave by default with option to disable ([#2315](https://github.com/nasa/trick/issues/2315)) ([67b1f06](https://github.com/nasa/trick/commit/67b1f06ccd80829e08bb9c137cc785ec55818574))


### Fixed

* Bound variable server string copies to the staging buffer size ([#2320](https://github.com/nasa/trick/issues/2320)) ([fd8741d](https://github.com/nasa/trick/commit/fd8741d60237bc49169f2c95aeff0b93e8654910))
* **ci:** Stabilize clang-format across versions ([#2322](https://github.com/nasa/trick/issues/2322)) ([5ece3e3](https://github.com/nasa/trick/commit/5ece3e3bdb92cef4d9b9b021eecbd90489f41cda))
* Improve input file detection in the SIM_ directories ([#2319](https://github.com/nasa/trick/issues/2319)) ([742454c](https://github.com/nasa/trick/commit/742454cdf6543a9e96b6f158708e2f548534aa98))
* Package nested ER7 headers in Homebrew formula ([dc0133d](https://github.com/nasa/trick/commit/dc0133d90585f2dd13ccdfcfcd376b2464b1862e))


### Changed

* prevent unintended implicit construction of Trick objects ([#2303](https://github.com/nasa/trick/issues/2303)) ([3abc3e3](https://github.com/nasa/trick/commit/3abc3e3cd100dc5ced95d781014f1ed5f30328a1))

## [25.2.0] - 2026-12-10

### Added

- Add a VS Code extension (`vscode-trick`) with `S_define` language support, per-sim IntelliSense, build/run tasks, and live views of running sims ([#2242](https://github.com/nasa/trick/pull/2242), [#2288](https://github.com/nasa/trick/pull/2288), [#2291](https://github.com/nasa/trick/pull/2291)) (Sean Harmeyer)
- Add `trick-rtjperf`, a live per-thread view of each job's share of the frame for a running sim that has frame logging on ([#2215](https://github.com/nasa/trick/pull/2215), [#2299](https://github.com/nasa/trick/pull/2299)) (Sean Harmeyer, Hong Chen, Brendan Fattig)
- Add `JobData::prev_frame_time_seconds` and make `trick_sys.sched.all_jobs_vector` readable through the variable server ([#2215](https://github.com/nasa/trick/pull/2215)) (Sean Harmeyer, Hong Chen, Brendan Fattig)
- Record `input_processor_run` jobs in frame logs and list the thread-sync and input-processor job queues in `S_job_execution` ([#2249](https://github.com/nasa/trick/pull/2249)) (Sean Harmeyer, Hong Chen)
- Add `TMM_get_checkpoint_write_state()` and `MemoryManager::get_checkpoint_write_state()` for determining whether the last checkpoint was written without errors ([#2278](https://github.com/nasa/trick/pull/2278)) (Hong Chen)
- Add a `-b <dir>` option to `trick-CP` that writes all simulation build output to a separate build directory ([#2034](https://github.com/nasa/trick/pull/2034)) (Patrick Herrington)
- Add the `MINSTD_RAND_ENGINE` through `KNUTH_B_ENGINE` C++ `<random>` engine choices to `MonteVarRandom` ([#2190](https://github.com/nasa/trick/pull/2190)) (Brendan Fattig)
- Show each enumerator's value alongside its label in the `trick-sie` Enumerated Types tab ([#2281](https://github.com/nasa/trick/pull/2281)) (Hong Chen)
- Print a success, failure, or interrupted banner with a summary of error lines at the end of a top-level Trick `make` ([#2233](https://github.com/nasa/trick/pull/2233)) (Hong Chen)
- Add GPG signatures for Linux release packages: a detached `.asc` for the `.deb` and an embedded signature for the `.rpm` ([#2308](https://github.com/nasa/trick/pull/2308)) (Sean Harmeyer, Hong Chen)

### Changed

- **Breaking:** Require GCC 8.5 or newer and LLVM/Clang 14 or newer ([#2190](https://github.com/nasa/trick/pull/2190)) (Brendan Fattig)
- **Breaking:** Require Bison 3.0 or newer; `configure` now checks the version and finds Homebrew's keg-only Bison on macOS ([#2232](https://github.com/nasa/trick/pull/2232)) (Brendan Fattig)
- Make `MonteVarRandom`'s `TRICK_DEFAULT_ENGINE` use `std::mt19937` instead of silently falling back to Trick's own generators ([#2190](https://github.com/nasa/trick/pull/2190)) (Brendan Fattig)
- Wait for a forked checkpoint write (`checkpoint_cpu()`) to finish before starting another checkpoint and before the simulation exits ([#2278](https://github.com/nasa/trick/pull/2278)) (Hong Chen)
- Size `trick-jperf` frames to the executive software frame, now written to `S_job_execution`, instead of the average measured frame ([#2279](https://github.com/nasa/trick/pull/2279)) (Sean Harmeyer, Hong Chen)
- Track header dependencies of Trick's own libraries with compiler-generated `.d` files instead of checked-in `Makefile_deps` files ([#2203](https://github.com/nasa/trick/pull/2203)) (Patrick Herrington, Brendan Fattig)
- Replace the stale CMake build with a work-in-progress one that builds only `trick_utils`, `er7_utils`, and `trick-ICG`; autotools remains the supported build ([#2228](https://github.com/nasa/trick/pull/2228), [#2229](https://github.com/nasa/trick/pull/2229), [#2230](https://github.com/nasa/trick/pull/2230)) (Brendan Fattig)
- Drop Motif from the installation prerequisites and the Homebrew formula; `trick-gxplot` needs only X11 and Xt ([#2271](https://github.com/nasa/trick/pull/2271)) (Brendan Fattig)

### Removed

- **Breaking:** Remove the embedded CivetWeb web server, including `CivetServer.sm`, the HTTP and WebSocket APIs, the web dashboard, and `--with-civetweb` ([#2290](https://github.com/nasa/trick/pull/2290)) (Brendan Fattig)
- **Breaking:** Remove the `trick-fxplot` plotter and the Fermi plotting option in `trick-dp` and `trick-qp`; `trick-jxplot` is now always the default ([#2214](https://github.com/nasa/trick/pull/2214)) (Brendan Fattig)
- Remove the `make depend` target and the `DEPFILE` variable from `Makefile.tricklib` ([#2203](https://github.com/nasa/trick/pull/2203)) (Patrick Herrington, Brendan Fattig)

### Fixed

- Record and serve enums that are not 4 bytes wide with their actual width and signedness in data recording and the variable server ([#2286](https://github.com/nasa/trick/pull/2286)) (Hong Chen)
- Keep references to STL enum elements independent, so looking up an element of another enum type no longer changes earlier references, and keep the container's units ([#2286](https://github.com/nasa/trick/pull/2286)) (Hong Chen)
- Encode `_` as `__` in STL checkpoint variable names so names that differ only in punctuation no longer collide; checkpoints using the old names still restore ([#2197](https://github.com/nasa/trick/pull/2197)) (Hong Chen)
- Measure `RealtimeSync` frame times between synchronized frame boundaries so each frame includes its own sleep/spin, and update `actual_run_ratio` on overrun frames ([#2254](https://github.com/nasa/trick/pull/2254)) (Sean Harmeyer, Brendan Fattig)
- Prevent a heap overrun in `Integrator::state_in()` and report an error when more states than `num_state` are passed ([#2282](https://github.com/nasa/trick/pull/2282)) (Brendan Fattig)
- Stop the memory manager's `set_name_at()` from unlocking its mutex twice when the requested name already exists ([#2282](https://github.com/nasa/trick/pull/2282)) (Brendan Fattig)
- Keep the scheduled job queue position correct when a job is removed, so the preceding job no longer runs twice in that pass ([#2282](https://github.com/nasa/trick/pull/2282)) (Brendan Fattig)
- Initialize data recording groups only once when frame logging is turned on from the input file ([#2299](https://github.com/nasa/trick/pull/2299)) (Sean Harmeyer, Hong Chen)
- Accept colons in variable names in `trick-dre` and `trick-tv` ([#2296](https://github.com/nasa/trick/pull/2296)) (Patrick Herrington)
- Pair samples by time in `trick-jxplot` delta plots so runs recorded at different rates or start times are differenced correctly ([#2214](https://github.com/nasa/trick/pull/2214)) (Brendan Fattig)
- Fall back to the `qt`, `wxt`, or `aqua` terminal in `trick-gxplot` when gnuplot has no `x11` terminal, as with Homebrew on macOS ([#2225](https://github.com/nasa/trick/pull/2225)) (Hong Chen)
- Scale `drandom_gaussian()` by `RAND_MAX` on macOS so it no longer returns a nearly constant value ([#2225](https://github.com/nasa/trick/pull/2225)) (Hong Chen)
- Name Trick threads on Linux regardless of the GCC minor version ([#2190](https://github.com/nasa/trick/pull/2190)) (Brendan Fattig)
- Parse `send_hs` files that contain non-UTF-8 bytes in TrickOps instead of failing to decode them ([#2213](https://github.com/nasa/trick/pull/2213)) (M Arnold)
- Accumulate `TRICKIFY_LDFLAGS` in the generated `S_overrides_trickify.mk` so a simulation can link more than one trickified library ([#2034](https://github.com/nasa/trick/pull/2034)) (Patrick Herrington)
- Add the missing rule for the documented `make sie` simulation target, which regenerates `S_sie.resource` ([#2211](https://github.com/nasa/trick/pull/2211)) (Hong Chen)
- Link `trick-ICG` on macOS against the Clang component libraries only, rather than also linking `-lclang-cpp` ([#2195](https://github.com/nasa/trick/pull/2195)) (Brendan Fattig)

## [25.1.1] - 2026-09-04

### Changed

- Support LLVM 23 ([#2163](https://github.com/nasa/trick/pull/2163)) (Brendan Fattig)
- Support SWIG 4.5.0 ([#2184](https://github.com/nasa/trick/pull/2184)) (Brendan Fattig)
- Make the `Integrator` state and derivative input/output hooks virtual so derived integrators can override them ([#2151](https://github.com/nasa/trick/pull/2151)) (Hong Chen)
- Warn when the interval timer is automatically disabled because the software frame is shorter than its 10 ms minimum ([#2155](https://github.com/nasa/trick/pull/2155)) (Hong Chen)
- Write unsigned character arrays as numeric checkpoint values rather than string literals ([#2171](https://github.com/nasa/trick/pull/2171)) (Hong Chen)

### Added

- Add ASCII, binary, and HDF5 data recording for supported `std::vector`, `std::array`, and `std::deque` values ([#2154](https://github.com/nasa/trick/pull/2154)) (Hong Chen)
- Add `VariableServer.get_stl_size()` to the Python client for querying supported STL-container bounds ([#2161](https://github.com/nasa/trick/pull/2161)) (Hong Chen)
- Add `TMM_get_checkpoint_restore_state()` and corresponding C++ memory-manager accessors for determining whether a checkpoint restore succeeded ([#2167](https://github.com/nasa/trick/pull/2167)) (Hong Chen)
- Add rubber-band zooming to `trick-jperf`, with controls to step back through prior views or reset the zoom ([#2172](https://github.com/nasa/trick/pull/2172)) (Sean Harmeyer)

### Removed

- Remove the legacy `sim_services/DataTypes` subsystem and its compatibility headers ([#2175](https://github.com/nasa/trick/pull/2175)) (Brendan Fattig)

### Fixed

- Correct the cannon simulation's impact calculations and update the related tutorials ([#2191](https://github.com/nasa/trick/pull/2191)) (Brendan Fattig)
- Select `libLTO` from the configured LLVM installation to prevent mismatched-library failures in macOS ICG builds ([#2194](https://github.com/nasa/trick/pull/2194)) (Hong Chen)
- Keep simulations discoverable when the VariableServer is disabled and make Java clients fail promptly instead of hanging on rejected connections ([#2133](https://github.com/nasa/trick/pull/2133)) (Brendan Fattig)
- Prevent simulation shutdown from hanging when another thread holds the Python GIL ([#2173](https://github.com/nasa/trick/pull/2173)) (Brendan Fattig)
- Generate all required `init_attr` calls, including for namespaced types, when simulation-service I/O metadata generation is disabled ([#2166](https://github.com/nasa/trick/pull/2166)) (Alex Lin, Hong Chen)
- Preserve the input Python object passed to `attach_units()` and return a modified copy ([#2180](https://github.com/nasa/trick/pull/2180)) (Hong Chen)
- Load MTV events whose condition or action list index is greater than zero ([#2141](https://github.com/nasa/trick/pull/2141)) (Brendan Fattig)
- Shut down the input processor cleanly for JIT input files that have no saved Python state ([#2148](https://github.com/nasa/trick/pull/2148)) (Hong Chen)
- Compensate for delayed `SIGALRM` delivery so the interval timer wakes at the requested time on macOS ([#2146](https://github.com/nasa/trick/pull/2146)) (Hong Chen)
- Avoid duplicate generated `cast_as` functions when the same structured type is declared in multiple headers ([#2149](https://github.com/nasa/trick/pull/2149)) (Hong Chen)
- Recognize desugared libstdc++ `std::string` types when generating I/O metadata for STL-container elements ([#2161](https://github.com/nasa/trick/pull/2161)) (Hong Chen)
- Close TrickOps job standard-input and log-file handles after completion or termination ([#2192](https://github.com/nasa/trick/pull/2192)) (Hong Chen)
- Set Clang language defaults with Clang 15 and newer ([#2164](https://github.com/nasa/trick/pull/2164)) (Will MacCormack)
- Document GoogleTest as optional rather than a required installation dependency ([#2137](https://github.com/nasa/trick/pull/2137)) (Brendan Fattig)

[25.2.0]: https://github.com/nasa/trick/releases/tag/25.2.0
[25.1.1]: https://github.com/nasa/trick/releases/tag/25.1.1
