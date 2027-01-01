package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"syscall"
	"time"
	"unsafe"

	"github.com/sluciow/stewdio-deck/stewdio-deck/black-box-reader/ui"
)

// It looks at the screen, the way a screenshot does. The only key it ever
// presses is a box's own. It sends nothing anywhere, except a role to SimHub on the same PC.

var (
	user32   = syscall.NewLazyDLL("user32.dll")
	gdi32    = syscall.NewLazyDLL("gdi32.dll")
	shell32  = syscall.NewLazyDLL("shell32.dll")
	kernel32 = syscall.NewLazyDLL("kernel32.dll")

	registerClass   = user32.NewProc("RegisterClassExW")
	createWindow    = user32.NewProc("CreateWindowExW")
	defWindowProc   = user32.NewProc("DefWindowProcW")
	postQuit        = user32.NewProc("PostQuitMessage")
	getMessage      = user32.NewProc("GetMessageW")
	dispatchMessage = user32.NewProc("DispatchMessageW")
	findWindow      = user32.NewProc("FindWindowW")
	postMessage     = user32.NewProc("PostMessageW")
	invalidate      = user32.NewProc("InvalidateRect")
	adjustRect      = user32.NewProc("AdjustWindowRectEx")
	loadCursor      = user32.NewProc("LoadCursorW")
	messageBox      = user32.NewProc("MessageBoxW")
	beginPaint      = user32.NewProc("BeginPaint")
	endPaint        = user32.NewProc("EndPaint")
	getDC           = user32.NewProc("GetDC")
	releaseDC       = user32.NewProc("ReleaseDC")
	clientRect      = user32.NewProc("GetClientRect")
	windowRect      = user32.NewProc("GetWindowRect")
	toScreen        = user32.NewProc("ClientToScreen")
	enumWindows     = user32.NewProc("EnumWindows")
	windowTitle     = user32.NewProc("GetWindowTextW")
	isVisible       = user32.NewProc("IsWindowVisible")
	isMinimized     = user32.NewProc("IsIconic")
	windowAt        = user32.NewProc("WindowFromPoint")
	inFront         = user32.NewProc("GetForegroundWindow")
	sendInput       = user32.NewProc("SendInput")
	keyMeans        = user32.NewProc("MapVirtualKeyW")
	keyState        = user32.NewProc("GetKeyState")
	createMenu      = user32.NewProc("CreatePopupMenu")
	appendMenu      = user32.NewProc("AppendMenuW")
	trackMenu       = user32.NewProc("TrackPopupMenu")
	destroyMenu     = user32.NewProc("DestroyMenu")
	createMutex     = kernel32.NewProc("CreateMutexW")
	ancestor        = user32.NewProc("GetAncestor")
	realPixels      = user32.NewProc("SetProcessDpiAwarenessContext")
	getDeviceCaps   = gdi32.NewProc("GetDeviceCaps")
	setPixels       = gdi32.NewProc("SetDIBitsToDevice")
	createDC        = gdi32.NewProc("CreateCompatibleDC")
	createBitmap    = gdi32.NewProc("CreateDIBSection")
	selectObject    = gdi32.NewProc("SelectObject")
	deleteObject    = gdi32.NewProc("DeleteObject")
	copyBits        = gdi32.NewProc("BitBlt")
	shellExecute    = shell32.NewProc("ShellExecuteW")
)

type rect struct{ l, t, r, b int32 }

func (r rect) image() image.Rectangle {
	return image.Rect(int(r.l), int(r.t), int(r.r), int(r.b))
}

type bitmapInfo struct {
	size          uint32
	w, h          int32
	planes, bits  uint16
	packed, bytes uint32
	x, y          int32
	used, needed  uint32
	_             [4]uint32
}

func utf(s string) *uint16 {
	p, err := syscall.UTF16PtrFromString(s)
	if err != nil {
		p, _ = syscall.UTF16PtrFromString("?")
	}
	return p
}

