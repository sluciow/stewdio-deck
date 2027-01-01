package main

import (
	"archive/zip"
	"image/png"
	"os"
	"path/filepath"
	"testing"
	"time"

	"math/rand"

	"github.com/sluciow/stewdio-deck/stewdio-deck/black-box-reader/ui"
)

// BLACKBOX_VIEW is a folder to save pictures of the window in.
func TestView(t *testing.T) {
	r := rand.New(rand.NewSource(1))
	p := place{20, 20, 1}
	strip := crop(paint(300, 60, 20, 20, 6, 1, 0, .2, scenes["track"], r), p.strip())
	fuel := crop(paint(300, 60, 20, 20, 3, 1, 0, .2, scenes["track"], r), p.strip())
	for name, s := range map[string]state{
		"ready":   {},
		"readme":  {looked: true, r: reading{name: "Fuel", score: .99, second: "Tires", secondScore: .53}, strip: fuel, took: 9 * time.Millisecond, push: "Last button push, 2:43:05 PM: Opened Fuel."},
		"open":    {looked: true, r: reading{name: titles[6].name, score: .98, second: "In-Car Adjustments", secondScore: .8}, strip: strip, took: 120 * time.Millisecond, note: "Made one file for each black box. Their folder is open. On the Stream Deck, add an Open action and choose the file."},
		"none":    {looked: true},
		"keys":    {keys: true, binds: binds{"Tires": "SimHub: Tires", "Weather": "Ctrl+Shift+NumMinus"}, setting: "Fuel", note: "Press the key for Fuel, with Ctrl, Shift or Alt if you like. Esc leaves it as it was."},
		"covered": {looked: true, problem: "Another window is in front of iRacing. The black box can only be found where iRacing shows, so click iRacing first."},
	} {
		c := ui.Canvas{Scale: 2}
		c.Resize(viewW*2, viewH*2)
		view(&c, s)
		if dir := os.Getenv("BLACKBOX_VIEW"); dir != "" {
			f, err := os.Create(filepath.Join(dir, name+".png"))
			if err != nil {
				t.Fatal(err)
			}
			png.Encode(f, c.Img)
			f.Close()
		}
	}
	page := buttons(state{keys: true})
	for i, b := range page {
		if b.x < 0 || b.x+b.w > viewW || b.y+b.h > viewH {
			t.Errorf("%+v is off the window", b)
		}
		for _, o := range page[:i] {
			if b.x < o.x+o.w && o.x < b.x+b.w && b.y < o.y+o.h && o.y < b.y+b.h {
				t.Errorf("%q and %q overlap", b.label, o.label)
			}
		}
	}
	for _, b := range buttons(state{}) {
		if b.id != btnLook && b.id != btnSave && b.id != btnDeck && b.id != btnKeys || b.x+b.w > viewW || b.y+b.h > viewH {
			t.Errorf("%+v", b)
		}
	}
}

func TestDiary(t *testing.T) {
	d := diary{dir: filepath.Join(t.TempDir(), "log")}
	strip := crop(paint(60, 30, 5, 5, 3, 1, 0, .2, scenes["track"], rand.New(rand.NewSource(1))), place{5, 5, 1}.strip())
	now := time.Date(2026, 12, 29, 10, 0, 0, 0, time.UTC)
	if err := d.add(now, "change", reading{name: "Fuel", score: .99}, .5, strip); err != nil {
		t.Fatal(err)
	}
	if err := d.add(now.Add(time.Second), "change", reading{}, .5, nil); err != nil {
		t.Fatal(err)
	}
	to := filepath.Join(t.TempDir(), "send.zip")
	if err := d.pack(to); err != nil {
		t.Fatal(err)
	}
	z, err := zip.OpenReader(to)
	if err != nil {
		t.Fatal(err)
	}
	defer z.Close()
	if len(z.File) != 2 {
		t.Errorf("%d files in the zip", len(z.File))
	}
}
