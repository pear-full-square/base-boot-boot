# base-boot-boot

The minimal boot: a package given deployed as a named OS, by folder operations, unpacked by the package itself.

A program's work, run and ended: the package given is placed in a
deployment of its own, `boot/<name>`, from the work folder's sources,
then asked to unpack itself there through its `/deploy` entry; the
boot's own folder, `boot/boot`, then links to it. Offered by
`haiccing/base-boot-boot`, whose `run.js` calls `deploy`.

## Links

- [internal](internal/)
- [test](test/)

## Folders

```
<work>/
  sources/                      found by position, filled outside
    <org>/manifest.json         packages: <org>/<package>: file, entries, addons
    <org>/<package>.bundle
    addons/<sha256>
  mrepos/boot/                  the boot namespace's folder, no mrepo in it
    boot/                       the boot's own folder, boot/boot: no mrepo, no git
      <name>/link.json          a position: { "uri": "boot/<name>" }
    <name>/packages/            a named OS's deployment, boot/<name>
      <org>/<package>.bundle    hard linked from the sources
      addons/<sha256>           its addons, hard linked from the sources
```

## Design

- **Bare's own modules only**: files, paths, a subprocess; nothing of the
  platform's modules, no git, no schema.
- **Folder operations only**: a folder made, files hard linked, a copy
  where a link is refused, a link file written (`link.json`, the
  position's); a file there already left as it is, no
  upgrade in place (a bundle rewritten in place in the sources changes
  through its link: pinning, a change pending).
- **The package unpacks itself**: what it does with its deployment is
  the package's; the boot waits for its deploy to exit.
- **Reached through `boot/boot`**: a position a deployment, made once its
  deploy has passed, its link naming where it leads; nothing reads it
  yet.
- **No runtime of its own**: a program, run and ended; deployed again,
  the same steps.

## Tests

- `brittle-bare test/*.test.js` (Bare installed): stand-in packages, bundles made by the test, in a work folder each; each test by its name in [test/](test/).