// camera copies parts of the screen.
type camera struct {
	tall       *camera // for the column, so the two sizes don't keep replacing each other
	dc, bitmap uintptr
	bits       unsafe.Pointer
	w, h       int
}

func (c *camera) wide(r image.Rectangle) *image.RGBA {
	if c.tall == nil {
		c.tall = &camera{}
	}
	return c.tall.take(r)
}

func (c *camera) take(r image.Rectangle) *image.RGBA {
	w, h := r.Dx(), r.Dy()
	if w <= 0 || h <= 0 {
		return nil
	}
	if c.dc == 0 {
		c.dc, _, _ = createDC.Call(0)
	}
	if c.w != w || c.h != h {
		head := bitmapInfo{size: 40, w: int32(w), h: int32(-h), planes: 1, bits: 32}
		var bits unsafe.Pointer
		b, _, _ := createBitmap.Call(c.dc, uintptr(unsafe.Pointer(&head)), 0, uintptr(unsafe.Pointer(&bits)), 0, 0)
		if b == 0 {
			return nil
		}
		selectObject.Call(c.dc, b)
		if c.bitmap != 0 {
			deleteObject.Call(c.bitmap)
		}
		c.bitmap, c.bits, c.w, c.h = b, bits, w, h
	}
	screen, _, _ := getDC.Call(0)
	if screen == 0 {
		return nil
	}
	ok, _, _ := copyBits.Call(c.dc, 0, 0, uintptr(w), uintptr(h), screen, uintptr(r.Min.X), uintptr(r.Min.Y), 0x00CC0020)
	releaseDC.Call(0, screen)
	if ok == 0 {
		return nil
	}
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	src := unsafe.Slice((*byte)(c.bits), w*h*4)
	for i := 0; i < len(src); i += 4 {
		img.Pix[i], img.Pix[i+1], img.Pix[i+2], img.Pix[i+3] = src[i+2], src[i+1], src[i], 255
	}
	return img
}

var (
	simFound  uintptr
	enumerate = syscall.NewCallback(func(h, _ uintptr) uintptr {
		var b [64]uint16
		n, _, _ := windowTitle.Call(h, uintptr(unsafe.Pointer(&b)), uintptr(len(b)))
		if v, _, _ := isVisible.Call(h); v != 0 && strings.HasPrefix(syscall.UTF16ToString(b[:n]), "iRacing.com Simulator") {
			simFound = h
			return 0
		}
		return 1
	})
)

// simWindow is iRacing's own window, or 0.
func simWindow() uintptr {
	simFound = 0
	enumWindows.Call(enumerate, 0)
	return simFound
}

func inside(h uintptr) image.Rectangle {
	var r rect
	var at [2]int32
	clientRect.Call(h, uintptr(unsafe.Pointer(&r)))
	toScreen.Call(h, uintptr(unsafe.Pointer(&at)))
	return r.image().Add(image.Pt(int(at[0]), int(at[1])))
}

// inTheWay says if some other window covers the title.
func inTheWay(sim uintptr, p image.Point) bool {
	if m, _, _ := isMinimized.Call(sim); m != 0 {
		return true
	}
	h, _, _ := windowAt.Call(uintptr(uint32(int32(p.X))) | uintptr(uint32(int32(p.Y)))<<32)
	root, _, _ := ancestor.Call(h, 2)
	return root != sim
}

// hidden is how much of iRacing's window is behind other windows, from 0 to 1. This program's own window doesn't count.
func (a *app) hidden(sim uintptr, area image.Rectangle) float64 {
	const across, down = 24, 12
	n := 0
	for y := range down {
		for x := range across {
			p := image.Pt(area.Min.X+(2*x+1)*area.Dx()/(2*across), area.Min.Y+(2*y+1)*area.Dy()/(2*down))
			if inTheWay(sim, p) && inTheWay(a.hwnd, p) {
				n++
			}
		}
	}
	return float64(n) / (across * down)
}

