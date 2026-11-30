// SPDX-License-Identifier: MIT
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// .github/rulesets/main.json requires checks by name. A job renamed in a
// workflow, or a Codecov status added, without updating the ruleset leaves a
// required check that never arrives and blocks every merge. The workflows and
// codecov.yml are read as text, so no YAML parser is needed.
const root = join(__dirname, '../..')
const read = (path: string) => readFileSync(join(root, path), 'utf8')

const GITHUB_ACTIONS = 15368
const CODECOV = 254

interface StatusCheck { context: string, integration_id?: number }
interface Rule { type: string, parameters?: Record<string, unknown> }
interface Ruleset {
  bypass_actors: { actor_type: string, actor_id: number, bypass_mode: string }[]
  rules: Rule[]
}

const ruleset = JSON.parse(read('.github/rulesets/main.json')) as Ruleset

function rule(type: string): Rule {
  const found = ruleset.rules.find(r => r.type === type)
  if (!found)
    throw new Error(`no ${type} rule in main.json`)
  return found
}

function requiredChecks(): StatusCheck[] {
  const checks = rule('required_status_checks').parameters?.required_status_checks
  if (!Array.isArray(checks))
    throw new TypeError('no required_status_checks list in main.json')
  return checks as StatusCheck[]
}

// The job ids of a workflow: two-space keys under `jobs:`. Every job here
// has no `name:`, so its id is the check name.
function workflowJobs(path: string): string[] {
  const lines = read(path).split('\n')
  const start = lines.indexOf('jobs:')
  if (start < 0)
    throw new Error(`no jobs: in ${path}`)
  return lines.slice(start + 1)
    .map(line => /^ {2}([\w-]+):$/.exec(line)?.[1])
    .filter((id): id is string => id !== undefined)
}

// The blocking Codecov statuses: the patch status, each project status with
// `informational: false` and each component.
function blockingCodecovStatuses(): string[] {
  const codecov = read('codecov.yml')
  const project = /^ {4}project:\n([\s\S]*?)^ {4}patch:/m.exec(codecov)?.[1]
  if (!project)
    throw new Error('no coverage.status.project block in codecov.yml')
  const projectStatuses = project.split(/^(?= {6}[\w-]+:$)/m)
    .map(block => ({ name: /^ {6}([\w-]+):$/m.exec(block)?.[1], blocking: /informational: false/.test(block) }))
    .filter(s => s.name !== undefined && s.blocking)
    .map(s => `codecov/project/${s.name}`)
  const components = [...codecov.matchAll(/^ {4}- component_id: (\S+)$/gm)]
    .map(match => `codecov/project/${match[1]}`)
  return ['codecov/patch', ...projectStatuses, ...components]
}

describe('main branch ruleset', () => {
  it('requires every CI and commitlint job, from GitHub Actions', () => {
    const jobs = [
      ...workflowJobs('.github/workflows/ci.yml'),
      ...workflowJobs('.github/workflows/conventional-commits.yml')
    ]
    expect(jobs.length).toBeGreaterThan(1)
    const fromActions = requiredChecks().filter(c => c.integration_id === GITHUB_ACTIONS).map(c => c.context)
    expect(fromActions.sort()).toEqual(jobs.sort())
  })

  it('requires every blocking Codecov status, from the Codecov app', () => {
    const statuses = blockingCodecovStatuses()
    expect(statuses).toContain('codecov/project/auth-floor')
    expect(statuses).toContain('codecov/project/auth')
    const fromCodecov = requiredChecks().filter(c => c.integration_id === CODECOV).map(c => c.context)
    expect(fromCodecov.sort()).toEqual(statuses.sort())
  })

  it('pins every required check to its app and leaves codecov/project informational', () => {
    for (const check of requiredChecks())
      expect([GITHUB_ACTIONS, CODECOV]).toContain(check.integration_id)
    expect(requiredChecks().map(c => c.context)).not.toContain('codecov/project')
  })

  it('does not require branches to be up to date, so squash merges and stacks need no rebase', () => {
    expect(rule('required_status_checks').parameters?.strict_required_status_checks_policy).toBe(false)
  })

  it('lets admins bypass on pull requests only, never by pushing', () => {
    expect(ruleset.bypass_actors).toEqual([
      { actor_type: 'RepositoryRole', actor_id: 5, bypass_mode: 'pull_request' }
    ])
    rule('pull_request')
    rule('non_fast_forward')
    rule('deletion')
  })
})
