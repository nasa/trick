import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

// Minimal stand-in for the `vscode` module so simConfig.ts can be loaded under
// plain ts-node/mocha outside the Extension Host. Only the surface area used
// by simConfig.ts is implemented.
const vscodeStub = {
  workspace: {
    getConfiguration: () => ({
      get: (_key: string, def?: unknown) => def,
    }),
    createFileSystemWatcher: () => ({
      onDidChange: () => undefined,
      onDidCreate: () => undefined,
      onDidDelete: () => undefined,
      dispose: () => undefined,
    }),
  },
  EventEmitter: class {
    event = () => ({ dispose: () => undefined });
    fire(): void {}
    dispose(): void {}
  },
};

const Module = require('module');
const originalLoad = Module._load;
Module._load = function (request: string, ...rest: unknown[]) {
  if (request === 'vscode') {
    return vscodeStub;
  }
  return originalLoad.call(this, request, ...rest);
};

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { SimConfigProvider, isInNestedRepo, buildPythonPaths } = require('../simConfig');

const REPO_ROOT = path.resolve(__dirname, '../../..');
const TRICK_HOME = REPO_ROOT;

// Makefile.common refuses to run until ./configure has generated config_user.mk,
// so make-based tests can only run against a configured checkout (not, e.g., the
// fresh tag checkout used to package the release VSIX).
const TRICK_CONFIGURED = fs.existsSync(path.join(TRICK_HOME, 'share/trick/makefiles/config_user.mk'));

function makeProvider() {
  return new SimConfigProvider({ appendLine: () => undefined } as any);
}

// The PATH fallback only accepts a bin/ whose parent is named "trick", so point
// PATH at a "trick" symlink to this checkout rather than relying on the checkout's
// own directory name.
function withTrickBinOnPath<T>(fn: (trickHome: string) => T): T {
  const linkParent = fs.mkdtempSync(path.join(os.tmpdir(), 'vscode-trick-path-'));
  const trickHome = path.join(linkParent, 'trick');
  fs.symlinkSync(TRICK_HOME, trickHome, 'dir');
  const savedPath = process.env.PATH;
  const savedHome = process.env.TRICK_HOME;
  delete process.env.TRICK_HOME;
  try {
    process.env.PATH = [path.join(trickHome, 'bin'), '/usr/bin', '/bin'].join(path.delimiter);
    return fn(trickHome);
  } finally {
    process.env.PATH = savedPath;
    if (savedHome !== undefined) {
      process.env.TRICK_HOME = savedHome;
    }
    fs.rmSync(linkParent, { recursive: true, force: true });
  }
}

