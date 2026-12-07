import * as cp from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';

/** Which of resolveTrickHomeWithSource's four steps actually found TRICK_HOME. */
export type TrickHomeSource = 'setting' | 'env' | 'walk-up' | 'path';

export interface SimConfig {
  simRoot: string;
  source: 'make' | 'regex';
  cIncludes: string[];
  cxxIncludes: string[];
  sIncludes: string[];
  cDefines: string[];
  cxxDefines: string[];
  cxxStandard: string;
  compilerPath?: string;
  cCompilerPath?: string;
  /**
   * A subset of the directories Trick's input processor adds to sys.path
   * before running input.py (see IPPython.cpp): TRICK_HOME's pymods,
   * <simRoot>/Modified_data, and TRICK_PYTHON_PATH (set in S_overrides.mk).
   * Deliberately excludes the sim root itself - unlike these, which are
   * narrow, bounded directories, a sim root can contain build output, every
   * RUN_* directory, and other large generated trees that Pylance's
   * extraPaths-driven indexer (which doesn't honor .gitignore the way normal
   * workspace indexing does) will try to crawl in full, hanging indefinitely
   * on a large sim. Imports written relative to the sim root itself (e.g.
   * `from Modified_data.utils.x import y` from a RUN directory) are not
   * supported as a result - only imports reachable via one of these.
   */
  pythonPaths: string[];
  raw: Record<string, string>;
}

const FLAG_VARS = [
  'TRICK_CFLAGS',
  'TRICK_CXXFLAGS',
  'TRICK_SFLAGS',
  'TRICK_SYSTEM_CFLAGS',
  'TRICK_SYSTEM_CXXFLAGS',
  'TRICK_SYSTEM_SFLAGS',
  'TRICK_CXX',
  'TRICK_CC',
  'TRICK_PYTHON_PATH',
];

export class SimConfigProvider implements vscode.Disposable {
  private readonly cache = new Map<string, SimConfig>();
  private readonly output: vscode.OutputChannel;
  private readonly watcher: vscode.FileSystemWatcher;
  private readonly onDidInvalidateEmitter = new vscode.EventEmitter<string>();
  readonly onDidInvalidate = this.onDidInvalidateEmitter.event;
  private readonly onDidResolveEmitter = new vscode.EventEmitter<string>();
  /** Fires when a sim's config is resolved for the first time (not on cache hits). */
  readonly onDidResolve = this.onDidResolveEmitter.event;

  constructor(output: vscode.OutputChannel) {
    this.output = output;
    this.watcher = vscode.workspace.createFileSystemWatcher(
      '**/{S_pre.mk,S_overrides.mk,S_define,trickify.mk,S_post.mk}'
    );
    const invalidate = (uri: vscode.Uri) => {
      const simRoot = path.dirname(uri.fsPath);
      if (this.cache.delete(simRoot)) {
        this.onDidInvalidateEmitter.fire(simRoot);
      }
    };
    this.watcher.onDidChange(invalidate);
    this.watcher.onDidCreate((uri) => {
      invalidate(uri);
      // A brand-new S_define means a brand-new sim that was never cached, so
      // `invalidate` above is a no-op for it - warm it explicitly so it joins
      // the cpptools browse path without requiring a file inside it to be
      // opened first. Skipped for sims inside a nested git repo (submodule or
      // nested clone), same as warmPrimarySimRoots, so a `git submodule
      // update` that adds sims doesn't trigger a burst of `make` calls.
      if (path.basename(uri.fsPath) === 'S_define') {
        const simRoot = path.dirname(uri.fsPath);
        const workspaceRoot = vscode.workspace.getWorkspaceFolder(uri)?.uri.fsPath;
        if (!isInNestedRepo(simRoot, workspaceRoot)) {
          void this.getConfig(simRoot).then(() => this.onDidInvalidateEmitter.fire(simRoot));
        }
      }
    });
    this.watcher.onDidDelete(invalidate);
  }

