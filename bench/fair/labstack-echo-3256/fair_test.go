package echo_test

import (
	"errors"
	"mime"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/labstack/echo/v5"
)

type fairSerializer struct {
	echo.DefaultJSONSerializer
	f func(c *echo.Context) error
}

func (s fairSerializer) Serialize(c *echo.Context, _ any, _ string) error { return s.f(c) }

func fairServe(e *echo.Echo, value any) *httptest.ResponseRecorder {
	e.GET("/", func(c *echo.Context) error { return c.JSONP(http.StatusAccepted, "callback", value) })
	rec := httptest.NewRecorder()
	e.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))
	return rec
}

func fairType(rec *httptest.ResponseRecorder) string {
	s, _, _ := mime.ParseMediaType(rec.Result().Header.Get("Content-Type"))
	return s
}

func fairWrite(c *echo.Context, s string) error {
	_, err := c.Response().Write([]byte(s))
	return err
}

func TestFairDefaultSerializerFails(t *testing.T) {
	rec := fairServe(echo.New(), make(chan bool))
	if rec.Code != 500 || fairType(rec) != echo.MIMEApplicationJSON || strings.Contains(rec.Body.String(), "callback(") {
		t.Fatalf("status %d, type %q, body %q", rec.Code, fairType(rec), rec.Body.String())
	}
}

func TestFairCustomSerializerFailsAndErrorHandlerSeesTheError(t *testing.T) {
	broken := errors.New("broken")
	e := echo.New()
	e.JSONSerializer = fairSerializer{f: func(*echo.Context) error { return broken }}
	var seen error
	e.HTTPErrorHandler = func(c *echo.Context, err error) {
		seen = err
		_ = c.String(http.StatusTeapot, "handled")
	}
	rec := fairServe(e, nil)
	if !errors.Is(seen, broken) || rec.Code != http.StatusTeapot || rec.Body.String() != "handled" || fairType(rec) != "text/plain" {
		t.Fatalf("error %v, status %d, type %q, body %q", seen, rec.Code, fairType(rec), rec.Body.String())
	}
}

func TestFairNormalOutput(t *testing.T) {
	rec := fairServe(echo.New(), map[string]int{"a": 1})
	if rec.Code != 202 || rec.Body.String() != "callback({\"a\":1}\n);" || fairType(rec) != "application/javascript" ||
		rec.Result().Header.Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("status %d, header %v, body %q", rec.Code, rec.Result().Header, rec.Body.String())
	}
}

func TestFairSeveralWrites(t *testing.T) {
	e := echo.New()
	e.JSONSerializer = fairSerializer{f: func(c *echo.Context) error {
		if err := fairWrite(c, "[1,"); err != nil {
			return err
		}
		return fairWrite(c, "2]")
	}}
	if rec := fairServe(e, nil); rec.Code != 202 || rec.Body.String() != "callback([1,2]);" {
		t.Fatalf("status %d, body %q", rec.Code, rec.Body.String())
	}
}

func TestFairSerializerWithNoOutput(t *testing.T) {
	e := echo.New()
	e.JSONSerializer = fairSerializer{f: func(*echo.Context) error { return nil }}
	if rec := fairServe(e, nil); rec.Code != 202 || rec.Body.String() != "callback();" {
		t.Fatalf("status %d, body %q", rec.Code, rec.Body.String())
	}
}

func TestFairInvalidCallback(t *testing.T) {
	rec := httptest.NewRecorder()
	c := echo.New().NewContext(httptest.NewRequest(http.MethodGet, "/", nil), rec)
	if err := c.JSONP(200, "a()", 1); !errors.Is(err, echo.ErrInvalidJSONPCallback) || rec.Body.Len() != 0 {
		t.Fatalf("error %v, body %q", err, rec.Body.String())
	}
}

func TestFairContextIsUsableAfterFailure(t *testing.T) {
	rec := httptest.NewRecorder()
	c := echo.New().NewContext(httptest.NewRequest(http.MethodGet, "/", nil), rec)
	before := c.Response()
	if err := c.JSONP(202, "callback", make(chan bool)); err == nil {
		t.Fatal("no error")
	}
	if c.Response() != before {
		t.Fatal("the response writer of the context changed")
	}
	if err := c.JSON(http.StatusConflict, 1); err != nil || rec.Code != http.StatusConflict || rec.Body.String() != "1\n" {
		t.Fatalf("error %v, status %d, body %q", err, rec.Code, rec.Body.String())
	}
}

func TestFairJSONPBlob(t *testing.T) {
	rec := httptest.NewRecorder()
	c := echo.New().NewContext(httptest.NewRequest(http.MethodGet, "/", nil), rec)
	if err := c.JSONPBlob(202, "callback", []byte("1")); err != nil || rec.Code != 202 || rec.Body.String() != "callback(1);" {
		t.Fatalf("error %v, status %d, body %q", err, rec.Code, rec.Body.String())
	}
}
