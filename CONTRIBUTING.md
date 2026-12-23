# Contributing

Bug reports, fixes and translations are welcome. For a larger change, please open an issue
first.

## Run it locally

Clone the repository and start Claude Code with the mod loaded:

```
git clone https://github.com/Frexzy5/claude-heatmap
cd claude-heatmap
claude --plugin-dir .
```

Then type `/heatmap`.

## Where things are

| File | What it does |
| --- | --- |
| `hooks/register.tsx` | Registers the command and lays out the pane |
| `hooks/transcripts.ts` | Reads the transcripts and caches the totals |
| `hooks/summary.ts` | Adds up the figures for a range |
| `hooks/drawings.ts` | Draws the heatmap and the chart |
| `hooks/prices.ts` | Prices per model |
| `hooks/strings.ts` | Text and number formats per language |

## Common changes

- **Add a model or change a price**: edit `PRICES` in `hooks/prices.ts`, using the
  [official prices](https://platform.claude.com/docs/en/about-claude/pricing).
- **Add a language**: add a set of `Strings` in `hooks/strings.ts` and choose it in
  `stringsFor`.
- **Change what is cached per transcript**: raise the version in `CACHE_KEY` in
  `hooks/transcripts.ts`, so that old caches are dropped.

## Before you open a pull request

Both of these must pass:

```
claude plugin validate .
claude plugin test .
```

Add a test when you change how something is counted. Use made-up data in tests, issues and
screenshots: transcripts contain your conversations.

Contributions are released under the [MIT license](LICENSE).