type spot struct {
	Place place
	W, H  int // iRacing's window when it was found
}

type app struct {
	hwnd   uintptr
	canvas ui.Canvas
	bgr    []byte
	log    diary
	home   string

	last   lastLook
	button bool // it's one of the buttons, not the window
	cam    camera
	plain  bool        // log without pictures
	later  chan func() // what can wait until it has answered, if anything can

	mu sync.Mutex
	s  state
}

var me *app

func (a *app) set(f func(s *state)) {
	a.mu.Lock()
	f(&a.s)
	a.mu.Unlock()
	invalidate.Call(a.hwnd, 0, 0)
}

// glance reads the title at a place, or above or below it, and moves the place along if the title has moved.
func (a *app) glance(cam *camera, at *place, area image.Rectangle) (*image.RGBA, reading) {
	img := cam.take(at.strip().Add(area.Min))
	if img == nil {
		return nil, reading{}
	}
	r := read(yellow(img), at.Scale)
	if r.name != "" && !r.unsure && r.score >= .9 {
		return img, r
	}
	// Boxes aren't all the same height, so the title may have moved up or down.
	tall := at.column().Add(area.Min).Intersect(area)
	if tall.Empty() {
		return img, r
	}
	wide := cam.wide(tall)
	if wide == nil {
		return img, r
	}
	var own rect
	windowRect.Call(a.hwnd, uintptr(unsafe.Pointer(&own)))
	blank(wide, own.image().Sub(tall.Min))
	if p, q, ok := follow(wide, at.Scale); ok && q.score > r.score {
		at.Y = p.Y + tall.Min.Y - area.Min.Y
		r = q
		if moved := cam.take(at.strip().Add(area.Min)); moved != nil {
			img = moved
		}
	}
	return img, r
}

// remembered is the place from last time, if iRacing's window is still the same size.
func (a *app) remembered(area image.Rectangle) (old spot, ok bool) {
	b, err := os.ReadFile(filepath.Join(a.home, "place.json"))
	ok = err == nil && json.Unmarshal(b, &old) == nil && old.W == area.Dx() && old.H == area.Dy() && old.Place.Scale >= .6 && old.Place.Scale < 5
	return
}

// once reads the open box a single time. It gives "None" when no box is open, and an error when it can't tell.
func (a *app) once() (string, error) {
	err := a.see()
	return orNone(a.last.r.name), err
}

// see is one look at the screen. What it read is in a.last.
func (a *app) see() error {
	start := time.Now()
	r, img, err := a.lookOnce()
	a.last = lastLook{r: r, img: img, took: time.Since(start)}
	if err != nil {
		a.last.problem = strings.ToUpper(err.Error()[:1]) + err.Error()[1:] + "."
		if strings.HasPrefix(err.Error(), "iRacing") {
			a.last.problem = err.Error() + "."
		}
	}
	return err
}

