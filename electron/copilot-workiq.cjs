const { accessSync, constants } = require('node:fs')
const { execFile } = require('node:child_process')
const path = require('node:path')

const prompt = `Use WorkIQ to retrieve only the employees who report directly to me.
Return only a JSON array with one object per employee using this exact shape:
{"firstName":"string","lastName":"string","level":"L## or null","tenureAtLevelMonths":0 or null}
Do not include markdown or explanatory text. Do not infer missing values; use null when WorkIQ does not provide a level or tenure at level.`

function findCopilotExecutable() {
  const pathCandidates = (process.env.PATH ?? '')
    .split(path.delimiter)
    .filter(Boolean)
    .map(directory => path.join(directory, 'copilot'))
  const candidates = [
    process.env.COPILOT_CLI_PATH,
    ...pathCandidates,
    '/opt/homebrew/bin/copilot',
    '/usr/local/bin/copilot',
    path.join(process.env.HOME ?? '', '.local', 'bin', 'copilot'),
  ].filter(Boolean)

  for (const candidate of [...new Set(candidates)]) {
    try {
      accessSync(candidate, constants.X_OK)
      return candidate
    } catch {
      // Continue through the explicit executable candidates.
    }
  }
  throw new Error('GitHub Copilot CLI was not found. Install it or set COPILOT_CLI_PATH before using WorkIQ import.')
}

function parseCopilotJsonLines(stdout) {
  let finalContent = null
  String(stdout).split(/\r?\n/).filter(Boolean).forEach(line => {
    let event
    try {
      event = JSON.parse(line)
    } catch {
      return
    }
    if (event.type === 'assistant.message' && event.data?.phase === 'final_answer') {
      finalContent = event.data.content
    }
  })
  if (typeof finalContent !== 'string') {
    throw new Error('Copilot CLI completed without a final WorkIQ response.')
  }

  const content = finalContent.trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
  let employees
  try {
    employees = JSON.parse(content)
  } catch {
    throw new Error('WorkIQ returned an invalid employee list. Run the retrieval again.')
  }
  if (!Array.isArray(employees)) throw new Error('WorkIQ did not return an employee list.')

  const normalized = employees.map((employee, index) => {
    const firstName = String(employee?.firstName ?? '').trim()
    const lastName = String(employee?.lastName ?? '').trim()
    const level = employee?.level == null ? null : String(employee.level).trim()
    const tenureAtLevelMonths = employee?.tenureAtLevelMonths
    if (!firstName || !lastName) {
      throw new Error(`WorkIQ employee ${index + 1} is missing a first or last name.`)
    }
    if (level !== null && !/^(?:L|Level\s*)?\d{2}$/i.test(level)) {
      throw new Error(`WorkIQ returned an invalid level for ${firstName} ${lastName}.`)
    }
    if (tenureAtLevelMonths !== null && tenureAtLevelMonths !== undefined &&
        (!Number.isInteger(tenureAtLevelMonths) || tenureAtLevelMonths < 0)) {
      throw new Error(`WorkIQ returned an invalid tenure for ${firstName} ${lastName}.`)
    }
    return {
      firstName,
      lastName,
      level,
      tenureAtLevelMonths: tenureAtLevelMonths ?? null,
    }
  })

  const names = normalized.map(employee => `${employee.firstName} ${employee.lastName}`.toLowerCase())
  if (new Set(names).size !== names.length) {
    throw new Error('WorkIQ returned duplicate employee names. No updates were applied.')
  }
  return normalized
}

function retrieveDirectReports() {
  const executable = findCopilotExecutable()
  const args = [
    '--silent',
    '--output-format', 'json',
    '--prompt', prompt,
    '--no-color',
    '--available-tools=workiq-ask,workiq-fetch',
    '--allow-all-tools',
    '--no-ask-user',
    '--no-custom-instructions',
    '--no-remote',
    '--no-remote-export',
    '--stream', 'off',
  ]

  return new Promise((resolve, reject) => {
    execFile(executable, args, {
      cwd: process.cwd(),
      timeout: 180_000,
      maxBuffer: 5 * 1024 * 1024,
      env: process.env,
    }, (error, stdout, stderr) => {
      if (error) {
        const detail = String(stderr).trim().split(/\r?\n/).at(-1)
        reject(new Error(detail || `Copilot CLI failed with exit code ${error.code ?? 'unknown'}.`))
        return
      }
      try {
        resolve(parseCopilotJsonLines(stdout))
      } catch (parseError) {
        reject(parseError)
      }
    })
  })
}

module.exports = { parseCopilotJsonLines, retrieveDirectReports }
