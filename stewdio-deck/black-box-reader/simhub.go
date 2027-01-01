package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"
)

// simHub is SimHub on the same PC. Its Control Mapper turns a role into a button on a virtual controller, which iRacing can
// have a black box on. These are the addresses that Stream Deck plugins use for it.
type simHub struct {
	address string
	client  *http.Client
}

func newSimHub() *simHub {
	return &simHub{"http://localhost:8888/api/ControlMapper/", &http.Client{Timeout: 1500 * time.Millisecond, Transport: &http.Transport{}}}
}

// A role is kept where a key would be, with this in front.
const rolePrefix = "SimHub: "

func roleIn(key string) (role string, is bool) {
	role, is = strings.CutPrefix(key, rolePrefix)
	return role, is && role != ""
}

var errSimHub = errors.New("SimHub isn't answering. Open it, and turn on its Control Mapper")

// roles lists the roles set up in the Control Mapper.
func (s *simHub) roles() ([]string, error) {
	resp, err := s.client.Get(s.address + "GetRoles")
	if err != nil {
		return nil, errSimHub
	}
	defer resp.Body.Close()
	var all []string
	if resp.StatusCode != 200 || json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&all) != nil {
		return nil, errSimHub
	}
	all = slices.DeleteFunc(all, func(r string) bool { return strings.TrimSpace(r) == "" })
	if len(all) == 0 {
		return nil, errors.New("SimHub's Control Mapper has no roles yet. Add one there first")
	}
	slices.SortFunc(all, func(a, b string) int { return strings.Compare(strings.ToLower(a), strings.ToLower(b)) })
	return slices.Compact(all), nil
}

func (s *simHub) send(what, role string) error {
	resp, err := s.client.PostForm(s.address+what+"/", url.Values{"ownerId": {"BlackBoxReader"}, "roleName": {role}})
	if err != nil {
		return errSimHub
	}
	defer resp.Body.Close()
	if resp.StatusCode/100 != 2 {
		return fmt.Errorf("SimHub wouldn't use the role %q (%s)", role, resp.Status)
	}
	return nil
}

// tap holds a role for a moment. It always lets go, even if the answer to the start got lost.
func (s *simHub) tap(role string) error {
	err := s.send("StartRole", role)
	if err == nil {
		time.Sleep(100 * time.Millisecond) // long enough for the game to notice
	}
	stop := s.send("StopRole", role)
	if err == nil && stop != nil {
		if stop = s.send("StopRole", role); stop != nil {
			return fmt.Errorf("SimHub may still be holding the role %q: %w", role, stop)
		}
	}
	return err
}
