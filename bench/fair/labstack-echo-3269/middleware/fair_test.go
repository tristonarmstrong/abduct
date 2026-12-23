package middleware_test

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"regexp"
	"testing"

	"github.com/labstack/echo/v5"
	"github.com/labstack/echo/v5/middleware"
)

// fairRewrite gives the set of results of many equal requests. Each round makes a new middleware.
func fairRewrite(make func() middleware.RewriteConfig, path string) map[string]int {
	seen := map[string]int{}
	for range 30 {
		e := echo.New()
		e.Pre(middleware.RewriteWithConfig(make()))
		for range 10 {
			req := httptest.NewRequest(http.MethodGet, path, nil)
			e.ServeHTTP(httptest.NewRecorder(), req)
			seen[req.URL.Path]++
		}
	}
	return seen
}

func fairProxy(t *testing.T, make func() middleware.ProxyConfig, path string) map[string]int {
	seen := map[string]int{}
	upstream := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) { seen[r.URL.Path]++ }))
	defer upstream.Close()
	target, err := url.Parse(upstream.URL)
	if err != nil {
		t.Fatal(err)
	}
	for range 30 {
		config := make()
		config.Balancer = middleware.NewRoundRobinBalancer([]*middleware.ProxyTarget{{URL: target}})
		e := echo.New()
		e.Use(middleware.ProxyWithConfig(config))
		for range 5 {
			e.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, path, nil))
		}
	}
	return seen
}

func fairOnly(t *testing.T, seen map[string]int, want string) {
	t.Helper()
	if len(seen) != 1 || seen[want] == 0 {
		t.Fatalf("got %v, want only %s", seen, want)
	}
}

func fairOne(t *testing.T, seen map[string]int) {
	t.Helper()
	if len(seen) != 1 {
		t.Fatalf("equal requests got different paths: %v", seen)
	}
}

func fairRules() map[string]string {
	return map[string]string{"/api/*": "/$1", "/api/v1/*": "/v2/$1"}
}

func fairRegex() map[*regexp.Regexp]string {
	return map[*regexp.Regexp]string{
		regexp.MustCompile("^/api/(.*)$"):    "/a/$1",
		regexp.MustCompile("^/api/v1/(.*)$"): "/b/$1",
		regexp.MustCompile("^/(.*)$"):        "/c/$1",
	}
}

func TestFairRewriteMostSpecificRuleWins(t *testing.T) {
	fairOnly(t, fairRewrite(func() middleware.RewriteConfig { return middleware.RewriteConfig{Rules: fairRules()} }, "/api/v1/users"), "/v2/users")
}

func TestFairProxyMostSpecificRuleWins(t *testing.T) {
	fairOnly(t, fairProxy(t, func() middleware.ProxyConfig { return middleware.ProxyConfig{Rewrite: fairRules()} }, "/api/v1/users"), "/v2/users")
}

func TestFairRewriteRegexRulesAreDeterministic(t *testing.T) {
	fairOne(t, fairRewrite(func() middleware.RewriteConfig { return middleware.RewriteConfig{RegexRules: fairRegex()} }, "/api/v1/users"))
}

func TestFairProxyRegexRulesAreDeterministic(t *testing.T) {
	fairOne(t, fairProxy(t, func() middleware.ProxyConfig { return middleware.ProxyConfig{RegexRewrite: fairRegex()} }, "/api/v1/users"))
}

func TestFairMixedRulesAreDeterministic(t *testing.T) {
	fairOne(t, fairRewrite(func() middleware.RewriteConfig {
		return middleware.RewriteConfig{Rules: fairRules(), RegexRules: fairRegex()}
	}, "/api/v1/users"))
	fairOne(t, fairProxy(t, func() middleware.ProxyConfig {
		return middleware.ProxyConfig{Rewrite: fairRules(), RegexRewrite: fairRegex()}
	}, "/api/v1/users"))
}

// A rule without a wildcard is longer and more specific than the wildcard rule that also matches.
func TestFairExactRuleWinsOverWildcard(t *testing.T) {
	fairOnly(t, fairRewrite(func() middleware.RewriteConfig {
		return middleware.RewriteConfig{Rules: map[string]string{"/api/*": "/wild/$1", "/api/users": "/exact"}}
	}, "/api/users"), "/exact")
}

func TestFairRulesWithNoOverlap(t *testing.T) {
	config := func() middleware.RewriteConfig {
		return middleware.RewriteConfig{
			Rules:      map[string]string{"/old": "/new", "/js/*": "/public/$1", "/users/*/orders/*": "/user/$1/order/$2"},
			RegexRules: map[*regexp.Regexp]string{regexp.MustCompile("^/y/(.+?)/(.*)"): "/z/$2/$1"},
		}
	}
	for path, want := range map[string]string{
		"/old": "/new", "/js/a.js": "/public/a.js", "/users/1/orders/2": "/user/1/order/2", "/y/a/b": "/z/b/a", "/none": "/none",
	} {
		fairOnly(t, fairRewrite(config, path), want)
	}
}