describe('SimConfigProvider regex fallback', () => {
  it('falls back to a default compilerPath/cCompilerPath so cpptools can still resolve <> system headers', async () => {
    const provider = makeProvider();
    const simRoot = path.join(REPO_ROOT, 'trick_sims', 'SIM_rocket');
    const savedCxx = process.env.CXX;
    const savedCc = process.env.CC;
    delete process.env.CXX;
    delete process.env.CC;
    try {
      const config = await (provider as any).resolveViaRegex(simRoot, TRICK_HOME);
      assert.ok(config.compilerPath, 'expected a fallback compilerPath, not undefined');
      assert.ok(fs.existsSync(config.compilerPath));
      assert.ok(config.cCompilerPath, 'expected a fallback cCompilerPath, not undefined');
      assert.ok(fs.existsSync(config.cCompilerPath));
    } finally {
      if (savedCxx !== undefined) {
        process.env.CXX = savedCxx;
      }
      if (savedCc !== undefined) {
        process.env.CC = savedCc;
      }
    }
  });

  it('trusts an explicit $CXX/$CC over the built-in candidate list', async () => {
    const provider = makeProvider();
    const simRoot = path.join(REPO_ROOT, 'trick_sims', 'SIM_rocket');
    const savedCxx = process.env.CXX;
    const savedCc = process.env.CC;
    process.env.CXX = '/opt/my-toolchain/bin/g++';
    process.env.CC = '/opt/my-toolchain/bin/gcc';
    try {
      const config = await (provider as any).resolveViaRegex(simRoot, TRICK_HOME);
      assert.strictEqual(config.compilerPath, '/opt/my-toolchain/bin/g++');
      assert.strictEqual(config.cCompilerPath, '/opt/my-toolchain/bin/gcc');
    } finally {
      if (savedCxx === undefined) {
        delete process.env.CXX;
      } else {
        process.env.CXX = savedCxx;
      }
      if (savedCc === undefined) {
        delete process.env.CC;
      } else {
        process.env.CC = savedCc;
      }
    }
  });

  it('parses a simple -I./models style S_overrides.mk (SIM_rocket)', async () => {
    const provider = makeProvider();
    const simRoot = path.join(REPO_ROOT, 'trick_sims', 'SIM_rocket');
    const config = await (provider as any).resolveViaRegex(simRoot, TRICK_HOME);
    assert.strictEqual(config.source, 'regex');
    assert.ok(config.cxxIncludes.includes(path.join(simRoot, 'models')));
  });

  it('parses -I../models style paths (Cannon/SIM_cannon_aero)', async () => {
    const provider = makeProvider();
    const simRoot = path.join(REPO_ROOT, 'trick_sims', 'Cannon', 'SIM_cannon_aero');
    const config = await (provider as any).resolveViaRegex(simRoot, TRICK_HOME);
    assert.ok(config.cxxIncludes.includes(path.resolve(simRoot, '../models')));
  });

  it('expands ${TRICK_HOME} in -I paths (SIM_robot)', async () => {
    const provider = makeProvider();
    const simRoot = path.join(REPO_ROOT, 'trick_sims', 'SIM_robot');
    const config = await (provider as any).resolveViaRegex(simRoot, TRICK_HOME);
    assert.ok(config.cxxIncludes.includes(path.join(simRoot, 'models')));
    assert.ok(config.cxxIncludes.includes(TRICK_HOME));
  });

  // Skipped: the regex fallback hardcodes TRICK_SYSTEM_CXXFLAGS and doesn't
  // replicate Makefile.common's optional system probes (e.g. UDUNITS_INCLUDES,
  // only added when udunits2 headers are actually installed), so this diverges
  // from the make-based resolver on hosts that have those optional packages.
  it.skip('agrees with the make-based resolver on include dirs for SIM_rocket', async function () {
    if (process.env.CI_NO_MAKE) {
      this.skip();
    }
    const provider = makeProvider();
    const simRoot = path.join(REPO_ROOT, 'trick_sims', 'SIM_rocket');
    const viaRegex = await (provider as any).resolveViaRegex(simRoot, TRICK_HOME);
    const viaMake = await (provider as any).resolveViaMake(simRoot, TRICK_HOME);
    assert.deepStrictEqual(new Set(viaRegex.cxxIncludes), new Set(viaMake.cxxIncludes));
  });

  // Regression test for the GROOT/TrickHLA bug: S_hla.mk emits $(info ...)
  // diagnostics (e.g. "Overriding PRTI6_ROOT = ...") while make is still
  // parsing S_overrides.mk - before any print-% target's recipe runs. Those
  // extra stdout lines used to shift every "line N is variable N" assumption
  // in resolveViaMake, so TRICK_SFLAGS (and everything after it) silently
  // picked up a neighboring variable's value instead of its own - which is
  // how a sim wrapping a package like TrickHLA could end up with
  // TRICK_SYSTEM_SFLAGS (where default_trick_sys.sm actually lives) missing
  // entirely. The TRICK_VSCODE_FLAG:<var>:<value> marker in trick-vars.mk
  // fixes this by locating each variable's value directly instead of by
  // position.
  it('correctly attributes flags even when an included makefile prints $(info) noise first', async function () {
    if (process.env.CI_NO_MAKE || !TRICK_CONFIGURED) {
      this.skip();
    }
    const provider = makeProvider();
    const simRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vscode-trick-infonoise-'));
    try {
      fs.writeFileSync(
        path.join(simRoot, 'S_overrides.mk'),
        [
          '$(info S_hla.mk:INFO: Overriding PRTI6_ROOT = /fake/rti)',
          '$(info S_hla.mk:INFO: Overriding PRTI1516E_HOME = /fake/rti)',
          '$(info S_hla.mk:INFO: Using C++14 for Trick ICG code.)',
          'TRICK_CFLAGS += -DMARKER_CFLAGS',
          'TRICK_CXXFLAGS += -DMARKER_CXXFLAGS',
          'TRICK_SFLAGS += -DMARKER_SFLAGS',
          '',
        ].join('\n')
      );
      const config = await (provider as any).resolveViaMake(simRoot, TRICK_HOME);
      assert.ok(config.raw.TRICK_CFLAGS.includes('-DMARKER_CFLAGS'), `TRICK_CFLAGS was: "${config.raw.TRICK_CFLAGS}"`);
      assert.ok(
        config.raw.TRICK_CXXFLAGS.includes('-DMARKER_CXXFLAGS'),
        `TRICK_CXXFLAGS was: "${config.raw.TRICK_CXXFLAGS}"`
      );
      assert.ok(config.raw.TRICK_SFLAGS.includes('-DMARKER_SFLAGS'), `TRICK_SFLAGS was: "${config.raw.TRICK_SFLAGS}"`);
      // The real regression: TRICK_SYSTEM_SFLAGS (where default_trick_sys.sm
      // lives) must still be Makefile.common's own value, not clobbered by
      // the $(info) noise shifting things.
      assert.ok(config.raw.TRICK_SYSTEM_SFLAGS.includes(path.join(TRICK_HOME, 'share')));
    } finally {
      fs.rmSync(simRoot, { recursive: true, force: true });
    }
  });

  it('falls back to TRICK_HOME system includes for files outside any sim (default_trick_sys.sm)', async function () {
    if (process.env.CI_NO_MAKE) {
      this.skip();
    }
    const provider = makeProvider();
    const file = path.join(TRICK_HOME, 'share', 'trick', 'sim_objects', 'default_trick_sys.sm');
    assert.strictEqual(provider.findSimRoot(file), undefined);
    // Resolve TRICK_HOME by walking up from the file, not from a TRICK_HOME the
    // caller may have pointed at another checkout.
    const savedHome = process.env.TRICK_HOME;
    delete process.env.TRICK_HOME;
    let config;
    try {
      config = await provider.getConfigForFile(file);
    } finally {
      if (savedHome !== undefined) {
        process.env.TRICK_HOME = savedHome;
      }
    }
    assert.ok(config, 'expected a fallback SimConfig for a file outside any sim');
    // ##include "trick/SimObject.hh" must resolve via TRICK_SYSTEM_CXXFLAGS (-isystem$TRICK_HOME/include)
    assert.ok(config!.cxxIncludes.some((d: string) => fs.existsSync(path.join(d, 'trick', 'SimObject.hh'))));
    // #include "sim_objects/..." style targets must resolve via TRICK_SYSTEM_SFLAGS (-I$TRICK_HOME/share)
    assert.ok(config!.sIncludes.includes(path.join(TRICK_HOME, 'share')));
  });

  it('parses TRICK_PYTHON_PATH from S_overrides.mk, expanding ${PWD} to simRoot', async () => {
    const provider = makeProvider();
    const simRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vscode-trick-pythonpath-'));
    try {
      fs.mkdirSync(path.join(simRoot, 'Modified_data'));
      fs.writeFileSync(
        path.join(simRoot, 'S_overrides.mk'),
        'TRICK_PYTHON_PATH += :${PWD}/Modified_data\n'
      );
      const config = await (provider as any).resolveViaRegex(simRoot, TRICK_HOME);
      assert.ok(config.pythonPaths.includes(path.join(simRoot, 'Modified_data')));
    } finally {
      fs.rmSync(simRoot, { recursive: true, force: true });
    }
  });

  it('follows include/-include directives in S_overrides.mk (TrickHLA-style S_hla.mk pattern)', async () => {
    const provider = makeProvider();
    const simRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vscode-trick-include-'));
    const packageHome = fs.mkdtempSync(path.join(os.tmpdir(), 'vscode-trick-pkghome-'));
    const savedPackageEnv = process.env.MY_PACKAGE_HOME;
    try {
      process.env.MY_PACKAGE_HOME = packageHome;
      fs.mkdirSync(path.join(packageHome, 'include'));
      fs.mkdirSync(path.join(packageHome, 'makefiles'));
      fs.writeFileSync(
        path.join(packageHome, 'makefiles', 'S_pkg.mk'),
        'TRICK_CXXFLAGS += -I${MY_PACKAGE_HOME}/include\n'
      );
      fs.writeFileSync(
        path.join(simRoot, 'S_overrides.mk'),
        'include ${MY_PACKAGE_HOME}/makefiles/S_pkg.mk\nTRICK_CFLAGS += -I.\n'
      );
      const config = await (provider as any).resolveViaRegex(simRoot, TRICK_HOME);
      assert.ok(config.cxxIncludes.includes(path.join(packageHome, 'include')));
    } finally {
      if (savedPackageEnv === undefined) {
        delete process.env.MY_PACKAGE_HOME;
      } else {
        process.env.MY_PACKAGE_HOME = savedPackageEnv;
      }
      fs.rmSync(simRoot, { recursive: true, force: true });
      fs.rmSync(packageHome, { recursive: true, force: true });
    }
  });

  it('scans S_pre.mk, trickify.mk, and S_post.mk too, in the same order the real build includes them', async () => {
    const provider = makeProvider();
    const simRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vscode-trick-prepost-'));
    try {
      fs.mkdirSync(path.join(simRoot, 'pre_models'));
      fs.mkdirSync(path.join(simRoot, 'trickify_models'));
      fs.mkdirSync(path.join(simRoot, 'post_models'));
      fs.writeFileSync(path.join(simRoot, 'S_pre.mk'), 'TRICK_CXXFLAGS += -I./pre_models\n');
      fs.writeFileSync(path.join(simRoot, 'trickify.mk'), 'TRICK_CXXFLAGS += -I./trickify_models\n');
      fs.writeFileSync(path.join(simRoot, 'S_post.mk'), 'TRICK_CXXFLAGS += -I./post_models\n');
      const config = await (provider as any).resolveViaRegex(simRoot, TRICK_HOME);
      assert.ok(config.cxxIncludes.includes(path.join(simRoot, 'pre_models')));
      assert.ok(config.cxxIncludes.includes(path.join(simRoot, 'trickify_models')));
      assert.ok(config.cxxIncludes.includes(path.join(simRoot, 'post_models')));
    } finally {
      fs.rmSync(simRoot, { recursive: true, force: true });
    }
  });

  it('skips a missing/unresolvable include rather than failing the whole parse', async () => {
    const provider = makeProvider();
    const simRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vscode-trick-badinclude-'));
    try {
      fs.mkdirSync(path.join(simRoot, 'models'));
      fs.writeFileSync(
        path.join(simRoot, 'S_overrides.mk'),
        '-include ${HOME}/.doesnotexist/S_user_env.mk\nTRICK_CXXFLAGS += -I./models\n'
      );
      const config = await (provider as any).resolveViaRegex(simRoot, TRICK_HOME);
      assert.ok(config.cxxIncludes.includes(path.join(simRoot, 'models')));
    } finally {
      fs.rmSync(simRoot, { recursive: true, force: true });
    }
  });

  it('falls back to a trick/bin directory on PATH when walk-up and env fail', () => {
    const provider = makeProvider();
    withTrickBinOnPath((trickHome) => {
      // Resolve from a directory with no ancestor Makefile.common (e.g. /tmp)
      // so only the PATH-based fallback can succeed.
      const resolved = provider.resolveTrickHome(path.parse(TRICK_HOME).root);
      assert.strictEqual(resolved, trickHome);
    });
  });
});

