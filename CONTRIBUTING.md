# Taking part

Thank you for looking. You can write in Catalan, Spanish or English.

## Problems and ideas

Open an [issue](https://github.com/rrafols/falcoifoc/issues). For a problem, it helps to say:

- which game, and its version (in the credits of the combat menu; in the flight sim's help, `H`);
- the browser, and the computer or phone;
- what you did, what happened, and a picture if it is something you can see.

For a large change, open an issue before you write it, so that nobody works in vain.

## Changes

1. Fork the repository and make a branch.
2. Run the game with `npm run dev` ([building guide](guides/building.md)) and try your change in it.
3. Run the checks below.
4. Open a pull request that says what changes for the player and how you tried it. Pictures help.

**Leave `docs/flightsim/` and `docs/combat/` out of it.** They are the published builds, made again at each release.

### Checks

| Where | Command | What it checks |
|---|---|---|
| `flightsim/`, `falco-i-foc/web/` | `npm run build` | Types, and that it builds |
| `falco-i-foc/web/` | `npm run check:lang` | That every text is in Catalan and Spanish |
| `falco-i-foc/ios/Packages/<name>/` | `swift test` | The app's tests (in `Sim`, add `--skip testLargest`, which doesn't end) |

The web games have no automatic tests of how they play: try what you change.

### Good to know

- **Texts of the combat game**: the English text is the key. Write it in the code and add it to `src/lang/ca.ts` and `src/lang/es.ts`.
- **Speed matters**: if you touch what is drawn or runs in each frame, compare `npm run bench` before and after, in `falco-i-foc/web/`.
- **Arcade and realistic flight**: arcade must go on flying as it does when you change the realistic one.
- **The two web games don't share their terrain code.** It was copied, so that neither affects the other. A fix in one may be needed in the other.
- **Style**: like the code around it. Comments say why, or where a figure comes from.

### Data, models, pictures and sounds

Only add what may be shared and used commercially, such as public domain, CC0, CC BY or ODbL. No "non-commercial" or "no derivatives"
licences. Say in the pull request where it comes from, and add it to [NOTICE](NOTICE).

Real places and aircraft are welcome. The two sides, Falcó and Foc, are fictional, and stay so.

## Licence of what you send

What you contribute is under the [Apache License 2.0](LICENSE), as its section 5 says. Data keeps the licence of its source.

## Where to begin

[`falco-i-foc/web/pending.md`](falco-i-foc/web/pending.md) has ideas already agreed. Playing the missions and saying which are too hard
or too easy helps too: many have only been balanced by simulation.
