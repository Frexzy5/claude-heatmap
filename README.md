# stats-heatmap

A [Claude Code](https://code.claude.com) mod that shows your usage in a pane: an activity
heatmap, tokens, cost and models. Type `/heatmap` to open it.

![A 26-week heatmap of daily token use, drawn from sample data](docs/heatmap.svg)

![Tokens per day, stacked by model, drawn from sample data](docs/models.svg)

*Both drawings use sample data.*

- **Overview**: total tokens and cost, messages, sessions, active days, peak hour, favorite
  model, and the last 26 weeks as a heatmap.
- **Models**: tokens per day stacked by model, with each model's share and cost.
- **Ranges**: all time, the last 30 days or the last 7 days.
- **Details on hover** in the desktop app: a day's tokens, cost, messages and sessions.

In the terminal, the heatmap is drawn in block characters and the Models tab is a list.

## Install

In a terminal session of Claude Code:

```
/plugin install stats-heatmap --marketplace Frexzy5/claude-heatmap
```

Confirm the marketplace with `y`, then choose a scope. The user scope makes the mod available
in every session.

In the desktop app, click **+** next to the prompt box, then **Plugins** and
**Add marketplace**. Enter `Frexzy5/claude-heatmap`, then click **Add plugin**.

## Privacy

The mod reads the transcripts Claude Code keeps on your computer, in `~/.claude/projects` or
`$CLAUDE_CONFIG_DIR/projects`. It makes no network requests.

The first scan reads every transcript. After that, only new lines are read. Totals are cached,
so your history stays when Claude Code deletes old transcripts.

## How it counts

- **Tokens** are input, output, cache reads and cache writes, including those of subagents.
  Each reply counts once, even if a forked session repeats it.
- **Cost** is what those tokens would cost at
  [Claude API prices](https://platform.claude.com/docs/en/about-claude/pricing), as of
  December 2026. It isn't what you pay on a subscription. Models without a listed price count
  as $0. The prices are in [`hooks/prices.ts`](hooks/prices.ts).
- **Messages** are the user and assistant entries in your transcripts, tool results included.
- **Peak hour** is the hour in which most sessions start.

## Language

The pane is in English or German. It follows the `language` setting of Claude Code or, if that
isn't set, your system's language. To add a language, extend
[`hooks/strings.ts`](hooks/strings.ts).

## Development

```
claude --plugin-dir .
claude plugin validate .
claude plugin test .
```

## Credits

The look follows [claude-usage-tile](https://github.com/lettimknow/claude-usage-tile) by Timur
Muidinov, which brings back the usage card of the Claude desktop app as an artifact.

This project is not affiliated with Anthropic.
