package main

import (
	"fmt"
	"image"
	"image/color"
	"image/png"
	"math"
	"math/rand"
	"os"
	"path/filepath"
	"testing"

	"golang.org/x/image/draw"
)

// scene is something that could be behind the box.
type scene func(x, y int, r *rand.Rand) (float64, float64, float64)

func flat(r, g, b float64) scene {
	return func(int, int, *rand.Rand) (float64, float64, float64) { return r, g, b }
}

var scenes = map[string]scene{
	"night":     flat(3, 3, 6),
	"track":     flat(95, 95, 98),
	"white sky": flat(255, 255, 255),
	"blue sky":  flat(120, 170, 235),
	"grass": func(x, y int, r *rand.Rand) (float64, float64, float64) {
		n := r.Float64() * 60
		return 70 + n, 110 + n, 30 + n/2
	},
	"yellow car": flat(255, 215, 0),
	"low sun":    flat(255, 190, 90),
	"yellow bars": func(x, y int, r *rand.Rand) (float64, float64, float64) {
		v := float64((x/9+y/7)%2) * 255
		return v, v * .85, 0
	},
	"curb": func(x, y int, r *rand.Rand) (float64, float64, float64) {
		if y*4 < 110-x {
			return 240, 180, 60
		}
		return 175, 165, 145
	},
	"noise": func(x, y int, r *rand.Rand) (float64, float64, float64) {
		return r.Float64() * 255, r.Float64() * 255, r.Float64() * 255
	},
}

// paint draws a box's title the way iRacing does over a scene. In the real pictures about a fifth of what's behind the box
// shows through. through makes it more see-through than that, and t < 0 leaves the box out.
func paint(w, h, x0, y0, t int, scale, dx, through float64, back scene, r *rand.Rand) *image.RGBA {
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	var letters *plane
	if t >= 0 {
		m := titles[t].mask
		big := image.NewGray(image.Rect(0, 0, m.w+2, m.h+2))
		for i, v := range m.v {
			big.Pix[(i/m.w+1)*big.Stride+i%m.w+1] = uint8(v * 255)
		}
		dst := image.NewGray(img.Rect)
		draw.BiLinear.Transform(dst, [6]float64{scale, 0, float64(x0) + dx - scale, 0, scale, float64(y0) + dx - scale}, big, big.Rect, draw.Src, nil)
		letters = newPlane(w, h)
		for i, v := range dst.Pix {
			letters.v[i] = float32(v) / 255
		}
	}
	for y := range h {
		for x := range w {
			cr, cg, cb := back(x, y, r)
			if letters != nil {
				a := float64(letters.v[y*w+x])
				mix := func(c, panel, ink float64) float64 { return (c*through+panel*(1-through)/.8)*(1-a) + ink*a }
				cr, cg, cb = mix(cr, 32, 255), mix(cg, 32, 204), mix(cb, 38, 30)
			}
			img.SetRGBA(x, y, color.RGBA{uint8(min(cr, 255)), uint8(min(cg, 255)), uint8(min(cb, 255)), 255})
		}
	}
	return img
}

func TestEveryTitleOverEveryScene(t *testing.T) {
	for name, back := range scenes {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			everyTitle(t, name, back)
		})
	}
}

func everyTitle(t *testing.T, name string, back scene) {
	r := rand.New(rand.NewSource(1))
	worst, closest := 1.0, 1.0
	for _, scale := range []float64{.75, 1, 1.25, 1.5, 2} {
		p := place{20, 20, scale}
		s := p.strip()
		for i := -1; i < len(titles); i++ {
			for _, dx := range []float64{0, .5} {
				img := paint(s.Max.X+5, s.Max.Y+5, p.X, p.Y, i, scale, dx, .2, back, r)
				got := read(yellow(crop(img, s)), scale)
				if i < 0 {
					if got.name != "" && !got.unsure {
						t.Errorf("%s at %v: no box read as %s (%.2f)", name, scale, got.name, got.score)
					}
					continue
				}
				if got.name != titles[i].name || got.unsure {
					t.Errorf("%s at %v: %s read as %q %.2f, then %s %.2f", name, scale, titles[i].name, got.name, got.score, got.second, got.secondScore)
				}
				worst, closest = min(worst, got.score), min(closest, got.score-got.secondScore)
			}
		}
	}
	t.Logf("worst match %.3f, closest second %.3f behind", worst, closest)
}

func TestMoreSeeThrough(t *testing.T) {
	t.Parallel()
	r := rand.New(rand.NewSource(2))
	for _, through := range []float64{.4, .6} {
		wrong, missed, all := 0, 0, 0
		for _, back := range scenes {
			for i := range titles {
				p := place{20, 20, 1}
				s := p.strip()
				got := read(yellow(crop(paint(s.Max.X, s.Max.Y, 20, 20, i, 1, .3, through, back, r), s)), 1)
				if all++; got.name == "" || got.unsure {
					missed++
				} else if got.name != titles[i].name {
					wrong++
				}
			}
		}
		t.Logf("%.0f%% see-through: %d wrong and %d not sure, of %d", through*100, wrong, missed, all)
		if wrong > 0 {
			t.Errorf("%d read as another box", wrong)
		}
	}
}

func TestFind(t *testing.T) {
	for _, scale := range []float64{.75, 1, 1.33, 2} {
		t.Run(fmt.Sprint(scale), func(t *testing.T) {
			t.Parallel()
			findAt(t, scale)
		})
	}
	for name, back := range scenes {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			if p, got, ok := find(paint(1280, 720, 0, 0, -1, 1, 0, .2, back, rand.New(rand.NewSource(3)))); ok {
				t.Errorf("found %s at %+v with no box open", got.name, p)
			}
		})
	}
}

