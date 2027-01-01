package main

import (
	"os"
	"path/filepath"
	"strings"
)

const deckFolder = "Stream Deck"

// homeOf is the folder the program is in, where it keeps everything. The Stream Deck buttons are one folder further in.
func homeOf(exe string) string {
	dir := filepath.Dir(exe)
	if fromName(exe) != nil && strings.EqualFold(filepath.Base(dir), deckFolder) {
		return filepath.Dir(dir)
	}
	return dir
}

// bringOver copies the keys and the box's place from where versions before 0.7 kept them, if there are none here yet.
func bringOver(home string) {
	user, err := os.UserHomeDir()
	if err != nil {
		return
	}
	for _, name := range []string{"keys.json", "place.json"} {
		to := filepath.Join(home, name)
		if _, err := os.Stat(to); err == nil {
			continue
		}
		if b, err := os.ReadFile(filepath.Join(user, "BlackBoxReader", name)); err == nil {
			os.WriteFile(to, b, 0o644)
		}
	}
}