func (a *app) lookOnce() (r reading, img *image.RGBA, err error) {
	start := time.Now()
	sim := simWindow()
	if sim == 0 {
		return r, nil, errors.New("iRacing isn't running")
	}
	if m, _, _ := isMinimized.Call(sim); m != 0 {
		return r, nil, errors.New("iRacing is minimized")
	}
	area := inside(sim)
	at, ok := a.remembered(area)
	own := image.Rectangle{}
	if a.hwnd != 0 {
		var w rect
		windowRect.Call(a.hwnd, uintptr(unsafe.Pointer(&w)))
		own = w.image()
	}
	// Whether a title could be there without showing. Saying that no box is open would then be a guess, and a wrong guess
	// makes a button close the box it should open.
	covered := ""
	if !ok && a.button && own.Overlaps(area) {
		covered = "it doesn't know where your black box is yet. Open one, press Look now, then try again"
	}
	const over = "a window is over the place where the black box shows. Move it, then try again"
	seen := false // the box's usual place was in view, so an overlay elsewhere on the screen doesn't matter
	if ok {
		s := at.Place.strip().Add(area.Min)
		if own.Overlaps(at.Place.column().Add(area.Min)) {
			covered = over
		}
		if ok = !inTheWay(sim, image.Pt(s.Min.X+s.Dx()/2, s.Min.Y+s.Dy()/2)); ok {
			img, r = a.glance(&a.cam, &at.Place, area)
			if seen = img != nil; r.unsure {
				a.write("not sure", r, 0, img)
				return r, img, fmt.Errorf("%w. The best guess is %s", errNotSure, r.name)
			}
			ok = seen && r.name != ""
		} else {
			covered = over
		}
	}
	if !ok { // nothing there, so look everywhere before saying that no box is open
		p, q, found, problem := a.look(&a.cam, sim, area)
		if r = (reading{}); found {
			r = q
			a.keep(spot{p, area.Dx(), area.Dy()})
			img = a.cam.take(p.strip().Add(area.Min))
		} else if problem != "" && !(seen && problem == inFrontOfIt) {
			return r, nil, errors.New(problem)
		} else if covered != "" {
			return r, nil, errors.New(covered)
		}
	}
	return r, img, a.logged(a.write("looked", r, float64(time.Since(start).Microseconds())/1000, img))
}

// near looks only where the box usually shows, and doesn't log it. It's for a box that's about to open.
func (a *app) near() (name string, known bool) {
	sim := simWindow()
	if sim == 0 {
		return "", false
	}
	area := inside(sim)
	at, ok := a.remembered(area)
	if !ok {
		return "", false
	}
	if s := at.Place.strip().Add(area.Min); inTheWay(sim, image.Pt(s.Min.X+s.Dx()/2, s.Min.Y+s.Dy()/2)) {
		return "", false
	}
	_, r := a.glance(&a.cam, &at.Place, area)
	if r.unsure {
		return "", true
	}
	return orNone(r.name), true
}

// write logs a look, once the answer is out if someone is waiting for it.
func (a *app) write(what string, r reading, look float64, img *image.RGBA) error {
	now := time.Now()
	if a.plain {
		img = nil
	}
	if a.later == nil {
		return a.log.add(now, what, r, look, img)
	}
	select {
	case a.later <- func() { a.log.add(now, what, r, look, img) }:
	default: // the disk can't keep up, and the answer matters more
	}
	return nil
}

// pictures sets whether looks are logged with a picture of the title.
func (a *app) pictures(keep bool) { a.plain = !keep }

// stay answers another program until that closes.
func (a *app) stay() {
	a.later = make(chan func(), 16)
	go func() {
		for f := range a.later {
			f()
		}
	}()
	stay(os.Stdin, os.Stdout, a, func() { os.Exit(0) }) // at once, or it would be in the way of an update
}

// logged lets a look go on when the log can't be written, and says so in the window.
func (a *app) logged(err error) error {
	if err != nil {
		a.set(func(s *state) { s.note = "Couldn't write in the folder it's in: " + err.Error() })
	}
	return nil
}

// obey does what a button or a script asked for.
func (a *app) obey(args []string) (string, error) {
	o, err := parse(args)
	if err != nil {
		return "", err
	}
	if o.stay {
		a.stay()
		return "", nil
	}
	if o.read {
		return a.once()
	}
	// One at a time, so a quick second push can't press the key again before the box shows.
	const alreadyThere = 183
	if h, _, e := createMutex.Call(0, 0, uintptr(unsafe.Pointer(utf("BlackBoxReaderOpen")))); h == 0 || e == syscall.Errno(alreadyThere) {
		return "", errors.New("Pressed nothing: the last push is still being dealt with")
	}
	if o.key == "" {
		o.key = loadBinds(a.home).of(o.open)
	}
	a.button = true
	// The app's own window, if it's open, so a title it shows doesn't pass for the game's.
	a.hwnd, _, _ = findWindow.Call(uintptr(unsafe.Pointer(utf(className))), 0)
	say, err := openBox(a, o.open, o.key)
	did := say
	if err != nil {
		did = err.Error()
	}
	if newPush(time.Now(), did, a.last).save(a.home) == nil && a.hwnd != 0 {
		postMessage.Call(a.hwnd, pushed, 0, 0)
	}
	if err == nil {
		a.log.add(time.Now(), say, reading0, 0, nil)
	}
	return say, err
}

