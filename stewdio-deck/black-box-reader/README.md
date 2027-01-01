# Black box reader

A small Windows program that opens an iRacing black box from a Stream Deck without ever closing it by mistake. iRacing
doesn't tell other programs which black box is open, so when you push a button, this reads it off the screen.

![The window, showing Fuel](docs/window.png)

It comes packed inside [Stewdio Deck](../README.md), which starts it by itself, so with that plugin there is nothing to
download or set up. The rest of this page is for running it on its own.

It knows all 11: Lap Timing, Standings, Relative, Fuel, Tires, Tire Info, Pit-Stop Adjustments, In-Car Adjustments,
Quick Settings, Radio and Weather. With no box open it says None.

It's new, and it has only been tried in the game on one PC so far. If it gets something wrong on yours, please open an
issue and attach the log.

## Use it

1. [Build it](#build-it), and put `BlackBoxReader.exe` where you want to keep it. It saves everything in that folder, so
   pick one you can write to, not Program Files.
2. Set iRacing to run in a borderless window. In full screen its picture may come out black.
3. Get in the car and run `BlackBoxReader.exe`. Windows may warn you, because the program isn't signed.
4. Open a black box, keep the program's window off it, and press **Look now**. It should name the box.
5. Set up your buttons, as below.

The window doesn't need to be open for your buttons to work. If it is, or when you open it later, it shows what the last
push read and did.

**Save log to send** makes `black-box-log.zip`, to attach to an issue.

To move to a new version, put it over the old one and press **Make Stream Deck buttons** again.

## A button that opens a box and never closes it

In iRacing, a black box's key also closes that box if it's already open. This program can press the key only when it's
needed: if Fuel is open it does nothing, and otherwise it presses Fuel's key once.

1. Press **Make Stream Deck buttons**. It makes a `Stream Deck` folder with one file for each box, such as `Open Fuel.exe`.
2. On the Stream Deck, add an **Open** action and choose the file. Anything else that can open a file works too.

- **The place where the black box shows has to be in view**, with nothing over it.
- **With a keyboard key, iRacing also has to be the window you're in**, or some other program would get the key. If it isn't,
  nothing is pressed. A SimHub role doesn't need that, because it goes to a virtual controller.
- **When it can't tell which box is open, it presses nothing.** The reason goes in the log.
- **It starts with iRacing's usual keys**, F1 to F11. If yours are different, press **Keys**, click a box and press its
  key, with Ctrl, Shift or Alt if you like. The buttons you've already made use the new key right away.
- **SimHub's Control Mapper:** if a box is on a role in iRacing, press **SimHub** next to it on the Keys page and pick the
  role. SimHub has to be running, then and when you use the button.
- **If you move the folder**, choose the files again on the Stream Deck. Leave them in their `Stream Deck` folder, because
  they use the keys saved next to it.

From a script, `BlackBoxReader.exe -open Fuel` does the same (add `-key F4` for another key), and
`BlackBoxReader.exe -read` prints the open box. Neither needs the window to be running.

A program that asks often can start `BlackBoxReader.exe -stay` once and keep it, which saves starting it for every look. Send
it `read` on a line of its own and it answers with the open box. `until Fuel` answers as soon as Fuel shows, or after a
second with what's open then. An answer that starts with `! ` is why it can't tell. It logs without pictures,
unless the question ends in ` with pictures`, such as `read with pictures`. It closes when that program does.

## How it works

1. **It finds iRacing's window** and takes a picture of it, like a screenshot.
2. **It looks for a title.** Every black box has its name at the top left, in the same yellow. The program keeps only
   what's that yellow, picks out anything shaped like a line of letters, and compares it with the 11 titles in `titles/`.
   It tries different sizes, so your resolution and interface size shouldn't matter. A title also has to be on the box's
   dark background, which rules out yellow curbs and cars.
3. **It remembers the spot.** The next time, it copies only a small strip of the screen there, which is much less work, and
   takes the title that matches best.
4. **It follows a title that moves.** Boxes with more in them, like Weather, are taller, so their title sits higher. When
   the title isn't where it was, the program looks up and down from there, and then over the rest of the window.
5. **It only looks when you push a button.** After pressing a box's key it looks a few more times, for up to a few seconds,
   until the box shows. Then it closes. Nothing runs in between, unless another program keeps it ready with `-stay`. Then it
   waits, without looking, until that program asks.

`read.go` has all of that, and nothing in it needs Windows, so it's the part to borrow for your own project.

## Questions

- **Triple screens?** It looks over iRacing's whole window, however wide, so the box can be on any of them.
- **VR?** No. The black box has to be on a normal screen.
- **Does it cost frame rate?** It does nothing until you push a button.
- **Does it touch the game?** It only looks at the screen. The only key it presses is the box's own, when you
  use a button that opens one. If you pick a SimHub role, it asks SimHub on your PC to press it. It doesn't connect to the
  internet.
- **It says another window is in front?** It can only see what you can see, so iRacing has to be showing where the box is.
- **What does it save?** Your keys, where the box was, and a log with small pictures of the title strip, all in the folder
  the program is in. Look through the pictures before you send them to anyone. From Stewdio Deck it
  saves no pictures unless **Save black box pictures** is on in its settings, under Diagnostics.
- **What if iRacing changes how the titles look?** The pictures in `titles/` need making again. Each is a grayscale cut of
  the title, white where it's yellowest.

## Build it

With [Go](https://go.dev/dl/) 1.27 or newer:

    GOOS=windows CGO_ENABLED=0 go build -trimpath -ldflags "-s -w -H windowsgui" -o BlackBoxReader.exe .

In PowerShell, on Windows:

    go build -trimpath -ldflags "-s -w -H windowsgui" -o BlackBoxReader.exe .

`go test ./...` runs the tests, on any system. To test on your own pictures, set `BLACKBOX_SHOTS` to a folder with a PNG
of each box, named after it (`Fuel.png`), and one with no box open (`none.png`).

## License

The code in this folder is under the [MIT license](LICENSE), not under the license of the rest of this repository. The fonts are Figtree and Rubik, under the
[SIL Open Font License](ui/fonts/OFL.txt). This isn't made or endorsed by iRacing. iRacing is a trademark of iRacing.com
Motorsport Simulations, LLC, and the title lettering in `titles/` comes from its game.
