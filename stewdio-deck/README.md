# Stewdio Deck

A Stream Deck plugin for iRacing, based on [iRaceDeck](https://github.com/iracedeck/iracedeck). [NOTICE.md](NOTICE.md) says what is different and under which license.

## Get it

1. Open the **Stewdio Deck** workflow under Actions and pick the newest green run.
2. Download `stewdio-deck` at the bottom of the page and unzip it.
3. Double-click `com.stewdio.deck.streamDeckPlugin`.

It runs beside iRaceDeck and has its own settings, so key bindings and SimHub roles have to be set in it once. Turn on the spoken Race Engineer in only one of the two, or you hear both.

## Open a black box from a button

Every key has **Open black box** near the bottom of its settings. Pick a box: the key does its own work, then opens that box, and leaves it alone when it is already open. iRacing has to run in a borderless window with the box in view. When the screen can't be read, it presses another box first and then yours, as iRaceDeck does.

## Make it yourself

On Windows, with the tools iRaceDeck needs and Go:

```bash
pnpm install
pnpm exec turbo run build --filter=@iracedeck/iracing-plugin-stream-deck
node stewdio-deck/make-plugin.mjs <path to BlackBoxReader.exe>
```

The workflow in `.github/workflows/stewdio-deck.yml` has every step. `make-plugin.mjs` changes the name, ID, pictures and settings folder in the built plugin, so the source stays close to iRaceDeck's.
