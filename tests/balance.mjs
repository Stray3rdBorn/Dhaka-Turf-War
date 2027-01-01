// builds the balance simulation and runs it

// building and running tools
import { build } from 'esbuild'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'

// the project folder is one level above this file
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
// the bundled simulation goes to the temp folder
const out = join(tmpdir(), `genjam-balance-${process.pid}.mjs`)
await build({ entryPoints: [join(root, 'tests', 'balance.ts')], bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'silent' })
// runs it and shows what it prints
spawnSync('node', [out], { stdio: 'inherit' })