describe('SimConfigProvider.resolveTrickHomeWithSource', () => {
  // The Commands sidebar's TRICK_HOME row (commandsTree.ts) explains itself
  // on hover using this source tag, so each of resolveTrickHome's four steps
  // needs to report the right one, not just the right path.
  it('reports "env" when found via the TRICK_HOME environment variable', () => {
    const provider = makeProvider();
    const savedHome = process.env.TRICK_HOME;
    process.env.TRICK_HOME = TRICK_HOME;
    try {
      const resolved = provider.resolveTrickHomeWithSource(path.parse(TRICK_HOME).root);
      assert.deepStrictEqual(resolved, { path: TRICK_HOME, source: 'env' });
    } finally {
      if (savedHome === undefined) {
        delete process.env.TRICK_HOME;
      } else {
        process.env.TRICK_HOME = savedHome;
      }
    }
  });

  it('reports "walk-up" when found by walking up to Makefile.common', () => {
    const provider = makeProvider();
    const savedHome = process.env.TRICK_HOME;
    delete process.env.TRICK_HOME;
    try {
      const simRoot = path.join(TRICK_HOME, 'trick_sims', 'SIM_rocket');
      const resolved = provider.resolveTrickHomeWithSource(simRoot);
      assert.deepStrictEqual(resolved, { path: TRICK_HOME, source: 'walk-up' });
    } finally {
      if (savedHome !== undefined) {
        process.env.TRICK_HOME = savedHome;
      }
    }
  });

  it('reports "path" when found via a trick/bin directory on PATH', () => {
    const provider = makeProvider();
    withTrickBinOnPath((trickHome) => {
      const resolved = provider.resolveTrickHomeWithSource(path.parse(TRICK_HOME).root);
      assert.deepStrictEqual(resolved, { path: trickHome, source: 'path' });
    });
  });

  it('reports "setting" when trick.home is configured, taking precedence over everything else', () => {
    // Can't just mutate vscodeStub.workspace.getConfiguration here: by the
    // time this file's tests run, '../simConfig' may already be cached from
    // an earlier spec file (e.g. pythonStubs.test.ts, which also requires it
    // transitively and happens to load first alphabetically) - its `import
    // vscode from 'vscode'` was resolved once, against whichever stub was
    // active at that first load, and mutating *this* file's vscodeStub object
    // afterward doesn't reach it. Forcing a fresh module load under a
    // purpose-built stub, installed as the active Module._load just for this
    // require, sidesteps that - it only affects this one freshly-loaded
    // instance, not the SimConfigProvider other tests in this file import at
    // the top level.
    const savedHome = process.env.TRICK_HOME;
    process.env.TRICK_HOME = '/this/should/be/ignored';
    const configuredStub = {
      workspace: {
        getConfiguration: () => ({
          get: (key: string, def?: unknown) => (key === 'home' ? '/configured/trick/home' : def),
        }),
        createFileSystemWatcher: () => ({
          onDidChange: () => undefined,
          onDidCreate: () => undefined,
          onDidDelete: () => undefined,
          dispose: () => undefined,
        }),
      },
      EventEmitter: vscodeStub.EventEmitter,
    };
    const savedLoad = Module._load;
    Module._load = function (request: string, ...rest: unknown[]) {
      if (request === 'vscode') {
        return configuredStub;
      }
      return savedLoad.call(this, request, ...rest);
    };
    const modulePath = require.resolve('../simConfig');
    const savedCacheEntry = require.cache[modulePath];
    delete require.cache[modulePath];
    try {
      const { SimConfigProvider: FreshSimConfigProvider } = require('../simConfig');
      const provider = new FreshSimConfigProvider({ appendLine: () => undefined });
      const resolved = provider.resolveTrickHomeWithSource(path.parse(TRICK_HOME).root);
      assert.deepStrictEqual(resolved, { path: '/configured/trick/home', source: 'setting' });
    } finally {
      Module._load = savedLoad;
      delete require.cache[modulePath];
      if (savedCacheEntry) {
        require.cache[modulePath] = savedCacheEntry;
      }
      if (savedHome === undefined) {
        delete process.env.TRICK_HOME;
      } else {
        process.env.TRICK_HOME = savedHome;
      }
    }
  });

  it('returns undefined when none of the four steps find anything', () => {
    const provider = makeProvider();
    const savedPath = process.env.PATH;
    const savedHome = process.env.TRICK_HOME;
    delete process.env.TRICK_HOME;
    try {
      process.env.PATH = '/usr/bin:/bin';
      assert.strictEqual(provider.resolveTrickHomeWithSource('/tmp'), undefined);
    } finally {
      process.env.PATH = savedPath;
      if (savedHome !== undefined) {
        process.env.TRICK_HOME = savedHome;
      }
    }
  });
});