func (a *app) rest(d time.Duration) { time.Sleep(d) }

// press presses a key in iRacing, the way a keyboard does. It won't if some other program would get it.
// A SimHub role goes to SimHub instead.
func (a *app) press(key string) error {
	if role, is := roleIn(key); is {
		return newSimHub().tap(role) // it only reaches the virtual controller, so it doesn't matter what's in front
	}
	c, err := parseKey(key)
	if err != nil {
		return err
	}
	front, _, _ := inFront.Call()
	if front == 0 || front != simWindow() {
		return errors.New("iRacing isn't the window you're in, so click it first")
	}
	type input struct {
		kind  uint32
		_     uint32
		vk    uint16
		scan  uint16
		flags uint32
		time  uint32
		_     uint32
		extra uintptr
		_     [8]byte
	}
	send := func(vk int, up bool) error {
		scan, _, _ := keyMeans.Call(uintptr(vk), 0)
		in := input{kind: 1, scan: uint16(scan), flags: 8} // by its place on the keyboard, which games look at
		if extended(vk) {
			in.flags |= 1
		}
		if up {
			in.flags |= 2
		}
		if n, _, err := sendInput.Call(1, uintptr(unsafe.Pointer(&in)), unsafe.Sizeof(in)); n != 1 {
			return fmt.Errorf("Windows wouldn't press the key: %w", err)
		}
		return nil
	}
	keys := append(append([]int(nil), c.hold...), c.key)
	var failed error
	down := 0
	for _, k := range keys {
		if failed = send(k, false); failed != nil {
			break
		}
		down++
	}
	time.Sleep(50 * time.Millisecond) // long enough for the game to notice
	for i := down - 1; i >= 0; i-- {
		if err := send(keys[i], true); failed == nil {
			failed = err
		}
	}
	return failed
}

const inFrontOfIt = "Another window is in front of iRacing. The black box can only be found where iRacing shows, so click iRacing first"

// look searches iRacing's whole window for a title. The place it gives is counted from the window's corner.
func (a *app) look(cam *camera, sim uintptr, area image.Rectangle) (p place, r reading, ok bool, problem string) {
	img := cam.wide(area)
	if img == nil {
		return p, r, false, "Windows wouldn't give a picture of the screen"
	}
	if black(img) {
		return p, r, false, "iRacing's picture comes out black. Set it to run in a borderless window, not full screen"
	}
	var own rect // or it would find the title in its own picture
	windowRect.Call(a.hwnd, uintptr(unsafe.Pointer(&own)))
	blank(img, own.image().Sub(area.Min))
	p, r, ok = find(img)
	if ok {
		s := p.strip().Add(area.Min)
		if !inTheWay(sim, image.Pt(s.Min.X+s.Dx()/2, s.Min.Y+s.Dy()/2)) {
			return p, r, true, ""
		}
		r = reading{} // it's in another window, such as a picture of a black box
	}
	if a.hidden(sim, area) > .04 {
		problem = inFrontOfIt
	}
	return p, r, false, problem
}

// keep remembers the place for next time.
func (a *app) keep(at spot) {
	if b, err := json.Marshal(at); err == nil {
		os.WriteFile(filepath.Join(a.home, "place.json"), b, 0o644)
	}
}

