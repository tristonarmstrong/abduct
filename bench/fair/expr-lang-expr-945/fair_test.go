package expr_test

import (
	"reflect"
	"testing"

	"github.com/expr-lang/expr"
)

func fairEval(t *testing.T, code string, env map[string]any, want any) {
	t.Helper()
	program, err := expr.Compile(code, expr.Env(env))
	if err != nil {
		t.Errorf("%s: %v", code, err)
		return
	}
	got, err := expr.Run(program, env)
	if err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("%s: got %#v, %v, want %#v", code, got, err, want)
	}
}

func fairRefused(t *testing.T, code string, env map[string]any) {
	t.Helper()
	if _, err := expr.Compile(code, expr.Env(env)); err == nil {
		t.Errorf("%s: no compile error", code)
	}
}

func TestFairNilVariable(t *testing.T) {
	fairEval(t, `let x = nil; x?.[0:1]`, map[string]any{}, nil)
}

func TestFairNilOpenRanges(t *testing.T) {
	for _, code := range []string{`let x = nil; x?.[:1]`, `let x = nil; x?.[1:]`, `let x = nil; x?.[:]`} {
		fairEval(t, code, map[string]any{}, nil)
	}
}

func TestFairNilFromEnv(t *testing.T) {
	fairEval(t, `a?.[0:1]`, map[string]any{"a": nil}, nil)
	fairEval(t, `m.a?.[0:1]`, map[string]any{"m": map[string]any{"b": 1}}, nil)
}

func TestFairNilWithDefault(t *testing.T) {
	fairEval(t, `a?.[0:1] ?? "none"`, map[string]any{"a": nil}, "none")
}

func TestFairPresentValues(t *testing.T) {
	fairEval(t, `let x = "test"; x?.[0:1]`, map[string]any{}, "t")
	fairEval(t, `let x = "test"; x?.[5:10]`, map[string]any{}, "")
	fairEval(t, `s?.[1:]`, map[string]any{"s": []int{1, 2, 3}}, []int{2, 3})
}

func TestFairOtherTypesAreStillRefused(t *testing.T) {
	fairRefused(t, `let x = 1; x?.[0:1]`, map[string]any{})
	fairRefused(t, `let x = true; x?.[0:1]`, map[string]any{})
	fairRefused(t, `let x = {a: 1}; x?.[0:1]`, map[string]any{})
}

func TestFairNilWithoutOptionalChainIsRefused(t *testing.T) {
	fairRefused(t, `let x = nil; x[0:1]`, map[string]any{})
}

// The compiler refuses unknown names everywhere, also in a?.[unknown].
func TestFairUnknownNameInRangeIsRefused(t *testing.T) {
	fairRefused(t, `a?.[unknown:1]`, map[string]any{"a": nil})
	fairRefused(t, `a?.[0:unknown]`, map[string]any{"a": nil})
}