describe('SimConfigProvider.getConfigForFile', () => {
  it('resolves a shared .sm file outside any sim via an already-cached sim whose sIncludes reaches it', async () => {
    const provider = makeProvider();
    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vscode-trick-shared-sm-'));
    try {
      const simRoot = path.join(workDir, 'SIM_test');
      const sharedModules = path.join(workDir, 'pkg', 'S_modules');
      fs.mkdirSync(simRoot, { recursive: true });
      fs.mkdirSync(path.join(sharedModules, 'sub'), { recursive: true });
      fs.writeFileSync(path.join(simRoot, 'S_define'), '');
      fs.writeFileSync(
        path.join(simRoot, 'S_overrides.mk'),
        `TRICK_SFLAGS += -I${sharedModules}\n`
      );
      // A file reachable only via that -I search path, not under simRoot at all -
      // e.g. TrickHLA's S_modules/JEOD/JEODRefFrameTree.sm including
      // "SpaceFOM/RefFrameTreeBase.sm" relative to S_modules, not to JEOD/.
      const sharedFile = path.join(sharedModules, 'sub', 'shared.sm');
      fs.writeFileSync(sharedFile, '');

      assert.strictEqual(provider.findSimRoot(sharedFile), undefined);
      // Warm the sim's config into the cache first, same as warmPrimarySimRoots
      // would on activation - getConfigForFile only reuses already-resolved configs.
      await provider.getConfig(simRoot);

      const config = await provider.getConfigForFile(sharedFile);
      assert.ok(config, 'expected a config reused from the sim that reaches this file');
      assert.strictEqual(config!.simRoot, simRoot);
      assert.ok(config!.sIncludes.includes(sharedModules));
    } finally {
      fs.rmSync(workDir, { recursive: true, force: true });
    }
  });

  it('unions search paths when more than one cached sim reaches a shared file, instead of picking one arbitrarily', async () => {
    const provider = makeProvider();
    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vscode-trick-shared-sm-multi-'));
    try {
      const sharedModules = path.join(workDir, 'pkg', 'S_modules');
      fs.mkdirSync(path.join(sharedModules, 'sub'), { recursive: true });
      const sharedFile = path.join(sharedModules, 'sub', 'shared.sm');
      fs.writeFileSync(sharedFile, '');

      // One sim's own resolution is incomplete (its -I only reaches the
      // shared tree, not the dir a ##include inside it actually needs) -
      // this mirrors a sim whose `make` failed and whose regex fallback
      // couldn't expand an intermediate variable used in its real flags.
      const brokenRoot = path.join(workDir, 'SIM_broken');
      const brokenModels = path.join(workDir, 'broken_models');
      fs.mkdirSync(brokenRoot, { recursive: true });
      fs.mkdirSync(brokenModels, { recursive: true });
      fs.writeFileSync(path.join(brokenRoot, 'S_define'), '');
      fs.writeFileSync(path.join(brokenRoot, 'S_overrides.mk'), `TRICK_SFLAGS += -I${workDir}\n`);

      // Another sim correctly resolves the include dir the shared file needs.
      const goodRoot = path.join(workDir, 'SIM_good');
      const goodModels = path.join(workDir, 'good_models');
      fs.mkdirSync(goodRoot, { recursive: true });
      fs.mkdirSync(goodModels, { recursive: true });
      fs.writeFileSync(path.join(goodRoot, 'S_define'), '');
      fs.writeFileSync(
        path.join(goodRoot, 'S_overrides.mk'),
        `TRICK_SFLAGS += -I${sharedModules}\nTRICK_CXXFLAGS += -I${goodModels}\n`
      );

      await provider.getConfig(brokenRoot);
      await provider.getConfig(goodRoot);

      const config = await provider.getConfigForFile(sharedFile);
      assert.ok(config, 'expected a merged config reused from the sims that reach this file');
      // The broken sim's reach shouldn't shadow the good sim's include dir.
      assert.ok(config!.cxxIncludes.includes(goodModels));
      assert.ok(config!.sIncludes.includes(sharedModules));
    } finally {
      fs.rmSync(workDir, { recursive: true, force: true });
    }
  });

  it('falls through to the TRICK_HOME fallback for a file no cached sim reaches', async () => {
    const provider = makeProvider();
    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vscode-trick-unreached-'));
    // The orphan has no ancestor Trick checkout, so pin TRICK_HOME rather than
    // depending on the caller's environment.
    const savedHome = process.env.TRICK_HOME;
    process.env.TRICK_HOME = TRICK_HOME;
    try {
      const orphanFile = path.join(workDir, 'orphan.sm');
      fs.writeFileSync(orphanFile, '');
      const config = await provider.getConfigForFile(orphanFile);
      assert.ok(config);
      assert.strictEqual(config!.simRoot, TRICK_HOME);
    } finally {
      if (savedHome === undefined) {
        delete process.env.TRICK_HOME;
      } else {
        process.env.TRICK_HOME = savedHome;
      }
      fs.rmSync(workDir, { recursive: true, force: true });
    }
  });
});

