# Stewdio Deck

A Stream Deck plugin for iRacing, based on [iRaceDeck](https://github.com/iracedeck/iracedeck). [NOTICE.md](NOTICE.md) says what is different and under which license.

## Get it

1. Download `com.stewdio.deck.streamDeckPlugin` from the [newest release](https://github.com/sluciow/stewdio-deck/releases/latest).
2. Double-click it. A newer version installs over the old one and keeps its settings.

When you open the plugin's settings and a newer version is out, **What's New** has an **UPDATE** mark and a link to it. Turn that off there with **Check for new versions**.

It runs beside iRaceDeck and has its own settings, so key bindings and SimHub roles have to be set in it once. Turn on the spoken Race Engineer in only one of the two, or you hear both.

## Open a black box from a button

Every key has **Open black box** near the bottom of its settings. Pick a box: the key does its own work, then opens that box, and leaves it alone when it is already open. iRacing has to run in a borderless window with the box in view. When the screen can't be read, it presses another box first and then yours, as iRaceDeck does. When you press several keys quickly, only the last one's box opens.

**Switch afterwards** shows another box some seconds after the press. Tick it under Open black box, pick the box that was open before or any other, and set the seconds. It is off by default. Pressing the key again starts the seconds over, and a press on another button that opens a box cancels it. It doesn't look at the screen when the time is up, so it also switches when you changed boxes yourself on the wheel or keyboard. Going back to the box from before needs a readable screen at the press.

If a wrong box opens, turn on **Save black box pictures** in the plugin's settings, under **Diagnostics**, and try again. It saves a small picture of the box's title at each look, and the settings say where. It is off by default, and then no pictures are saved.

## Open a black box in pit lane

In the plugin's settings, under **General**, **Pit lane** has two switches, both off by default: one opens a box when you drive into pit lane, the other when you drive out. Pick a box for each. They do nothing when your car is towed or reset to its stall.

Each looks at the screen once, as a button does, and leaves the box alone when it is already open. They cancel a **Switch afterwards** that is still waiting. A button you press in pit lane works as usual.

## Black box reader

The program that reads the open box off the screen is in [black-box-reader](black-box-reader). Change it there: every build tests it, builds it and packs it into the plugin. It has its own MIT license, so never copy iRaceDeck's code into it.

## Take over iRaceDeck's updates

1. On the front page of this repository, press **Sync fork**, then **Update branch**. Never press **Discard commits**: it removes everything that makes this Stewdio Deck.
2. The workflow builds the plugin and publishes it as a new release, in about ten minutes.

If GitHub says there are conflicts, they have to be merged by hand in a pull request. If the build stops at **Make Stewdio Deck**, iRaceDeck changed something that `make-plugin.mjs`, `settings-window.mjs` or `colors.mjs` replaces, and the message says what.

`master` is where iRaceDeck works on its next version, so it can hold things they haven't released yet.

## Make it yourself

On Windows, with the tools iRaceDeck needs and Go:

```bash
pnpm install
pnpm exec turbo run build --filter=@iracedeck/iracing-plugin-stream-deck
cd stewdio-deck/black-box-reader
go build -trimpath -ldflags "-s -w -H windowsgui" -o BlackBoxReader.exe .
cd ../..
node stewdio-deck/make-plugin.mjs stewdio-deck/black-box-reader/BlackBoxReader.exe
```

The workflow in `.github/workflows/stewdio-deck.yml` has every step. `make-plugin.mjs` changes the name, ID, pictures, colors and settings folder in the built plugin, so the source stays close to iRaceDeck's.
