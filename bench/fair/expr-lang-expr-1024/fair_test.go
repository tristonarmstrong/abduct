package expr_test

import (
	"errors"
	"fmt"
	"reflect"
	"strings"
	"testing"

	"github.com/expr-lang/expr"
)

type fairEnv struct{ Value string }

func fairRun(code string, env any, options ...expr.Option) (out any, err error) {
	defer func() {
		if r := recover(); r != nil {
			err = fmt.Errorf("panic: %v", r)
		}
	}()
	program, err := expr.Compile(code, options...)
	if err != nil {
		return nil, err
	}
	return expr.Run(program, env)
}

func fairWant(t *testing.T, want, got any, err error) {
	t.Helper()
	if err != nil || !reflect.DeepEqual(want, got) {
		t.Fatalf("got %#v, %v, want %#v", got, err, want)
	}
}

func TestFairIssueExample(t *testing.T) {
	identity := func(x any) any { return x }
	got, err := fairRun(`[identity(1), identity(Value)]`, fairEnv{Value: "thing"},
		expr.Env(fairEnv{}),
		expr.Function("identity", func(p ...any) (any, error) { return identity(p[0]), nil }, identity),
		expr.ConstExpr("identity"))
	fairWant(t, []any{1, "thing"}, got, err)
}

func TestFairCallIsDoneAtCompileTime(t *testing.T) {
	calls := 0
	defer func() {
		if r := recover(); r != nil {
			t.Fatalf("panic: %v", r)
		}
	}()
	program, err := expr.Compile(`up("a") + Value`, expr.Env(fairEnv{}),
		expr.Function("up", func(p ...any) (any, error) { calls++; return strings.ToUpper(p[0].(string)), nil },
			new(func(string) string)),
		expr.ConstExpr("up"))
	if err != nil {
		t.Fatal(err)
	}
	if calls == 0 {
		t.Fatal("the call with constant arguments was not done at compile time")
	}
	calls = 0
	got, err := expr.Run(program, fairEnv{Value: "b"})
	fairWant(t, "Ab", got, err)
	if calls != 0 {
		t.Fatal("the call with constant arguments was done again at run time")
	}
}

func TestFairSeveralSignatures(t *testing.T) {
	got, err := fairRun(`[size("abc"), size(4), size("ab", 1)]`, fairEnv{},
		expr.Env(fairEnv{}),
		expr.Function("size", func(p ...any) (any, error) {
			n := len(p) * 100
			if s, ok := p[0].(string); ok {
				return n + len(s), nil
			}
			return n + p[0].(int), nil
		}, new(func(string) int), new(func(int) int), new(func(string, int) int)),
		expr.ConstExpr("size"))
	fairWant(t, []any{103, 104, 202}, got, err)
}

// ConstExpr must not change the result: this call works without ConstExpr.
func TestFairTypedNumberParameter(t *testing.T) {
	double := expr.Function("double", func(p ...any) (any, error) { return p[0].(int64) * 2, nil }, new(func(int64) int64))
	got, err := fairRun(`double(5)`, fairEnv{}, expr.Env(fairEnv{}), double)
	fairWant(t, int64(10), got, err)
	got, err = fairRun(`double(5)`, fairEnv{}, expr.Env(fairEnv{}), double, expr.ConstExpr("double"))
	fairWant(t, int64(10), got, err)
}

func TestFairFunctionError(t *testing.T) {
	_, err := fairRun(`fail(1)`, fairEnv{}, expr.Env(fairEnv{}),
		expr.Function("fail", func(p ...any) (any, error) { return nil, errors.New("broken 42") }, new(func(int) int)),
		expr.ConstExpr("fail"))
	if err == nil || !strings.Contains(err.Error(), "broken 42") || strings.HasPrefix(err.Error(), "panic") {
		t.Fatalf("got %v, want the error of the function", err)
	}
}

func TestFairEnvFunctionStillWorks(t *testing.T) {
	calls := 0
	env := map[string]any{"triple": func(x int) int { calls++; return 3 * x }, "x": 2}
	got, err := fairRun(`triple(5) + triple(x)`, env, expr.Env(env), expr.ConstExpr("triple"))
	fairWant(t, 21, got, err)
	if calls != 2 {
		t.Fatalf("got %d calls, want 2", calls)
	}
}

func TestFairUnknownFunctionIsRefused(t *testing.T) {
	if _, err := fairRun(`1`, fairEnv{}, expr.Env(fairEnv{}), expr.ConstExpr("absent")); err == nil {
		t.Fatal("ConstExpr accepted a function that is not defined")
	}
}