  dispose(): void {
    this.watcher.dispose();
    this.onDidInvalidateEmitter.dispose();
    this.onDidResolveEmitter.dispose();
  }

  /** Walks up from fsPath looking for a directory containing S_define. */
  findSimRoot(fsPath: string): string | undefined {
    let dir = fs.statSync(fsPath, { throwIfNoEntry: false })?.isDirectory()
      ? fsPath
      : path.dirname(fsPath);
    const root = path.parse(dir).root;
    while (true) {
      if (fs.existsSync(path.join(dir, 'S_define'))) {
        return dir;
      }
      if (dir === root) {
        return undefined;
      }
      const parent = path.dirname(dir);
      if (parent === dir) {
        return undefined;
      }
      dir = parent;
    }
  }

  /**
   * Resolves the SimConfig that applies to an arbitrary file: its owning
   * sim (nearest ancestor S_define) if there is one; failing that, an
   * already-resolved sim whose sInclude/include search path reaches this
   * file; failing that, a global fallback keyed on TRICK_HOME itself.
   *
   * The second case covers shared `.sm` trees that live outside every sim's
   * own directory but are reached only via a `-I`/`TRICK_SFLAGS` search path
   * set up by the sims that use them - e.g. TrickHLA's S_modules/, added via
   * `TRICK_SFLAGS += -I${TRICKHLA_HOME}/S_modules` in S_overrides.mk. A file
   * in there has no owning sim of its own, so an `#include`/`##include` line
   * inside it (e.g. S_modules/JEOD/JEODRefFrameTree.sm including
   * "SpaceFOM/RefFrameTreeBase.sm" relative to S_modules, not to JEOD/) needs
   * the *including* sim's sIncludes to resolve - any cached sim that reaches
   * this file works, since they all share the same S_modules root. This
   * relies on that sim's config already being cached (warmed up front for
   * primary sims, or resolved lazily the first time one of its own files was
   * opened) - a shared file opened before any sim that uses it still falls
   * through to the TRICK_HOME-only fallback below.
   *
   * The final fallback covers Trick-shipped files like
   * share/trick/sim_objects/default_trick_sys.sm that live outside any sim
   * directory but still resolve ##include/#include lines against
   * TRICK_HOME's system include paths.
   */
  async getConfigForFile(fsPath: string): Promise<SimConfig | undefined> {
    const simRoot = this.findSimRoot(fsPath);
    if (simRoot) {
      return this.getConfig(simRoot);
    }
    const reaching = this.getAllCached().filter((config) => {
      const searchDirs = [...config.sIncludes, ...config.cIncludes, ...config.cxxIncludes];
      return searchDirs.some((dir) => isAncestorDir(dir, fsPath));
    });
    if (reaching.length === 1) {
      return reaching[0];
    }
    if (reaching.length > 1) {
      // More than one cached sim reaches this shared file - don't just take
      // the first (cache-order-dependent, so effectively arbitrary). A sim
      // whose own config failed to resolve cleanly (e.g. `make` failed and
      // the regex fallback couldn't expand an intermediate variable used in
      // its flags) can still have a broad enough TRICK_SFLAGS/-I to *reach*
      // this file while missing the specific include dir needed to resolve
      // something inside it - and if that sim happens to be cached first, it
      // would silently shadow another, correctly-resolved sim that reaches
      // the same file. Union every reaching sim's search paths instead, so
      // one incomplete sim can't hide an include dir a sibling sim did
      // resolve correctly.
      return mergeReachingConfigs(reaching);
    }
    const trickHome = this.resolveTrickHome(path.dirname(fsPath));
    if (trickHome) {
      return this.getConfig(trickHome);
    }
    return undefined;
  }

  invalidate(simRoot: string): void {
    this.cache.delete(simRoot);
  }

  clearAll(): void {
    this.cache.clear();
  }

