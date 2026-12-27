// VERSION is the single source. The build stops if anything disagrees with it.
import { readFileSync } from 'node:fs'
const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
const version = read('VERSION').trim()
const problems = []
if (!/^\d+\.\d+\.\d+$/.test(version)) problems.push(`VERSION "${version}" is not MAJOR.MINOR.PATCH`)
if (JSON.parse(read('package.json')).version !== version) problems.push('package.json has a different version')
const latest = read('CHANGELOG.md').match(/^## \[(\d+\.\d+\.\d+)\]/m)?.[1]
if (latest !== version) problems.push(`the newest CHANGELOG.md entry is ${latest ?? 'missing'}`)
if (problems.length) {
  console.error(`Version check failed for ${version}:\n- ${problems.join('\n- ')}`)
  process.exit(1)
}
console.log(`Version ${version} is consistent.`)
