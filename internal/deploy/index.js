// deploy: a package given deployed as a named OS, boot/<name>, by folder
// operations; the package unpacks itself there, through its /deploy entry,
// and the boot's own folder, boot/boot, links to it (README.md beside it).
// Bare's own modules only: nothing of the platform's.
import { existsSync, readFileSync, writeFileSync, mkdirSync, linkSync, copyFileSync } from 'bare-fs'
import { join, resolve, dirname } from 'bare-path'
import { spawn } from 'bare-subprocess'
import process from 'bare-process'

// The steps, in order, each by the name a failure gives.
export const STEPS = ['arguments', 'work folder', 'sources', 'entry', 'folder', 'placed', 'deploy', 'link']
// The boot's own folder, boot/boot: not a name.
const BOOT = 'boot'
// Once the package's deploy has exited, how long its output is still read
// when it is not closed (a process it started may hold it open), in ms.
const DRAIN = 200

// One segment: not empty, not . or .., no /.
const segment = s => s !== '' && s !== '.' && s !== '..' && !s.includes('/')
// A named OS's name: one segment, not hidden (no leading .: boot/.git would
// make the namespace's folder an mrepo's).
const named = s => segment(s) && !s.startsWith('.')
const shown = s => s === '' ? '(empty)' : s

// The arguments: <org>/<package> [<name>] [--work=<folder>], the name the
// package's by default, the work folder the current one, made absolute.
function parse (args) {
  const usage = '<org>/<package> [<name>] [--work=<folder>]'
  const work = []
  const given = []
  for (const a of args) {
    if (a.startsWith('--work=')) work.push(a.slice('--work='.length))
    else if (a.startsWith('--')) throw new Error(`no such option: ${a} (${usage})`)
    else given.push(a)
  }
  if (given.length < 1 || given.length > 2 || work.length > 1) throw new Error(`${usage}, not: ${args.join(' ') || '(nothing)'}`)
  const [pkg] = given
  const parts = pkg.split('/')
  if (parts.length !== 2 || !parts.every(segment)) throw new Error(`not a package: ${shown(pkg)} (<org>/<package>, each one segment: not empty, not . or ..)`)
  const name = given[1] ?? parts[1]
  if (name === BOOT) throw new Error(`not a name: ${BOOT} (the boot's own folder, boot/${BOOT})`)
  if (!named(name)) throw new Error(`not a name: ${shown(name)} (one segment: not empty, not starting with ., no /)`)
  return { name, pkg, org: parts[0], work: resolve(work[0] ?? '.') }
}

// A stream read a line at a time, each handed on as it comes; its last
// line with something in it kept.
function lines (stream, out) {
  let rest = ''
  let last = ''
  const one = l => { out(l); if (l.trim()) last = l }
  stream.on('data', d => {
    const parts = (rest + d.toString()).split('\n')
    rest = parts.pop()
    for (const l of parts) one(l)
  })
  return { flush () { if (rest) one(rest); rest = '' }, last: () => last }
}

// The package's deploy run on its placed bundle, its /deploy entry, its
// working folder the deployment's, waited for by its exit; its lines passed
// through as they come. -> its exit, { code, signal, why }: why, its last
// line said (its standard error's, else its standard output's).
function run ({ bare, bundle, dir, print, printError }) {
  return new Promise(resolve => {
    const child = spawn(bare, [bundle, '/deploy', dir], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] })
    const out = lines(child.stdout, print)
    const err = lines(child.stderr, printError)
    let closed = 0
    let exited = null
    let timer = null
    let done = false
    const finish = () => {
      if (done) return
      done = true
      clearTimeout(timer)
      out.flush()
      err.flush()
      // what it started may hold them open: not read any further
      child.stdout.destroy()
      child.stderr.destroy()
      resolve({ ...exited, why: err.last() || out.last() })
    }
    const close = () => { if (++closed === 2 && exited) finish() }
    child.stdout.on('close', close)
    child.stderr.on('close', close)
    child.on('exit', (code, signal) => {
      exited = { code, signal }
      if (closed === 2) finish()
      else timer = setTimeout(finish, DRAIN)
    })
  })
}

