package main

import (
	"archive/zip"
	"encoding/csv"
	"fmt"
	"image"
	"image/png"
	"io"
	"os"
	"path/filepath"
	"slices"
	"time"
)

// The newest looks are the ones somebody asks about, so the oldest make room for them.
var (
	maxPictures       = 3000 // about 15 MB
	maxLines    int64 = 2e6  // bytes of log.csv, before it starts a new one and keeps this one as log-old.csv
)

// diary keeps what was read, with a small picture of the title each time, so a wrong answer can be looked into. The
// pictures only ever show the title's own strip of the screen.
type diary struct {
	dir      string
	pictures int
}

// add writes one line. With a picture it can be checked later.
func (d *diary) add(now time.Time, what string, r reading, look float64, strip *image.RGBA) error {
	if err := os.MkdirAll(d.dir, 0o755); err != nil {
		return err
	}
	pic := ""
	if strip != nil {
		if d.pictures >= maxPictures {
			d.pictures = makeRoom(d.dir)
		}
		pic = now.Format("0102-150405.000") + ".png"
		f, err := os.Create(filepath.Join(d.dir, pic))
		if err != nil {
			return err
		}
		err = png.Encode(f, strip)
		if e := f.Close(); err == nil {
			err = e
		}
		if err != nil {
			return err
		}
		d.pictures++
	}
	file := filepath.Join(d.dir, "log.csv")
	if was, err := os.Stat(file); err == nil && was.Size() > maxLines {
		os.Rename(file, filepath.Join(d.dir, "log-old.csv")) // if it can't, this one just grows
	}
	_, gone := os.Stat(file)
	f, err := os.OpenFile(file, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	defer f.Close()
	w := csv.NewWriter(f)
	if gone != nil {
		w.Write([]string{"time", "what", "read", "match", "second", "second match", "look ms", "picture"})
	}
	name := r.name
	if name == "" {
		name = "None"
	}
	w.Write([]string{now.Format("2006-01-02 15:04:05.000"), what, name, fmt.Sprintf("%.3f", r.score), r.second, fmt.Sprintf("%.3f", r.secondScore), fmt.Sprintf("%.2f", look), pic})
	w.Flush()
	return w.Error()
}

// makeRoom deletes the oldest pictures, a tenth of them more than it has to so it's rarely needed, and says how many are left.
func makeRoom(dir string) int {
	type picture struct {
		name string
		when time.Time
	}
	files, _ := os.ReadDir(dir)
	var all []picture
	for _, f := range files {
		if filepath.Ext(f.Name()) != ".png" {
			continue
		}
		if i, err := f.Info(); err == nil {
			all = append(all, picture{f.Name(), i.ModTime()})
		}
	}
	slices.SortFunc(all, func(a, b picture) int { return a.when.Compare(b.when) }) // the names have no year
	left := len(all)
	for _, p := range all[:max(0, len(all)-maxPictures*9/10)] {
		if os.Remove(filepath.Join(dir, p.name)) == nil {
			left--
		}
	}
	return left
}

// pack puts the log and its pictures in one file to send.
func (d *diary) pack(to string) (err error) {
	files, err := os.ReadDir(d.dir)
	if err != nil {
		return err
	}
	out, err := os.Create(to)
	if err != nil {
		return err
	}
	defer func() {
		if e := out.Close(); err == nil {
			err = e
		}
	}()
	z := zip.NewWriter(out)
	for _, f := range files {
		in, err := os.Open(filepath.Join(d.dir, f.Name()))
		if err != nil {
			return err
		}
		w, err := z.Create(f.Name())
		if err == nil {
			_, err = io.Copy(w, in)
		}
		in.Close()
		if err != nil {
			return err
		}
	}
	return z.Close()
}
