// Mocha "require" hook: transpiles .ts test/source files to CommonJS on the
// fly via esbuild (type-stripping only, no type-checking - `npm run compile`
// already runs `tsc` for that). This replaces ts-node, which has no release
// compatible with TypeScript 7's rewritten internals. Using esbuild here
// (already a devDependency, used to bundle the extension itself) keeps every
// .ts file - test and source alike - loadable via plain CommonJS `require()`,
// which several test files rely on to monkey-patch `Module._load` and stub
// out the `vscode` module that isn't available outside a real extension host.
const fs = require('fs');
const esbuild = require('esbuild');

require.extensions['.ts'] = function (module, filename) {
  const source = fs.readFileSync(filename, 'utf8');
  const { code } = esbuild.transformSync(source, {
    loader: 'ts',
    format: 'cjs',
    target: 'node' + process.versions.node.split('.')[0],
    sourcefile: filename,
    sourcemap: 'inline',
  });
  module._compile(code, filename);
};
