# test/

The tests of base-boot-boot, a section per file, each test by its name.

## `deploy.test.js`

- a stand-in deployed: its folder made, its bundle and addons hard linked, its deploy invoked there, exit 0
- run again, the source bundle replaced by a new file: exit 0, the placed bundle left as it is
- a relative work folder, from the current one: the same as an absolute one
- two names, the same package: both folders, both deployed
- a stand-in whose deploy fails: failed at deploy, its last line the why, exit 1
- a package not in the sources: failed at sources, nothing made
- an entry without run: failed at entry, nothing made
- a bad name or package: failed at arguments, nothing made
- an mrepo at the boot namespace folder: failed at work folder, nothing made
