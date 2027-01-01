package main

import (
	"os"
	"testing"
)

func TestKeyNames(t *testing.T) {
	none := func(int) bool { return false }
	n := 0
	for vk := range 256 {
		name := keyName(vk, none)
		if name == "" {
			continue
		}
		n++
		if c, err := parseKey(name); err != nil || c.key != vk || len(c.hold) > 0 {
			t.Errorf("%#x is called %q, which reads back as %+v, %v", vk, name, c, err)
		}
	}
	if n < 80 {
		t.Errorf("only %d keys have a name", n)
	}
	all := keyName(0xBD, func(int) bool { return true })
	if c, err := parseKey(all); all != "Ctrl+Shift+Alt+-" || err != nil || c.key != 0xBD || len(c.hold) != 3 {
		t.Errorf("%q reads back as %+v, %v", all, c, err)
	}
}

func TestBinds(t *testing.T) {
	home := t.TempDir()
	if got := loadBinds(home).of("Fuel"); got != "F4" {
		t.Errorf("with nothing saved, Fuel is on %q", got)
	}
	if err := (binds{"Fuel": "Ctrl+F5"}).save(home); err != nil {
		t.Fatal(err)
	}
	b := loadBinds(home)
	if b.of("Fuel") != "Ctrl+F5" || b.of("Tires") != "F5" || b.sharedWith("Fuel") != "" {
		t.Errorf("got %v", b)
	}
	b["Fuel"] = "F5"
	if got := b.sharedWith("Fuel"); got != "Tires" {
		t.Errorf("Fuel on F5 is shared with %q", got)
	}
	os.WriteFile(bindsFile(home), []byte(`{"Fuel":"Banana","Nonsense":"F1","Tires":"F13","Radio":"SimHub: Radio box","Weather":"SimHub: "}`), 0o644)
	if b := loadBinds(home); len(b) != 2 || b.of("Radio") != "SimHub: Radio box" || b.of("Tires") != "F13" || b.of("Fuel") != "F4" {
		t.Errorf("a damaged file gave %v", b)
	}
	os.WriteFile(bindsFile(home), []byte("{"), 0o644)
	if b := loadBinds(home); len(b) != 0 {
		t.Errorf("a broken file gave %v", b)
	}
}
