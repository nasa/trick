import * as path from 'path';
import * as vscode from 'vscode';
import { SimConfigProvider } from './simConfig';
import { TrickCppConfigurationProvider } from './cpptoolsProvider';
import { TrickIncludeLinkProvider, TrickIncludeDiagnostics } from './sdefineLinks';
import { TrickSdefineDefinitionProvider } from './sdefineDefinitions';
import { TrickPythonDefinitionProvider } from './pythonDefinitions';
import { PythonStubManager } from './pythonStubs';
import { TrickPythonLinkProvider } from './pythonLinks';
import {
  TRICK_TASK_TYPE,
  TrickTaskProvider,
  createTrickBuildTask,
  createTrickDebugConfig,
  createTrickRunTask,
  findSimExecutable,
  inputFileForActiveFile,
  listInputFiles,
} from './buildTasks';
import { SimDiscovery } from './simDiscovery';
import { ConnectedSimsTreeProvider, TrickSimsTreeProvider, registerSimCommands } from './simTree';
import { ShellEnvCaptureError, captureShellEnv, diffEnv } from './shellEnv';
import { TrickCommandsTreeProvider } from './commandsTree';

// Shared by Build/Run/Debug Current Sim: the active editor's owning sim root
// and workspace folder, with the usual "no editor"/"not in a sim"/"no
// workspace folder" guards each of those commands otherwise duplicated.
interface CurrentSimTarget {
  simRoot: string;
  folder: vscode.WorkspaceFolder;
  activeFsPath: string;
}

function resolveCurrentSimTarget(simConfigs: SimConfigProvider): CurrentSimTarget | undefined {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    vscode.window.showWarningMessage('Open a file inside a Trick sim directory first.');
    return undefined;
  }
  const simRoot = simConfigs.findSimRoot(editor.document.uri.fsPath);
  if (!simRoot) {
    vscode.window.showWarningMessage('No S_define found in any parent directory of the active file.');
    return undefined;
  }
  const folder = vscode.workspace.getWorkspaceFolder(editor.document.uri) ?? vscode.workspace.workspaceFolders?.[0];
  if (!folder) {
    vscode.window.showWarningMessage('No workspace folder open.');
    return undefined;
  }
  return { simRoot, folder, activeFsPath: editor.document.uri.fsPath };
}

// Shared by Run/Debug Current Sim: if the active file is itself a RUN_*/*.py,
// use it directly (no picker - see inputFileForActiveFile); otherwise fall
// back to a picker across every RUN_*/*.py found anywhere under the sim,
// remembering the last choice per sim root across both commands (so running
// via one and then debugging via the other still defaults to the same input
// file). Returns undefined if there's nothing to run or the user cancels.
async function resolveInputFile(
  context: vscode.ExtensionContext,
  simRoot: string,
  activeFsPath: string
): Promise<string | undefined> {
  const lastRunKey = `trick.run.lastInput.${simRoot}`;
  let inputFile = inputFileForActiveFile(simRoot, activeFsPath);
  if (!inputFile) {
    const candidates = listInputFiles(simRoot);
    if (candidates.length === 0) {
      vscode.window.showWarningMessage(`No RUN_*/*.py input files found under ${path.basename(simRoot)}.`);
      return undefined;
    }
    if (candidates.length === 1) {
      [inputFile] = candidates;
    } else {
      const lastRun = context.workspaceState.get<string>(lastRunKey);
      const items = candidates
        .slice()
        .sort((a, b) => (a === lastRun ? -1 : b === lastRun ? 1 : a.localeCompare(b)))
        .map((file) => ({ label: file, description: file === lastRun ? 'last run' : undefined }));
      const picked = await vscode.window.showQuickPick(items, { placeHolder: 'Choose an input file to run' });
      if (!picked) {
        return undefined;
      }
      inputFile = picked.label;
    }
  }
  void context.workspaceState.update(lastRunKey, inputFile);
  return inputFile;
}

