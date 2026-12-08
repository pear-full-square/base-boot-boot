# deploy

A package given deployed as a named OS, boot/<name>: placed by folder operations, unpacked by its own deploy, linked.

Its package's `run.js` calls it with the arguments, the Bare running it
and the console's two outputs, and exits with what it returns.

## Signature

`deploy({ args, bare, print, printError })`

- `args`: `<org>/<package> [<name>] [--work=<folder>]`, as the command
  line gives them.
- `bare`: the Bare the package's deploy is run with.
- `print`, `printError`: a line written to standard output, a line to
  standard error; the package's own lines go through them too.

## Returns

The exit code: `0` deployed, `1` failed. A line a step as it completes,
with what it acted on and its time in ms; then the outcome, `Deployed:
boot/<name> from <org>/<package>, at <work>.`

## Errors

None thrown: a failure is said on `printError`, `Failed at <step>:
<why>`, and returns `1`. The steps, in order (`STEPS`):

- `arguments`: a package, `<org>/<package>`, each part one segment (not
  empty, not `.` or `..`, no `/`); a name, the package's when not given,
  one segment (not empty, not starting with `.`, no `/`), not `boot`
  (the boot's own folder, `boot/boot`); `--work=<folder>` the one
  option.
- `work folder`: `<work>/mrepos/boot/` is an mrepo (`.git` in it).
- `sources`: no `<org>/manifest.json` in `<work>/sources/`, the package
  not in it, or its bundle not there.
- `entry`: no `deploy` in its entry's `entries`: no deploy entry, it
  cannot unpack itself.
- `folder`, `placed`: a file system error, said as it is.
- `deploy`: the package's deploy did not exit 0; the why its last line
  with something in it on standard error, else on standard output. A
  package that dies uncaught leaves a line of its stack there: saying
  why on its last line is the package's.
- `link`: a file system error, said as it is.

## Design

- **The work folder**: `--work`, else the current folder, made
  absolute; every path handed on absolute.
- **By position**: the sources at `<work>/sources/`, the deployment at
  `<work>/mrepos/boot/<name>/`; nothing else recorded.
- **Placed**: `packages/<org>/<package>.bundle` and its addons at
  `packages/addons/<sha256>`, two levels up from the bundle, as a bundle
  names them; each hard linked from the sources, copied where a link is
  refused; there already, left as it is. A hard link is the same file:
  a bundle rewritten in place in the sources (`base-package-builder`'s
  `package-bundle.js`)
  changes in the deployment with it (pinning, a change pending).
- **Its deploy**: `<bare> <placed bundle> /deploy <deployment folder>`,
  run in the deployment folder; waited for by its exit, not by its
  output closing, which a process it starts may hold open: once it has
  exited, its output is read until closed or for 200 ms, then let go.
- **The link, last**: once its deploy has exited 0, the position
  `boot/<name>` in the boot's own folder, `<work>/mrepos/boot/boot/`
  (no mrepo, no git): `boot/<name>/link.json` there, `{ "uri":
  "boot/<name>" }`, JSON with two-space indent and a newline; kept if
  there and the same, rewritten if different. A deploy that fails makes
  no link; run again, the link is repaired.
- **Nothing made before `folder`**: a failure at the first four steps
  leaves the work folder as it was.

## Also exported

- `STEPS`: the steps' names, in order.
