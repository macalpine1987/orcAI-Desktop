"""Tell orcAI callbacks whether a wizard monitor metric goes up or down.

orcAI passes ``model.monitor`` through and leaves Keras ``mode`` on auto,
except early stopping, which is hard-coded to ``max``. Auto mode only
understands ``loss`` and metrics compiled onto the model, so a name such as
``Valitime`` or ``val_MBA`` aborts ``ModelCheckpoint`` before the first epoch.
"""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any


def monitor_mode(metric: str | None) -> str:
    """``min`` when the name contains ``loss``, otherwise ``max``.

    Same rule as the Models table: loss is the low score, MBA and every other
    monitor name is the high score.
    """
    text = str(metric or "")
    return "min" if "loss" in text.casefold() else "max"


def _metric_name(args: tuple[Any, ...], kwargs: dict[str, Any], index: int) -> str:
    named = kwargs.get("monitor")
    if named is not None:
        return str(named)
    if len(args) > index and args[index] is not None:
        return str(args[index])
    return "val_loss"


def _wrap_callback(base: type, monitor_index: int) -> type:
    class Prescribed(base):
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            kwargs["mode"] = monitor_mode(_metric_name(args, kwargs, monitor_index))
            super().__init__(*args, **kwargs)

    Prescribed.__name__ = base.__name__
    Prescribed.__qualname__ = base.__qualname__
    return Prescribed


def _wrap_objective(base: type) -> type:
    class Prescribed(base):
        def __init__(self, name: str, direction: str = "max") -> None:
            if isinstance(name, str):
                direction = monitor_mode(name)
            super().__init__(name, direction)

    Prescribed.__name__ = base.__name__
    Prescribed.__qualname__ = base.__qualname__
    return Prescribed


@contextmanager
def prescribe_monitor_mode() -> Iterator[None]:
    """While orcAI builds train or hpsearch callbacks, set ``mode`` from the name."""
    import keras

    originals = {
        "ModelCheckpoint": keras.callbacks.ModelCheckpoint,
        "EarlyStopping": keras.callbacks.EarlyStopping,
        "ReduceLROnPlateau": keras.callbacks.ReduceLROnPlateau,
    }
    indexes = {"ModelCheckpoint": 1, "EarlyStopping": 0, "ReduceLROnPlateau": 0}
    for name, base in originals.items():
        setattr(keras.callbacks, name, _wrap_callback(base, indexes[name]))

    tuner_original = None
    tuner_module = None
    try:
        import keras_tuner as tuner_module

        tuner_original = tuner_module.Objective
        tuner_module.Objective = _wrap_objective(tuner_original)
    except ImportError:
        tuner_module = None

    try:
        yield
    finally:
        for name, base in originals.items():
            setattr(keras.callbacks, name, base)
        if tuner_module is not None and tuner_original is not None:
            tuner_module.Objective = tuner_original