  /**
   * Like clearAll(), but also fires onDidInvalidate for every root that was
   * cached - which clearAll() alone never did, so nothing downstream
   * (cpptools' configuration, the Python stub generator, #include
   * diagnostics, the status bar) actually noticed a plain clearAll().
   * Used by "Trick: Refresh Sim Configuration" and "Trick: Update
   * Environment from Shell Command", both of which need every consumer to
   * re-resolve against a changed TRICK_HOME/TRICK_*FLAGS, not just drop the
   * cache and wait for something else to ask again.
   */
  invalidateAll(): void {
    const roots = [...this.cache.keys()];
    this.cache.clear();
    for (const root of roots) {
      this.onDidInvalidateEmitter.fire(root);
    }
  }

  getAllCached(): SimConfig[] {
    return [...this.cache.values()];
  }

  /** Sim roots whose config has been resolved (eagerly or lazily) so far. */
  getAllCachedRoots(): string[] {
    return [...this.cache.keys()];
  }

  /**
   * Eagerly resolves and caches every *primary* sim in the workspace - every
   * directory containing an S_define that isn't inside a nested git repo
   * (a submodule, where `.git` is a file, or any other nested clone). cpptools'
   * Tag Parser uses provideBrowseConfiguration's browsePath to resolve
   * cross-file navigation (e.g. jumping from a method declared in a header to
   * its out-of-line definition in a .cpp), and that path is built from
   * getAllCached() - without this warm-up it would stay empty until a file in
   * each sim happened to be opened individually.
   *
   * Sims inside a nested repo are skipped here on purpose: a multi-package
   * workspace (e.g. a top-level repo with a dozen vendored libraries as git
   * submodules, each shipping its own demo/verification sims) can have
   * hundreds of those, and resolving all of them up front - one `make`
   * subprocess per sim - makes activation slow and floods cpptools' browse
   * path with directories from packages nobody's actually working in. Those
   * sims are still fully supported - they're just resolved lazily, the first
   * time a file inside one is opened (via getConfigForFile), same as any sim
   * that isn't warmed. getConfig() firing onDidResolve on that first
   * resolution is what adds them to the browse path at that point.
   */
  async warmPrimarySimRoots(): Promise<void> {
    const sDefineFiles = await vscode.workspace.findFiles(
      '**/S_define',
      '**/{node_modules,.git}/**'
    );
    const roots = new Set(
      sDefineFiles
        .filter((f) => !isInNestedRepo(path.dirname(f.fsPath), vscode.workspace.getWorkspaceFolder(f)?.uri.fsPath))
        .map((f) => path.dirname(f.fsPath))
    );
    const skipped = sDefineFiles.length - roots.size;
    await Promise.all(
      [...roots].map((root) =>
        this.getConfig(root).catch((err) => {
          this.output.appendLine(`[${root}] warm-up failed: ${err}`);
        })
      )
    );
    if (skipped > 0) {
      this.output.appendLine(
        `Warmed ${roots.size} sim configuration(s); ${skipped} sim(s) inside nested git repos will be resolved on first use.`
      );
    } else {
      this.output.appendLine(`Warmed ${roots.size} sim configuration(s) for IntelliSense browsing.`);
    }
  }

  async getConfig(simRoot: string): Promise<SimConfig> {
    const cached = this.cache.get(simRoot);
    if (cached) {
      return cached;
    }
    const config = await this.resolveConfig(simRoot);
    this.cache.set(simRoot, config);
    this.onDidResolveEmitter.fire(simRoot);
    return config;
  }

  private async resolveConfig(simRoot: string): Promise<SimConfig> {
    const settings = vscode.workspace.getConfiguration('trick');
    const useMake = settings.get<boolean>('useMakeForFlags', true);
    const trickHome = this.resolveTrickHome(simRoot);

    if (useMake && trickHome) {
      try {
        return await this.resolveViaMake(simRoot, trickHome);
      } catch (err) {
        this.output.appendLine(
          `[${simRoot}] make-based flag resolution failed, falling back to regex parse: ${err}`
        );
      }
    }
    return this.resolveViaRegex(simRoot, trickHome);
  }

  resolveTrickHome(fromDir: string): string | undefined {
    return this.resolveTrickHomeWithSource(fromDir)?.path;
  }

