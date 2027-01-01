package main

import (
	"path/filepath"
	"testing"
)

func TestHomeOf(t *testing.T) {
	root := filepath.Join("x", "Sim tools")
	for _, exe := range [][]string{{"BlackBoxReader.exe"}, {"Open Fuel.exe"}, {deckFolder, "Open Fuel.exe"}, {deckFolder, "Open Fuel with F13.exe"}} {
		if got := homeOf(filepath.Join(append([]string{root}, exe...)...)); got != root {
			t.Errorf("%q keeps its files in %q", exe, got)
		}
	}
	if in := filepath.Join(root, deckFolder); homeOf(filepath.Join(in, "BlackBoxReader.exe")) != in {
		t.Error("the program itself should use its own folder, whatever it's called")
	}
}
