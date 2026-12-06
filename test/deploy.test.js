// The minimal boot on stand-ins: each case a work folder of its own, made
// here and removed after, its sources written by the test (a manifest,
// stand-in bundles, two small files as addons). A stand-in proves its call
// by its output (/deploy and the folder) and its exit code.
import test from 'brittle'
import Bundle from 'bare-bundle'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, statSync, readdirSync } from 'bare-fs'
import { join, dirname } from 'bare-path'
import os from 'bare-os'
import { deploy, STEPS } from '../index.js'

const PKG = 'testorg/stand-in'
// Two addons: any bytes, each named by its sha256.
const ADDONS = {
  a9a1e6cc18a73480d98f2de93f651b57c91730bb9dc20d1074d62efc3318cf5c: 'addon one\n',
  '4e03978648b4c9c8c6ac65df665b326d80193eb825155d4730af9ab47dd2fd90': 'addon two\n'
}

// A stand-in bundle: one file, /main.mjs, its main, importing nothing,
// answering /deploy <folder>: the
// lines said first (on its standard error), then a line with its arguments,
// its exit code set (Bare.exitCode, not Bare.exit, which may drop a line
// written into a pipe).
function standIn ({ code = 0, said = [] } = {}) {
  const b = new Bundle()
  const src = [
    ...said.map(l => `console.error(${JSON.stringify(l)})`),
    "console.log('stand-in: ' + Bare.argv.slice(2).join(' '))",
    `Bare.exitCode = ${code}`
  ].join('\n') + '\n'
  b.write('/main.mjs', Buffer.from(src), { main: true })
  return b.toBuffer()
}

// A work folder with its sources: each package its manifest entry (its
// bundle, its entries, both addons) and its bundle (none: not written).
function workWith (packages, at = null) {
  const work = at ?? mkdtempSync(join(os.tmpdir(), 'boot-boot-'))
  const sources = join(work, 'sources')
  mkdirSync(join(sources, 'addons'), { recursive: true })
  for (const [sha, text] of Object.entries(ADDONS)) writeFileSync(join(sources, 'addons', sha), text)
  const orgs = {}
  for (const [pkg, p] of Object.entries(packages)) {
    const file = `${pkg}.bundle`
    if (p.bundle) {
      mkdirSync(dirname(join(sources, file)), { recursive: true })
      writeFileSync(join(sources, file), p.bundle)
    }
    ;(orgs[pkg.split('/')[0]] ??= {})[pkg] = { file, entries: p.entries ?? ['deploy'], addons: Object.keys(ADDONS) }
  }
  for (const [org, entries] of Object.entries(orgs)) {
    mkdirSync(join(sources, org), { recursive: true })
    writeFileSync(join(sources, org, 'manifest.json'), JSON.stringify({ packages: entries }, null, 2) + '\n')
  }
  return work
}

// The boot run: its exit code, its lines (standard output, standard error).
async function boot (args) {
  const out = []
  const err = []
  const code = await deploy({ args, bare: os.execPath(), print: l => out.push(l), printError: l => err.push(l) })
  return { code, out, err }
}
const timed = l => / \(\d+ ms\)$/.test(l)
const ino = f => statSync(f).ino
const osOf = (work, name) => join(work, 'mrepos', 'boot', name)
// The link to a named OS in the boot's own folder: its file, its text.
const linkOf = (work, name) => join(work, 'mrepos', 'boot', 'boot', name, 'link.json')
const linkText = name => JSON.stringify({ uri: `boot/${name}` }, null, 2) + '\n'

// What case 1 proves of a named OS deployed: its folder, its files hard
// linked from the sources, the stand-in invoked there, its link, the outcome.
function deployed (t, r, work, name) {
  const dir = osOf(work, name)
  t.is(r.code, 0, `boot/${name}: exit 0`)
  t.alike(r.err, [], 'nothing on standard error')
  t.ok(r.out.includes(`stand-in: /deploy ${dir}`), 'the stand-in line: /deploy and the deployment folder, passed through')
  t.is(readFileSync(linkOf(work, name), 'utf8'), linkText(name), `its link in boot/boot: { "uri": "boot/${name}" }`)
  t.is(r.out.filter(timed).length, STEPS.length, 'a line a step, each with its time')
  t.is(r.out.at(-1), `Deployed: boot/${name} from ${PKG}, at ${work}.`, 'the outcome, last')
  const sources = join(work, 'sources')
  t.is(ino(join(dir, 'packages', 'testorg', 'stand-in.bundle')), ino(join(sources, 'testorg', 'stand-in.bundle')), 'the bundle placed: a hard link to the sources')
  for (const sha of Object.keys(ADDONS)) t.is(ino(join(dir, 'packages', 'addons', sha)), ino(join(sources, 'addons', sha)), `the addon ${sha.slice(0, 8)} placed: a hard link to the sources`)
}

