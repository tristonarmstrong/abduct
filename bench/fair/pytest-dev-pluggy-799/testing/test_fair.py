from unittest.mock import Mock

import pytest

import pluggy

hookspec = pluggy.HookspecMarker("example")
hookimpl = pluggy.HookimplMarker("example")


def traced():
    class Spec:
        @hookspec(firstresult=True)
        def echo(self, value):
            """Return the value."""

    class Plugin:
        calls = 0

        @hookimpl
        def echo(self, value):
            Plugin.calls += 1
            return value

    pm = pluggy.PluginManager("example")
    pm.add_hookspecs(Spec)
    pm.register(Plugin())
    out = []
    pm.trace.root.setwriter(out.append)
    pm.enable_tracing()
    return pm, out, Plugin


@pytest.mark.parametrize("spec", [str, dict])
def test_fair_hook_result_is_unchanged(spec):
    pm, _, plugin = traced()
    value = Mock(spec=spec)
    assert pm.hook.echo(value=value) is value
    assert plugin.calls == 1


def test_fair_str_mock_is_logged():
    pm, out, _ = traced()
    pm.hook.echo(value=Mock(spec=str, name="needle"))
    text = "".join(out)
    assert "value" in text and "needle" in text and "finish echo" in text


def test_fair_dict_mock_is_logged():
    pm, out, _ = traced()
    pm.hook.echo(value=Mock(spec=dict, name="needle"))
    text = "".join(out)
    assert "finish echo" in text
    # One time as the argument and one time as the result.
    assert text.count("needle") >= 2


def test_fair_direct_trace_call_with_dict_mock_last():
    pm, out, _ = traced()
    pm.trace.root.get("x")("message", Mock(spec=dict, name="needle"))
    assert "needle" in "".join(out)


def test_fair_no_regression_for_real_values():
    pm, out, _ = traced()
    assert pm.hook.echo(value="plain") == "plain"
    assert pm.hook.echo(value={"a": 1}) == {"a": 1}
    text = "".join(out)
    assert "value: plain" in text and "{'a': 1}" in text
    out.clear()
    pm.trace.root.get("x")("message", {"key": "word"})
    assert "message [x]" in out[0] and "key: word" in "".join(out)