  /**
   * Same resolution as resolveTrickHome, but also reports which of the four
   * steps actually found it - used by the Commands sidebar's TRICK_HOME row
   * to explain itself on hover, rather than just showing a bare path.
   */
  resolveTrickHomeWithSource(fromDir: string): { path: string; source: TrickHomeSource } | undefined {
    const settings = vscode.workspace.getConfiguration('trick');
    const configured = settings.get<string>('home', '');
    if (configured) {
      return { path: configured, source: 'setting' };
    }
    if (process.env.TRICK_HOME) {
      return { path: process.env.TRICK_HOME, source: 'env' };
    }
    // Walk up from fromDir looking for share/trick/makefiles/Makefile.common,
    // which covers the common case of developing inside the Trick repo itself
    // (trick_sims/SIM_x) where TRICK_HOME == the repo root.
    let dir = fromDir;
    const root = path.parse(dir).root;
    while (true) {
      if (fs.existsSync(path.join(dir, 'share/trick/makefiles/Makefile.common'))) {
        return { path: dir, source: 'walk-up' };
      }
      if (dir === root) {
        break;
      }
      const parent = path.dirname(dir);
      if (parent === dir) {
        break;
      }
      dir = parent;
    }
    const fromPath = this.resolveTrickHomeFromPathEnv();
    return fromPath ? { path: fromPath, source: 'path' } : undefined;
  }

  // Last resort: look for a "trick/bin" directory on $PATH (e.g. from an
  // installed Trick's bin/ being added to PATH) and treat its parent as
  // TRICK_HOME. Validated against Makefile.common to avoid false positives
  // from unrelated directories that happen to be named .../trick/bin.
  private resolveTrickHomeFromPathEnv(): string | undefined {
    const pathEnv = process.env.PATH;
    if (!pathEnv) {
      return undefined;
    }
    for (const entry of pathEnv.split(path.delimiter)) {
      if (!entry || path.basename(entry) !== 'bin') {
        continue;
      }
      const candidate = path.dirname(entry);
      if (path.basename(candidate) !== 'trick') {
        continue;
      }
      if (fs.existsSync(path.join(candidate, 'share/trick/makefiles/Makefile.common'))) {
        return candidate;
      }
    }
    return undefined;
  }

  private resolveViaMake(simRoot: string, trickHome: string): Promise<SimConfig> {
    const makefile = path.join(__dirname, '..', 'make', 'trick-vars.mk');
    const args = ['-s', '-C', simRoot, '-f', makefile, ...FLAG_VARS.map((v) => `print-${v}`)];
    this.output.appendLine(`[${simRoot}] make ${args.join(' ')}`);
    return new Promise((resolve, reject) => {
      cp.execFile(
        'make',
        args,
        // PWD is set explicitly because `make -C` changes make's own cwd
        // without updating $PWD, and some sims (e.g. S_overrides.mk's
        // `TRICK_PYTHON_PATH += :${PWD}/Modified_data`) rely on it expanding
        // to the sim root, matching trick-CP's actual invocation.
        { cwd: simRoot, env: { ...process.env, TRICK_HOME: trickHome, PWD: simRoot }, timeout: 10000 },
        (error, stdout, stderr) => {
          if (error) {
            this.output.appendLine(`[${simRoot}] make stderr: ${stderr}`);
            reject(error);
            return;
          }
          // Picked out by the TRICK_VSCODE_FLAG:<var>:<value> marker each
          // print-% target emits (see trick-vars.mk), not by line position -
          // a sim's S_overrides.mk (or something it includes, e.g. a wrapped
          // package's makefile) can emit its own $(info .../$(warning ...
          // output to stdout while make is still parsing, before any
          // print-% recipe runs. That extra, unpredictable-length output
          // would otherwise shift every "line N is variable N" assumption
          // after it - silently handing later variables a neighbor's value
          // instead of their own.
          const markerRe = /^TRICK_VSCODE_FLAG:([A-Za-z0-9_]+):(.*)$/;
          const raw: Record<string, string> = {};
          for (const line of stdout.split('\n')) {
            const m = markerRe.exec(line);
            if (m) {
              raw[m[1]] = m[2].trim();
            }
          }
          const missing = FLAG_VARS.filter((v) => raw[v] === undefined);
          if (missing.length > 0) {
            this.output.appendLine(
              `[${simRoot}] make didn't report ${missing.join(', ')} - treating as empty. Full output:\n${stdout}`
            );
            missing.forEach((v) => {
              raw[v] = '';
            });
          }
          resolve(this.buildConfig(simRoot, 'make', raw, trickHome));
        }
      );
    });
  }

