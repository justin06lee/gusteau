# Changelog

## 0.4.0

- **The component library is retired.** `gusteau component add | search | list`, `.gusteau/components/`, the MCP tools `component_search` and `component_add`, and `check`'s library checks are gone. [mycelium](https://github.com/justin06lee/mycelium) (`myc`) keeps a project's components: their code, where each sits on the design sheet, and the version the user approved. gusteau keeps the taste, the tokens and the review. A leftover `.gusteau/components/` folder is no longer read and can be deleted.
- With mycelium (`myc` on the PATH and a `.mycelium/`):
  - `sheet init` points at `myc play` as the design sheet.
  - `review` lists what changed since the user approved it, with its files.
  - `check` reports components in the code that aren't on the sheet, and ones with no level.
  - `brief` lists the sheet's components by level and what changed.
- Keeping the new version of a changed component is an approval, so it confirms the preferences the change was made for.

## 0.3.1

- Font traits and moods match whole words. A booking app is no longer a book.
- The design sheet loads the chosen fonts (`fonts.css`), and its token cards are easier to read.
- `review` prints local times.

## 0.3.0

- A design per platform (web, desktop, mobile): each with its own tokens, sheet and review, and the brand at its form's scale.

## 0.2.0

- Design sheets (`sheet init`, `sheet serve`), the review loop (`review`, `review reply`), taste learned from evidence with automatic promotion, and the `gusteau` skill.