func findAt(t *testing.T, scale float64) {
	r := rand.New(rand.NewSource(3))
	for i := range titles {
		img := paint(1280, 720, 733, 411, i, scale, 0, .2, scenes["track"], r)
		p, got, ok := find(img)
		if !ok || got.name != titles[i].name || abs(p.X-733) > 2 || abs(p.Y-411) > 2 || math.Abs(p.Scale-scale) > .05*scale {
			t.Errorf("%s at %v: found %q %.2f at %+v", titles[i].name, scale, got.name, got.score, p)
			continue
		}
		for k := range titles { // the place found with one title has to work for the rest
			other := paint(1120, 480, 733, 411, k, scale, 0, .2, scenes["grass"], r)
			if q := read(yellow(crop(other, p.strip())), p.Scale); q.name != titles[k].name || q.unsure {
				t.Errorf("found with %s at %v, then %s read as %q %.2f", titles[i].name, scale, titles[k].name, q.name, q.score)
			}
		}
	}
}

// The real pictures aren't in the repository. BLACKBOX_SHOTS is a folder of them, each named after its box.
func TestRealPictures(t *testing.T) {
	dir := os.Getenv("BLACKBOX_SHOTS")
	if dir == "" {
		t.Skip("no pictures")
	}
	for i := -1; i < len(titles); i++ {
		name := "none"
		if i >= 0 {
			name = titles[i].name
		}
		f, err := os.Open(filepath.Join(dir, name+".png"))
		if err != nil {
			t.Fatal(err)
		}
		src, err := png.Decode(f)
		f.Close()
		if err != nil {
			t.Fatal(err)
		}
		img := image.NewRGBA(src.Bounds())
		draw.Draw(img, img.Rect, src, image.Point{}, draw.Src)
		p, got, ok := find(img)
		if i < 0 {
			if ok {
				t.Errorf("found %s with no box open", got.name)
			}
			t.Logf("none: best %.2f", got.score)
			continue
		}
		q := read(yellow(crop(img, p.strip())), p.Scale)
		if !ok || q.name != name || q.unsure {
			t.Errorf("%s: found %q, read %q %.2f", name, got.name, q.name, q.score)
		}
		t.Logf("%-20s size %.2f, match %.3f, then %s %.3f", q.name, p.Scale, q.score, q.second, q.secondScore)
	}
}

func BenchmarkRead(b *testing.B) {
	p := place{20, 20, 1}
	img := crop(paint(300, 60, 20, 20, 3, 1, 0, .2, scenes["grass"], rand.New(rand.NewSource(1))), p.strip())
	for b.Loop() {
		read(yellow(img), 1)
	}
}

func abs(n int) int { return max(n, -n) }

// crop copies part of a picture. What's outside it is black.
func crop(img *image.RGBA, r image.Rectangle) *image.RGBA {
	out := image.NewRGBA(image.Rect(0, 0, r.Dx(), r.Dy()))
	draw.Draw(out, out.Rect, img, r.Min, draw.Src)
	return out
}

// Boxes with more in them are taller, so their titles are higher up.
func TestMovedTitle(t *testing.T) {
	t.Parallel()
	r := rand.New(rand.NewSource(4))
	for _, scale := range []float64{1, 1.5} {
		p := place{40, 500, scale}
		col := p.column().Intersect(image.Rect(0, 0, 400, 1000))
		for i, title := range titles {
			for _, by := range []int{-300, -31, -3, 3, 45} {
				img := crop(paint(400, 1000, p.X, p.Y+by, i, scale, 0, .2, scenes["track"], r), col)
				q, got, ok := follow(img, scale)
				if !ok || got.name != title.name || abs(q.Y+col.Min.Y-p.Y-by) > 1 {
					t.Errorf("%s moved %d at %v: found %q %.2f at %+v", title.name, by, scale, got.name, got.score, q)
				}
			}
		}
		for name, back := range scenes {
			if _, got, ok := follow(crop(paint(400, 1000, 0, 0, -1, 1, 0, .2, back, r), col), scale); ok {
				t.Errorf("%s: found %s with no box open", name, got.name)
			}
		}
	}
}

// BLACKBOX_STRIPS is a folder of pictures from the log that show scenery and no title.
func TestSceneryStrips(t *testing.T) {
	files, _ := filepath.Glob(filepath.Join(os.Getenv("BLACKBOX_STRIPS"), "*.png"))
	if os.Getenv("BLACKBOX_STRIPS") == "" {
		t.Skip("no pictures")
	}
	for _, file := range files {
		f, err := os.Open(file)
		if err != nil {
			t.Fatal(err)
		}
		src, err := png.Decode(f)
		f.Close()
		if err != nil {
			t.Fatal(err)
		}
		img := image.NewRGBA(src.Bounds())
		draw.Draw(img, img.Rect, src, image.Point{}, draw.Src)
		for scale := .4; scale < 1.1; scale += .02 {
			if got := read(yellow(img), scale); got.name != "" && !got.unsure {
				t.Errorf("%s at %.2f read as %s %.2f", filepath.Base(file), scale, got.name, got.score)
			}
		}
		if _, got, ok := find(img); ok {
			t.Errorf("%s: found %s", filepath.Base(file), got.name)
		}
	}
}

func BenchmarkFollow(b *testing.B) {
	p := place{40, 500, 1}
	img := crop(paint(400, 1000, 40, 460, 3, 1, 0, .2, scenes["grass"], rand.New(rand.NewSource(1))), p.column())
	for b.Loop() {
		follow(img, 1)
	}
}
