"""Monitor direction prescribed for orcAI train and hpsearch callbacks."""

from __future__ import annotations

import unittest

import keras

from orcai_desktop_sidecar.monitor_mode import monitor_mode, prescribe_monitor_mode


class MonitorModeTests(unittest.TestCase):
    def test_loss_is_min_and_other_names_are_max(self) -> None:
        self.assertEqual(monitor_mode("val_loss"), "min")
        self.assertEqual(monitor_mode("VAL_LOSS"), "min")
        self.assertEqual(monitor_mode("val_MBA"), "max")
        self.assertEqual(monitor_mode("Valitime"), "max")
        self.assertEqual(monitor_mode(""), "max")

    def test_callbacks_receive_mode_and_restore_afterwards(self) -> None:
        original_checkpoint = keras.callbacks.ModelCheckpoint
        with prescribe_monitor_mode():
            checkpoint = keras.callbacks.ModelCheckpoint(
                "model.keras", monitor="Valitime"
            )
            stopping = keras.callbacks.EarlyStopping(
                monitor="val_loss", patience=2, mode="max"
            )
            plateau = keras.callbacks.ReduceLROnPlateau(monitor="val_MBA")
            self.assertEqual(checkpoint.mode, "max")
            self.assertEqual(stopping.mode, "min")
            self.assertEqual(plateau.mode, "max")
        self.assertIs(keras.callbacks.ModelCheckpoint, original_checkpoint)

    def test_hpsearch_objective_follows_the_same_rule(self) -> None:
        import keras_tuner as kt

        original = kt.Objective
        with prescribe_monitor_mode():
            loss = kt.Objective("val_loss", direction="max")
            score = kt.Objective("Valitime", direction="min")
            self.assertEqual(loss.direction, "min")
            self.assertEqual(score.direction, "max")
        self.assertIs(kt.Objective, original)


if __name__ == "__main__":
    unittest.main()
