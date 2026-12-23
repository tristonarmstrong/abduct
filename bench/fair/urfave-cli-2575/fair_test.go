package cli_test

import (
	"context"
	"io"
	"testing"

	"github.com/urfave/cli/v3"
)

type fairResult struct {
	ran   bool
	child string
	root  string
	args  []string
	err   error
}

func fairApp(r *fairResult, change func(*cli.Command)) *cli.Command {
	cmd := &cli.Command{
		Name:                "app",
		PrefixMatchCommands: true,
		Writer:              io.Discard,
		ErrWriter:           io.Discard,
		ExitErrHandler:      func(context.Context, *cli.Command, error) {},
		Flags:               []cli.Flag{&cli.StringFlag{Name: "region", Value: "root-default"}},
		Commands: []*cli.Command{{
			Name:    "deploy",
			Aliases: []string{"release"},
			Flags:   []cli.Flag{&cli.StringFlag{Name: "region", Value: "child-default"}, &cli.StringFlag{Name: "zone"}},
			Action: func(_ context.Context, c *cli.Command) error {
				r.ran, r.child, r.args = true, c.String("region"), c.Args().Slice()
				return nil
			},
		}},
	}
	if change != nil {
		change(cmd)
	}
	return cmd
}

func fairRun(change func(*cli.Command), args ...string) fairResult {
	r := fairResult{}
	cmd := fairApp(&r, change)
	r.err = cmd.Run(context.Background(), append([]string{"app"}, args...))
	r.root = cmd.String("region")
	return r
}

func TestFairFlagOfTheSubcommandOnly(t *testing.T) {
	r := fairRun(func(c *cli.Command) { c.Flags = nil }, "depl", "--region", "west")
	if r.err != nil || !r.ran || r.child != "west" {
		t.Fatalf("%+v", r)
	}
}

func TestFairSameFlagOnParentAndSubcommand(t *testing.T) {
	r := fairRun(nil, "depl", "--region", "west")
	if r.err != nil || !r.ran || r.child != "west" || r.root != "root-default" {
		t.Fatalf("%+v", r)
	}
}

func TestFairParentFlagBeforeTheAbbreviation(t *testing.T) {
	r := fairRun(nil, "--region", "east", "depl", "--region", "west", "x")
	if r.err != nil || r.child != "west" || r.root != "east" || len(r.args) != 1 {
		t.Fatalf("%+v", r)
	}
}

func TestFairNestedAbbreviations(t *testing.T) {
	got := ""
	cmd := &cli.Command{Name: "app", PrefixMatchCommands: true, Writer: io.Discard, ErrWriter: io.Discard, Commands: []*cli.Command{{
		Name: "cluster", PrefixMatchCommands: true, Commands: []*cli.Command{{
			Name: "deploy", Flags: []cli.Flag{&cli.StringFlag{Name: "region"}},
			Action: func(_ context.Context, c *cli.Command) error { got = c.String("region"); return nil },
		}},
	}}}
	if err := cmd.Run(context.Background(), []string{"app", "clus", "depl", "--region", "west"}); err != nil || got != "west" {
		t.Fatalf("got %q, %v", got, err)
	}
}

func TestFairExactNameAndAlias(t *testing.T) {
	for _, name := range []string{"deploy", "release"} {
		r := fairRun(nil, name, "--region", "west")
		if r.err != nil || r.child != "west" || r.root != "root-default" {
			t.Fatalf("%s: %+v", name, r)
		}
	}
}

func TestFairNoPrefixMatchNoChange(t *testing.T) {
	r := fairRun(func(c *cli.Command) { c.PrefixMatchCommands = false }, "depl", "--region", "west")
	if r.ran || r.root != "west" {
		t.Fatalf("%+v", r)
	}
}

// The issue says that the default matcher is fuzzy, and that flags must not go through it for more than abbreviations.
// "dploy" is not an abbreviation: the parent parses its flags, as before.
func TestFairFuzzyMatchIsNotAnAbbreviation(t *testing.T) {
	r := fairRun(nil, "dploy", "--region", "west")
	if r.root != "west" || r.child == "west" {
		t.Fatalf("%+v", r)
	}
}