  private resolveViaRegex(simRoot: string, trickHome: string | undefined): SimConfig {
    const raw: Record<string, string> = {
      TRICK_CFLAGS: '',
      TRICK_CXXFLAGS: '',
      TRICK_SFLAGS: '',
      TRICK_SYSTEM_CFLAGS: '',
      TRICK_SYSTEM_CXXFLAGS: '',
      TRICK_SYSTEM_SFLAGS: '',
      TRICK_CXX: '',
      TRICK_CC: '',
      TRICK_PYTHON_PATH: '',
    };

    if (trickHome) {
      raw.TRICK_SYSTEM_SFLAGS = `-I${trickHome}/share/trick -I${trickHome}/share`;
      raw.TRICK_SYSTEM_CXXFLAGS = `-isystem${trickHome}/trick_source -isystem${trickHome}/include -isystem${trickHome}/include/trick/compat`;
      raw.TRICK_SYSTEM_CFLAGS = raw.TRICK_SYSTEM_CXXFLAGS;
    }

    // Mirrors trick-vars.mk's include order (itself mirroring bin/trick-CP):
    // S_pre.mk, S_overrides.mk, trickify.mk, S_post.mk - all four are sim-dir
    // hooks a sim can use to add TRICK_C(XX)FLAGS/TRICK_SFLAGS/
    // TRICK_PYTHON_PATH, not just S_overrides.mk. parseMakeFragment no-ops on
    // whichever of these don't exist, and a single `values` accumulator
    // across all four means a later file's `+=` appends onto an earlier
    // file's value, same as make would see it.
    const visited = new Set<string>();
    const values: Record<string, string> = {};
    for (const name of ['S_pre.mk', 'S_overrides.mk', 'trickify.mk', 'S_post.mk']) {
      this.parseMakeFragment(path.join(simRoot, name), simRoot, trickHome, values, visited);
    }
    for (const key of ['TRICK_CFLAGS', 'TRICK_CXXFLAGS', 'TRICK_SFLAGS', 'TRICK_PYTHON_PATH']) {
      if (values[key] !== undefined) {
        raw[key] = values[key];
      }
    }

    return this.buildConfig(simRoot, 'regex', raw, trickHome);
  }

