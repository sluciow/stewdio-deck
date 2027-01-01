package main

import (
	"errors"
	"fmt"
	"strings"
	"time"
)

type order struct {
	read bool   // only say which box is open
	stay bool   // answer another program, for as long as that runs
	open string // the box to open
	key  string // how, when it isn't what's set in the app
}

const usage = `Run it with nothing to open its window, or with:
  -read              say which black box is open
  -stay              the same for another program, each time it asks
  -open Fuel         press Fuel's key, unless Fuel is already open
  -open Fuel -key F4 the same, with another key than the one set in the app`

// fromName is what a copy of the program called "Open Fuel.exe" does, so a Stream Deck button only has to open a file.
// "Open Fuel with Ctrl+F4.exe" uses another key.
func fromName(file string) []string {
	if i := strings.LastIndexAny(file, `/\`); i >= 0 {
		file = file[i+1:]
	}
	if n := len(file) - len(".exe"); n > 0 && strings.EqualFold(file[n:], ".exe") {
		file = file[:n]
	}
	if len(file) < 5 || !strings.EqualFold(file[:5], "open ") {
		return nil
	}
	if box, key, ok := strings.Cut(file[5:], " with "); ok {
		return []string{"-open", box, "-key", key}
	}
	return []string{"-open", file[5:]}
}

func parse(args []string) (o order, err error) {
	key := ""
	for i := 0; i < len(args); i++ {
		switch args[i] {
		case "-read":
			o.read = true
		case "-stay":
			o.stay = true
		case "-open", "-key":
			if i+1 == len(args) {
				return o, errors.New(args[i] + " needs something after it.\n" + usage)
			}
			if args[i] == "-key" {
				key = args[i+1]
			} else if o.open, err = boxNamed(args[i+1]); err != nil {
				return o, err
			}
			i++
		default:
			return o, fmt.Errorf("%q isn't something it knows. If a box's name has a space, put it in quotes.\n%s", args[i], usage)
		}
	}
	asked := 0
	for _, is := range []bool{o.read, o.stay, o.open != ""} {
		if is {
			asked++
		}
	}
	if asked != 1 {
		return o, errors.New(usage)
	}
	if key != "" {
		o.key = key
		err = usable(key)
	}
	return o, err
}

// boxNamed is forgiving about capitals, spaces and dashes.
func boxNamed(s string) (string, error) {
	plain := func(s string) string {
		return strings.NewReplacer(" ", "", "-", "", "_", "").Replace(strings.ToLower(s))
	}
	var all []string
	for _, t := range titles {
		if plain(t.name) == plain(s) {
			return t.name, nil
		}
		all = append(all, t.name)
	}
	return "", fmt.Errorf("%q isn't a black box. They are %s.", s, strings.Join(all, ", "))
}

// opener is what it takes to open a box: looking, and pressing its key. The tests have a made-up one.
type opener interface {
	once() (string, error)
	press(string) error
	rest(time.Duration) // a moment between looks
}

// openBox presses the box's key only when it's certain that the box isn't open, because the same key closes it. When it
// can't tell, it presses nothing.
func openBox(o opener, want, key string) (string, error) {
	now, err := o.once()
	if err != nil {
		return "", fmt.Errorf("Pressed nothing: %w", err)
	}
	if now == want {
		return want + " is already open.", nil
	}
	if err := o.press(key); err != nil {
		return "", fmt.Errorf("Pressed nothing: %w", err)
	}
	// Waiting for it to show also keeps a quick second push of the button from closing it again.
	for range 15 {
		o.rest(60 * time.Millisecond)
		if after, err := o.once(); err == nil && after == want {
			return "Opened " + want + ".", nil
		}
	}
	return "", fmt.Errorf("Used %s, but %s didn't open. Check it on the Keys page and in iRacing", key, want)
}
