// Package ui draws the window: shapes and text, straight into a picture. It has no browser in it and
// nothing to do with Windows, so it's light on the PC and the tests can look at what it draws.
package ui

import (
	_ "embed"
	"image"
	"image/color"
	"math"
	"strings"

	"golang.org/x/image/draw"
	"golang.org/x/image/font"
	"golang.org/x/image/font/opentype"
	"golang.org/x/image/math/fixed"
	"golang.org/x/image/vector"
)

// Cut-down copies of Figtree and Rubik, under the SIL Open Font License (fonts/OFL.txt).
var (
	//go:embed fonts/text.ttf
	textTTF []byte
	//go:embed fonts/strong.ttf
	strongTTF []byte
	//go:embed fonts/title.ttf
	titleTTF []byte
)

// Font is one of the app's typefaces.
type Font int

const (
	Text   Font = iota // Figtree, for reading
	Strong             // Figtree, for labels and buttons
	Title              // Rubik, for headings
)

var fonts = [...]*opentype.Font{parse(textTTF), parse(strongTTF), parse(titleTTF)}

func parse(b []byte) *opentype.Font {
	f, err := opentype.Parse(b)
	if err != nil {
		panic(err) // the fonts are part of the app, and a test draws with each of them
	}
	return f
}

// Color is a color, with how solid it is.
type Color = color.NRGBA

// Theme is a set of colors.
type Theme struct {
	Dark                                    bool
	Paper, Rail, Surface, Ink, Ink2, Ink3   color.NRGBA
	Edge, EdgeStrong, Hover, Link, Bad, Sel color.NRGBA
	Lose, Gain                              color.NRGBA // time, in a debrief
	Orange, Mustard, OnOrange               color.NRGBA
}

func rgb(v uint32) color.NRGBA { return color.NRGBA{uint8(v >> 16), uint8(v >> 8), uint8(v), 255} }

// Fade is a color with some of what's behind it showing through.
func Fade(c color.NRGBA, a float64) color.NRGBA {
	c.A = uint8(float64(c.A)*a + .5)
	return c
}

// The two sets of colors.
var (
	Light = Theme{
		Paper: rgb(0xFBF5E0), Rail: rgb(0xF3EACD), Surface: rgb(0xFFFCF1), Ink: rgb(0x333333), Ink2: rgb(0x5C574F), Ink3: rgb(0x706A5F),
		Edge: Fade(rgb(0x333333), .13), EdgeStrong: Fade(rgb(0x333333), .3), Hover: Fade(rgb(0x333333), .05), Link: rgb(0xA84F08), Bad: rgb(0xB23A24), Lose: rgb(0xB23A24), Gain: rgb(0x2F6F8F),
		Sel: rgb(0xFFFCF1), Orange: rgb(0xF78B2D), Mustard: rgb(0xE8B931), OnOrange: rgb(0x2A241E),
	}
	Dark = Theme{
		Dark: true, Paper: rgb(0x1E1D1B), Rail: rgb(0x161513), Surface: rgb(0x272523), Ink: rgb(0xF3ECD6), Ink2: rgb(0xC2BAA8), Ink3: rgb(0xA39B8B),
		Edge: Fade(rgb(0xFBF5E0), .11), EdgeStrong: Fade(rgb(0xFBF5E0), .28), Hover: Fade(rgb(0xFBF5E0), .06), Link: rgb(0xF9A25A), Bad: rgb(0xF07A64), Lose: rgb(0xF07A64), Gain: rgb(0x7DB8D6),
		Sel: rgb(0x45413B), Orange: rgb(0xF78B2D), Mustard: rgb(0xE8B931), OnOrange: rgb(0x2A241E),
	}
)

type size struct {
	f Font
	n int // hundredths of a pixel
}

// Canvas draws into Img. Everything is measured in the same units whatever the screen's scaling is, and moved up by Top,
// which is how far the page has been scrolled.
type Canvas struct {
	Img   *image.RGBA
	Scale float64
	Top   float64

	faces map[size]font.Face
	ras   vector.Rasterizer
}

// Resize makes the picture w by h pixels, keeping it if it's already that size.
func (c *Canvas) Resize(w, h int) {
	if c.Img == nil || c.Img.Rect.Dx() != w || c.Img.Rect.Dy() != h {
		c.Img = image.NewRGBA(image.Rect(0, 0, max(w, 1), max(h, 1)))
	}
}