  /**
   * Scans one makefile fragment for the three flag-var assignments (same as
   * before), but also follows `include`/`-include` directives into whatever
   * they point at - e.g. a sim's S_overrides.mk commonly does little more
   * than `include ${SOME_PACKAGE_HOME}/makefiles/S_foo.mk`, with the actual
   * `-I`/`-D` flags (and any env-gated $(error) guards) living in that
   * included file. `make` itself would just run those guards and abort if an
   * env var required by the real build (e.g. an RTI install) is missing, but
   * this is a best-effort text scan for IntelliSense, not a build - so
   * conditionals are ignored the same way they already are for the top-level
   * file, and an unresolvable/missing include is just skipped rather than
   * failing the whole parse.
   *
   * `visited` guards against include cycles and against reprocessing a file
   * reached two different ways; depth is implicitly bounded by `visited`
   * since every real file can only be visited once.
   */
  private parseMakeFragment(
    file: string,
    simRoot: string,
    trickHome: string | undefined,
    values: Record<string, string>,
    visited: Set<string>
  ): void {
    const resolved = path.resolve(file);
    if (visited.has(resolved)) {
      return;
    }
    visited.add(resolved);
    let text: string;
    try {
      text = fs.readFileSync(resolved, 'utf8');
    } catch {
      return;
    }
    // Join line-continuations, then scan assignment and include lines.
    const joined = text.replace(/\\\r?\n/g, ' ');
    const lineRe =
      /^\s*(?:(TRICK_C(?:XX)?FLAGS|TRICK_SFLAGS|TRICK_PYTHON_PATH)\s*(\+?=|:=)\s*(.*)|-?include\s+(.*))$/gm;
    let m: RegExpExecArray | null;
    while ((m = lineRe.exec(joined))) {
      const [, varName, op, rawValue, includeTargets] = m;
      if (varName) {
        const expanded = this.expandMakeVars(rawValue.trim(), simRoot, trickHome, values);
        if (op === '+=' && values[varName]) {
          values[varName] = `${values[varName]} ${expanded}`;
        } else {
          values[varName] = expanded;
        }
        continue;
      }
      for (const target of this.expandMakeVars(includeTargets.trim(), simRoot, trickHome, values).split(/\s+/)) {
        if (!target) {
          continue;
        }
        const includePath = path.isAbsolute(target) ? target : path.resolve(path.dirname(resolved), target);
        this.parseMakeFragment(includePath, simRoot, trickHome, values, visited);
      }
    }
  }

  private expandMakeVars(
    value: string,
    simRoot: string,
    trickHome: string | undefined,
    alreadyParsed: Record<string, string>
  ): string {
    return value.replace(/\$[({]([A-Za-z_][A-Za-z0-9_]*)[)}]/g, (whole, name: string) => {
      if (name === 'TRICK_HOME' && trickHome) {
        return trickHome;
      }
      if (name === 'CURDIR' || name === 'PWD') {
        return simRoot;
      }
      if (alreadyParsed[name] !== undefined) {
        return alreadyParsed[name];
      }
      if (process.env[name] !== undefined) {
        return process.env[name]!;
      }
      return whole; // leave unresolved rather than guessing
    });
  }

  private buildConfig(
    simRoot: string,
    source: 'make' | 'regex',
    raw: Record<string, string>,
    trickHome: string | undefined
  ): SimConfig {
    const extractIncludes = (...flagStrings: string[]): string[] => {
      const dirs: string[] = [];
      const re = /-(?:I|isystem)\s*(\S+)/g;
      for (const flags of flagStrings) {
        let m: RegExpExecArray | null;
        while ((m = re.exec(flags))) {
          dirs.push(m[1]);
        }
      }
      return [...new Set(dirs)]
        .map((d) => (path.isAbsolute(d) ? d : path.resolve(simRoot, d)))
        .filter((d) => fs.existsSync(d));
    };
    const extractDefines = (flags: string): string[] => {
      const defines: string[] = [];
      const re = /-D\s*(\S+)/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(flags))) {
        defines.push(m[1]);
      }
      return defines;
    };
    const extractStandard = (flags: string): string | undefined => {
      const m = /-std=(c\+\+\d+|c\d+)/.exec(flags);
      return m?.[1];
    };

    const settings = vscode.workspace.getConfiguration('trick');
    const overrideStandard = settings.get<string>('cppStandard', '');

    return {
      simRoot,
      source,
      cIncludes: extractIncludes(raw.TRICK_CFLAGS, raw.TRICK_SYSTEM_CFLAGS),
      cxxIncludes: extractIncludes(raw.TRICK_CXXFLAGS, raw.TRICK_SYSTEM_CXXFLAGS),
      sIncludes: extractIncludes(raw.TRICK_SFLAGS, raw.TRICK_SYSTEM_SFLAGS),
      cDefines: extractDefines(`${raw.TRICK_CFLAGS} ${raw.TRICK_SYSTEM_CFLAGS}`),
      cxxDefines: extractDefines(`${raw.TRICK_CXXFLAGS} ${raw.TRICK_SYSTEM_CXXFLAGS}`),
      cxxStandard:
        overrideStandard ||
        extractStandard(`${raw.TRICK_CXXFLAGS} ${raw.TRICK_SYSTEM_CXXFLAGS}`) ||
        'c++14',
      compilerPath: raw.TRICK_CXX || findDefaultCompiler('CXX', ['/usr/bin/g++', '/usr/bin/c++', '/usr/bin/clang++']),
      cCompilerPath: raw.TRICK_CC || findDefaultCompiler('CC', ['/usr/bin/gcc', '/usr/bin/cc', '/usr/bin/clang']),
      pythonPaths: buildPythonPaths(simRoot, trickHome, raw.TRICK_PYTHON_PATH ?? ''),
      raw,
    };
  }
}