test('a stand-in deployed: its folder made, its bundle and addons hard linked, its deploy invoked there, its link made, exit 0', async (t) => {
  const work = workWith({ [PKG]: { bundle: standIn() } })
  try {
    const r = await boot([PKG, 'os-1', `--work=${work}`])
    deployed(t, r, work, 'os-1')
    t.ok(r.out.some(l => l.startsWith(`Its folder: ${join(osOf(work, 'os-1'), 'packages')}/, made.`)), 'its folder: made')
    t.ok(r.out.some(l => l.startsWith(`Its link: ${linkOf(work, 'os-1')}, to boot/os-1, made.`)), 'its link: made')
  } finally { rmSync(work, { recursive: true, force: true }) }
})

test('no name given: the package\'s name, boot/stand-in', async (t) => {
  const work = workWith({ [PKG]: { bundle: standIn() } })
  try {
    deployed(t, await boot([PKG, `--work=${work}`]), work, 'stand-in')
  } finally { rmSync(work, { recursive: true, force: true }) }
})

test('run again, the source bundle replaced by a new file: exit 0, the placed bundle left as it is, the link kept', async (t) => {
  const work = workWith({ [PKG]: { bundle: standIn() } })
  try {
    t.is((await boot([PKG, 'os-1', `--work=${work}`])).code, 0, 'the first run: exit 0')
    const source = join(work, 'sources', 'testorg', 'stand-in.bundle')
    const placed = join(osOf(work, 'os-1'), 'packages', 'testorg', 'stand-in.bundle')
    const before = ino(placed)
    rmSync(source)
    writeFileSync(source, standIn())
    t.not(ino(source), before, 'the source bundle: a new file, a new inode')
    const link = ino(linkOf(work, 'os-1'))
    const r = await boot([PKG, 'os-1', `--work=${work}`])
    t.is(r.code, 0, 'the second run: exit 0')
    t.is(ino(placed), before, 'the placed bundle keeps the old inode: left as it is')
    t.ok(r.out.some(l => l.startsWith(`Its folder: ${join(osOf(work, 'os-1'), 'packages')}/, there: kept.`)), 'its folder: kept')
    t.ok(r.out.some(l => l.includes(': 0 linked, 0 copied, 3 there already, left as they are.')), 'the bundle and both addons: there already, not linked again')
    t.ok(r.out.includes(`stand-in: /deploy ${osOf(work, 'os-1')}`), 'its deploy invoked again')
    t.ok(r.out.some(l => l.startsWith(`Its link: ${linkOf(work, 'os-1')}, to boot/os-1, there: kept.`)), 'its link: kept')
    t.is(ino(linkOf(work, 'os-1')), link, 'the link file: the same file')
    t.is(readFileSync(linkOf(work, 'os-1'), 'utf8'), linkText('os-1'), 'its text, the same')
    t.is(r.out.at(-1), `Deployed: boot/os-1 from ${PKG}, at ${work}.`, 'the outcome, the same')
  } finally { rmSync(work, { recursive: true, force: true }) }
})

test('a link there that differs: rewritten', async (t) => {
  const work = workWith({ [PKG]: { bundle: standIn() } })
  try {
    mkdirSync(dirname(linkOf(work, 'os-1')), { recursive: true })
    writeFileSync(linkOf(work, 'os-1'), JSON.stringify({ uri: 'boot/other' }) + '\n')
    const r = await boot([PKG, 'os-1', `--work=${work}`])
    deployed(t, r, work, 'os-1')
    t.ok(r.out.some(l => l.startsWith(`Its link: ${linkOf(work, 'os-1')}, to boot/os-1, rewritten.`)), 'its link: rewritten')
  } finally { rmSync(work, { recursive: true, force: true }) }
})

test('a relative work folder, from the current one: the same as an absolute one', async (t) => {
  const top = mkdtempSync(join(os.tmpdir(), 'boot-boot-'))
  const back = os.cwd()
  try {
    os.chdir(top)
    const work = join(os.cwd(), 'w')
    workWith({ [PKG]: { bundle: standIn() } }, work)
    const r = await boot([PKG, 'os-1', '--work=w'])
    deployed(t, r, work, 'os-1')
  } finally {
    os.chdir(back)
    rmSync(top, { recursive: true, force: true })
  }
})

