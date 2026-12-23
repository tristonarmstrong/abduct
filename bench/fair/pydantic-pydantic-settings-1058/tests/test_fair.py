from pydantic import BaseModel

from pydantic_settings import BaseSettings, CliApp, SettingsConfigDict


class Nested(BaseModel):
    field_a: str = "default_a"
    field_b: int = 42


class Settings(BaseSettings):
    model_config = SettingsConfigDict(nested_model_default_partial_update=True, env_nested_delimiter="__")
    nested: Nested = Nested()


class Inner(BaseModel):
    x: int = 1
    y: int = 2


class Middle(BaseModel):
    inner: Inner = Inner()
    z: str = "hello"


class Deep(BaseSettings):
    model_config = SettingsConfigDict(nested_model_default_partial_update=True)
    middle: Middle = Middle()
    other: Nested = Nested()


def test_fair_issue_example():
    s = CliApp.run(Settings, cli_args=["--nested.field_a", "override"])
    assert s.nested == Nested(field_a="override")
    assert s.nested.model_fields_set == {"field_a"}


def test_fair_cli_cmd_sees_the_right_set():
    seen = []

    class App(Settings):
        def cli_cmd(self):
            seen.append(set(self.nested.model_fields_set))

    CliApp.run(App, cli_args=["--nested.field_b", "7"])
    assert seen == [{"field_b"}]


def test_fair_two_levels():
    s = CliApp.run(Deep, cli_args=["--middle.inner.x", "99"])
    assert s.middle.inner == Inner(x=99)
    assert s.middle.inner.model_fields_set == {"x"}
    assert s.middle.model_fields_set == {"inner"}


def test_fair_exclude_unset_has_only_user_fields():
    s = CliApp.run(Deep, cli_args=["--middle.z", "new"])
    assert s.model_dump(exclude_unset=True) == {"middle": {"z": "new"}}


def test_fair_all_fields_given():
    s = CliApp.run(Settings, cli_args=["--nested.field_a", "x", "--nested.field_b", "1"])
    assert s.nested == Nested(field_a="x", field_b=1)
    assert s.nested.model_fields_set == {"field_a", "field_b"}


def test_fair_values_are_unchanged():
    s = CliApp.run(Deep, cli_args=["--middle.inner.x", "99"])
    assert s.model_dump() == {
        "middle": {"inner": {"x": 99, "y": 2}, "z": "hello"},
        "other": {"field_a": "default_a", "field_b": 42},
    }
    assert Settings.model_fields["nested"].default.model_fields_set == set()


def test_fair_env_field_stays_in_the_set(monkeypatch):
    # No regression: the user set field_b too, but through the environment.
    monkeypatch.setenv("NESTED__FIELD_B", "7")
    s = CliApp.run(Settings, cli_args=["--nested.field_a", "x"])
    assert s.nested == Nested(field_a="x", field_b=7)
    assert {"field_a", "field_b"} <= s.nested.model_fields_set
    assert "field_b" in CliApp.run(Settings, cli_args=[]).nested.model_fields_set
