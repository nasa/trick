# Changelog

## [25.2.0](https://github.com/nasa/trick/compare/25.1.1...25.2.0) (2026-12-10)


### ⚠ BREAKING CHANGES

* remove the embedded CivetWeb server ([#2290](https://github.com/nasa/trick/issues/2290))
* Remove fxplot and Fermi-ware integration ([#2214](https://github.com/nasa/trick/issues/2214))
* Require bison >= 3.0 and remove premade parser fallback ([#2232](https://github.com/nasa/trick/issues/2232))
* Param build ([#2034](https://github.com/nasa/trick/issues/2034))
* Remove dead and deprecated code. ([#2190](https://github.com/nasa/trick/issues/2190))

* Require bison &gt;= 3.0 and remove premade parser fallback ([#2232](https://github.com/nasa/trick/issues/2232)) ([27c44b7](https://github.com/nasa/trick/commit/27c44b7b87c628d281eaca02b1ecc60db5c5ee15))


### Added

* Add enum value to SIE Enumerated Types tab ([#2281](https://github.com/nasa/trick/issues/2281)) ([6d360c5](https://github.com/nasa/trick/commit/6d360c5e5da8e5ec0098c6ad88be07c29447083c))
* Add input processor and thread sync to frame logging data ([#2249](https://github.com/nasa/trick/issues/2249)) ([4384168](https://github.com/nasa/trick/commit/438416875413b3970db16dbc8a5f2b7df056d9ca))
* Add TMM/MM calls for determining whether any errors while writing a checkpoint ([#2278](https://github.com/nasa/trick/issues/2278)) ([77683f4](https://github.com/nasa/trick/commit/77683f4085beddb1956838b1c8e7eddc247c5f3e))
* Improve src and python path detection in vscode plugin ([#2291](https://github.com/nasa/trick/issues/2291)) ([ba52c55](https://github.com/nasa/trick/commit/ba52c55cb2ff013358affeb0eab796e5120c699d))
* Param build ([#2034](https://github.com/nasa/trick/issues/2034)) ([b94fe63](https://github.com/nasa/trick/commit/b94fe633da13d6eb72b1f627ca7f10c523fe0950))
* Realtime Frame information ([#2215](https://github.com/nasa/trick/issues/2215)) ([7a65824](https://github.com/nasa/trick/commit/7a658246c46030763b0e01cb46aa2c6476609db8))
* Update vscode plugin ([#2288](https://github.com/nasa/trick/issues/2288)) ([6b248b9](https://github.com/nasa/trick/commit/6b248b90d18fd2a88d742872682a23884f063ebd))
* VSCode plugin ([#2242](https://github.com/nasa/trick/issues/2242)) ([0412c9e](https://github.com/nasa/trick/commit/0412c9e9ac04ef88e3f1f459589d9157a533e58a))


### Fixed

* Add makefile rule for target sie in a sim directory. ([#2211](https://github.com/nasa/trick/issues/2211)) ([43a354e](https://github.com/nasa/trick/commit/43a354ee4c6c9ab228995e71f34a18e50c0ad670))
* Avoid or fix the race conditions from improper frame logging init and internal thread switching ([#2299](https://github.com/nasa/trick/issues/2299)) ([3f67086](https://github.com/nasa/trick/commit/3f670861a94df36d1c39553d94824080da43b99c))
* **build:** link ICG against clang component libs, not -lclang-cpp ([#2195](https://github.com/nasa/trick/issues/2195)) ([f8ad66c](https://github.com/nasa/trick/commit/f8ad66c0bd90590fd11ef179b01e4396c348ffb4))
* Fixed dre and tv incorrectly erroring out on colons in var names ([#2296](https://github.com/nasa/trick/issues/2296)) ([9274eaf](https://github.com/nasa/trick/commit/9274eafccd1a40397d94dff183281a3a4fa6c2e6))
* improve path following for includes ([#2275](https://github.com/nasa/trick/issues/2275)) ([149414f](https://github.com/nasa/trick/commit/149414fc16816c8b1934611f27f8262fc93049d7))
* Interpret send_hs files using latin-1. ([#2213](https://github.com/nasa/trick/issues/2213)) ([8b25adf](https://github.com/nasa/trick/commit/8b25adf131b4886dfc11f1229c1acce621646326))
* pathing fragility vs code ([#2301](https://github.com/nasa/trick/issues/2301)) ([f03d8da](https://github.com/nasa/trick/commit/f03d8da202d76a7cc5236361dfe5f49fdc2dae09))
* pin vscode-trick build/run tasks to bash ([#2272](https://github.com/nasa/trick/issues/2272)) ([9719c8a](https://github.com/nasa/trick/commit/9719c8ad4d50b008a70b9a31cc3072d6bc74fca3))
* repair corrupted package-lock.json in vscode-trick ([#2270](https://github.com/nasa/trick/issues/2270)) ([987964a](https://github.com/nasa/trick/commit/987964a4006547fedacade1e2a066ba51e497fc0))
* Replace deprecated Bison directives ([#2224](https://github.com/nasa/trick/issues/2224)) ([79c866e](https://github.com/nasa/trick/commit/79c866e8979310b5e74d6dbb3e2092886666d26e))
* resolve buffer overrun, double unlock, and queue cursor bugs in sim services ([#2282](https://github.com/nasa/trick/issues/2282)) ([ddd7afa](https://github.com/nasa/trick/commit/ddd7afa6625af35eda98c660e3d2c1f20daaebc2))
* Resolve compilation warnings ([#2225](https://github.com/nasa/trick/issues/2225)) ([28c1721](https://github.com/nasa/trick/commit/28c172126510db853d3abf1d8ef12347194034c6))
* Restoring absolute path check ([#2287](https://github.com/nasa/trick/issues/2287)) ([6461d7e](https://github.com/nasa/trick/commit/6461d7ee54cb656bbc3b9b350bddfa0e9160407b))
* set JPerf frame size to match executive software frame by defaul… ([#2279](https://github.com/nasa/trick/issues/2279)) ([ed6bbea](https://github.com/nasa/trick/commit/ed6bbea7280e4a8fc0f53ddb54e8be5ba3a48f5b))
* Simplify C++ standard handling in build ([#2223](https://github.com/nasa/trick/issues/2223)) ([04f492d](https://github.com/nasa/trick/commit/04f492da4eb93caa2873d02509353497aa65e4b2))
* Update data recording not to assume every enum 4-byte int without checking its real size ([#2286](https://github.com/nasa/trick/issues/2286)) ([cdffdc9](https://github.com/nasa/trick/commit/cdffdc92679a830617ec31daaa8101fe1b10e536))
* update frame_time calculation to account for frame's spin correctly ([#2254](https://github.com/nasa/trick/issues/2254)) ([b3eb8c5](https://github.com/nasa/trick/commit/b3eb8c583983d1fc4bda2e09b4a10468ac3d9b91))
* Update STL checkpoint name encoding so _ becomes __, while all other punctuation characters become _. ([#2197](https://github.com/nasa/trick/issues/2197)) ([76b5cf6](https://github.com/nasa/trick/commit/76b5cf65847a36cb1dcf6e00646142dfc1304a76))
* Use continuous job ids defined in enums instead of hard-coded for framelog. ([#2218](https://github.com/nasa/trick/issues/2218)) ([9512d24](https://github.com/nasa/trick/commit/9512d2495c5cd198478ba559745e6e36a274258b))
* Version VS Code extension from release tags ([#2304](https://github.com/nasa/trick/issues/2304)) ([dcb5a99](https://github.com/nasa/trick/commit/dcb5a99b4abd5cff62c87e7e36fa4ab3bbc68631))
* wrap text in issue templates ([#2222](https://github.com/nasa/trick/issues/2222)) ([6a65162](https://github.com/nasa/trick/commit/6a651622a688cb638844984dcffa3f618ca88cc5))


### Changed

* Remove dead and deprecated code. ([#2190](https://github.com/nasa/trick/issues/2190)) ([ec6047b](https://github.com/nasa/trick/commit/ec6047b8bbd811daedab5b377311cf51c3417af0))
* Remove fxplot and Fermi-ware integration ([#2214](https://github.com/nasa/trick/issues/2214)) ([887348b](https://github.com/nasa/trick/commit/887348b808d44b992cb215296483574bc3f19c7a))
* remove the embedded CivetWeb server ([#2290](https://github.com/nasa/trick/issues/2290)) ([192e50f](https://github.com/nasa/trick/commit/192e50f10e913392f3a9db629887aec10f44c456))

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

[25.1.1]: https://github.com/nasa/trick/releases/tag/25.1.1
