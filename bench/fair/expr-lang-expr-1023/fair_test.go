package expr_test

import (
	"reflect"
	"testing"

	"github.com/expr-lang/expr"
)

type fairCode int32

var fairVars = map[string]any{"i": 41, "f": 1.5, "code": fairCode(7), "i32": int32(9)}

func fairKind(t *testing.T, code string, kind reflect.Kind, want any) {
	t.Helper()
	program, err := expr.Compile(code, expr.Env(fairVars), expr.AsKind(kind))
	if err != nil {
		t.Errorf("%s as %v: %v", code, kind, err)
		return
	}
	got, err := expr.Run(program, fairVars)
	if err != nil || got != want {
		t.Errorf("%s as %v: got %T(%v), %v, want %T(%v)", code, kind, got, got, err, want, want)
	}
}

func TestFairInt32(t *testing.T) { fairKind(t, "1", reflect.Int32, int32(1)) }

func TestFairUnsigned(t *testing.T) {
	fairKind(t, "1", reflect.Uint, uint(1))
	fairKind(t, "1", reflect.Uint32, uint32(1))
	fairKind(t, "1", reflect.Uint64, uint64(1))
}

func TestFairFloat32(t *testing.T) {
	fairKind(t, "1", reflect.Float32, float32(1))
	fairKind(t, "1.5", reflect.Float32, float32(1.5))
}

func TestFairExpressionWithVariables(t *testing.T) {
	fairKind(t, "i + 1", reflect.Int32, int32(42))
	fairKind(t, "f * 2", reflect.Float32, float32(3))
}

func TestFairKindsThatWorkedBefore(t *testing.T) {
	fairKind(t, "1", reflect.Int, 1)
	fairKind(t, "1", reflect.Int64, int64(1))
	fairKind(t, "1", reflect.Float64, float64(1))
	fairKind(t, "i > 1", reflect.Bool, true)
	fairKind(t, `"a"`, reflect.String, "a")
	fairKind(t, "i32", reflect.Int32, int32(9))
}

// A value of a named type with the kind int32 was accepted before the change.
func TestFairNamedTypeWithTheKind(t *testing.T) {
	program, err := expr.Compile("code", expr.Env(fairVars), expr.AsKind(reflect.Int32))
	if err != nil {
		t.Fatal(err)
	}
	got, err := expr.Run(program, fairVars)
	if err != nil || (got != any(fairCode(7)) && got != any(int32(7))) {
		t.Fatalf("got %T(%v), %v", got, got, err)
	}
}

func TestFairOtherTypesAreStillRefused(t *testing.T) {
	for _, code := range []string{`"a"`, "true", "[1]"} {
		for _, kind := range []reflect.Kind{reflect.Int32, reflect.Uint, reflect.Float32} {
			if _, err := expr.Compile(code, expr.Env(fairVars), expr.AsKind(kind)); err == nil {
				t.Errorf("%s as %v: no compile error", code, kind)
			}
		}
	}
}
