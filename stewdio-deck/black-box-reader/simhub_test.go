package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
)

func TestSimHub(t *testing.T) {
	var got []string
	fail := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == "GET" {
			fmt.Fprint(w, `["tires","Fuel box","","Fuel box"]`)
			return
		}
		got = append(got, r.URL.Path+" "+r.PostFormValue("roleName"))
		if r.URL.Path == "/StopRole/" && fail > 0 {
			fail--
			w.WriteHeader(500)
		}
	}))
	s := &simHub{srv.URL + "/", srv.Client()}
	if all, err := s.roles(); err != nil || !slices.Equal(all, []string{"Fuel box", "tires"}) {
		t.Errorf("roles are %q, %v", all, err)
	}
	if err := s.tap("Fuel box"); err != nil || !slices.Equal(got, []string{"/StartRole/ Fuel box", "/StopRole/ Fuel box"}) {
		t.Errorf("a tap sent %q, %v", got, err)
	}
	fail = 1
	if err := s.tap("Fuel box"); err != nil {
		t.Errorf("one lost release should be tried again: %v", err)
	}
	fail = 2
	if err := s.tap("Fuel box"); err == nil {
		t.Error("a role that's still held should be reported")
	}
	srv.Close()
	if err := s.tap("Fuel box"); err != errSimHub {
		t.Errorf("with SimHub closed: %v", err)
	}
	if _, err := s.roles(); err != errSimHub {
		t.Errorf("with SimHub closed: %v", err)
	}
}