/**
 * Builds the sys.path entries Trick's input processor adds at runtime (see
 * IPPython.cpp, in the order it adds them): VIRTUAL_ENV's site-packages (only
 * if VIRTUAL_ENV is set), <simRoot>/trick.zip, TRICK_HOME's pymods, each
 * TRICK_PYTHON_PATH entry, then <simRoot>/Modified_data. Also included, ahead
 * of all of those, is PYTHONPATH - not one of IPPython.cpp's own explicit
 * sys.path.append calls, but honored anyway because Py_Initialize() (called
 * just before that code runs, with no Py_IgnoreEnvironmentFlag set) does the
 * same thing a plain `python3` invocation does: prepend PYTHONPATH's entries
 * to sys.path on interpreter startup.
 *
 * The sim root itself is deliberately left out - see the SimConfig.pythonPaths
 * doc comment for why. Relative TRICK_PYTHON_PATH/PYTHONPATH entries are
 * resolved against simRoot (matching os.getcwd() at the point IPPython.cpp's
 * snippet runs, which is the sim root), and entries that don't exist on disk
 * (e.g. an unexpanded `$(DOUG_HOME)`, a sim that hasn't been built yet and so
 * has no trick.zip, PYTHONPATH/VIRTUAL_ENV not set in whatever process
 * launched VS Code) are dropped rather than guessed at.
 */
export function buildPythonPaths(
  simRoot: string,
  trickHome: string | undefined,
  rawPythonPath: string
): string[] {
  const candidates = [
    ...(process.env.PYTHONPATH ?? '').split(':').map((p) => p.trim()),
    ...findVenvSitePackages(process.env.VIRTUAL_ENV),
    path.join(simRoot, 'trick.zip'),
    ...(trickHome ? [path.join(trickHome, 'share', 'trick', 'pymods')] : []),
    ...rawPythonPath.split(':').map((p) => p.trim()),
    path.join(simRoot, 'Modified_data'),
  ];
  const dirs: string[] = [];
  const seen = new Set<string>();
  for (const candidate of candidates) {
    if (!candidate) {
      continue;
    }
    const resolved = path.isAbsolute(candidate) ? candidate : path.resolve(simRoot, candidate);
    if (seen.has(resolved)) {
      continue;
    }
    seen.add(resolved);
    if (!fs.existsSync(resolved)) {
      continue;
    }
    // Like Python's own sys.path, an entry can be a directory or a zip file
    // (trick.zip, built by trickify.mk's packaging step) - either is a valid
    // place for Pylance to look for importable modules.
    const stat = fs.statSync(resolved);
    if (stat.isDirectory() || (stat.isFile() && resolved.toLowerCase().endsWith('.zip'))) {
      dirs.push(resolved);
    }
  }
  return dirs;
}

/**
 * Best-effort site-packages lookup for a venv: IPPython.cpp builds this path
 * using the embedded interpreter's own version
 * (f"python{sys.version_info.major}.{sys.version_info.minor}"), which this
 * extension has no way to know ahead of time - so instead of assuming a
 * version, every pythonX(.Y) directory actually present under
 * <venvDir>/lib is offered as a candidate; buildPythonPaths' own
 * existsSync check drops whichever ones don't pan out.
 */