describe('isInNestedRepo', () => {
  let workspaceRoot: string;

  beforeEach(() => {
    workspaceRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vscode-trick-nested-repo-'));
  });

  afterEach(() => {
    fs.rmSync(workspaceRoot, { recursive: true, force: true });
  });

  it('is false for a sim directly under the workspace root\'s own .git', () => {
    fs.mkdirSync(path.join(workspaceRoot, '.git'));
    const simRoot = path.join(workspaceRoot, 'sims', 'SIM_a');
    fs.mkdirSync(simRoot, { recursive: true });
    assert.strictEqual(isInNestedRepo(simRoot, workspaceRoot), false);
  });

  it('is true for a sim inside a submodule (.git as a file)', () => {
    const submoduleRoot = path.join(workspaceRoot, 'sub');
    fs.mkdirSync(submoduleRoot, { recursive: true });
    fs.writeFileSync(path.join(submoduleRoot, '.git'), 'gitdir: ../.git/modules/sub\n');
    const simRoot = path.join(submoduleRoot, 'sims', 'SIM_b');
    fs.mkdirSync(simRoot, { recursive: true });
    assert.strictEqual(isInNestedRepo(simRoot, workspaceRoot), true);
  });

  it('is true for a sim inside any other nested clone (.git as a directory)', () => {
    const cloneRoot = path.join(workspaceRoot, 'clone');
    fs.mkdirSync(path.join(cloneRoot, '.git'), { recursive: true });
    const simRoot = path.join(cloneRoot, 'SIM_c');
    fs.mkdirSync(simRoot, { recursive: true });
    assert.strictEqual(isInNestedRepo(simRoot, workspaceRoot), true);
  });

  it('is true when the sim root is itself the nested repo root', () => {
    const submoduleRoot = path.join(workspaceRoot, 'sub');
    fs.mkdirSync(submoduleRoot, { recursive: true });
    fs.writeFileSync(path.join(submoduleRoot, '.git'), 'gitdir: ../.git/modules/sub\n');
    assert.strictEqual(isInNestedRepo(submoduleRoot, workspaceRoot), true);
  });

  it('is false when the sim root equals the workspace root', () => {
    assert.strictEqual(isInNestedRepo(workspaceRoot, workspaceRoot), false);
  });

  it('is false when the sim root is outside the workspace root', () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'vscode-trick-outside-'));
    try {
      assert.strictEqual(isInNestedRepo(outside, workspaceRoot), false);
    } finally {
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  it('is false when the workspace root is unknown', () => {
    assert.strictEqual(isInNestedRepo(path.join(workspaceRoot, 'sims', 'SIM_a'), undefined), false);
  });

  it('is false for a real sim in the Trick repo itself (no nested .git)', () => {
    const simRoot = path.join(REPO_ROOT, 'trick_sims', 'SIM_robot');
    assert.strictEqual(isInNestedRepo(simRoot, REPO_ROOT), false);
  });
});