test('two names, the same package: both folders, both deployed', async (t) => {
  const work = workWith({ [PKG]: { bundle: standIn() } })
  try {
    for (const name of ['a', 'b']) deployed(t, await boot([PKG, name, `--work=${work}`]), work, name)
    t.alike(readdirSync(join(work, 'mrepos', 'boot')).sort(), ['a', 'b', 'boot'], 'side by side in the boot namespace, with the boot\'s own folder')
    t.alike(readdirSync(join(work, 'mrepos', 'boot', 'boot')).sort(), ['a', 'b'], 'a link to each in the boot\'s own folder')
  } finally { rmSync(work, { recursive: true, force: true }) }
})

test('a stand-in whose deploy fails: failed at deploy, its last line the why, no link, exit 1', async (t) => {
  const work = workWith({ [PKG]: { bundle: standIn({ code: 1, said: ['a first line', 'the deploy could not be done'] }) } })
  try {
    const r = await boot([PKG, 'os-1', `--work=${work}`])
    t.is(r.code, 1, 'exit 1')
    t.alike(r.err, ['a first line', 'the deploy could not be done', 'Failed at deploy: the deploy could not be done'], 'its standard error passed through, then the failure with its last line')
    t.ok(r.out.includes(`stand-in: /deploy ${osOf(work, 'os-1')}`), 'its standard output passed through')
    t.absent(r.out.some(l => l.startsWith('Deployed:')), 'no outcome line')
    t.absent(existsSync(join(work, 'mrepos', 'boot', 'boot')), 'no link: the boot\'s own folder not made')
  } finally { rmSync(work, { recursive: true, force: true }) }
})

test('a package not in the sources: failed at sources, nothing made', async (t) => {
  const work = workWith({ [PKG]: { bundle: standIn() }, 'testorg/no-bundle': { bundle: null } })
  try {
    for (const [pkg, why] of [
      ['testorg/nosuch', 'testorg/nosuch not in '],
      ['otherorg/stand-in', 'no otherorg/manifest.json there'],
      ['testorg/no-bundle', 'its bundle testorg/no-bundle.bundle is not there']
    ]) {
      const r = await boot([pkg, 'os-1', `--work=${work}`])
      t.is(r.code, 1, `${pkg}: exit 1`)
      t.ok(r.err.at(-1).startsWith('Failed at sources: ') && r.err.at(-1).includes(why), `${pkg}: failed at sources, said why`)
    }
    t.absent(existsSync(join(work, 'mrepos')), 'nothing made')
  } finally { rmSync(work, { recursive: true, force: true }) }
})

test('an entry without deploy: failed at entry, nothing made', async (t) => {
  const work = workWith({ [PKG]: { bundle: standIn(), entries: ['run', 'protocol'] } })
  try {
    const r = await boot([PKG, 'os-1', `--work=${work}`])
    t.is(r.code, 1, 'exit 1')
    t.is(r.err.at(-1), `Failed at entry: ${PKG} has no deploy entry (no deploy in its entries): it cannot unpack itself`, 'failed at entry, said why')
    t.absent(existsSync(join(work, 'mrepos')), 'nothing made')
  } finally { rmSync(work, { recursive: true, force: true }) }
})

test('a bad name or package: failed at arguments, nothing made', async (t) => {
  const work = workWith({ [PKG]: { bundle: standIn() } })
  try {
    for (const args of [[PKG, 'a/b'], [PKG, '..'], [PKG, '.git'], [PKG, ''], [PKG, 'boot'], ['one', 'a'], ['org/..', 'a'], [], [PKG, 'a', 'b'], [PKG, 'a', '--other']]) {
      const r = await boot([...args, `--work=${work}`])
      t.is(r.code, 1, `${args.join(' ')}: exit 1`)
      t.ok(r.err.at(-1).startsWith('Failed at arguments: '), `${args.join(' ')}: failed at arguments`)
      t.alike(r.out, [], `${args.join(' ')}: no step done`)
    }
    t.is((await boot([PKG, 'boot', `--work=${work}`])).err.at(-1), 'Failed at arguments: not a name: boot (the boot\'s own folder, boot/boot)', 'boot: refused, the boot\'s own folder')
    t.absent(existsSync(join(work, 'mrepos')), 'nothing made')
  } finally { rmSync(work, { recursive: true, force: true }) }
})

test('an mrepo at the boot namespace folder: failed at work folder, nothing made', async (t) => {
  const work = workWith({ [PKG]: { bundle: standIn() } })
  try {
    mkdirSync(join(work, 'mrepos', 'boot', '.git'), { recursive: true })
    const r = await boot([PKG, 'os-1', `--work=${work}`])
    t.is(r.code, 1, 'exit 1')
    t.ok(r.err.at(-1).startsWith('Failed at work folder: ') && r.err.at(-1).includes('a work folder of its own is needed'), 'failed at work folder, said why')
    t.alike(readdirSync(join(work, 'mrepos', 'boot')), ['.git'], 'nothing made')
  } finally { rmSync(work, { recursive: true, force: true }) }
})
