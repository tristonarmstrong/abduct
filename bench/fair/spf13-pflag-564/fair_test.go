package pflag_test

import (
	"io"
	"reflect"
	"testing"

	"github.com/spf13/pflag"
)

func fairParse(t *testing.T, args []string, wantCount int, wantArgs []string) {
	t.Helper()
	fs := pflag.NewFlagSet("tool", pflag.ContinueOnError)
	fs.SetOutput(io.Discard)
	count := fs.CountP("verbose", "v", "verbosity")
	quiet := fs.BoolP("quiet", "q", false, "quiet")
	name := fs.StringP("name", "n", "", "name")
	if err := fs.Parse(args); err != nil {
		t.Errorf("%q: %v", args, err)
		return
	}
	if *count != wantCount || !reflect.DeepEqual(fs.Args(), wantArgs) {
		t.Errorf("%q: count %d, args %q, want %d, %q (quiet %v, name %q)", args, *count, fs.Args(), wantCount, wantArgs, *quiet, *name)
	}
}

func TestFairShorthandKeepsNextArgument(t *testing.T) {
	fairParse(t, []string{"-v", "notes.txt"}, 1, []string{"notes.txt"})
}

func TestFairClusterKeepsNextArgument(t *testing.T) {
	fairParse(t, []string{"-vv", "notes.txt"}, 2, []string{"notes.txt"})
	fairParse(t, []string{"-qv", "notes.txt"}, 1, []string{"notes.txt"})
}

func TestFairNumberIsAnArgument(t *testing.T) {
	fairParse(t, []string{"-v", "2026"}, 1, []string{"2026"})
	fairParse(t, []string{"show", "-v", "2026"}, 1, []string{"show", "2026"})
}

func TestFairRepeatedShorthand(t *testing.T) {
	fairParse(t, []string{"-v", "a", "-v", "b", "-v"}, 3, []string{"a", "b"})
}

func TestFairExplicitValue(t *testing.T) {
	fairParse(t, []string{"-v=3", "a"}, 3, []string{"a"})
	fairParse(t, []string{"--verbose=3", "a"}, 3, []string{"a"})
}

func TestFairLongFlagAndOtherFlags(t *testing.T) {
	fairParse(t, []string{"--verbose", "notes.txt"}, 1, []string{"notes.txt"})
	fairParse(t, []string{"-q", "a", "-n", "-x", "-nb", "c"}, 0, []string{"a", "c"})
	fairParse(t, []string{"-vn", "x", "c"}, 1, []string{"c"})
}