var reading0 reading // for a line in the log that isn't about a box

func black(img *image.RGBA) bool {
	for i := 0; i < len(img.Pix); i += 4 * 97 {
		if img.Pix[i] > 2 || img.Pix[i+1] > 2 || img.Pix[i+2] > 2 {
			return false
		}
	}
	return true
}

func blank(img *image.RGBA, r image.Rectangle) {
	r = r.Intersect(img.Rect)
	for y := r.Min.Y; y < r.Max.Y; y++ {
		clear(img.Pix[y*img.Stride+r.Min.X*4 : y*img.Stride+r.Max.X*4])
	}
}

func (a *app) click(id int) {
	if id >= btnRole {
		a.pickRole(titles[id-btnRole].name, 62+float64(id-btnRole)*30+26)
		return
	}
	if id >= btnKey {
		box := titles[id-btnKey].name
		a.set(func(s *state) {
			s.setting, s.note = box, "Press the key for "+box+", with Ctrl, Shift or Alt if you like. Esc leaves it as it was."
		})
		return
	}
	switch id {
	case btnKeys:
		b := loadBinds(a.home)
		a.set(func(s *state) { s.keys, s.binds, s.setting, s.note = true, b, "", "" })
	case btnDone:
		a.set(func(s *state) { s.keys, s.setting, s.note = false, "", "" })
	case btnUsual:
		a.bind("", "")
	case btnLook:
		a.set(func(s *state) { s.note = "" })
		a.see()
		l := a.last
		a.set(func(s *state) {
			s.looked, s.problem, s.r, s.strip, s.took, s.push = true, l.problem, l.r, l.img, l.took, ""
		})
	case btnDeck:
		dir, err := a.makeButtons()
		if err != nil {
			a.set(func(s *state) { s.note = "Couldn't make the buttons: " + err.Error() })
			return
		}
		a.set(func(s *state) {
			s.note = "Made one file for each black box. Their folder is open. On the Stream Deck, add an Open action and choose the file."
		})
		shellExecute.Call(a.hwnd, 0, uintptr(unsafe.Pointer(utf(dir))), 0, 0, 1)
	case btnSave:
		to := filepath.Join(a.home, "black-box-log.zip")
		if err := a.log.pack(to); err != nil {
			note := "Couldn't save the log: " + err.Error()
			if os.IsNotExist(err) {
				note = "Nothing is logged yet. It logs while iRacing is running."
			}
			a.set(func(s *state) { s.note = note })
			return
		}
		a.set(func(s *state) { s.note = "Saved black-box-log.zip. Its folder is open." })
		shellExecute.Call(a.hwnd, 0, uintptr(unsafe.Pointer(utf(a.home))), 0, 0, 1)
	}
}

// pickRole shows SimHub's roles in a menu under the box's button.
func (a *app) pickRole(box string, y float64) {
	a.set(func(s *state) { s.setting, s.note = "", "" })
	roles, err := newSimHub().roles()
	if err != nil {
		a.set(func(s *state) { s.note = err.Error() + "." })
		return
	}
	menu, _, _ := createMenu.Call()
	if menu == 0 {
		return
	}
	defer destroyMenu.Call(menu)
	for i, r := range roles {
		appendMenu.Call(menu, 0, uintptr(i+1), uintptr(unsafe.Pointer(utf(strings.ReplaceAll(r, "&", "&&")))))
	}
	at := [2]int32{int32(424 * a.canvas.Scale), int32(y * a.canvas.Scale)}
	toScreen.Call(a.hwnd, uintptr(unsafe.Pointer(&at)))
	const returnIt, rightEdge = 0x100, 0x8
	n, _, _ := trackMenu.Call(menu, returnIt|rightEdge, uintptr(at[0]), uintptr(at[1]), 0, a.hwnd, 0)
	if n > 0 && int(n) <= len(roles) {
		a.bind(box, rolePrefix+roles[n-1])
	}
}

