package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

// iRacing's usual key for each box.
var usualKeys = map[string]string{
	"Lap Timing": "F1", "Standings": "F2", "Relative": "F3", "Fuel": "F4", "Tires": "F5", "Tire Info": "F6",
	"Pit-Stop Adjustments": "F7", "In-Car Adjustments": "F8", "Quick Settings": "F9", "Radio": "F10", "Weather": "F11",
}

// binds is the key, or SimHub role, set in the app for each box, by the box's name.
type binds map[string]string

// of is the key set for the box, or iRacing's usual key.
func (b binds) of(box string) string {
	if x, ok := b[box]; ok {
		return x
	}
	return usualKeys[box]
}

// sharedWith is another box on the same key, or nothing.
func (b binds) sharedWith(box string) string {
	for _, t := range titles {
		if t.name != box && b.of(t.name) == b.of(box) {
			return t.name
		}
	}
	return ""
}

func bindsFile(home string) string { return filepath.Join(home, "keys.json") }

// loadBinds leaves out anything it can't use, so a damaged file only means the usual keys.
func loadBinds(home string) binds {
	var got binds
	if data, err := os.ReadFile(bindsFile(home)); err != nil || json.Unmarshal(data, &got) != nil {
		return binds{}
	}
	out := binds{}
	for box, key := range got {
		if _, known := usualKeys[box]; !known {
			continue
		}
		if usable(key) != nil {
			continue
		}
		out[box] = key
	}
	return out
}

func (b binds) save(home string) error {
	data, err := json.MarshalIndent(b, "", "  ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(home, 0o755); err != nil {
		return err
	}
	return os.WriteFile(bindsFile(home), data, 0o644)
}

// chord is a key with whatever is held down with it, as Windows numbers them.
type chord struct {
	hold []int
	key  int
}

var holds = []struct {
	name string
	vk   int
}{{"Ctrl", 0x11}, {"Shift", 0x10}, {"Alt", 0x12}}

// Keys with names of their own. The signs are where a US keyboard has them.
var named = map[string]int{
	"Backspace": 0x08, "Tab": 0x09, "Enter": 0x0D, "Space": 0x20, "PgUp": 0x21, "PgDn": 0x22, "End": 0x23,
	"Home": 0x24, "Left": 0x25, "Up": 0x26, "Right": 0x27, "Down": 0x28, "Insert": 0x2D, "Delete": 0x2E, "ScrollLock": 0x91,
	"Num0": 0x60, "Num1": 0x61, "Num2": 0x62, "Num3": 0x63, "Num4": 0x64, "Num5": 0x65, "Num6": 0x66, "Num7": 0x67,
	"Num8": 0x68, "Num9": 0x69, "NumStar": 0x6A, "NumPlus": 0x6B, "NumMinus": 0x6D, "NumDot": 0x6E, "NumSlash": 0x6F,
	";": 0xBA, "=": 0xBB, ",": 0xBC, "-": 0xBD, ".": 0xBE, "/": 0xBF, "`": 0xC0, "[": 0xDB, `\`: 0xDC, "]": 0xDD, "'": 0xDE,
}

// extended says if Windows needs telling that it's not the number pad's key of the same place.
func extended(vk int) bool { return vk >= 0x21 && vk <= 0x28 || vk == 0x2D || vk == 0x2E || vk == 0x6F }

// keyName is what parseKey reads back. It's empty for a key that can't be used.
func keyName(vk int, held func(vk int) bool) string {
	name := ""
	switch {
	case vk >= '0' && vk <= '9', vk >= 'A' && vk <= 'Z':
		name = string(rune(vk))
	case vk >= 0x70 && vk <= 0x87:
		name = fmt.Sprint("F", vk-0x6F)
	default:
		for n, k := range named {
			if k == vk {
				name = n
			}
		}
	}
	if name == "" {
		return ""
	}
	for _, h := range slices.Backward(holds) {
		if held(h.vk) {
			name = h.name + "+" + name
		}
	}
	return name
}

// usable says what's wrong with a key or a role, if anything.
func usable(key string) error {
	if _, is := roleIn(key); is {
		return nil
	}
	_, err := parseKey(key)
	return err
}

func parseKey(s string) (c chord, err error) {
	parts := strings.Split(strings.ReplaceAll(s, " ", ""), "+")
	for _, p := range parts[:len(parts)-1] {
		i := slices.IndexFunc(holds, func(h struct {
			name string
			vk   int
		}) bool {
			return strings.EqualFold(h.name, p)
		})
		if i < 0 {
			return c, fmt.Errorf("%q can't be held with a key. Use Ctrl, Shift or Alt.", p)
		}
		c.hold = append(c.hold, holds[i].vk)
	}
	last := strings.ToUpper(parts[len(parts)-1])
	var n int
	if len(last) == 1 && (last[0] >= 'A' && last[0] <= 'Z' || last[0] >= '0' && last[0] <= '9') {
		c.key = int(last[0])
	} else if _, e := fmt.Sscanf(last+" ", "F%d ", &n); e == nil && n >= 1 && n <= 24 && fmt.Sprint("F", n) == last {
		c.key = 0x6F + n
	}
	for name, vk := range named {
		if strings.EqualFold(name, last) {
			c.key = vk
		}
	}
	if c.key == 0 {
		return c, fmt.Errorf("%q isn't a key it knows. Use F1 to F24, a letter or a number, or set it on the Keys page.", s)
	}
	return c, nil
}
