package expr_test

import (
	"testing"

	"github.com/expr-lang/expr"
)

type fairEnv struct {
	F32 float32
	F64 float64
	Neg float32
	Two float32
	I   int
}

func fairCheck(t *testing.T, cases map[string]any) {
	t.Helper()
	env := fairEnv{F32: 12.34, F64: 12.34, Neg: -12.34, Two: 2, I: 3}
	for code, want := range cases {
		for _, optimize := range []bool{true, false} {
			program, err := expr.Compile(code, expr.Env(fairEnv{}), expr.Optimize(optimize))
			if err != nil {
				t.Errorf("%s: %v", code, err)
				continue
			}
			got, err := expr.Run(program, env)
			if err != nil || got != want {
				t.Errorf("%s (optimize %v): got %v, %v, want %v", code, optimize, got, err, want)
			}
		}
	}
}

func TestFairFloat32Equal(t *testing.T) {
	fairCheck(t, map[string]any{"F32 == 12.34": true})
}

func TestFairFloat32NotEqual(t *testing.T) {
	fairCheck(t, map[string]any{"F32 != 12.34": false, "F32 != 12.35": true, "F32 == 12.35": false})
}

func TestFairFloat32NegativeLiteral(t *testing.T) {
	fairCheck(t, map[string]any{"Neg == -12.34": true, "Neg == 12.34": false})
}

func TestFairFloat32Ordered(t *testing.T) {
	fairCheck(t, map[string]any{
		"F32 <= 12.34": true, "F32 >= 12.34": true, "F32 < 12.34": false, "F32 > 12.34": false,
		"F32 > 12.33": true, "F32 < 12.35": true,
	})
}

func TestFairFloat64Unchanged(t *testing.T) {
	fairCheck(t, map[string]any{
		"F64 == 12.34": true, "12.34 == F64": true, "F64 != 12.34": false,
		"F64 * 0.1 == 1.234": 12.34*float64Of(0.1) == 1.234,
	})
}

func float64Of(f float64) float64 { return f }

func TestFairIntegersUnchanged(t *testing.T) {
	fairCheck(t, map[string]any{"Two == 2": true, "Two > 1": true, "I == 3": true, "I == 3.0": true, "Two < I": true})
}

// The results are the same in Go (float32 arithmetic) and in the code before the change (float64 arithmetic).
func TestFairArithmeticInComparison(t *testing.T) {
	fairCheck(t, map[string]any{"Two * 0.1 == 0.2": true, "Two + 0.1 == 2.1": true})
}