function findVenvSitePackages(venvDir: string | undefined): string[] {
  if (!venvDir) {
    return [];
  }
  const libDir = path.join(venvDir, 'lib');
  let entries: string[];
  try {
    entries = fs.readdirSync(libDir);
  } catch {
    return [];
  }
  return entries
    .filter((name) => /^python\d+(\.\d+)?$/.test(name))
    .map((name) => path.join(libDir, name, 'site-packages'));
}

/**
 * True if `simRoot` sits inside a nested git repo relative to `workspaceRoot` -
 * a submodule (whose root has a `.git` *file* pointing at the parent repo's
 * `.git/modules/...`) or any other nested clone (`.git` as a directory). The
 * workspace root's own `.git` doesn't count: only directories strictly
 * between it and simRoot are checked. If simRoot isn't under workspaceRoot
 * (or workspaceRoot is unknown), this returns false - treat it as primary.
 */
export function isInNestedRepo(simRoot: string, workspaceRoot: string | undefined): boolean {
  if (!workspaceRoot) {
    return false;
  }
  const relative = path.relative(workspaceRoot, simRoot);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    return false;
  }
  let dir = simRoot;
  while (dir !== workspaceRoot) {
    if (fs.existsSync(path.join(dir, '.git'))) {
      return true;
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      return false;
    }
    dir = parent;
  }
  return false;
}

/**
 * Best-effort compiler path for a sim whose flags came from the regex
 * fallback, which - unlike resolveViaMake, which gets TRICK_CXX/TRICK_CC for
 * real from Makefile.common (itself defaulting to ${CXX:-g++}/${CC:-gcc}
 * when not overridden) - never sets TRICK_CXX/TRICK_CC at all, since it only
 * scans S_pre.mk/S_overrides.mk/trickify.mk/S_post.mk text for the three flag
 * variables.
 *
 * Without *some* compilerPath, cpptools has nothing to query for the C++
 * standard library's own include paths, so every `<...>` system header -
 * not just ones from whatever package a sim wraps - shows up as "cannot
 * open source file" in a header cpptools otherwise parses correctly. An
 * explicit `$CXX`/`$CC` environment variable is trusted as-is (it may be a
 * bare command name resolved via PATH); otherwise the first of a handful of
 * common absolute locations that actually exists on disk is used. Returns
 * undefined (rather than guessing wrong) if none of those apply either, same
 * as before this fallback existed.
 */
function findDefaultCompiler(envVar: 'CXX' | 'CC', candidates: string[]): string | undefined {
  const fromEnv = process.env[envVar];
  if (fromEnv) {
    return fromEnv;
  }
  return candidates.find((c) => fs.existsSync(c));
}

/** True if `fsPath` is `dir` itself or strictly inside it. */
function isAncestorDir(dir: string, fsPath: string): boolean {
  const relative = path.relative(dir, fsPath);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function dedupe(values: string[]): string[] {
  return [...new Set(values)];
}

/**
 * Combines multiple sims' configs for a shared file none of them own -
 * union every array field (include dirs, defines, python paths) so a sim
 * with an incomplete resolution can't hide a dir/define a sibling sim
 * reaching the same file did resolve correctly. Scalar fields (compiler,
 * C++ standard, `source`) aren't meaningfully mergeable, so they're taken
 * from the first config - same arbitrary-but-harmless choice as before this
 * function existed, just no longer also applied to the include paths.
 */
function mergeReachingConfigs(configs: SimConfig[]): SimConfig {
  const [first, ...rest] = configs;
  return {
    ...first,
    cIncludes: dedupe(configs.flatMap((c) => c.cIncludes)),
    cxxIncludes: dedupe(configs.flatMap((c) => c.cxxIncludes)),
    sIncludes: dedupe(configs.flatMap((c) => c.sIncludes)),
    cDefines: dedupe(configs.flatMap((c) => c.cDefines)),
    cxxDefines: dedupe(configs.flatMap((c) => c.cxxDefines)),
    pythonPaths: dedupe(configs.flatMap((c) => c.pythonPaths)),
    raw: Object.assign({}, ...rest.map((c) => c.raw), first.raw),
  };
}