// Finds the sim's built executable, or - if it hasn't been built yet - offers
// to build it first and only proceeds to run if that build succeeds.
async function findBuiltExecutableOrOfferBuild(
  simRoot: string,
  folder: vscode.WorkspaceFolder,
  trickHome: string | undefined
): Promise<string | undefined> {
  const existing = findSimExecutable(simRoot);
  if (existing) {
    return existing;
  }
  const choice = await vscode.window.showWarningMessage(
    `${path.basename(simRoot)} hasn't been built yet.`,
    'Build and Run'
  );
  if (choice !== 'Build and Run') {
    return undefined;
  }
  const buildTask = createTrickBuildTask(folder, simRoot, trickHome);
  const execution = await vscode.tasks.executeTask(buildTask);
  const exitCode = await new Promise<number | undefined>((resolve) => {
    const subscription = vscode.tasks.onDidEndTaskProcess((e) => {
      if (e.execution === execution) {
        subscription.dispose();
        resolve(e.exitCode);
      }
    });
  });
  if (exitCode !== 0) {
    vscode.window.showErrorMessage(`Build failed; not running ${path.basename(simRoot)}.`);
    return undefined;
  }
  return findSimExecutable(simRoot);
}

// If the workspace has at least one sim and none of them can resolve
// TRICK_HOME, nudges the user toward "Trick: Update Environment from Shell
// Command" rather than leaving them to discover on their own that IntelliSense
// and builds are silently falling back to guesses - the common cause being VS
// Code launched from a desktop/file launcher with no TRICK_HOME in its own
// process.env, with the environment only ever sourced afterward in a terminal
// tab (which doesn't reach the extension host - see shellEnv.ts). Runs once
// per activation, not on every file open.
async function nudgeIfTrickHomeUnresolved(simConfigs: SimConfigProvider): Promise<void> {
  const sDefineFiles = await vscode.workspace.findFiles('**/S_define', '**/{node_modules,.git}/**');
  if (sDefineFiles.length === 0) {
    return;
  }
  const anyResolved = sDefineFiles.some(
    (f) => simConfigs.resolveTrickHome(path.dirname(f.fsPath)) !== undefined
  );
  if (anyResolved) {
    return;
  }
  const choice = await vscode.window.showWarningMessage(
    "Trick: TRICK_HOME couldn't be found. If you set up your environment in a terminal, run it here instead.",
    'Update Environment…',
    'Open Settings'
  );
  if (choice === 'Update Environment…') {
    await vscode.commands.executeCommand('trick.updateEnvironmentFromShell');
  } else if (choice === 'Open Settings') {
    await vscode.commands.executeCommand('workbench.action.openSettings', 'trick.home');
  }
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const output = vscode.window.createOutputChannel('Trick');
  context.subscriptions.push(output);

  // Names (and, where safe, values) of every env var "Trick: Update
  // Environment from Shell Command" has added or changed this session -
  // surfaced in "Trick: Show Resolved Include Paths" so a $(SOME_VAR) that
  // silently failed to expand in a sim's flags (SimConfigProvider's regex
  // fallback leaves it as a literal, unexpandable token - see
  // resolveViaRegex/expandMakeVars in simConfig.ts) is visible right next to
  // the resolved config it affected, instead of only ever showing up as a
  // missing -I path with no explanation. Accumulates across repeated
  // invocations (e.g. one command for Trick core, another for JEOD) rather
  // than only remembering the most recent one. Same redaction rule as the
  // output-channel logging below: only TRICK_*/PATH values are worth
  // showing, since anything else sourced from an arbitrary shell command
  // could be a credential.
  const shellEnvUpdates = new Map<string, string>();

  const simConfigs = new SimConfigProvider(output);
  context.subscriptions.push(simConfigs);

  // Shown for as long as at least one repo-wide scan (warming every sim's
  // config, or regenerating Python stubs) is in flight - both walk every
  // S_define in the workspace and, for the make-based path, spawn a `make`
  // subprocess per sim, which can take a noticeable while in a large
  // multi-package repo. A plain counter (rather than a boolean) is needed
  // because these overlap in practice - e.g. activation's initial warm-up is
  // often still running when "Trick: Refresh Sim Configuration" or "Trick:
  // Update Environment from Shell Command" kicks off another one.
  const busyStatusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 99);
  busyStatusBar.text = '$(sync~spin) Trick: scanning sims…';
  busyStatusBar.tooltip = 'Resolving sim roots, include paths, and Python stubs across the workspace.';
  context.subscriptions.push(busyStatusBar);
  let busyCount = 0;
  const withBusy = <T>(work: () => Promise<T>): Promise<T> => {
    if (busyCount === 0) {
      busyStatusBar.show();
    }
    busyCount++;
    return work().finally(() => {
      busyCount--;
      if (busyCount === 0) {
        busyStatusBar.hide();
      }
    });
  };

  const cppProvider = new TrickCppConfigurationProvider(simConfigs, output);
  context.subscriptions.push(cppProvider);
  await cppProvider.activate();

  // Warm every *primary* sim's config up front (sims not inside a nested git
  // repo - see warmPrimarySimRoots) so cpptools' Tag Parser has a complete
  // browse path from the start for those, letting it resolve cross-file
  // navigation (e.g. header method declaration -> .cpp implementation)
  // without first requiring every file to be opened manually. Sims inside a
  // nested repo join the browse path lazily instead, via onDidResolve.
  void withBusy(() => simConfigs.warmPrimarySimRoots()).then(() => nudgeIfTrickHomeUnresolved(simConfigs));

  const pythonStubs = new PythonStubManager(simConfigs, output, context.workspaceState);
  context.subscriptions.push(pythonStubs);
  void withBusy(() => pythonStubs.refreshAll());

  context.subscriptions.push(
    vscode.commands.registerCommand('trick.regeneratePythonStubs', () => {
      void withBusy(() => pythonStubs.refreshAll()).then(() => {
        output.appendLine('Regenerated Python stubs for trick.* and sim object builtins.');
        output.show(true);
      });
    })
  );

  // DocumentLinkProvider has no onDidChangeX event an extension can fire to
  // say "re-ask me" (unlike DiagnosticCollection.set, which pushes new
  // squiggles immediately - see refreshDiagnostics below). So a .sm/S_define
  // file already open when TRICK_HOME was unresolved gets its #include links
  // computed once against an undefined SimConfig and never re-queried once
  // SimConfigProvider resolves real sIncludes/cxxIncludes for it (e.g. after
  // "Update Environment from Shell Command"). Disposing and re-registering
  // the provider on invalidation is the usual workaround: changing the
  // provider set for a language is itself a signal VS Code reacts to by
  // re-requesting links for visible documents, which a no-op edit to the
  // user's buffer would also achieve but at the cost of a spurious dirty flag.
  const linkProvider = new TrickIncludeLinkProvider(simConfigs);
  let linkProviderRegistration: vscode.Disposable | undefined;
  const refreshLinkProvider = () => {
    linkProviderRegistration?.dispose();
    linkProviderRegistration = vscode.languages.registerDocumentLinkProvider(
      { language: 'trick-sdefine' },
      linkProvider
    );
  };
  refreshLinkProvider();
  context.subscriptions.push(
    { dispose: () => linkProviderRegistration?.dispose() },
    simConfigs.onDidInvalidate(refreshLinkProvider),
    // onDidResolve matters just as much here as onDidInvalidate: a shared
    // .sm file reached by more than one sim (getConfigForFile's merge case)
    // can have its links first computed while only some of the reaching
    // sims are cached yet - e.g. mid-activation, warmPrimarySimRoots
    // resolves every primary sim concurrently, so one can easily finish
    // (firing onDidResolve, not onDidInvalidate - that only fires for a
    // root that was already cached and got cleared) after the file's links
    // were already rendered against an incomplete merge. Without this, the
    // extension never asks again once a later-resolving sim's config would
    // have changed the answer.
    simConfigs.onDidResolve(refreshLinkProvider)
  );

  const pythonLinkProvider = new TrickPythonLinkProvider(simConfigs);
  context.subscriptions.push(
    vscode.languages.registerDocumentLinkProvider({ language: 'python' }, pythonLinkProvider)
  );

  // When both providers return a result for the same symbol, same-selector-score
  // providers tie-break by registration time, newest first (VS Code's
  // languageFeatureRegistry._compareByScoreAndTime). Awaiting Pylance's own
  // activate() isn't enough to guarantee ours registers last: activate() can
  // resolve before Pylance's language server has finished starting, and
  // Pylance only registers its DefinitionProvider once that client connects -
  // which can happen well after a document is opened (its LSP server is a
  // separate process that can take several seconds to spin up, especially on
  // a cold start). Re-registering just once per document open isn't enough
  // either: if Pylance's registration lands after that one re-registration,
  // Pylance stays "newest" - and therefore wins every Ctrl+click - until some
  // other Python document happens to be opened (e.g. the very stub file
  // Pylance's own result just navigated to, which is what made the bug look
  // like only ever the *second* click onward resolved correctly). So instead
  // of a single re-register, re-assert ourselves repeatedly for a few seconds
  // after each open, which re-wins the tie-break once Pylance does show up
  // without needing a "Pylance is ready" signal (none is publicly exposed).
  // DP_Product/*.xml files (Trick's data-product/plot definitions) embed the
  // exact same dotted variable paths as input.py/.dr - e.g.
  // <var units="m">ball.state.output.position[0]</var> - as plain element
  // text, which parseAccessChain/resolveSimChain (text/position-based, with
  // no notion of "Python" at all) already parse identically to a .dr string
  // literal. No separate provider is needed, just this selector alongside
  // python's; no XML language server competes for Go to Definition here the
  // way Pylance does for .py, so this doesn't need the re-registration dance
  // below either - registering once at activation is enough.
  const DP_PRODUCT_XML_SELECTOR: vscode.DocumentFilter = { pattern: '**/DP_Product/**/*.xml', scheme: 'file' };

  const definitionProvider = new TrickPythonDefinitionProvider(simConfigs);
  let pythonDefinitionRegistration: vscode.Disposable | undefined;
  const refreshPythonDefinitionProvider = () => {
    pythonDefinitionRegistration?.dispose();
    pythonDefinitionRegistration = vscode.languages.registerDefinitionProvider(
      [{ language: 'python', scheme: 'file' }, DP_PRODUCT_XML_SELECTOR],
      definitionProvider
    );
  };
  let outrunPylanceTimers: ReturnType<typeof setTimeout>[] = [];
  const outrunPylanceRegistration = () => {
    outrunPylanceTimers.forEach(clearTimeout);
    outrunPylanceTimers = [300, 1000, 3000, 8000].map((delay) =>
      setTimeout(refreshPythonDefinitionProvider, delay)
    );
  };
  refreshPythonDefinitionProvider();
  outrunPylanceRegistration();
  context.subscriptions.push(
    {
      dispose: () => {
        pythonDefinitionRegistration?.dispose();
        outrunPylanceTimers.forEach(clearTimeout);
      },
    },
    vscode.workspace.onDidOpenTextDocument((document) => {
      if (document.languageId === 'python') {
        refreshPythonDefinitionProvider();
        outrunPylanceRegistration();
      }
    })
  );

  const sdefineDefinitionProvider = new TrickSdefineDefinitionProvider(simConfigs);
  context.subscriptions.push(
    sdefineDefinitionProvider,
    vscode.languages.registerDefinitionProvider({ language: 'trick-sdefine' }, sdefineDefinitionProvider)
  );

  const diagnostics = new TrickIncludeDiagnostics(simConfigs);
  context.subscriptions.push(diagnostics);

  const refreshDiagnostics = (document: vscode.TextDocument) => {
    if (document.languageId === 'trick-sdefine') {
      void diagnostics.refresh(document);
    }
  };
  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument(refreshDiagnostics),
    vscode.workspace.onDidSaveTextDocument(refreshDiagnostics),
    vscode.workspace.onDidChangeTextDocument((e) => refreshDiagnostics(e.document)),
    vscode.workspace.onDidCloseTextDocument((doc) => diagnostics.clear(doc)),
    simConfigs.onDidInvalidate(() => {
      for (const doc of vscode.workspace.textDocuments) {
        refreshDiagnostics(doc);
      }
    }),
    // Same reasoning as the link provider's onDidResolve subscription above:
    // a shared file's diagnostics can be computed while only some of the
    // sims that reach it are cached (mid-activation race in
    // warmPrimarySimRoots), and a later sim resolving for the first time
    // fires onDidResolve, not onDidInvalidate.
    simConfigs.onDidResolve(() => {
      for (const doc of vscode.workspace.textDocuments) {
        refreshDiagnostics(doc);
      }
    })
  );
  vscode.workspace.textDocuments.forEach(refreshDiagnostics);

  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  context.subscriptions.push(statusBar);
  const updateStatusBar = async (editor: vscode.TextEditor | undefined) => {
    if (!editor) {
      statusBar.hide();
      return;
    }
    const simRoot = simConfigs.findSimRoot(editor.document.uri.fsPath);
    void vscode.commands.executeCommand('setContext', 'trick.inSimRoot', !!simRoot);
    if (!simRoot) {
      statusBar.hide();
      return;
    }
    const config = await simConfigs.getConfig(simRoot);
    statusBar.text = `Trick: ${simRoot.split('/').pop()} (${config.source})`;
    statusBar.tooltip = `Sim root: ${simRoot}\nFlags resolved via: ${config.source}`;
    statusBar.show();
  };

  // Commands sidebar section: quick-access list of every Trick: command,
  // plus a TRICK_HOME header row (see commandsTree.ts for why it's a row
  // rather than a tooltip on the "Trick" title text itself). Refreshed on
  // the same signals as the status bar above, since both report on the same
  // underlying TRICK_HOME/sim-config resolution.
  const commandsTreeProvider = new TrickCommandsTreeProvider(
    simConfigs,
    context.extension.packageJSON,
    context.extensionUri
  );
  context.subscriptions.push({ dispose: () => commandsTreeProvider.dispose() });
  const commandsTreeView = vscode.window.createTreeView('trickCommands', { treeDataProvider: commandsTreeProvider });
  context.subscriptions.push(commandsTreeView);
  context.subscriptions.push(
    vscode.commands.registerCommand('trick.commands.refreshView', () => commandsTreeProvider.refresh())
  );

  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      void updateStatusBar(editor);
      commandsTreeProvider.refresh();
    }),
    simConfigs.onDidInvalidate(() => {
      void updateStatusBar(vscode.window.activeTextEditor);
      commandsTreeProvider.refresh();
    }),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('trick.home')) {
        commandsTreeProvider.refresh();
      }
    })
  );
  void updateStatusBar(vscode.window.activeTextEditor);

  context.subscriptions.push(
    vscode.commands.registerCommand('trick.refreshSimConfiguration', () => {
      simConfigs.invalidateAll();
      vscode.workspace.textDocuments.forEach(refreshDiagnostics);
      void updateStatusBar(vscode.window.activeTextEditor);
      commandsTreeProvider.refresh();
      void withBusy(() => simConfigs.warmPrimarySimRoots());
      output.appendLine('Cleared all cached sim configurations.');
      output.show(true);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('trick.showResolvedIncludePaths', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showWarningMessage('Open a file inside a Trick sim directory first.');
        return;
      }
      const simRoot = simConfigs.findSimRoot(editor.document.uri.fsPath);
      if (!simRoot) {
        vscode.window.showWarningMessage('No S_define found in any parent directory of the active file.');
        return;
      }
      const config = await simConfigs.getConfig(simRoot);
      const doc = await vscode.workspace.openTextDocument({
        language: 'json',
        content: JSON.stringify(
          { ...config, shellEnvUpdates: Object.fromEntries(shellEnvUpdates) },
          null,
          2
        ),
      });
      await vscode.window.showTextDocument(doc, { preview: true });
    })
  );

  const LAST_ENV_COMMAND_KEY = 'trick.env.lastCommand';
  // Values are only worth logging for vars whose contents are inherently
  // non-secret - everything else from an arbitrary sourced script could be a
  // credential, token, etc, so only its name is ever written to the output
  // channel or shown in a message. TRICK_*/PATH are always paths/flags;
  // *_HOME is the standard convention sims and their dependencies (JEOD_HOME,
  // RTI_HOME, ...) use for "where this package lives on disk" and is just as
  // safe - the whole point of showing these in "Show Resolved Include Paths"
  // is to let you check a *_HOME landed where you expect.
  const safeToLogValue = (name: string) =>
    name.startsWith('TRICK_') || name === 'PATH' || /_HOME$/i.test(name);

  context.subscriptions.push(
    vscode.commands.registerCommand('trick.updateEnvironmentFromShell', async () => {
      const lastCommand = context.workspaceState.get<string>(LAST_ENV_COMMAND_KEY, '');
      const userCommand = await vscode.window.showInputBox({
        title: 'Trick: Update Environment from Shell Command',
        prompt:
          'Shell command that sets up your Trick environment (an alias, a shell function, or `source ...`)',
        placeHolder: 'source /path/to/trick_env.sh',
        value: lastCommand,
        ignoreFocusOut: true,
      });
      if (!userCommand) {
        return;
      }
      void context.workspaceState.update(LAST_ENV_COMMAND_KEY, userCommand);

      const cwd = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
      let diff: Record<string, string>;
      try {
        diff = await vscode.window.withProgress(
          {
            location: vscode.ProgressLocation.Notification,
            title: 'Trick: running shell command to capture environment…',
            cancellable: false,
          },
          async () => {
            const captured = await captureShellEnv(userCommand, { cwd });
            return diffEnv(process.env, captured);
          }
        );
      } catch (err) {
        const message = err instanceof ShellEnvCaptureError ? err.message : String(err);
        output.appendLine(`[update-environment] ${userCommand}\n${message}`);
        const choice = await vscode.window.showErrorMessage(
          `Could not capture the environment from that command: ${message}`,
          'Show Output'
        );
        if (choice === 'Show Output') {
          output.show(true);
        }
        return;
      }

      const changedNames = Object.keys(diff);
      if (changedNames.length === 0) {
        vscode.window.showInformationMessage('Ran the command, but no new or changed environment variables came back.');
        return;
      }

      Object.assign(process.env, diff);
      for (const name of changedNames) {
        shellEnvUpdates.set(name, safeToLogValue(name) ? diff[name] : '(value hidden - not TRICK_*/PATH)');
      }
      output.appendLine(
        `[update-environment] ${userCommand}\nUpdated: ${changedNames
          .map((name) => (safeToLogValue(name) ? `${name}=${diff[name]}` : name))
          .join(', ')}`
      );

      simConfigs.invalidateAll();
      vscode.workspace.textDocuments.forEach(refreshDiagnostics);
      void updateStatusBar(vscode.window.activeTextEditor);
      commandsTreeProvider.refresh();
      void withBusy(() => simConfigs.warmPrimarySimRoots());

      const homeNote = vscode.workspace.getConfiguration('trick').get<string>('home', '')
        ? ' (the trick.home setting still takes precedence over TRICK_HOME for resolving TRICK_HOME itself)'
        : '';
      const summary = diff.TRICK_HOME ? `TRICK_HOME = ${diff.TRICK_HOME}` : `${changedNames.length} variable(s)`;
      vscode.window.showInformationMessage(`Trick: updated environment. ${summary}.${homeNote}`);
    })
  );

  context.subscriptions.push(
    vscode.tasks.registerTaskProvider(TRICK_TASK_TYPE, new TrickTaskProvider(simConfigs))
  );

  // Trick activity bar: discovery (replacing Sim Sniffer), live variable
  // watch (replacing Trick View), and run/freeze/stop (replacing Sim Control
  // Panel), across two native TreeViews - "Sims" (available, from discovery)
  // and "Connected" - rather than separate windows. Splitting connected sims
  // into their own view means a sim you've connected to doesn't move around
  // as other sims come and go from the available list.
  const discovery = new SimDiscovery((message) => output.appendLine(message));
  context.subscriptions.push({ dispose: () => discovery.dispose() });

  const simsTreeProvider = new TrickSimsTreeProvider(discovery, context.workspaceState, output);
  context.subscriptions.push({ dispose: () => simsTreeProvider.dispose() });
  discovery.on('changed', () => simsTreeProvider.refreshFromDiscovery());

  const connectedSimsTreeProvider = new ConnectedSimsTreeProvider(simsTreeProvider);

  const simsTreeView = vscode.window.createTreeView('trickSims', { treeDataProvider: simsTreeProvider });
  context.subscriptions.push(simsTreeView);
  const connectedSimsTreeView = vscode.window.createTreeView('trickSimsConnected', {
    treeDataProvider: connectedSimsTreeProvider,
  });
  context.subscriptions.push(connectedSimsTreeView);

  // Multicast discovery opens a socket, so it's only started once a view is
  // actually visible, rather than unconditionally on activation.
  if (simsTreeView.visible || connectedSimsTreeView.visible) {
    discovery.start();
  }
  context.subscriptions.push(
    simsTreeView.onDidChangeVisibility((e) => {
      if (e.visible) {
        discovery.start();
      }
    }),
    connectedSimsTreeView.onDidChangeVisibility((e) => {
      if (e.visible) {
        discovery.start();
      }
    })
  );

  registerSimCommands(context, simsTreeProvider, connectedSimsTreeView);

  context.subscriptions.push(
    vscode.commands.registerCommand('trick.buildCurrentSim', async () => {
      const target = resolveCurrentSimTarget(simConfigs);
      if (!target) {
        return;
      }
      const { simRoot, folder } = target;
      const task = createTrickBuildTask(folder, simRoot, simConfigs.resolveTrickHome(simRoot));
      await vscode.tasks.executeTask(task);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('trick.runCurrentSim', async () => {
      const target = resolveCurrentSimTarget(simConfigs);
      if (!target) {
        return;
      }
      const { simRoot, folder, activeFsPath } = target;

      const inputFile = await resolveInputFile(context, simRoot, activeFsPath);
      if (!inputFile) {
        return;
      }

      const trickHome = simConfigs.resolveTrickHome(simRoot);
      const executable = await findBuiltExecutableOrOfferBuild(simRoot, folder, trickHome);
      if (!executable) {
        return;
      }

      const task = createTrickRunTask(folder, simRoot, executable, inputFile, trickHome);
      await vscode.tasks.executeTask(task);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('trick.debugCurrentSim', async () => {
      const target = resolveCurrentSimTarget(simConfigs);
      if (!target) {
        return;
      }
      const { simRoot, folder, activeFsPath } = target;

      const inputFile = await resolveInputFile(context, simRoot, activeFsPath);
      if (!inputFile) {
        return;
      }

      const trickHome = simConfigs.resolveTrickHome(simRoot);
      const executable = await findBuiltExecutableOrOfferBuild(simRoot, folder, trickHome);
      if (!executable) {
        return;
      }

      const debugConfig = createTrickDebugConfig(simRoot, executable, inputFile, trickHome);
      const started = await vscode.debug.startDebugging(folder, debugConfig);
      if (!started) {
        vscode.window.showErrorMessage(
          'Could not start the debugger. Make sure the C/C++ extension (ms-vscode.cpptools) is installed.'
        );
      }
    })
  );
}

export function deactivate(): void {
  // Disposables registered via context.subscriptions handle cleanup.
}
