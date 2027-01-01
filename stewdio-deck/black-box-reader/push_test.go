package main

import (
	"image"
	"strings"
	"testing"
	"time"
)

func TestPush(t *testing.T) {
	home := t.TempDir()
	if _, ok := loadPush(home); ok {
		t.Error("there was no push yet")
	}
	l := lastLook{r: reading{name: "Fuel", score: .99, second: "Tires", secondScore: .5}, img: image.NewRGBA(image.Rect(0, 0, 30, 10)), took: time.Millisecond}
	l.img.Pix[0], l.img.Pix[3] = 200, 255
	if err := newPush(time.Now(), "Opened Fuel.", l).save(home); err != nil {
		t.Fatal(err)
	}
	p, ok := loadPush(home)
	var s state
	p.show(&s)
	if !ok || !s.looked || s.r != l.r || s.strip == nil || s.strip.Pix[0] != 200 || !strings.HasSuffix(s.push, ": Opened Fuel.") {
		t.Errorf("%v, %+v", ok, s)
	}
	newPush(time.Now(), "Pressed nothing: iRacing isn't running", lastLook{problem: "iRacing isn't running."}).save(home)
	p, _ = loadPush(home)
	if p.show(&s); s.strip != nil || s.r.name != "" || s.problem == "" {
		t.Errorf("a push that couldn't read shows %+v", s)
	}
}