// bind sets a box's key. With no box, they all go back to iRacing's usual keys.
func (a *app) bind(box, key string) {
	all := loadBinds(a.home)
	note := "They're all back to iRacing's usual keys."
	if box == "" {
		all = binds{}
	} else {
		all[box] = key
		note = "Saved. " + box + " is on " + key + ". Use the same key in iRacing."
		if role, is := roleIn(key); is {
			note = "Saved. " + box + " uses the role " + role + ". That role's button has to open " + box + " in iRacing."
		}
		if other := all.sharedWith(box); other != "" {
			note = "Saved, but " + other + " is on " + key + " too. Change one of them."
		}
	}
	if err := all.save(a.home); err != nil {
		note = "Couldn't save it: " + err.Error()
	}
	a.set(func(s *state) { s.binds, s.setting, s.note = all, "", note })
}

// typed takes a key for the box that's waiting for one, and says if it did.
func (a *app) typed(vk int) bool {
	a.mu.Lock()
	box := a.s.setting
	a.mu.Unlock()
	if box == "" {
		return false
	}
	switch vk {
	case 0x10, 0x11, 0x12, 0x5B, 0x5C: // only held so far
		return true
	case 0x1B:
		a.set(func(s *state) { s.setting, s.note = "", "" })
		return true
	}
	name := keyName(vk, func(vk int) bool {
		n, _, _ := keyState.Call(uintptr(vk))
		return n&0x8000 != 0
	})
	if name == "" {
		a.set(func(s *state) { s.note = "It can't use that key. Press another, or Esc." })
		return true
	}
	a.bind(box, name)
	return true
}

// makeButtons copies the program once for each box. A copy opens the box it's named after.
func (a *app) makeButtons() (string, error) {
	me, err := os.Executable()
	if err != nil {
		return "", err
	}
	b, err := os.ReadFile(me)
	if err != nil {
		return "", err
	}
	dir := filepath.Join(a.home, deckFolder)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	for _, t := range titles {
		if err := os.WriteFile(filepath.Join(dir, "Open "+t.name+".exe"), b, 0o755); err != nil {
			return "", err
		}
	}
	return dir, nil
}

func (a *app) paint() {
	var ps [10]uint64 // a PAINTSTRUCT is 72 bytes
	dc, _, _ := beginPaint.Call(a.hwnd, uintptr(unsafe.Pointer(&ps)))
	defer endPaint.Call(a.hwnd, uintptr(unsafe.Pointer(&ps)))
	var r rect
	clientRect.Call(a.hwnd, uintptr(unsafe.Pointer(&r)))
	if dc == 0 || r.r <= 0 || r.b <= 0 {
		return
	}
	a.mu.Lock()
	s := a.s
	a.mu.Unlock()
	a.canvas.Resize(int(r.r), int(r.b))
	view(&a.canvas, s)
	pix := a.canvas.Img.Pix
	if len(a.bgr) != len(pix) {
		a.bgr = make([]byte, len(pix))
	}
	for i := 0; i+3 < len(pix); i += 4 {
		a.bgr[i], a.bgr[i+1], a.bgr[i+2] = pix[i+2], pix[i+1], pix[i]
	}
	head := bitmapInfo{size: 40, w: r.r, h: -r.b, planes: 1, bits: 32}
	setPixels.Call(dc, 0, 0, uintptr(r.r), uintptr(r.b), 0, 0, 0, uintptr(r.b), uintptr(unsafe.Pointer(&a.bgr[0])), uintptr(unsafe.Pointer(&head)), 0)
}

const (
	className = "BlackBoxReader"
	pushed    = 0x8000 // a button's message to the window, that it has left a push to show
)

// showPush shows the latest push of a button.
func (a *app) showPush() {
	if p, ok := loadPush(a.home); ok {
		a.set(func(s *state) {
			if p.show(s); !s.keys {
				s.note = ""
			}
		})
	}
}