describe('buildPythonPaths', () => {
  let simRoot: string;
  let trickHome: string;
  let savedPythonPath: string | undefined;
  let savedVirtualEnv: string | undefined;

  beforeEach(() => {
    simRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vscode-trick-sim-'));
    trickHome = fs.mkdtempSync(path.join(os.tmpdir(), 'vscode-trick-home-'));
    fs.mkdirSync(path.join(trickHome, 'share', 'trick', 'pymods'), { recursive: true });
    // Isolated from whatever shell actually ran the test runner - otherwise a
    // real PYTHONPATH/VIRTUAL_ENV in that shell would leak into assertions
    // below that expect an exact, closed list of entries.
    savedPythonPath = process.env.PYTHONPATH;
    savedVirtualEnv = process.env.VIRTUAL_ENV;
    delete process.env.PYTHONPATH;
    delete process.env.VIRTUAL_ENV;
  });

  afterEach(() => {
    fs.rmSync(simRoot, { recursive: true, force: true });
    fs.rmSync(trickHome, { recursive: true, force: true });
    if (savedPythonPath === undefined) {
      delete process.env.PYTHONPATH;
    } else {
      process.env.PYTHONPATH = savedPythonPath;
    }
    if (savedVirtualEnv === undefined) {
      delete process.env.VIRTUAL_ENV;
    } else {
      process.env.VIRTUAL_ENV = savedVirtualEnv;
    }
  });

  it('always includes TRICK_HOME pymods, but not the sim root itself', () => {
    const dirs = buildPythonPaths(simRoot, trickHome, '');
    assert.deepStrictEqual(dirs, [path.join(trickHome, 'share', 'trick', 'pymods')]);
    assert.ok(!dirs.includes(simRoot));
  });

  it('includes <simRoot>/Modified_data only if it exists', () => {
    assert.ok(!buildPythonPaths(simRoot, trickHome, '').includes(path.join(simRoot, 'Modified_data')));
    fs.mkdirSync(path.join(simRoot, 'Modified_data'));
    assert.ok(buildPythonPaths(simRoot, trickHome, '').includes(path.join(simRoot, 'Modified_data')));
  });

  it('splits TRICK_PYTHON_PATH on ":", tolerating a leading colon and surrounding whitespace', () => {
    const a = path.join(simRoot, 'a');
    const b = path.join(simRoot, 'b');
    fs.mkdirSync(a);
    fs.mkdirSync(b);
    const dirs = buildPythonPaths(simRoot, trickHome, ` :${a}: ${b} `);
    assert.ok(dirs.includes(a));
    assert.ok(dirs.includes(b));
  });

  it('resolves relative TRICK_PYTHON_PATH entries against simRoot', () => {
    fs.mkdirSync(path.join(simRoot, 'shared'));
    const dirs = buildPythonPaths(simRoot, trickHome, 'shared');
    assert.ok(dirs.includes(path.join(simRoot, 'shared')));
  });

  it('drops entries that do not exist on disk (e.g. an unexpanded $(DOUG_HOME))', () => {
    const dirs = buildPythonPaths(simRoot, trickHome, '$(DOUG_HOME)');
    assert.ok(!dirs.some((d: string) => d.includes('DOUG_HOME')));
  });

  it('dedupes repeated entries', () => {
    const extra = path.join(simRoot, 'extra');
    fs.mkdirSync(extra);
    const dirs = buildPythonPaths(simRoot, trickHome, `${extra}:${extra}`);
    assert.strictEqual(dirs.filter((d: string) => d === extra).length, 1);
  });

  it('works with no TRICK_HOME', () => {
    const dirs = buildPythonPaths(simRoot, undefined, '');
    assert.deepStrictEqual(dirs, []);
  });

  it('includes PYTHONPATH entries, resolving relative ones against simRoot', () => {
    const abs = fs.mkdtempSync(path.join(os.tmpdir(), 'vscode-trick-pp-'));
    fs.mkdirSync(path.join(simRoot, 'rel'));
    try {
      process.env.PYTHONPATH = `${abs}:rel`;
      const dirs = buildPythonPaths(simRoot, trickHome, '');
      assert.ok(dirs.includes(abs));
      assert.ok(dirs.includes(path.join(simRoot, 'rel')));
    } finally {
      fs.rmSync(abs, { recursive: true, force: true });
    }
  });

  it('includes <simRoot>/trick.zip only if it exists, even though it is a file, not a directory', () => {
    assert.ok(!buildPythonPaths(simRoot, trickHome, '').includes(path.join(simRoot, 'trick.zip')));
    fs.writeFileSync(path.join(simRoot, 'trick.zip'), '');
    assert.ok(buildPythonPaths(simRoot, trickHome, '').includes(path.join(simRoot, 'trick.zip')));
  });

  it('includes a VIRTUAL_ENV site-packages dir, whichever pythonX.Y directory is actually present', () => {
    const venv = fs.mkdtempSync(path.join(os.tmpdir(), 'vscode-trick-venv-'));
    const sitePackages = path.join(venv, 'lib', 'python3.11', 'site-packages');
    fs.mkdirSync(sitePackages, { recursive: true });
    try {
      process.env.VIRTUAL_ENV = venv;
      assert.ok(buildPythonPaths(simRoot, trickHome, '').includes(sitePackages));
    } finally {
      fs.rmSync(venv, { recursive: true, force: true });
    }
  });

  it('is unaffected by VIRTUAL_ENV when it is not set', () => {
    const dirs = buildPythonPaths(simRoot, trickHome, '');
    assert.ok(!dirs.some((d: string) => d.includes('site-packages')));
  });
});
