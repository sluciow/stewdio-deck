package main

import (
	"bytes"
	"encoding/json"
	"image"
	"image/draw"
	"image/png"
	"os"
	"path/filepath"
	"time"
)

// push is what one push of a button read and did. The button is a program of its own that's gone a moment later, so it
// leaves this for the window.
type push struct {
	When        time.Time
	Did         string // or why it did nothing
	Problem     string // why it couldn't read, if it couldn't
	Box         string
	Score       float64
	Second      string
	SecondScore float64
	Took        time.Duration
	Picture     []byte // a PNG
}

func newPush(when time.Time, did string, l lastLook) push {
	p := push{When: when, Did: did, Problem: l.problem, Box: l.r.name, Score: l.r.score, Second: l.r.second, SecondScore: l.r.secondScore, Took: l.took}
	if l.img != nil {
		var b bytes.Buffer
		if png.Encode(&b, l.img) == nil {
			p.Picture = b.Bytes()
		}
	}
	return p
}

// lastLook is what the latest look at the screen gave.
type lastLook struct {
	r       reading
	img     *image.RGBA
	took    time.Duration
	problem string
}

func (p push) save(home string) error {
	b, err := json.Marshal(p)
	if err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(home, "last.json"), b, 0o644)
}

func loadPush(home string) (p push, ok bool) {
	b, err := os.ReadFile(filepath.Join(home, "last.json"))
	return p, err == nil && json.Unmarshal(b, &p) == nil && !p.When.IsZero()
}

// show puts it in the window.
func (p push) show(s *state) {
	s.looked, s.problem, s.took, s.strip = true, p.Problem, p.Took, nil
	s.r = reading{name: p.Box, score: p.Score, second: p.Second, secondScore: p.SecondScore}
	s.push = "Last button push, " + p.When.Local().Format("3:04:05 PM") + ": " + p.Did
	if img, err := png.Decode(bytes.NewReader(p.Picture)); err == nil {
		s.strip = image.NewRGBA(img.Bounds())
		draw.Draw(s.strip, s.strip.Rect, img, img.Bounds().Min, draw.Src)
	}
}
