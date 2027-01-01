package main

import (
	"image"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestLogKeepsTheNewest(t *testing.T) {
	pictures, lines := maxPictures, maxLines
	defer func() { maxPictures, maxLines = pictures, lines }()
	maxPictures, maxLines = 10, 300
	d := diary{dir: t.TempDir()}
	start := time.Date(2026, 12, 31, 23, 59, 50, 0, time.UTC) // the names have no year, so the newest sort first
	name := func(i int) string {
		return filepath.Join(d.dir, start.Add(time.Duration(i)*time.Second).Format("0102-150405.000")+".png")
	}
	for i := range 25 {
		when := start.Add(time.Duration(i) * time.Second)
		if err := d.add(when, "looked", reading{}, 0, image.NewRGBA(image.Rect(0, 0, 2, 2))); err != nil {
			t.Fatal(err)
		}
		if err := os.Chtimes(name(i), when, when); err != nil {
			t.Fatal(err)
		}
	}
	left, _ := filepath.Glob(filepath.Join(d.dir, "*.png"))
	if len(left) > maxPictures || len(left) != d.pictures {
		t.Errorf("%d pictures are left, and it counts %d", len(left), d.pictures)
	}
	for i := 25 - len(left); i < 25; i++ {
		if _, err := os.Stat(name(i)); err != nil {
			t.Errorf("the newest pictures aren't all there: %v", err)
		}
	}
	for _, file := range []string{"log.csv", "log-old.csv"} {
		if i, err := os.Stat(filepath.Join(d.dir, file)); err != nil || i.Size() > maxLines+200 {
			t.Errorf("%s: %v, or too long", file, err)
		}
	}
}