func wndProc(hwnd, msg, wp, lp uintptr) uintptr {
	switch msg {
	case 0x0002: // closed
		postQuit.Call(0)
		return 0
	case 0x000F: // paint
		me.hwnd = hwnd
		me.paint()
		return 0
	case 0x0014: // the background, which paint covers
		return 1
	case 0x0100, 0x0104: // a key, and one with Alt or F10
		if me.typed(int(wp)) {
			return 0
		}
	case pushed:
		me.showPush()
		return 0
	case 0x0201: // a click
		x, y := float64(int16(lp))/me.canvas.Scale, float64(int16(lp>>16))/me.canvas.Scale
		me.mu.Lock()
		s := me.s
		me.mu.Unlock()
		for _, b := range buttons(s) {
			if x >= b.x && x < b.x+b.w && y >= b.y && y < b.y+b.h {
				me.click(b.id)
			}
		}
		return 0
	}
	r, _, _ := defWindowProc.Call(hwnd, msg, wp, lp)
	return r
}

func main() {
	runtime.LockOSThread()
	if realPixels.Find() == nil {
		realPixels.Call(^uintptr(3)) // each screen's real pixels, or a scaled screen would come out blurred
	}
	exe, err := os.Executable()
	if err != nil {
		exe = os.Args[0]
	}
	home := homeOf(exe)
	bringOver(home)
	me = &app{home: home, log: diary{dir: filepath.Join(home, "log")}}
	if old, err := filepath.Glob(filepath.Join(me.log.dir, "*.png")); err == nil {
		me.log.pictures = len(old)
	}
	args := os.Args[1:]
	if len(args) == 0 {
		args = fromName(os.Args[0])
	}
	if len(args) > 0 {
		say, err := me.obey(args)
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			me.log.add(time.Now(), strings.Join(args, " ")+": "+err.Error(), reading0, 0, nil)
			os.Exit(1)
		}
		fmt.Println(say)
		return
	}
	dc, _, _ := getDC.Call(0)
	dpi, _, _ := getDeviceCaps.Call(dc, 88)
	releaseDC.Call(0, dc)
	me.canvas.Scale = max(1, float64(dpi)/96)

	arrow, _, _ := loadCursor.Call(0, 32512)
	class := struct {
		size, style                 uint32
		proc                        uintptr
		clsExtra, wndExtra          int32
		module, icon, cursor, brush uintptr
		menu                        uintptr
		name                        *uint16
		small                       uintptr
	}{proc: syscall.NewCallback(wndProc), cursor: arrow, name: utf(className)}
	class.size = uint32(unsafe.Sizeof(class))
	registerClass.Call(uintptr(unsafe.Pointer(&class)))
	const style, onTop = 0x10CA0000, 0x8 // a title bar with close and minimize, shown, and it stays in front of the game
	r := rect{0, 0, int32(viewW * me.canvas.Scale), int32(viewH * me.canvas.Scale)}
	adjustRect.Call(uintptr(unsafe.Pointer(&r)), style, 0, onTop)
	h, _, err := createWindow.Call(onTop, uintptr(unsafe.Pointer(class.name)), uintptr(unsafe.Pointer(utf("Black box reader 0.11"))), style, 60, 60, uintptr(r.r-r.l), uintptr(r.b-r.t), 0, 0, 0, 0)
	if h == 0 {
		messageBox.Call(0, uintptr(unsafe.Pointer(utf("The window couldn't open: "+err.Error()))), uintptr(unsafe.Pointer(class.name)), 0)
		return
	}
	me.hwnd = h
	me.showPush()
	var m [8]uint64 // a MSG is 48 bytes
	for {
		if r, _, _ := getMessage.Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0); int32(r) <= 0 {
			return
		}
		dispatchMessage.Call(uintptr(unsafe.Pointer(&m)))
	}
}
