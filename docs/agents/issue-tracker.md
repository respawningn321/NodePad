# Issue Tracker

## Type: Local Markdown

Issues are tracked as files under `.scratch/` in the repository root.

### Structure

```
.scratch/
└── <feature-name>/
    ├── issue-001.md
    ├── issue-002.md
    └── ...
```

### Naming Conventions

- Feature directories: kebab-case (`<feature-name>`)
- Issue files: `issue-NNN.md` where NNN is a zero-padded number
- Each issue file tracks one bug report, feature request, or task

### Workflow

1. Create a new feature directory when starting a new area of work
2. Each issue file should include:
   - Title
   - Description
   - Status (`open`, `in-progress`, `done`, `wontfix`)
   - Labels (from `triage-labels.md`)
   - Implementation notes

### Reading Issues

Skills like `triage`, `to-tickets`, and `implement` read from this directory structure.
