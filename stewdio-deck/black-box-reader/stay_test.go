package main

import (
	"errors"
	"slices"
	"strings"
	"testing"
	"time"
)

const many = -1 // looks, until it gives up

// slowGame shows a box only after a few looks.
type slowGame struct {
	open    string
	after   int // looks before it shows
	unknown bool
	err     error
	slow    int // whole looks before it shows
	nears   int
	onces   int
	kept    []bool // for each question, whether its pictures are kept
}

func (g *slowGame) once() (string, error) {
	if g.onces++; g.onces <= g.slow {
		return "None", nil
	}
	return g.open, g.err
}
func (g *slowGame) near() (string, bool) {
	if g.nears++; g.nears <= g.after {
		return "None", !g.unknown
	}
	return g.open, !g.unknown
}
func (g *slowGame) rest(d time.Duration) { time.Sleep(d) }
func (g *slowGame) pictures(keep bool)   { g.kept = append(g.kept, keep) }

func TestStay(t *testing.T) {
	for _, c := range []struct {
		name, ask, want string
		game            slowGame
		nears, onces    int
	}{
		{"reads", "read\n", "Fuel\n", slowGame{open: "Fuel"}, 0, 1},
		{"answers each question", "read\r\nread\r\n", "None\nNone\n", slowGame{open: "None"}, 0, 2},
		{"says why it can't tell", "read\n", "! iRacing isn't running\n", slowGame{err: errors.New("iRacing isn't running")}, 0, 1},
		{"waits for the box, without looking everywhere", "until Fuel\n", "Fuel\n", slowGame{open: "Fuel", after: 3}, 4, 0},
		{"gives up, and then looks everywhere", "until Pit-Stop Adjustments\n", "Fuel\n", slowGame{open: "Fuel"}, many, 1},
		{"looks everywhere when it doesn't know the place", "until Fuel\n", "Fuel\n", slowGame{open: "Fuel", unknown: true}, 1, 1},
		{"waits for the box when it doesn't know the place", "until Fuel\n", "Fuel\n", slowGame{open: "Fuel", unknown: true, slow: 3}, 4, 4},
		{"doesn't wait when it can't look", "until Fuel\n", "! a window is over it\n", slowGame{unknown: true, err: errors.New("a window is over it")}, 1, 1},
		{"doesn't know the question", "open Fuel\n", "! \"open Fuel\" isn't something it knows\n", slowGame{}, 0, 0},
	} {
		t.Run(c.name, func(t *testing.T) {
			var out strings.Builder
			gone := make(chan bool, 1)
			stay(strings.NewReader(c.ask), &out, &c.game, func() { gone <- true })
			if out.String() != c.want {
				t.Errorf("said %q, not %q", out.String(), c.want)
			}
			if c.nears != many && c.game.nears != c.nears || c.nears == many && c.game.nears < 5 || c.game.onces != c.onces {
				t.Errorf("%d quick looks and %d whole ones, not %d and %d", c.game.nears, c.game.onces, c.nears, c.onces)
			}
			if len(gone) != 1 {
				t.Error("didn't notice that the other program is gone")
			}
		})
	}
}

func TestStayKeepsPicturesOnlyWhenAsked(t *testing.T) {
	g := slowGame{open: "Fuel"}
	var out strings.Builder
	stay(strings.NewReader("read\nread with pictures\nuntil Fuel with pictures\nuntil Fuel\n"), &out, &g, func() {})
	if want := []bool{false, true, true, false}; !slices.Equal(g.kept, want) {
		t.Errorf("kept pictures for %v, not %v", g.kept, want)
	}
	if out.String() != "Fuel\nFuel\nFuel\nFuel\n" {
		t.Errorf("said %q", out.String())
	}
}
