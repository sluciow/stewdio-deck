package main

import (
	"errors"
	"reflect"
	"testing"
	"time"
)

func TestParse(t *testing.T) {
	for _, c := range []struct {
		args []string
		want order
		bad  bool
	}{
		{args: []string{"-read"}, want: order{read: true}},
		{args: []string{"-stay"}, want: order{stay: true}},
		{args: []string{"-stay", "-read"}, bad: true},
		{args: []string{"-open", "Fuel"}, want: order{open: "Fuel"}},
		{args: []string{"-open", "pit stop adjustments"}, want: order{open: "Pit-Stop Adjustments"}},
		{args: []string{"-open", "Weather", "-key", "ctrl+shift+w"}, want: order{open: "Weather", key: "ctrl+shift+w"}},
		{args: []string{"-key", "F24", "-open", "Radio"}, want: order{open: "Radio", key: "F24"}},
		{args: []string{"-open"}, bad: true},
		{args: []string{"-open", "Tire", "Info"}, bad: true},
		{args: []string{"-open", "Fuel", "-key", "F25"}, bad: true},
		{args: []string{"-open", "Fuel", "-key", "F4x"}, bad: true},
		{args: []string{"-open", "Fuel", "-key", "+"}, bad: true},
		{args: []string{"-open", "Fuel", "-read"}, bad: true},
		{args: []string{"-key", "F4"}, bad: true},
	} {
		got, err := parse(c.args)
		if (err != nil) != c.bad || !c.bad && !reflect.DeepEqual(got, c.want) {
			t.Errorf("%q: %+v, %v", c.args, got, err)
		}
	}
	for _, x := range titles {
		if _, err := parse([]string{"-open", x.name}); err != nil {
			t.Errorf("%s: %v", x.name, err)
		}
	}
}

func TestFromName(t *testing.T) {
	for file, want := range map[string]order{
		`C:\Users\me\Open Fuel.exe`:         {open: "Fuel"},
		"open tire info.EXE":                {open: "Tire Info"},
		"Open Fuel with Ctrl+F4.exe":        {open: "Fuel", key: "Ctrl+F4"},
		`D:\Open source\BlackBoxReader.exe`: {},
		"BlackBoxReader (1).exe":            {},
	} {
		args := fromName(file)
		if want.open == "" {
			if args != nil {
				t.Errorf("%s: %q", file, args)
			}
			continue
		}
		if got, err := parse(args); err != nil || !reflect.DeepEqual(got, want) {
			t.Errorf("%s: %+v, %v", file, got, err)
		}
	}
}

// game opens a box when its key is pressed, and closes it when it's pressed again, like iRacing.
type game struct {
	open, box string
	err       error
	presses   int
	slow      int // looks before a change shows
	shown     string
}

func (g *game) once() (string, error) {
	if g.slow > 0 {
		g.slow--
	} else {
		g.shown = g.open
	}
	return g.shown, g.err
}
func (g *game) rest(time.Duration) {}
func (g *game) press(string) error {
	if g.presses++; g.open == g.box {
		g.open = "None"
	} else {
		g.open = g.box
	}
	g.slow = 3
	return nil
}

func TestOpenBox(t *testing.T) {
	for _, before := range []string{"None", "Tires", "Fuel"} {
		g := &game{open: before, box: "Fuel"}
		want := 1
		if before == "Fuel" {
			want = 0
		}
		for range 3 { // however often the button is pushed, Fuel stays open
			if _, err := openBox(g, "Fuel", "F4"); err != nil || g.open != "Fuel" || g.presses != want {
				t.Errorf("from %s: %s open, %d presses, %v", before, g.open, g.presses, err)
			}
		}
	}
	g := &game{open: "Fuel", box: "Fuel", err: errors.New("covered")}
	if _, err := openBox(g, "Fuel", "F4"); err == nil || g.presses != 0 {
		t.Errorf("pressed %d keys without being able to see, %v", g.presses, err)
	}
	g = &game{open: "None", box: "Radio"}
	if _, err := openBox(g, "Fuel", "F4"); err == nil || g.presses != 1 {
		t.Errorf("the wrong key: %d presses, %v", g.presses, err)
	}
}
