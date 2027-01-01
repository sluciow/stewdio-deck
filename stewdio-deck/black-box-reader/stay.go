package main

import (
	"bufio"
	"errors"
	"fmt"
	"io"
	"strings"
	"time"
)

// errNotSure is for a title it can almost read, such as one that's still opening.
var errNotSure = errors.New("it isn't sure what's open")

// watcher is what it takes to answer another program. The tests have a made-up one.
type watcher interface {
	once() (string, error)
	near() (name string, known bool) // a quick look at the box's usual place alone, if that's known
	rest(time.Duration)
	pictures(keep bool) // whether the log gets a picture with each look
}

const withPictures = " with pictures"

const (
	between = 15 * time.Millisecond // between two looks for a box that's opening
	enough  = time.Second           // by then it isn't going to show

	betweenAll = 60 * time.Millisecond // the same when each look is over the whole window, which is more work
)

// stay answers another program for as long as that one runs, so it doesn't have to start this one for every look. Each
// line it gets is one question, with one line back. It looks at the screen only for a question.
//
//	read        which box is open
//	until Fuel  the same, but as soon as it's Fuel, or after a second
//
// A question that ends in " with pictures" also puts the title's picture in the log. Without that, only text is saved.
//
// An answer that starts with "! " is why it can't tell. gone is called as soon as the other program is.
func stay(in io.Reader, out io.Writer, w watcher, gone func()) {
	asked := make(chan string)
	go func() {
		defer close(asked)
		lines := bufio.NewScanner(in)
		for lines.Scan() {
			asked <- strings.TrimSpace(lines.Text())
		}
		gone()
	}()
	for q := range asked {
		q, keep := strings.CutSuffix(q, withPictures)
		w.pictures(keep)
		say, err := answer(q, w)
		if err != nil {
			say = "! " + strings.ReplaceAll(err.Error(), "\n", " ")
		}
		fmt.Fprintln(out, say)
	}
}

func answer(q string, w watcher) (string, error) {
	if q == "read" {
		return w.once()
	}
	box, ok := strings.CutPrefix(q, "until ")
	if !ok {
		return "", fmt.Errorf("%q isn't something it knows", q)
	}
	want, err := boxNamed(box)
	if err != nil {
		return "", err
	}
	return until(w, want)
}

// until looks at the box's usual place until want shows there, and everywhere if it never does. It also looks everywhere
// while it doesn't know the place, because a box that's still opening isn't there to be found yet.
func until(w watcher, want string) (string, error) {
	for start := time.Now(); time.Since(start) < enough; {
		w.rest(between)
		name, known := w.near()
		if !known {
			var err error
			if name, err = w.once(); err != nil && !errors.Is(err, errNotSure) {
				return "", err // waiting won't help, such as when a window is over it
			}
			w.rest(betweenAll)
		}
		if name == want {
			return want, nil
		}
	}
	return w.once()
}
