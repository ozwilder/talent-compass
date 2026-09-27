# Talent Compass

Manager-only visual workspace for tracking employee impact, goals, growth, challenges, success stories, and evidence of readiness for broader scope.

## Requirements

- macOS 13 or newer
- Node.js 22 or newer
- npm 10 or newer
- Git

The optional Copilot + WorkIQ team update also requires GitHub Copilot CLI with an authenticated WorkIQ MCP connection.

## Install from GitHub

```bash
git clone git@github.com:ozwilder/talent-compass.git
cd talent-compass
./scripts/install.sh
./scripts/run.sh
```

For HTTPS cloning:

```bash
git clone https://github.com/ozwilder/talent-compass.git
```

The private repository requires GitHub access. The install script verifies Node.js, installs the exact dependencies from `package-lock.json`, and builds the application. The run script starts the Electron desktop app and installs dependencies first if needed.

Manual equivalents:

```bash
npm ci
npm run desktop
```

Create a macOS DMG under `release/` with:

```bash
npm run package:desktop
```

The application opens as a desktop window. It has no API connection, application token, client secret, or local credential file.

## Copilot + WorkIQ team update

From **Data ingestion**, select **Copilot + WorkIQ** to retrieve direct-report names, levels, and tenure at level through the locally authenticated GitHub Copilot CLI. Talent Compass always previews the results. When the database has no employees, the retrieved list can create the initial My team roster; fields WorkIQ does not provide are explicitly marked unavailable. When a roster already exists, only exact normalized full-name matches with available level or tenure values can be updated.

The app uses non-interactive JSONL output, disables user prompts, limits available tools to WorkIQ, and invokes the executable directly without a shell. This is the equivalent command shape:

```bash
copilot --silent --output-format json \
  --prompt "Use WorkIQ to retrieve only my direct reports..." \
  --no-color --available-tools=workiq-ask,workiq-fetch \
  --allow-all-tools --no-ask-user --no-custom-instructions \
  --no-remote --no-remote-export --stream off
```

The retrieval consumes a Copilot AI request. Retrieved employee information remains in the local preview until the user applies matching updates to SQLite.

Talent Compass stores its live data in a local SQLite database under Electron's operating-system application-data directory. SQLite transactions, full synchronization, and write-ahead logging protect updates from partial writes.

## Synthetic sample data

The app creates five fictional employee profiles on first launch. The repository also includes:

- `sample-data/talent-compass-sample.db` — ready-to-use SQLite sample database
- `public/mock-data/talent-compass-template.xlsx` — linked workbook template
- `public/mock-data/talent-compass-sample.csv`
- `public/mock-data/talent-compass-sample.json`

To replace the local database with the committed synthetic sample database:

```bash
./scripts/load-sample-database.sh
```

Close Talent Compass first. The script creates a timestamped backup before replacing an existing database.

## Database configuration

SQLite does not use database usernames or passwords. Access is controlled by operating-system permissions on the database file and its containing directory.

On first launch, Talent Compass copies `config/talent-compass.config.json` to:

```text
~/Library/Application Support/talentcompass/talent-compass.config.json
```

An administrator can close the application and edit:

```json
{
  "database": {
    "path": "talent-compass.db",
    "journalMode": "WAL",
    "synchronous": "FULL",
    "busyTimeoutMs": 5000
  }
}
```

`path` may be an absolute path or a filename relative to the application-data directory. Invalid configuration prevents startup rather than silently falling back to another database.

All renderer reads and writes go through `src/dataLayer.ts`, the protected Electron preload API, and `electron/data-store.cjs`. Workbook imports and Add Evidence updates are committed to SQLite before the interface is updated.

Actions and commitments are stored as individual rows in the `action_items` table rather than embedded in the profile snapshot. Each row records its employee, description, due date, automatic entry timestamp, status, and whether it was entered by the manager or employee. Existing profile actions are migrated once, and workbook imports replace the action rows alongside the imported team.

New feedback records retain their original radar category, score, classification, and date. This allows edit mode to delete selected feedback and reverse its contribution to the category average. Feedback saved before this metadata was introduced is shown as a locked legacy item because its original score cannot be reconstructed safely.

Selecting a category row beneath the radar chart opens its feedback drawer. Metadata-backed records show their text, date, and original score and can be updated or deleted. Score edits replace the record's previous contribution to the running average; legacy category counts remain read-only.

## SQLite and workbook workflow

1. Use Talent Compass normally; edits are saved to SQLite automatically.
2. Use **Back up data** to create a portable copy of the SQLite database.
3. Use **Export to Excel** when an editable migration copy is needed.
4. To migrate existing workbook data, open **Import data** in the application.
5. Download `talent-compass-template.xlsx`.
6. Maintain the five linked sheets:
   - `Employees`
   - `Assessments`
   - `Evidence`
   - `Goals`
   - `Actions`
7. Select the completed workbook in the application.
8. Optionally select local employee photo files. Each filename must match `photo_file` in the Employees sheet.
9. Select **Validate & load workbook**. Valid records are saved to SQLite in one transaction.

The workbook is read locally and is not uploaded. Excel is an optional import/export format rather than the live data source. Imported photos are converted to local data URLs and stored with the SQLite snapshot.

## V1 capabilities

- Team overview with attention signals, goal progress, and open commitments
- Employee profile with a level-relative radar chart and evidence rows
- Offline PDF employee snapshots with full visual assessment and paginated evidence sections
- Markdown employee-profile export
- Positive impact, improvement areas, and promotion-case evidence
- Transactional local SQLite persistence and database backup
- Goal progress tracking on the team overview
- Due-date-sorted action workspace with employee filtering and add/edit support
- Excel import/export for migration and bulk editing
- Five varied synthetic employee profiles covering strong performance, development needs, evidence gaps, and promotion-readiness scenarios
- Downloadable sample import files in `public/mock-data/`
- Synthetic employee data only; names and records are fictional

## Evaluation model

The prototype uses a manager-confirmed evidence model rather than automated promotion predictions. Scores are interpreted relative to the employee's current career-stage expectations.

The sample CSV exposes one manually editable score column per radar axis:

- `score_npf`
- `score_clarity`
- `score_strategy`
- `score_quality`
- `score_help_other`
- `score_build_on_other`
- `score_delivery`

Enter scores from `0` to `5`, including decimals when useful.

The Employees sheet also includes:

- `tenure_months` — non-negative whole number, or blank when unavailable
- `position_start_date` — optional `YYYY-MM-DD` date used to automatically advance months in the current position; when omitted, importing `tenure_months` derives this date
- `last_reward_percent` — one of `0`, `70`, `100`, `140`, or `200`, or blank when unavailable

Employee profiles also let managers edit months in the current position directly. Talent Compass stores the corresponding position start date so the displayed month count increases automatically over time.

Promotion cases can include a managed recommender list (full name and title) and locally stored PDF or Word recommendation documents. Uploaded documents are copied into SQLite, limited to 20 MB each, and can be opened or deleted from the employee profile.

The Evidence sheet includes an optional `score` column. Use a value from `0` to `5` for Positive impact and Area for improvement records; leave it blank for Promotion evidence.

## Privacy notice

This repository contains synthetic data only. Before loading real employee information, review organizational requirements for access control, retention, auditing, backups, employment data, and privacy. See `SECURITY.md`.