// Clear paints the whole picture one color.
func (c *Canvas) Clear(col color.Color) {
	draw.Draw(c.Img, c.Img.Rect, image.NewUniform(col), image.Point{}, draw.Src)
}

// Point is a place on the canvas.
type Point struct{ X, Y float64 }

// shape fills closed outlines. Ones drawn the opposite way round cut holes.
func (c *Canvas) shape(col color.NRGBA, outlines ...[]Point) {
	x0, y0, x1, y1 := math.Inf(1), math.Inf(1), math.Inf(-1), math.Inf(-1)
	for _, o := range outlines {
		for _, p := range o {
			x0, y0, x1, y1 = min(x0, p.X), min(y0, p.Y), max(x1, p.X), max(y1, p.Y)
		}
	}
	px := func(p Point) (float64, float64) { return p.X * c.Scale, (p.Y - c.Top) * c.Scale }
	l, t := px(Point{x0, y0})
	r, b := px(Point{x1, y1})
	box := image.Rect(int(math.Floor(l)), int(math.Floor(t)), int(math.Ceil(r)), int(math.Ceil(b)))
	if box.Empty() || !box.Overlaps(c.Img.Rect) || box.Dx() > 1<<14 || box.Dy() > 1<<14 {
		return
	}
	c.ras.Reset(box.Dx(), box.Dy())
	for _, o := range outlines {
		for i, p := range o {
			x, y := px(p)
			x, y = x-float64(box.Min.X), y-float64(box.Min.Y)
			if i == 0 {
				c.ras.MoveTo(float32(x), float32(y))
			} else {
				c.ras.LineTo(float32(x), float32(y))
			}
		}
		c.ras.ClosePath()
	}
	if box.In(c.Img.Rect) {
		c.ras.DrawOp = draw.Over
		c.ras.Draw(c.Img, box, image.NewUniform(col), image.Point{})
		return
	}
	// The rasterizer can't draw past the edge of a picture, so what's partly off it goes by way of a mask.
	mask := image.NewAlpha(image.Rect(0, 0, box.Dx(), box.Dy()))
	c.ras.DrawOp = draw.Src
	c.ras.Draw(mask, mask.Rect, image.Opaque, image.Point{})
	draw.DrawMask(c.Img, box, image.NewUniform(col), image.Point{}, mask, image.Point{}, draw.Over)
}

// Fill fills an outline.
func (c *Canvas) Fill(col color.NRGBA, pts ...Point) { c.shape(col, pts) }

func rounded(x, y, w, h, r float64) []Point {
	r = max(0, min(r, w/2, h/2))
	if r == 0 {
		return []Point{{x, y}, {x + w, y}, {x + w, y + h}, {x, y + h}}
	}
	const steps = 12
	var out []Point
	for i, at := range []Point{{x + w - r, y + r}, {x + w - r, y + h - r}, {x + r, y + h - r}, {x + r, y + r}} {
		for s := 0; s <= steps; s++ {
			a := (float64(i-1) + float64(s)/steps) * math.Pi / 2
			out = append(out, Point{at.X + r*math.Cos(a), at.Y + r*math.Sin(a)})
		}
	}
	return out
}

func backwards(p []Point) []Point {
	out := make([]Point, len(p))
	for i := range p {
		out[len(p)-1-i] = p[i]
	}
	return out
}

// Box fills a rectangle with rounded corners.
func (c *Canvas) Box(x, y, w, h, r float64, col color.NRGBA) { c.shape(col, rounded(x, y, w, h, r)) }

// Outline draws the edge of a rounded rectangle, inside it.
func (c *Canvas) Outline(x, y, w, h, r, thick float64, col color.NRGBA) {
	c.shape(col, rounded(x, y, w, h, r), backwards(rounded(x+thick, y+thick, w-2*thick, h-2*thick, r-thick)))
}

// Dot is a filled circle.
func (c *Canvas) Dot(x, y, r float64, col color.NRGBA) { c.Box(x-r, y-r, 2*r, 2*r, r, col) }

// Rule is a thin line across, kept sharp.
func (c *Canvas) Rule(x, y, w float64, col color.NRGBA) {
	thick := math.Max(1, math.Round(c.Scale)) / c.Scale
	y = math.Round((y-c.Top)*c.Scale)/c.Scale + c.Top
	c.Box(x, y, w, thick, 0, col)
}