// The minimal boot: the package given placed in a deployment of its own,
// <work>/mrepos/boot/<name>/, from <work>/sources/, then its deploy
// invoked there; once it has passed, the boot's own folder links to it,
// <work>/mrepos/boot/boot/<name>/link.json. A line a step as it completes
// (print), the outcome last; a failure said on printError. -> the exit
// code, 0 deployed, 1 failed.
//   args          <org>/<package> [<name>] [--work=<folder>]
//   bare          the Bare the package's deploy is run with
//   print         a line of standard output (the package's own too)
//   printError    a line of standard error (the package's own too)
export async function deploy ({ args, bare, print, printError }) {
  let at = null
  // console: the program's own output, through the functions given: a line
  // a step as it completes, what it acted on, how long it took
  const step = async (name, fn) => {
    at = name
    // time: the step's duration, by the monotonic clock, never the wall clock
    const began = process.hrtime.bigint()
    const said = await fn()
    print(`${said} (${(process.hrtime.bigint() - began) / 1000000n} ms)`)
  }
  try {
    let a = null
    await step('arguments', () => {
      a = parse(args)
      return `Arguments: boot/${a.name} from ${a.pkg}, the work folder ${a.work}.`
    })
    const boot = join(a.work, 'mrepos', 'boot')
    await step('work folder', () => {
      if (existsSync(join(boot, '.git'))) throw new Error(`${boot}/ is an mrepo, the boot mrepo of an install: a work folder of its own is needed`)
      return `The work folder: ${a.work}, no mrepo at ${boot}/.`
    })
    const sources = join(a.work, 'sources')
    let entry = null
    let bundle = null
    await step('sources', () => {
      const manifest = join(sources, a.org, 'manifest.json')
      if (!existsSync(manifest)) throw new Error(`${a.pkg} not in ${sources}/: no ${a.org}/manifest.json there`)
      entry = JSON.parse(readFileSync(manifest, 'utf8')).packages?.[a.pkg] ?? null
      if (!entry) throw new Error(`${a.pkg} not in ${sources}/: not in ${a.org}/manifest.json`)
      bundle = join(sources, entry.file)
      if (!existsSync(bundle)) throw new Error(`${a.pkg} not in ${sources}/: its bundle ${entry.file} is not there`)
      return `Its sources: ${a.pkg} in ${sources}/, its bundle ${entry.file}, ${(entry.addons ?? []).length} addons.`
    })
    await step('entry', () => {
      if (!(entry.entries ?? []).includes('deploy')) throw new Error(`${a.pkg} has no deploy entry (no deploy in its entries): it cannot unpack itself`)
      return `Its deploy entry: /deploy.`
    })
    const dir = join(boot, a.name)
    const packages = join(dir, 'packages')
    await step('folder', () => {
      if (existsSync(packages)) return `Its folder: ${packages}/, there: kept.`
      mkdirSync(packages, { recursive: true })
      return `Its folder: ${packages}/, made.`
    })
    const placed = join(packages, `${a.pkg}.bundle`)
    await step('placed', () => {
      const how = { linked: 0, copied: 0, kept: 0 }
      // a file there already is left as it is (no upgrade in place); else
      // hard linked from the sources
      const put = (from, to) => {
        if (existsSync(to)) { how.kept++; return }
        mkdirSync(dirname(to), { recursive: true })
        // catch: no hard link to be had there (another device, a filesystem without them): copied instead, and the copy says what is wrong
        try { linkSync(from, to); how.linked++ } catch { copyFileSync(from, to); how.copied++ }
      }
      put(bundle, placed)
      const addons = entry.addons ?? []
      for (const sha of addons) put(join(sources, 'addons', sha), join(packages, 'addons', sha))
      return `Placed ${a.pkg} in ${packages}/, its bundle and its ${addons.length} addons: ${how.linked} linked, ${how.copied} copied, ${how.kept} there already, left as they are.`
    })
    await step('deploy', async () => {
      const r = await run({ bare, bundle: placed, dir, print, printError })
      if (r.code !== 0) throw new Error(r.why || `${r.signal ? `ended by ${r.signal}` : `exit code ${r.code}`}, nothing said`)
      return `Its deploy done: ${bare} ${placed} /deploy ${dir}, exit 0.`
    })
    await step('link', () => {
      // the position boot/<name> in the boot's own folder: what it leads to
      const at = join(boot, BOOT, a.name)
      const file = join(at, 'link.json')
      const text = JSON.stringify({ uri: `boot/${a.name}` }, null, 2) + '\n'
      const there = existsSync(file) ? readFileSync(file, 'utf8') : null
      if (there === text) return `Its link: ${file}, to boot/${a.name}, there: kept.`
      mkdirSync(at, { recursive: true })
      writeFileSync(file, text)
      return `Its link: ${file}, to boot/${a.name}, ${there === null ? 'made' : 'rewritten'}.`
    })
    print(`Deployed: boot/${a.name} from ${a.pkg}, at ${a.work}.`)
    return 0
  } catch (err) {
    printError(`Failed at ${at}: ${err.message}`)
    return 1
  }
}
