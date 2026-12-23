from __future__ import annotations

import os

import pytest

from filelock import SoftFileLock, StrictSoftFileLock, Timeout


@pytest.fixture
def linked(tmp_path):
    private = tmp_path / "private.dat"
    private.write_text("123456\nVICTIM-SECRET-LINE\n", encoding="ascii")
    path = tmp_path / "resource.lock"
    os.link(private, path)
    return path


def test_fair_timeout_message_does_not_quote_the_file(linked):
    with pytest.raises(Timeout) as caught:
        SoftFileLock(linked, is_singleton=False).acquire(blocking=False)
    assert "SECRET" not in str(caught.value)
    assert "123456" not in str(caught.value)
    assert linked.exists()


def test_fair_occupant_does_not_quote_the_file(linked):
    occupant = StrictSoftFileLock(linked, is_singleton=False).lock_path_occupant
    assert "SECRET" not in str(occupant)
    assert "123456" not in str(occupant)


def test_fair_strict_lock_does_not_acquire_and_does_not_quote(linked):
    with pytest.raises(Exception) as caught:  # noqa: PT011
        StrictSoftFileLock(linked, is_singleton=False, timeout=0).acquire()
    assert "SECRET" not in str(caught.value)
    assert linked.read_text(encoding="ascii") == "123456\nVICTIM-SECRET-LINE\n"


def test_fair_occupant_is_still_reported(linked):
    assert StrictSoftFileLock(linked, is_singleton=False).lock_path_occupant


def test_fair_single_link_marker_names_its_holder(tmp_path):
    path = tmp_path / "resource.lock"
    path.write_text("123456\nother-host\n", encoding="ascii")
    with pytest.raises(Timeout, match="pid 123456 on other-host"):
        SoftFileLock(path, is_singleton=False).acquire(blocking=False)
    assert "pid 123456 on other-host" in StrictSoftFileLock(path, is_singleton=False).lock_path_occupant


def test_fair_locks_still_work(tmp_path):
    path = tmp_path / "a.lock"
    with SoftFileLock(path, is_singleton=False) as lock:
        assert lock.is_locked
        with pytest.raises(Timeout):
            SoftFileLock(path, is_singleton=False).acquire(blocking=False)
    strict = tmp_path / "b.lock"
    with StrictSoftFileLock(strict, is_singleton=False) as lock:
        assert lock.is_locked
    with StrictSoftFileLock(strict, is_singleton=False) as lock:
        assert lock.is_locked