// Line draws through the points, with round ends and corners.
func (c *Canvas) Line(thick float64, col color.NRGBA, pts ...Point) {
	var all [][]Point
	for i, p := range pts {
		all = append(all, rounded(p.X-thick/2, p.Y-thick/2, thick, thick, thick/2))
		if i == 0 {
			continue
		}
		q := pts[i-1]
		dx, dy := p.X-q.X, p.Y-q.Y
		n := math.Hypot(dx, dy)
		if n == 0 {
			continue
		}
		nx, ny := -dy/n*thick/2, dx/n*thick/2
		all = append(all, []Point{{q.X - nx, q.Y - ny}, {p.X - nx, p.Y - ny}, {p.X + nx, p.Y + ny}, {q.X + nx, q.Y + ny}})
	}
	if len(all) > 0 {
		c.shape(col, all...)
	}
}

// Dashes draws a broken line between two points.
func (c *Canvas) Dashes(thick, on, off float64, col color.NRGBA, a, b Point) {
	n := math.Hypot(b.X-a.X, b.Y-a.Y)
	if n == 0 {
		return
	}
	at := func(d float64) Point { return Point{a.X + (b.X-a.X)*d/n, a.Y + (b.Y-a.Y)*d/n} }
	for d := 0.0; d < n; d += on + off {
		c.Line(thick, col, at(d), at(min(d+on, n)))
	}
}

func (c *Canvas) face(f Font, px float64) font.Face {
	k := size{f, int(math.Round(px * c.Scale * 100))}
	if c.faces == nil {
		c.faces = map[size]font.Face{}
	}
	if c.faces[k] == nil {
		face, err := opentype.NewFace(fonts[f], &opentype.FaceOptions{Size: float64(k.n) / 100, DPI: 72, Hinting: font.HintingNone})
		if err != nil {
			panic(err) // only for a size that isn't a number
		}
		c.faces[k] = face
	}
	return c.faces[k]
}

// Width is how wide a line of text comes out.
func (c *Canvas) Width(f Font, px float64, s string) float64 {
	return float64(font.MeasureString(c.face(f, px), s)) / 64 / c.Scale
}

// Write draws one line of text, centered up and down in a line of the given height. It returns where the text ends.
func (c *Canvas) Write(f Font, px float64, col color.NRGBA, x, y, height float64, s string) float64 {
	face := c.face(f, px)
	if top := (y - c.Top) * c.Scale; top > float64(c.Img.Rect.Dy()) || top+height*c.Scale < 0 {
		return x + c.Width(f, px, s)
	}
	m := face.Metrics()
	up, down := float64(m.Ascent)/64, float64(m.Descent)/64
	base := math.Round((y-c.Top)*c.Scale + (height*c.Scale-up-down)/2 + up)
	d := font.Drawer{Dst: c.Img, Src: image.NewUniform(col), Face: face, Dot: fixed.Point26_6{X: fixed.Int26_6(x*c.Scale*64 + .5), Y: fixed.Int26_6(base * 64)}}
	d.DrawString(s)
	return float64(d.Dot.X) / 64 / c.Scale
}

// Wrap breaks text into lines no wider than this. A word that's wider still is broken up.
func (c *Canvas) Wrap(f Font, px, width float64, s string) []string {
	var lines []string
	line := ""
	for _, word := range strings.Fields(s) {
		for {
			next := word
			if line != "" {
				next = line + " " + word
			}
			if c.Width(f, px, next) <= width {
				line = next
				break
			}
			if line != "" {
				lines, line = append(lines, line), ""
				continue
			}
			r := []rune(word)
			n := 1
			for n < len(r) && c.Width(f, px, string(r[:n+1])) <= width {
				n++
			}
			if n == len(r) { // one letter, and even that doesn't fit
				line = word
				break
			}
			lines, word = append(lines, string(r[:n])), string(r[n:])
		}
	}
	return append(lines, line)
}

// Fit shortens a line so it's no wider than this.
func (c *Canvas) Fit(f Font, px, width float64, s string) string {
	if c.Width(f, px, s) <= width {
		return s
	}
	r := []rune(s)
	for len(r) > 0 && c.Width(f, px, string(r)+"…") > width {
		r = r[:len(r)-1]
	}
	return strings.TrimRight(string(r), " ") + "…"
}
