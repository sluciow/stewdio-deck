package main

import (
	"fmt"
	"image"
	"time"

	"github.com/sluciow/stewdio-deck/stewdio-deck/black-box-reader/ui"
	"golang.org/x/image/draw"
)

// state is what the window shows.
type state struct {
	looked  bool // Look now was pressed
	r       reading
	strip   *image.RGBA // what it read
	took    time.Duration
	problem string // why it couldn't tell
	note    string // what the last button in the window did
	push    string // what the last Stream Deck button did

	keys    bool // the Keys page is open
	binds   binds
	setting string // the box that's waiting for a key, or empty
}

const (
	viewW, viewH = 440, 484
	btnLook      = iota
	btnSave
	btnDeck
	btnKeys
	btnDone
	btnUsual
	btnKey  = 100 // and the box's number
	btnRole = 200
)

type button struct {
	id         int
	x, y, w, h float64
	label      string
}

func buttons(s state) []button {
	if s.keys {
		out := []button{{btnUsual, 16, 440, 250, 32, "Use iRacing's usual keys"}, {btnDone, 276, 440, 148, 32, "Done"}}
		for i, t := range titles {
			label, y := s.binds.of(t.name), 62+float64(i)*30
			if s.setting == t.name {
				label = "Press a key…"
			}
			out = append(out, button{btnKey + i, 178, y, 164, 26, label}, button{btnRole + i, 350, y, 74, 26, "SimHub"})
		}
		return out
	}
	return []button{
		{btnLook, 16, 372, 260, 34, "Look now"},
		{btnSave, 286, 372, 138, 34, "Save log to send"},
		{btnKeys, 16, 414, 116, 34, "Keys"},
		{btnDeck, 142, 414, 282, 34, "Make Stream Deck buttons"},
	}
}

func view(c *ui.Canvas, s state) {
	th := ui.Dark
	c.Clear(th.Paper)
	defer func() {
		for _, b := range buttons(s) {
			col, ink := th.Sel, th.Ink
			if s.keys && b.id >= btnKey && b.id < btnRole && titles[b.id-btnKey].name == s.setting {
				col, ink = th.Orange, th.OnOrange
			}
			label := c.Fit(ui.Strong, 13, b.w-12, b.label)
			c.Box(b.x, b.y, b.w, b.h, 8, col)
			c.Write(ui.Strong, 13, ink, b.x+(b.w-c.Width(ui.Strong, 13, label))/2, b.y, b.h, label)
		}
	}()
	if s.keys {
		viewKeys(c, s)
		return
	}
	big, col := "None", th.Ink2
	switch {
	case !s.looked:
		big = "Ready"
	case s.problem != "":
		big = "Can't tell"
	case s.r.name != "":
		big, col = s.r.name, th.Mustard
	}
	c.Write(ui.Text, 14, th.Ink2, 16, 12, 20, "Black box")
	px := 52.0
	for px > 20 && c.Width(ui.Title, px, big) > viewW-32 {
		px -= 2
	}
	c.Write(ui.Title, px, col, 16, 34, 70, big)

	y := 108.0
	about := "No black box is open."
	switch {
	case !s.looked:
		about = "It only looks at the screen when you use one of your buttons. To try it, open a black box in iRacing and press Look now."
	case s.problem != "":
		about = s.problem
	case s.r.name != "":
		about = fmt.Sprintf("%.0f%% match. Next closest: %s at %.0f%%.", s.r.score*100, orNone(s.r.second), s.r.secondScore*100)
	}
	for i, l := range c.Wrap(ui.Text, 14, viewW-32, about) {
		c.Write(ui.Text, 14, th.Ink, 16, y+float64(i)*20, 20, l)
	}

	c.Write(ui.Strong, 13, th.Ink2, 16, 172, 18, "What it read")
	c.Box(16, 194, viewW-32, 56, 6, th.Rail)
	if s.strip != nil {
		w, h := float64(s.strip.Rect.Dx()), float64(s.strip.Rect.Dy())
		by := min((viewW-48)/w, 44/h)
		p := func(v float64) int { return int(v * c.Scale) }
		draw.BiLinear.Scale(c.Img, image.Rect(p(24), p(222-h*by/2), p(24+w*by), p(222+h*by/2)), s.strip, s.strip.Rect, draw.Src, nil)
	}

	note := s.note
	if note == "" {
		note = s.push
	}
	if s.looked {
		c.Write(ui.Text, 13, th.Ink2, 16, 260, 18, fmt.Sprintf("That look took %d ms.", s.took.Milliseconds()))
	}
	for i, l := range c.Wrap(ui.Text, 13, viewW-32, note) {
		if i < 3 {
			c.Write(ui.Text, 13, th.Link, 16, 290+float64(i)*18, 18, l)
		}
	}
}

func viewKeys(c *ui.Canvas, s state) {
	th := ui.Dark
	c.Write(ui.Title, 22, th.Ink, 16, 6, 30, "Keys")
	c.Write(ui.Text, 13, th.Ink2, 16, 36, 20, "Click a key to change it, or SimHub to pick a Control Mapper role.")
	for i, t := range titles {
		c.Write(ui.Text, 14, th.Ink, 16, 62+float64(i)*30, 26, t.name)
	}
	for i, l := range c.Wrap(ui.Text, 13, viewW-32, s.note) {
		if i < 2 {
			c.Write(ui.Text, 13, th.Link, 16, 396+float64(i)*18, 18, l)
		}
	}
}

func orNone(s string) string {
	if s == "" {
		return "None"
	}
	return s
}
